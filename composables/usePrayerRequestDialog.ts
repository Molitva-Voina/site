export const usePrayerRequestDialog = () => {
  const openRequest = useState('prayer-request-dialog-open-request', () => 0)
  const requestContext = useState<{ communityId: string | null, lockCommunity: boolean }>(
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

  return {
    openRequest: readonly(openRequest),
    requestContext: readonly(requestContext),
    openPrayerRequest,
  }
}
