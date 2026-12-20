import test from 'node:test'
import assert from 'node:assert/strict'
import { memberRights, permissionChanges } from '../shared/community-permissions.ts'

test('all five community rights are independent and only edited fields are sent', () => {
  const original = Object.fromEntries(memberRights.map(({ key }) => [key, false]))
  assert.equal(Object.keys(original).length, 5)
  assert.deepEqual(permissionChanges(original, original), {})
  const draft = { ...original, canManageSettings: true, canFulfillPrayerRequests: true, role: 'OWNER' }
  assert.deepEqual(permissionChanges(original, draft), { canManageSettings: true, canFulfillPrayerRequests: true })
  assert.deepEqual(permissionChanges(draft, { canFulfillPrayerRequests: false }), { canFulfillPrayerRequests: false })
  assert.equal(original.canFulfillPrayerRequests, false)
})
