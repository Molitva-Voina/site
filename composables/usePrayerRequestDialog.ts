export const usePrayerRequestDialog = () => {
  const openRequest = useState('prayer-request-dialog-open-request', () => 0)

  const openPrayerRequest = () => {
    openRequest.value += 1
  }

  return {
    openRequest: readonly(openRequest),
    openPrayerRequest,
  }
}
