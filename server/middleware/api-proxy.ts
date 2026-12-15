import type { H3Event } from 'h3'

const contentPrefixes = [
  '/api/v1/prayer-categories',
  '/api/v1/occupations',
  '/api/v1/admin/occupations',
  '/api/v1/admin/prayer-import-runs',
  '/api/v1/prayers',
  '/api/v1/legal-documents',
  '/api/v1/library',
  '/api/v1/pages',
  '/api/v1/admin/page-types',
  '/api/v1/admin/seo-domains',
  '/api/v1/admin/pages',
  '/api/v1/admin/page-revisions',
  '/api/v1/admin/prayer-categories',
  '/api/v1/admin/prayers',
  '/api/v1/admin/library',
]

const identityAdminPrefixes = [
  '/api/v1/admin/users',
  '/api/v1/admin/account-reviews',
  '/api/v1/admin/roles',
  '/api/v1/admin/permissions',
]

const startsWithAny = (path: string, prefixes: string[]) => prefixes.some(prefix => path === prefix || path.startsWith(prefix + '/'))

const isDevelopmentHost = (hostname: string) => hostname === 'localhost'
  || hostname === '127.0.0.1'
  || hostname === '::1'
  || /^10(?:\.\d{1,3}){3}$/.test(hostname)
  || /^192\.168(?:\.\d{1,3}){2}$/.test(hostname)
  || /^172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}$/.test(hostname)

const adaptDevelopmentCookies = (event: H3Event) => {
  if (!import.meta.dev) return
  const hostname = getRequestURL(event).hostname
  if (!isDevelopmentHost(hostname)) return

  const header = event.node.res.getHeader('set-cookie')
  if (!header) return
  const cookies = Array.isArray(header) ? header : [String(header)]
  event.node.res.setHeader('set-cookie', cookies.map(cookie => cookie
    .replace(/;\s*Secure/gi, '')
    .replace(/;\s*SameSite=None/gi, '; SameSite=Lax')
    .replace(/;\s*Domain=[^;]+/gi, '')))
}

export default defineEventHandler(async (event) => {
  const url = getRequestURL(event)
  const path = url.pathname
  if (!path.startsWith('/api/') && !path.startsWith('/v1/')) return

  const config = useRuntimeConfig(event)
  const shouldProxy = path === '/api/v1/dioceses'
    || path === '/api/v1/contact-channels'
    || path === '/v1/group-invitations/accept'
    || path.startsWith('/api/v1/auth')
    || path.startsWith('/api/v1/me')
    || path.startsWith('/api/v1/users')
    || path.startsWith('/v1/groups')
    || path.startsWith('/v1/feed')
    || path.startsWith('/v1/posts')
    || path.startsWith('/v1/comments')
    || path.startsWith('/v1/conversations')
    || path.startsWith('/v1/messages')
    || path.startsWith('/v1/prayer-request-topics')
    || path.startsWith('/v1/admin/prayer-request-topics')
    || path.startsWith('/v1/admin/prayer-requests')
    || path.startsWith('/v1/miracles')
    || path.startsWith('/v1/admin/miracles')
    || path.startsWith('/v1/admin/posts')
    || path.startsWith('/v1/prayer-requests')
    || path.startsWith('/v1/support')
    || path.startsWith('/v1/admin/support')
    || path.startsWith('/api/v1/sessions')
    || path.startsWith('/api/v1/moderation')
    || /^\/api\/v1\/assets\/[^/]+\/url$/.test(path)
    || startsWithAny(path, contentPrefixes)
    || startsWithAny(path, identityAdminPrefixes)
    || path.startsWith('/api/v1/assets')

  if (!shouldProxy) return

  const preserveOAuthRedirect = /^\/api\/v1\/auth\/oauth\/(?:vk|yandex)\/(?:start|callback)$/.test(path)

  return proxyRequest(event, `${String(config.apiBase).replace(/\/$/, '')}${path}${url.search}`, {
    headers: {
      origin: String(config.proxyOrigin),
    },
    ...(preserveOAuthRedirect ? { fetchOptions: { redirect: 'manual' as const } } : {}),
    onResponse: adaptDevelopmentCookies,
  })
})
