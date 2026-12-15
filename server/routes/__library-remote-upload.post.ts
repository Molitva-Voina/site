import { withUploadBuffer } from '~/server/utils/upload-buffer'
import { createError, defineEventHandler, getHeader, readBody } from 'h3'
import { uploadContentLibraryAsset } from '~/server/utils/content-library-assets'
import { downloadPublicPdf } from '~/server/utils/public-pdf-download'

export default defineEventHandler(async (event) => {
  const authorization = getHeader(event, 'authorization')
  if (!authorization?.startsWith('Bearer ')) {
    throw createError({ statusCode: 401, message: 'Сессия администратора недоступна.' })
  }

  const body = await readBody<{ url?: unknown }>(event)
  const url = typeof body?.url === 'string' ? body.url.trim() : ''
  if (!url || url.length > 2_048) {
    throw createError({ statusCode: 400, message: 'Укажите корректную ссылку на PDF.' })
  }

  return withUploadBuffer(event, async (data) => {
    const downloaded = await downloadPublicPdf(url, data)
    const apiBase = String(useRuntimeConfig(event).apiBase || '').replace(/\/$/, '')
    return await uploadContentLibraryAsset({
      apiBase,
      authorization,
      kind: 'BOOK_DOCUMENT',
      filename: downloaded.filename,
      mimeType: 'application/pdf',
      data: downloaded.data,
    })
  })
})
