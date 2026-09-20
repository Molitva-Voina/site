export default defineEventHandler(async (event) => {
  const postId = getRouterParam(event, 'postId')
  if (!postId || !/^\d+$/.test(postId)) throw createError({ statusCode: 404 })

  const config = useRuntimeConfig(event)
  const postResponse = await $fetch<{
    data: { attachments?: Array<{ id: string }> }
  }>(`/v1/posts/${postId}`, { baseURL: config.apiBase })
  const attachment = postResponse.data.attachments?.[0]
  if (!attachment) throw createError({ statusCode: 404 })

  const imageResponse = await $fetch<{ data: { url: string } }>(
    `/v1/posts/${postId}/attachments/${attachment.id}/download-url`,
    { baseURL: config.apiBase },
  )
  setResponseHeader(event, 'cache-control', 'public, max-age=60, stale-while-revalidate=300')
  return sendRedirect(event, imageResponse.data.url, 302)
})
