import { apiRequest, authHeaders } from '~/shared/api/client'

interface CatalogTag { id: number, name: string }

export const useCatalogTags = () => {
  const tags = useState<CatalogTag[]>('catalog-tags', () => [])
  const pending = useState('catalog-tags-pending', () => false)
  const failed = useState('catalog-tags-failed', () => false)
  const loadedAt = useState('catalog-tags-loaded', () => 0)

  async function reload() {
    if (pending.value) return
    pending.value = true
    failed.value = false
    try {
      const result = await apiRequest<CatalogTag[]>('/api/v1/library/tags')
      tags.value = result.data
      loadedAt.value = Date.now()
    }
    catch {
      failed.value = true
    }
    finally {
      pending.value = false
    }
  }

  async function create(token: string, name: string) {
    const { data } = await apiRequest<CatalogTag>('/api/v1/admin/library/tags', {
      method: 'POST', headers: authHeaders(token), body: { name },
    })
    tags.value = [...tags.value.filter(tag => tag.id !== data.id), data]
    return data
  }

  onMounted(() => {
    if (Date.now() - loadedAt.value > 60_000) void reload()
  })

  const sorted = computed(() => [...tags.value].sort((a, b) => a.name.localeCompare(b.name, 'ru')))
  return { tags: sorted, pending, failed, reload, create }
}
