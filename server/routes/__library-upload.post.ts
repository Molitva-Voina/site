import { $fetch } from 'ofetch'
import { createError, defineEventHandler, getHeader, readMultipartFormData } from 'h3'
import type { ApiEnvelope, ApiErrorBody, CmsAssetDto, CmsUploadSessionDto } from '~/shared/api/types'

type LibraryAssetKind = 'BOOK_DOCUMENT' | 'BOOK_COVER'

const rules: Record<LibraryAssetKind, { maxBytes: number, mimeTypes: Set<string>, label: string }> = {
  BOOK_DOCUMENT: {
    maxBytes: 50 * 1024 * 1024,
    mimeTypes: new Set(['application/pdf']),
    label: 'PDF-книга',
  },
  BOOK_COVER: {
    maxBytes: 5 * 1024 * 1024,
    mimeTypes: new Set(['image/jpeg', 'image/png', 'image/webp']),
    label: 'обложка',
  },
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

export default defineEventHandler(async (event) => {
  const authorization = getHeader(event, 'authorization')
  if (!authorization?.startsWith('Bearer ')) {
    throw createError({ statusCode: 401, message: 'Сессия администратора недоступна.' })
  }

  const contentLength = Number(getHeader(event, 'content-length') || 0)
  if (contentLength > rules.BOOK_DOCUMENT.maxBytes + 250_000) {
    throw createError({ statusCode: 413, message: 'PDF должен быть не больше 50 МБ.' })
  }

  const parts = await readMultipartFormData(event)
  const kindPart = parts?.find(part => part.name === 'kind')
  const kind = kindPart?.data.toString('utf8') as LibraryAssetKind | undefined
  const rule = kind ? rules[kind] : undefined
  const file = parts?.find(part => part.name === 'file' && part.filename)
  if (!rule) throw createError({ statusCode: 400, message: 'Неизвестный тип файла библиотеки.' })
  if (!file?.data?.length || !file.filename || !file.type) {
    throw createError({ statusCode: 400, message: `Файл «${rule.label}» не передан.` })
  }
  if (file.data.length > rule.maxBytes) {
    throw createError({ statusCode: 413, message: `${rule.label} превышает допустимый размер.` })
  }
  if (!rule.mimeTypes.has(file.type)) {
    throw createError({
      statusCode: 415,
      message: kind === 'BOOK_DOCUMENT' ? 'Для чтения в браузере загрузите PDF.' : 'Обложка должна быть JPG, PNG или WebP.',
    })
  }

  const digest = await globalThis.crypto.subtle.digest('SHA-256', Uint8Array.from(file.data))
  const checksumSha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  const apiBase = String(useRuntimeConfig(event).apiBase || '').replace(/\/$/, '')

  let session: CmsUploadSessionDto
  try {
    const response = await $fetch<ApiEnvelope<CmsUploadSessionDto>>(`${apiBase}/api/v1/admin/assets/upload-sessions`, {
      method: 'POST',
      headers: { authorization, accept: 'application/json' },
      body: {
        kind,
        originalFilename: file.filename,
        mimeType: file.type,
        sizeBytes: file.data.length,
        checksumSha256,
      },
      retry: 0,
      timeout: 15_000,
    })
    session = response.data
  }
  catch (error) {
    return apiFailure(error, 'Не удалось подготовить загрузку книги.')
  }

  let uploadResponse: Response
  try {
    uploadResponse = await fetch(session.uploadUrl, {
      method: 'PUT',
      headers: session.requiredHeaders,
      body: file.data,
      signal: AbortSignal.timeout(90_000),
    })
  }
  catch {
    throw createError({ statusCode: 502, message: 'Не удалось передать файл в хранилище.' })
  }
  if (!uploadResponse.ok) {
    throw createError({ statusCode: 502, message: `Хранилище отклонило файл (${uploadResponse.status}).` })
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
        timeout: 60_000,
      },
    )
    return response.data
  }
  catch (error) {
    return apiFailure(error, 'Не удалось проверить и сохранить файл книги.')
  }
})
