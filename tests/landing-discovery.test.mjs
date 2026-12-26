import test from 'node:test'
import assert from 'node:assert/strict'
import { apostle, verses, epistle, landingSection, projectName } from '../shared/landing/brand.ts'
import { defaultHomeMode, showingPopular, kinds, makeFilter, selectCards } from '../shared/home-discovery.ts'

test('existing published defaults show the new name and scripture without changing the saved revision', () => {
  const stored = Object.freeze({
    title: 'Место общей молитвы, единства и духовной поддержки',
    subtitle: 'Объединяйтесь в вере, поддерживайте друг друга и обращайтесь к Господу в едином духовном делании — находясь в разных уголках мира.',
    backgroundAssetId: 123,
  })
  assert.equal(landingSection('header', { brand: 'МолитваВоина' }).brand, projectName)
  assert.equal(landingSection('footer', { brand: 'Молитва Воина' }).brand, projectName)
  assert.deepEqual(landingSection('hero', stored), { title: epistle, subtitle: apostle, backgroundAssetId: 123 })
  assert.equal(apostle, 'Апостол Павел')
  assert.deepEqual(verses.map(v => v.number), [14,15,16,17])
  assert.equal(epistle, verses.map(v => v.text).join(' '))
  assert.doesNotMatch(epistle, /…|\.{3}/)
  assert.match(epistle, /истиною.*благовествовать мир.*стрелы лукавого.*Слово Божие\.$/)
  assert.match(epistle, /броню праведности.*щит веры.*меч духовный/)
})

test('custom names and editor copy do not get replaced', () => {
  const custom = Object.freeze({ brand: 'Название прихода', title: 'Другой заголовок', subtitle: 'Другая подпись' })
  for (const section of ['header', 'hero', 'footer']) assert.deepEqual(landingSection(section, custom), custom)
})

test('a visit and a cleared situational search show popular items, while topics and searches replace them', () => {
  assert.equal(defaultHomeMode, 'situation')
  assert.equal(showingPopular(defaultHomeMode, '', ''), true)
  assert.equal(showingPopular(defaultHomeMode, '', '  '), true)
  assert.equal(showingPopular(defaultHomeMode, 'О воинах', ''), false)
  assert.equal(showingPopular(defaultHomeMode, '', 'семья'), false)
  assert.equal(showingPopular('guide', '', ''), false)
  assert.equal(showingPopular('popular', 'О воинах', 'семья'), true)
})

test('miracles can be found with a custom tag, with family topics and by title', () => {
  assert.equal(kinds.find(item => item.id === 'miracles')?.link, '/miracles')
  const tags = [{ id: 4, name: 'О детях' }, { id: 15, name: 'Заступничество' }]
  const stories = [
    { id: '36', name: 'Возвращение домой', tagIds: [4, 15] },
    { id: '41', name: 'Надежда', tagIds: [2] },
  ]
  for (const filter of [makeFilter(tags, 'О семье', '', true), makeFilter(tags, 'Заступничество', ''), makeFilter(tags, '', 'домой')]) {
    assert.deepEqual(selectCards(stories, filter), [stories[0]])
  }
  assert.deepEqual(selectCards(stories, makeFilter(tags, '', '')), stories)
})
