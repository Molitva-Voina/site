import assert from 'node:assert/strict'
import test from 'node:test'
import { computed, ref } from 'vue'
import { useProductAccess } from '../composables/useProductAccess.ts'

test('religious account features and assigned staff permissions are additive', (t) => {
  const user = ref(null)
  globalThis.computed = computed
  globalThis.useAuth = () => ({ user, authenticated: computed(() => Boolean(user.value)) })
  t.after(() => {
    delete globalThis.computed
    delete globalThis.useAuth
  })
  const access = useProductAccess()
  assert.equal(access.canCreateBroadcasts.value, false)
  assert.equal(access.hasModerationPermissions.value, false)

  for (const accountKind of ['CLERGY', 'CHURCH']) {
    user.value = { accountKind, status: 'ACTIVE', accountReview: { status: 'APPROVED' }, roles: ['user'], permissions: [] }
    assert.equal(access.canCreateBroadcasts.value, true)
    assert.equal(access.canReviewPrayerSessions.value, true)
    assert.equal(access.hasModerationPermissions.value, false)

    user.value.roles.push('moderator')
    user.value.permissions.push('community.content.moderate', 'content.cms.manage')
    assert.equal(access.canCreateBroadcasts.value, true)
    assert.equal(access.canManageLanding.value, false)
    user.value.permissions.push('content.landing.manage')
    assert.equal(access.canManageLanding.value, true)
    assert.equal(access.canManagePrayerCatalog.value, false)
    assert.equal(access.hasModerationPermissions.value, true)

    user.value.roles.push('admin')
    user.value.permissions = ['*']
    assert.equal(access.canManageLanding.value, false)
    assert.equal(access.isAdministrator.value, true)
    assert.equal(access.isLaypersonAdministrator.value, false)
    assert.equal(access.canCreateBroadcasts.value, true)
    assert.equal(access.canManagePrayerCatalog.value, true)
    assert.equal(access.canUseSupportWorkspace.value, true)

    user.value.status = 'BLOCKED'
    assert.equal(access.canCreateBroadcasts.value, false)
  }

  user.value = { accountKind: 'LAYPERSON', status: 'ACTIVE', roles: ['admin'], permissions: ['*'] }
  assert.equal(access.isLaypersonAdministrator.value, true)
  assert.equal(access.canCreateBroadcasts.value, false)
  assert.equal(access.hasModerationPermissions.value, true)
})
