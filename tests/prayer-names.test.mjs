import test from 'node:test'
import assert from 'node:assert/strict'
import { queuePrayerNames } from '../shared/prayer-names.ts'

test('a participant can stage a mixed list with a full name, then add a tenth person', () => {
  const nine = queuePrayerNames([], 'Анна  Петрова, Иван;Пётр\r\nДарья, Вера, Ольга, Елена, Роман, Николай')
  assert.equal(nine.names[0], 'Анна Петрова')
  const ten = queuePrayerNames(nine.names, 'Мария')
  assert.equal(ten.error, '')
  assert.equal(ten.names.length, 10)
  assert.equal(ten.names[9], 'Мария')
  assert.equal(nine.names.length, 9)
  assert.equal(queuePrayerNames(nine.names, 'Мария, Борис').names, nine.names)
})

test('there is no partial addition or silent truncation for invalid input', () => {
  const current = ['Анна']
  for (const input of ['Иван, АННА', 'Пётр, Пётр', ';  ,', 'Ю'.repeat(121)]) {
    const result = queuePrayerNames(current, input)
    assert.ok(result.error)
    assert.equal(result.names, current)
  }
})
