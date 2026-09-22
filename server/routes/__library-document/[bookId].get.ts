import { createError, defineEventHandler, getHeader, getQuery, getRouterParam, proxyRequest } from 'h3'

interface LibraryDocumentResponse {
  data: {
    url: string
  }
}

export default defineEventHandler(async (event) => {
  const bookId = String(getRouterParam(event, 'bookId') || '')
  if (!bookId) throw createError({ statusCode: 400, message: 'Не указана книга.' })

  const disposition = getQuery(event).disposition === 'attachment' ? 'attachment' : 'inline'
  const config = useRuntimeConfig(event)
  const apiBase = String(config.apiBase).replace(/\/$/, '')

  let document: LibraryDocumentResponse
  try {
    document = await $fetch<LibraryDocumentResponse>(
      `${apiBase}/api/v1/library/books/${encodeURIComponent(bookId)}/document`,
      { query: { disposition }, timeout: 15_000 },
    )
  }
  catch {
    throw createError({ statusCode: 502, message: 'Не удалось подготовить PDF книги.' })
  }

  const range = getHeader(event, 'range')
  const ifRange = getHeader(event, 'if-range')
  return proxyRequest(event, document.data.url, {
    headers: {
      accept: 'application/pdf',
      ...(range ? { range } : {}),
      ...(ifRange ? { 'if-range': ifRange } : {}),
    },
    fetchOptions: { redirect: 'manual' },
  })
})
