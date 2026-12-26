import test from 'node:test'
import assert from 'node:assert/strict'
import { readSlides, quoteError, quoteIcon, apostle, verses, epistle, landingSection, projectName } from '../shared/landing/brand.ts'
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

test('legacy scripture stays four full verses, while a custom heading becomes one slide', () => {
  const slides = readSlides({ title: epistle, subtitle: apostle })
  assert.deepEqual(slides.quotes.map(item => item.text), verses.map(v => v.text))
  assert.deepEqual(slides.quotes.map(item => item.reference), ['Еф. 6:14', 'Еф. 6:15', 'Еф. 6:16', 'Еф. 6:17'])
  const custom = readSlides({ title: 'Другой текст', subtitle: 'Подпись' })
  assert.equal(custom.quotes.length, 1)
  assert.equal(custom.quotes[0].text, 'Другой текст')
  assert.equal(custom.quotes[0].author, 'Подпись')
  assert.equal(custom.quotes[0].href, null)
})

test('custom slides keep their own icons, order and full text across shared mode', () => {
  const quotes = [...readSlides().quotes, { id: 'slide-five', text: 'Текст. '.repeat(900), iconAssetId: '44', href: 'javascript:alert(1)' }]
  const slides = readSlides({ quotes, sharedIcon: true, iconAssetId: '11' })
  assert.equal(slides.quotes[4].text, quotes[4].text)
  assert.equal(slides.quotes[4].href, null)
  assert.equal(quoteIcon(slides, 4), '11')
  slides.sharedIcon = false
  slides.quotes.reverse()
  assert.equal(quoteIcon(slides, 0), '44')
  assert.equal(quoteIcon(slides, 1), '11')
  assert.equal(quoteError(slides.quotes[0]), '')
  assert.ok(quoteError({ ...slides.quotes[0], text: '  ' }))
  assert.ok(quoteError({ ...slides.quotes[0], href: 'http://example.org' }))
  assert.ok(quoteError({ ...slides.quotes[0], text: 'А'.repeat(10001) }))
})
