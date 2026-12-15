import { uploadLibraryAsset } from '~/shared/api/library'

type AssetIds = { documentAssetId: string, coverAssetId: string | null }

export const useLibraryUpload = () => {
  const documentFile = shallowRef<File | null>(null)
  const coverFile = shallowRef<File | null>(null)
  const uploadStage = ref('')
  const saving = ref(false)
  const submitting = ref(false)
  const fileVersion = ref(0)
  const uploaded = new Map<File, string>()
  let active: AbortController | null = null

  const resetFiles = () => {
    active?.abort()
    active = null
    saving.value = false
    submitting.value = false
    uploadStage.value = ''
    documentFile.value = null
    coverFile.value = null
    uploaded.clear()
    fileVersion.value++
  }
  onBeforeUnmount(resetFiles)

  const saveWithFiles = async (
    token: string,
    original: AssetIds,
    commit: (ids: AssetIds) => Promise<void>,
  ) => {
    if (active) return false
    const request = new AbortController()
    active = request
    const { signal } = request
    const document = documentFile.value
    const cover = coverFile.value
    saving.value = true
    const upload = async (file: File, kind: 'BOOK_DOCUMENT' | 'BOOK_COVER') => {
      const known = uploaded.get(file)
      if (known) return known
      const asset = await uploadLibraryAsset(token, file, kind, signal)
      signal.throwIfAborted()
      uploaded.set(file, asset.id)
      return asset.id
    }
    try {
      const ids = { ...original }
      if (document) {
        uploadStage.value = 'Загружаем и проверяем PDF…'
        ids.documentAssetId = await upload(document, 'BOOK_DOCUMENT')
      }
      signal.throwIfAborted()
      if (cover) {
        uploadStage.value = 'Загружаем обложку…'
        ids.coverAssetId = await upload(cover, 'BOOK_COVER')
      }
      signal.throwIfAborted()
      if (documentFile.value !== document || coverFile.value !== cover) return false
      submitting.value = true
      uploadStage.value = 'Сохраняем карточку книги…'
      await commit(ids)
      return !signal.aborted
    }
    catch (error) {
      if (!signal.aborted) throw error
      return false
    }
    finally {
      if (active === request) {
        active = null
        submitting.value = false
        saving.value = false
        uploadStage.value = ''
      }
    }
  }

  return { documentFile, coverFile, uploadStage, saving, submitting, resetFiles, saveWithFiles, fileVersion }
}
