import { $fetch } from 'ofetch'
import { createError, defineEventHandler, getHeader, readMultipartFormData } from 'h3'
import type { ApiEnvelope, ApiErrorBody } from '~/shared/api/types'

const maxImageBytes = 10_000_000
const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const allowedTargets = new Set(['community-cover', 'post-image', 'prayer-cover'])

interface CommunityUploadSession {
  uploadSessionId: string
  uploadUrl: string
  headers: Record<string, string>
}

interface PrayerUploadSession {
  uploadSessionId: string
  uploadUrl: string
  requiredHeaders: Record<string, string>
}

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

const textPart = (parts: Awaited<ReturnType<typeof readMultipartFormData>>, name: string) => {
  const part = parts?.find(item => item.name === name && !item.filename)
  return part?.data?.toString('utf8').trim() || ''
}

const uploadToStorage = async (url: string, headers: Record<string, string>, body: Uint8Array) => {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'PUT',
      headers,
      body: Uint8Array.from(body).buffer,
      signal: AbortSignal.timeout(30_000),
    })
  }
  catch {
    throw createError({ statusCode: 502, message: 'Nuxt-сервер не смог подключиться к хранилищу изображений.' })
  }
  if (!response.ok) {
    throw createError({ statusCode: 502, message: `Хранилище отклонило изображение (${response.status}).` })
  }
}

export default defineEventHandler(async (event) => {
  const authorization = getHeader(event, 'authorization')
  if (!authorization?.startsWith('Bearer ')) {
    throw createError({ statusCode: 401, message: 'Сначала войдите в аккаунт.' })
  }

  const contentLength = Number(getHeader(event, 'content-length') || 0)
  if (contentLength > maxImageBytes + 200_000) {
    throw createError({ statusCode: 413, message: 'Выберите изображение размером до 10 МБ.' })
  }

  const parts = await readMultipartFormData(event)
  const target = textPart(parts, 'target')
  const resourceId = textPart(parts, 'resourceId')
  const expectedRevisionText = textPart(parts, 'expectedRevision')
  const file = parts?.find(part => part.name === 'file' && part.filename)

  if (!allowedTargets.has(target) || !resourceId) {
    throw createError({ statusCode: 400, message: 'Не удалось определить, куда загрузить изображение.' })
  }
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
  const encodedId = encodeURIComponent(resourceId)

  if (target === 'community-cover' || target === 'post-image') {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', Uint8Array.from(file.data))
    const checksumSha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
    const preparePath = target === 'community-cover'
      ? `/v1/groups/${encodedId}/cover/upload-url`
      : `/v1/posts/${encodedId}/attachments/upload-url`

  let upload!: CommunityUploadSession
    try {
      const response = await $fetch<ApiEnvelope<CommunityUploadSession>>(`${apiBase}${preparePath}`, {
        method: 'POST',
        headers: { authorization, accept: 'application/json' },
        body: {
          originalName: file.filename,
          mimeType: file.type,
          sizeBytes: file.data.length,
          checksumSha256,
        },
        retry: 0,
        timeout: 12_000,
      })
      upload = response.data
    }
    catch (error) {
      apiFailure(error, 'Не удалось подготовить загрузку изображения.')
    }

    await uploadToStorage(upload.uploadUrl, upload.headers, file.data)

    if (target === 'community-cover') {
      try {
        await $fetch(`${apiBase}/v1/groups/${encodedId}/cover/confirm`, {
          method: 'POST',
          headers: { authorization, accept: 'application/json' },
          body: { uploadSessionId: upload.uploadSessionId },
          retry: 0,
          timeout: 30_000,
        })
        const result = await $fetch<ApiEnvelope<{ url: string }>>(`${apiBase}/v1/groups/${encodedId}/cover`, {
          headers: { authorization, accept: 'application/json' },
          retry: 0,
          timeout: 12_000,
        })
        return { data: { url: result.data.url } }
      }
      catch (error) {
        apiFailure(error, 'Не удалось сохранить обложку сообщества.')
      }
    }

    try {
      const confirmed = await $fetch<ApiEnvelope<{ id: string }>>(`${apiBase}/v1/posts/${encodedId}/attachments`, {
        method: 'POST',
        headers: { authorization, accept: 'application/json' },
        body: { uploadSessionId: upload.uploadSessionId, sortOrder: 0 },
        retry: 0,
        timeout: 30_000,
      })
      const attachmentId = confirmed.data.id
      const download = await $fetch<ApiEnvelope<{ url: string }>>(
        `${apiBase}/v1/posts/${encodedId}/attachments/${encodeURIComponent(attachmentId)}/download-url`,
        { headers: { authorization, accept: 'application/json' }, retry: 0, timeout: 12_000 },
      )
      return { data: { attachmentId, url: download.data.url } }
    }
    catch (error) {
      apiFailure(error, 'Публикация создана, но фотографию прикрепить не удалось.')
    }
  }

  const expectedRevision = Number(expectedRevisionText)
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    throw createError({ statusCode: 400, message: 'Версия трансляции устарела. Обновите страницу.' })
  }

  let upload!: PrayerUploadSession
  try {
    const response = await $fetch<ApiEnvelope<PrayerUploadSession>>(`${apiBase}/api/v1/assets/upload-sessions`, {
      method: 'POST',
      headers: { authorization, accept: 'application/json' },
      body: { mimeType: file.type, byteSize: file.data.length },
      retry: 0,
      timeout: 12_000,
    })
    upload = response.data
  }
  catch (error) {
    return apiFailure(error, 'Не удалось подготовить обложку трансляции.')
  }

  await uploadToStorage(upload.uploadUrl, upload.requiredHeaders, file.data)

  try {
    const completed = await $fetch<ApiEnvelope<{ assetId: string }>>(
      `${apiBase}/api/v1/assets/upload-sessions/${encodeURIComponent(upload.uploadSessionId)}/complete`,
      { method: 'POST', headers: { authorization, accept: 'application/json' }, retry: 0, timeout: 30_000 },
    )
    const assigned = await $fetch<ApiEnvelope<{ assetId: string, contentRevision: number }>>(
      `${apiBase}/api/v1/sessions/${encodedId}/cover`,
      {
        method: 'PUT',
        headers: { authorization, accept: 'application/json' },
        body: { assetId: completed.data.assetId, expectedRevision },
        retry: 0,
        timeout: 12_000,
      },
    )
    const asset = await $fetch<ApiEnvelope<{ url: string }>>(
      `${apiBase}/api/v1/assets/${encodeURIComponent(completed.data.assetId)}/url`,
      { headers: { authorization, accept: 'application/json' }, retry: 0, timeout: 12_000 },
    )
    return {
      data: {
        assetId: completed.data.assetId,
        contentRevision: assigned.data.contentRevision,
        url: asset.data.url,
      },
    }
  }
  catch (error) {
    return apiFailure(error, 'Не удалось сохранить обложку трансляции.')
  }
})
