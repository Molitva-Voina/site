import { $fetch } from 'ofetch'
import { createError, defineEventHandler, getHeader, readMultipartFormData } from 'h3'
import type { ApiEnvelope, ApiErrorBody, CmsAssetDto, CmsUploadSessionDto } from '~/shared/api/types'

const maxImageBytes = 10_000_000
const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

const apiFailure = (error: unknown, fallback: string): never => {
  const value = error as {
    status?: number
    statusCode?: number
    data?: ApiErrorBody
    response?: { status?: number, _data?: ApiErrorBody }
  }
  const body = value.data ?? value.response?._data
  const upstreamStatus = value.statusCode ?? value.status ?? value.response?.status ?? 0
  throw createError({
    statusCode: upstreamStatus >= 400 && upstreamStatus < 500 ? upstreamStatus : 502,
    message: body?.error?.message || fallback,
    data: body,
  })
}

export default defineEventHandler(async (event) => {
  const authorization = getHeader(event, 'authorization')
  if (!authorization?.startsWith('Bearer ')) {
    throw createError({ statusCode: 401, message: 'Сессия администратора недоступна.' })
  }

  const contentLength = Number(getHeader(event, 'content-length') || 0)
  if (contentLength > maxImageBytes + 100_000) {
    throw createError({ statusCode: 413, message: 'Выберите изображение размером до 10 МБ.' })
  }

  const parts = await readMultipartFormData(event)
  const file = parts?.find(part => part.name === 'file' && part.filename)
  if (!file?.data?.length || !file.filename || !file.type) {
    throw createError({ statusCode: 400, message: 'Файл изображения не передан.' })
  }
  if (file.data.length > maxImageBytes) {
    throw createError({ statusCode: 413, message: 'Выберите изображение размером до 10 МБ.' })
  }
  if (!allowedMimeTypes.has(file.type)) {
    throw createError({ statusCode: 415, message: 'Поддерживаются JPG, PNG и WebP.' })
  }

  const config = useRuntimeConfig(event)
  const apiBase = String(config.apiBase || '').replace(/\/$/, '')
  const digest = await globalThis.crypto.subtle.digest('SHA-256', Uint8Array.from(file.data))
  const checksumSha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')

  const session = await (async () => {
    try {
      const response = await $fetch<ApiEnvelope<CmsUploadSessionDto>>(`${apiBase}/api/v1/admin/assets/upload-sessions`, {
        method: 'POST',
        headers: { authorization, accept: 'application/json' },
        body: {
          kind: 'LANDING_IMAGE',
          originalFilename: file.filename,
          mimeType: file.type,
          sizeBytes: file.data.length,
          checksumSha256,
        },
        retry: 0,
        timeout: 12_000,
      })
      return response.data
    }
    catch (error) {
      return apiFailure(error, 'Не удалось создать сессию загрузки изображения.')
    }
  })()

  let uploadResponse: Response
  try {
    uploadResponse = await fetch(session.uploadUrl, {
      method: 'PUT',
      headers: session.requiredHeaders,
      body: Uint8Array.from(file.data),
      signal: AbortSignal.timeout(30_000),
    })
  }
  catch {
    throw createError({ statusCode: 502, message: 'Nuxt-сервер не смог подключиться к хранилищу изображений.' })
  }
  if (!uploadResponse.ok) {
    throw createError({
      statusCode: 502,
      message: `Хранилище отклонило загрузку изображения (${uploadResponse.status}).`,
    })
  }

  try {
    const response = await $fetch<ApiEnvelope<CmsAssetDto>>(
      `${apiBase}/api/v1/admin/assets/upload-sessions/${session.uploadId}/complete`,
      {
        method: 'POST',
        headers: {
          authorization,
          accept: 'application/json',
          'idempotency-key': globalThis.crypto.randomUUID(),
        },
        retry: 0,
        timeout: 30_000,
      },
    )
    return response.data
  }
  catch (error) {
    apiFailure(error, 'Не удалось подтвердить загрузку изображения.')
  }
})
