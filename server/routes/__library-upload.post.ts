import { createError, defineEventHandler, getHeader, readMultipartFormData } from 'h3'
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

  const parts = await readMultipartFormData(event)
  const kindPart = parts?.find(part => part.name === 'kind')
  const kind = kindPart?.data.toString('utf8') as LibraryAssetKind | undefined
  const rule = kind ? rules[kind] : undefined
  const file = parts?.find(part => part.name === 'file' && part.filename)
  if (!kind || !rule) throw createError({ statusCode: 400, message: 'Неизвестный тип файла библиотеки.' })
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

  const apiBase = String(useRuntimeConfig(event).apiBase || '').replace(/\/$/, '')
  return await uploadContentLibraryAsset({
    apiBase,
    authorization,
    kind,
    filename: file.filename,
    mimeType: file.type,
    data: file.data,
  })
})
