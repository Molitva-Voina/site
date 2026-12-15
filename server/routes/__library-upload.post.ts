import busboy from 'busboy'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { withUploadBuffer } from '~/server/utils/upload-buffer'
import { createError, defineEventHandler, getHeader } from 'h3'
import { uploadContentLibraryAsset, type LibraryAssetKind } from '~/server/utils/content-library-assets'

const rules: Record<LibraryAssetKind, { maxBytes: number, mimeTypes: Set<string>, label: string }> = {
  BOOK_DOCUMENT: {
    maxBytes: 100 * 1024 * 1024,
    mimeTypes: new Set(['application/pdf']),
    label: 'PDF-книга',
  },
  BOOK_COVER: {
    maxBytes: 5 * 1024 * 1024,
    mimeTypes: new Set(['image/jpeg', 'image/png', 'image/webp']),
    label: 'обложка',
  },
}

export default defineEventHandler(async (event) => {
  const authorization = getHeader(event, 'authorization')
  if (!authorization?.startsWith('Bearer ')) {
    throw createError({ statusCode: 401, message: 'Сессия администратора недоступна.' })
  }

  const contentLength = Number(getHeader(event, 'content-length') || 0)
  if (contentLength > rules.BOOK_DOCUMENT.maxBytes + 250_000) {
    throw createError({ statusCode: 413, message: 'PDF должен быть не больше 100 МБ.' })
  }

  return withUploadBuffer(event, async (data) => {
    const invalid = () => createError({ statusCode: 400, message: 'Передайте тип и один файл библиотеки.' })
    let parser
    try {
      parser = busboy({ headers: event.node.req.headers, limits: { fields: 1, fieldSize: 64, files: 1, parts: 3 } })
    }
    catch { throw invalid() }
    let kind: LibraryAssetKind | undefined
    let filename = ''
    let mimeType = ''
    let written: Promise<void> | undefined
    let invalidParts = false
    const multipart = parser
    multipart.on('field', (name, value) => {
      if (name === 'kind' && (value === 'BOOK_DOCUMENT' || value === 'BOOK_COVER')) kind = value
    })
    for (const limit of ['filesLimit', 'fieldsLimit', 'partsLimit']) {
      multipart.on(limit, () => { invalidParts = true })
    }
    multipart.on('file', (name, stream, info) => {
      if (name !== 'file' || !info.filename) {
        invalidParts = true
        stream.resume()
        return
      }
      filename = info.filename
      mimeType = info.mimeType
      const pdf = mimeType === 'application/pdf'
      written = data.write(stream, pdf ? rules.BOOK_DOCUMENT.maxBytes : rules.BOOK_COVER.maxBytes, pdf)
      written.catch(error => multipart.destroy(error))
    })
    let total = 0
    const counter = new Transform({
      transform(chunk, _, callback) {
        total += chunk.length
        if (total > rules.BOOK_DOCUMENT.maxBytes + 250_000) {
          callback(createError({ statusCode: 413, message: 'Превышен размер запроса.' }))
        }
        else callback(null, chunk)
      },
    })
    try {
      await pipeline(event.node.req, counter, multipart, { signal: data.signal })
    }
    finally { await written }
    if (!kind || !written || invalidParts) throw invalid()
    if (!rules[kind].mimeTypes.has(mimeType)) throw createError({ statusCode: 415, message: 'Неверный формат файла.' })
    const apiBase = String(useRuntimeConfig(event).apiBase || '').replace(/\/$/, '')
    return uploadContentLibraryAsset({ apiBase, authorization, kind, filename, mimeType, data })
  })
})
