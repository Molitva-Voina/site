export const usePrayerRequestDialog = () => {
  const openRequest = useState('prayer-request-dialog-open-request', () => 0)
  const requestContext = useState<{ communityId: string | null, lockCommunity: boolean, prayer?: { id: string, name: string, categorySlug: string } }>(
    'prayer-request-dialog-context',
    () => ({ communityId: null, lockCommunity: false }),
  )

  const openPrayerRequest = (communityId?: string | null) => {
    requestContext.value = {
      communityId: communityId || null,
      lockCommunity: Boolean(communityId),
    }
    openRequest.value += 1
  }

  const requestPrayerText = (prayer: { id: string, name: string }, category?: { slug: string } | null) => {
    if (!category?.slug) return openPrayerRequest()
    requestContext.value = {
      communityId: null, lockCommunity: false,
      prayer: { id: prayer.id, name: prayer.name, categorySlug: category.slug },
    }
    openRequest.value++
  }

  return {
    requestPrayerText,
    openRequest: readonly(openRequest),
    requestContext: readonly(requestContext),
    openPrayerRequest,
  }
}
