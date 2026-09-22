import { createError, defineEventHandler, getQuery, getRouterParam } from 'h3'

interface LibraryBookResponse {
  data: {
    document?: {
      sizeBytes?: number | string
    } | null
  }
}

export default defineEventHandler(async (event) => {
  const bookId = String(getRouterParam(event, 'bookId') || '')
  if (!bookId) throw createError({ statusCode: 400, message: 'Не указана книга.' })

  const config = useRuntimeConfig(event)
  const apiBase = String(config.apiBase).replace(/\/$/, '')
  let book: LibraryBookResponse

  try {
    book = await $fetch<LibraryBookResponse>(`${apiBase}/api/v1/library/books/${encodeURIComponent(bookId)}`, { timeout: 15_000 })
  }
  catch {
    throw createError({ statusCode: 502, message: 'Не удалось проверить PDF книги.' })
  }

  const size = Number(book.data.document?.sizeBytes || 0)
  if (!size) throw createError({ statusCode: 404, message: 'PDF книги пока недоступен.' })

  const disposition = getQuery(event).disposition === 'attachment' ? 'attachment' : 'inline'
  return new Response(null, {
    status: 200,
    headers: {
      'accept-ranges': 'bytes',
      'cache-control': 'private, no-store',
      'content-disposition': `${disposition}; filename="document.pdf"`,
      'content-length': String(size),
      'content-type': 'application/pdf',
    },
  })
})
