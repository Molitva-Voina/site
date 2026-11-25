import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applySemanticLandingEntries,
  applySemanticLandingImage,
  semanticEntriesFromDocument,
} from '../shared/landing/editor-content.mjs'

const importedDocument = () => ({
  schemaVersion: 2,
  settings: { theme: 'default' },
  content: {
    header: { brand: 'Молитва Воина', logoAssetId: null, navigation: [] },
    hero: { title: 'Старый заголовок', subtitle: 'Подзаголовок', backgroundAssetId: null, actions: [] },
    about: { title: 'О проекте', body: 'Исходный текст', imageAssetId: null },
    features: { title: 'Возможности', items: [{ id: 'first-card', icon: '☦', title: 'Первая плитка', body: 'Первый текст' }] },
    community: { title: 'Сообщество', body: 'Община', imageAssetId: null, actions: [], items: [{ id: 'groups', icon: '🌿', title: 'Группы', body: 'Описание групп' }] },
    spiritual: { title: 'Духовная жизнь', body: 'Традиции', items: [] },
    cta: { title: 'Присоединиться', body: 'Вместе', backgroundAssetId: null, actions: [] },
    contacts: { title: 'Контакты', body: '', showContactChannels: true },
    footer: { brand: 'Молитва Воина', copyright: 'Молитва Воина', navigation: [] },
  },
  sections: [],
})

test('semantic inline edit survives save and reload when imported sections are empty', () => {
  const source = importedDocument()
  const entries = semanticEntriesFromDocument(source)
  entries['text:content.hero.title'] = { kind: 'text', value: 'Новый заголовок' }

  const saved = applySemanticLandingEntries(source, entries)
  const reloadedEntries = semanticEntriesFromDocument(JSON.parse(JSON.stringify(saved)))

  assert.equal(saved.content.hero.title, 'Новый заголовок')
  assert.equal(reloadedEntries['text:content.hero.title'].value, 'Новый заголовок')
  assert.deepEqual(saved.sections, [])
  assert.equal(source.content.hero.title, 'Старый заголовок')
})

test('semantic hero image is stored in document.content rather than a missing section', () => {
  const saved = applySemanticLandingImage(
    importedDocument(),
    'image:content.hero.backgroundAssetId',
    '812',
  )

  assert.equal(saved.content.hero.backgroundAssetId, '812')
  assert.equal(
    semanticEntriesFromDocument(saved)['image:content.hero.backgroundAssetId'].assetId,
    '812',
  )
})

test('semantic landing entries update repeatable tile text and icons by stable id', () => {
  const source = importedDocument()
  const entries = semanticEntriesFromDocument(source)
  entries['text:content.features.items.first-card.icon'] = { kind: 'text', value: '🕊️' }
  entries['text:content.features.items.first-card.title'] = { kind: 'text', value: 'Обновлённая плитка' }
  entries['text:content.community.items.groups.body'] = { kind: 'text', value: 'Полный текст без сокращения' }

  const saved = applySemanticLandingEntries(source, entries)

  assert.equal(saved.content.features.items[0].icon, '🕊️')
  assert.equal(saved.content.features.items[0].title, 'Обновлённая плитка')
  assert.equal(saved.content.community.items[0].body, 'Полный текст без сокращения')
  assert.equal(source.content.features.items[0].title, 'Первая плитка')
})
