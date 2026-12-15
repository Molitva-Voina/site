import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { setTimeout as wait } from 'node:timers/promises'
import type { UploadBuffer } from './upload-buffer'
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
  data: UploadBuffer
}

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

// Only reuse the block once the socket has flushed it, also on a retry.
function putObject(session: CmsUploadSessionDto, data: UploadBuffer) {
  const url = new URL(session.uploadUrl)
  const request = url.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise<Response>((resolve, reject) => {
    let replied = false
    const req = request(url, {
      method: 'PUT',
      headers: { ...session.requiredHeaders, 'content-length': String(data.size) },
      signal: AbortSignal.any([data.signal, AbortSignal.timeout(240_000)]),
    }, (response) => {
      replied = true
      response.resume()
      const headers = new Headers()
      if (response.headers['retry-after']) headers.set('retry-after', response.headers['retry-after'])
      resolve(new Response(null, { status: response.statusCode || 502, headers }))
    })
    req.on('error', reject)
    const send = async () => {
      for await (const chunk of data.body()) {
        if (req.destroyed || replied) break
        await new Promise<void>((done, fail) => {
          req.write(chunk, error => error ? fail(error) : done())
        })
      }
      req.end()
    }
    send().catch((error) => { req.destroy(); reject(error) })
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
  let session: CmsUploadSessionDto
  try {
    const response = await $fetch<ApiEnvelope<CmsUploadSessionDto>>(`${apiBase}/api/v1/admin/assets/upload-sessions`, {
      method: 'POST',
      headers: { authorization, accept: 'application/json' },
      body: {
        kind,
        originalFilename: filename,
        mimeType,
        sizeBytes: data.size,
        checksumSha256: data.checksum,
      },
      retry: 0,
      timeout: 15_000, signal: data.signal,
    })
    session = response.data
  }
  catch (error) {
    return apiFailure(error, 'Не удалось подготовить загрузку книги.')
  }

  let uploadResponse: Response | undefined
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      uploadResponse = await putObject(session, data)
      if (![429, 502, 503, 504].includes(uploadResponse.status) || attempt === 4) break
      await uploadResponse.body?.cancel().catch(() => undefined)
      await wait(storageRetryDelay(uploadResponse, attempt), undefined, { signal: data.signal })
    }
    catch {
      data.signal.throwIfAborted()
      if (attempt === 4) {
        throw createError({ statusCode: 502, message: 'Не удалось передать файл в хранилище.' })
      }
      await wait([2_000, 5_000, 10_000, 20_000][attempt]!, undefined, { signal: data.signal })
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
        timeout: 180_000, signal: data.signal,
      },
    )
    return response.data
  }
  catch (error) {
    return apiFailure(error, 'Не удалось проверить и сохранить файл книги.')
  }
}
