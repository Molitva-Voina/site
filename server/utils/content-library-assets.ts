import { $fetch } from 'ofetch'
import { createError } from 'h3'
import type { ApiEnvelope, ApiErrorBody, CmsAssetDto, CmsUploadSessionDto } from '~/shared/api/types'

export type LibraryAssetKind = 'BOOK_DOCUMENT' | 'BOOK_COVER'

interface UploadLibraryAssetInput {
  apiBase: string
  authorization: string
  kind: LibraryAssetKind
  filename: string
  mimeType: string
  data: Buffer
}

const wait = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds))

const storageRetryDelay = (response: Response, attempt: number) => {
  const retryAfter = Number(response.headers.get('retry-after') || 0)
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(retryAfter * 1_000, 60_000)
  return [2_000, 5_000, 10_000, 20_000][attempt] ?? 20_000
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

export const uploadContentLibraryAsset = async ({
  apiBase,
  authorization,
  kind,
  filename,
  mimeType,
  data,
}: UploadLibraryAssetInput): Promise<CmsAssetDto> => {
  const checksumSha256 = Array.from(
    new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', Uint8Array.from(data))),
    byte => byte.toString(16).padStart(2, '0'),
  ).join('')

  let session: CmsUploadSessionDto
  try {
    const response = await $fetch<ApiEnvelope<CmsUploadSessionDto>>(`${apiBase}/api/v1/admin/assets/upload-sessions`, {
      method: 'POST',
      headers: { authorization, accept: 'application/json' },
      body: {
        kind,
        originalFilename: filename,
        mimeType,
        sizeBytes: data.length,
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

  let uploadResponse: Response | undefined
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      uploadResponse = await fetch(session.uploadUrl, {
        method: 'PUT',
        headers: session.requiredHeaders,
        body: Uint8Array.from(data),
        signal: AbortSignal.timeout(240_000),
      })
      if (![429, 502, 503, 504].includes(uploadResponse.status) || attempt === 4) break
      await uploadResponse.body?.cancel().catch(() => undefined)
      await wait(storageRetryDelay(uploadResponse, attempt))
    }
    catch {
      if (attempt === 4) {
        throw createError({ statusCode: 502, message: 'Не удалось передать файл в хранилище.' })
      }
      await wait([2_000, 5_000, 10_000, 20_000][attempt]!)
    }
  }
  if (!uploadResponse) {
    throw createError({ statusCode: 502, message: 'Не удалось передать файл в хранилище.' })
  }
  if (!uploadResponse.ok) {
    const overloaded = uploadResponse.status === 429 || uploadResponse.status === 503
    throw createError({
      statusCode: overloaded ? 429 : 502,
      message: overloaded
        ? 'Хранилище временно перегружено. Загрузка будет повторена.'
        : `Хранилище отклонило файл (${uploadResponse.status}).`,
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
        timeout: 180_000,
      },
    )
    return response.data
  }
  catch (error) {
    return apiFailure(error, 'Не удалось проверить и сохранить файл книги.')
  }
}
