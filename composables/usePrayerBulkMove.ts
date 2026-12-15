import { listAdminPrayers, updateAdminPrayer, type AdminPrayerCategoryDto, type AdminPrayerTextDto } from '~/shared/api/content-admin'

interface BulkMoveContext {
  allTreeRows: Readonly<Ref<Array<{ category: AdminPrayerCategoryDto, depth: number }>>>
  selectedCategoryId: Ref<string>
  selectedPrayerIds: Ref<string[]>
  selectedPrayers: Readonly<Ref<AdminPrayerTextDto[]>>
  bulkActionsMenu: Ref<HTMLDetailsElement | null>
  bulkPending: Ref<boolean>
  actionPendingId: Ref<string>
  plainTextToRichHtml: (text: string) => string
  loadCategories: (id: string) => Promise<void>
  showMessage: (message: string, error?: boolean) => void
}

export const usePrayerBulkMove = (context: BulkMoveContext) => {
  const { accessToken } = useAuth()
  const { allTreeRows, selectedCategoryId, selectedPrayerIds, selectedPrayers, bulkActionsMenu, bulkPending,
    actionPendingId, plainTextToRichHtml, loadCategories, showMessage } = context
  const bulkMoveDialog = ref<HTMLDialogElement | null>(null)
  const bulkMoveDestinationId = ref('')
  const bulkMoveError = ref('')

  let active: AbortController | null = null
  onBeforeUnmount(() => active?.abort())

  const bulkMoveDestinations = computed(() => allTreeRows.value
    .filter(row => row.category.id !== selectedCategoryId.value))

  const openBulkMove = () => {
    if (bulkPending.value || !selectedPrayers.value.length || !bulkMoveDestinations.value.length) return
    bulkMoveDestinationId.value = ''
    bulkMoveError.value = ''
    bulkActionsMenu.value?.removeAttribute('open')
    bulkMoveDialog.value?.showModal()
  }

  const moveSelectedPrayers = async () => {
    if (!accessToken.value || bulkPending.value || !bulkMoveDestinationId.value || !selectedPrayers.value.length) return
    const sourceCategoryId = selectedCategoryId.value
    const selected = [...selectedPrayers.value]
    const destinationId = bulkMoveDestinationId.value
    const token = accessToken.value
    active = new AbortController()
    const { signal } = active
    let moved = 0
    bulkPending.value = true
    bulkMoveError.value = ''
    actionPendingId.value = 'bulk-move'
    try {
      const destinationPrayers = (await listAdminPrayers(token, destinationId, signal)).items
      if (signal.aborted) return
      const destinationNames = new Set(destinationPrayers.map(prayer => prayer.name.trim().toLocaleLowerCase('ru')))
      const duplicateNames = selected
        .map(prayer => prayer.name.trim())
        .filter(name => destinationNames.has(name.toLocaleLowerCase('ru')))
      if (duplicateNames.length) {
        const sample = duplicateNames.slice(0, 3).map(name => `«${name}»`).join(', ')
        const rest = duplicateNames.length > 3 ? ` и ещё ${duplicateNames.length - 3}` : ''
        throw new Error(`В выбранной группе уже есть: ${sample}${rest}. Переименуйте совпадающие записи и повторите.`)
      }

      let sortOrder = Math.max(-10, ...destinationPrayers.map(prayer => prayer.sortOrder)) + 10
      for (const prayer of selected) {
        await updateAdminPrayer(token, prayer.id, {
          categoryId: destinationId,
          name: prayer.name,
          body: prayer.body,
          bodyHtml: prayer.bodyHtml || plainTextToRichHtml(prayer.body),
          sortOrder,
          expectedUpdatedAt: prayer.updatedAt,
        }, signal)
        if (signal.aborted) return
        sortOrder += 10
        moved += 1
      }

      bulkMoveDialog.value?.close()
      selectedPrayerIds.value = []
      showMessage(`Перемещено молитв и акафистов: ${moved}.`)
      await loadCategories(sourceCategoryId)
    }
    catch (error) {
      if (signal.aborted) return
      const message = error instanceof Error ? error.message : 'Не удалось переместить выбранные записи'
      if (moved) {
        bulkMoveDialog.value?.close()
        showMessage(`Перемещено ${moved} из ${selected.length}. ${message}`, true)
        await loadCategories(sourceCategoryId)
      }
      else bulkMoveError.value = message
    }
    finally {
      active = null
      bulkPending.value = false
      actionPendingId.value = ''
    }
  }

  return { bulkMoveDialog, bulkMoveDestinationId, bulkMoveError, bulkMoveDestinations, openBulkMove, moveSelectedPrayers }
}
