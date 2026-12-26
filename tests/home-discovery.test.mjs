import test from 'node:test'
import assert from 'node:assert/strict'
import { validTags } from '../composables/useTagEditor.ts'
import { linkedHomeMode, findBroadcasts, makeFilter, rankGroups, selectCards, when } from '../shared/home-discovery.ts'

test('links can open the three public layouts while unsupported and absent values preserve the landing page', () => {
  for (const mode of ['popular', 'guide', 'situation']) assert.equal(linkedHomeMode(mode), mode)
  for (const value of [undefined, '', null, 'home', 'profile', ['popular', 'guide']]) {
    assert.equal(linkedHomeMode(value), undefined)
  }
})

const tags = [{id:15, name:'О здравии'}, {id:24, name:'О детях'}, {id:34, name:'Новая тема'}]
const cards = [
  { id: '1', name: 'Канон за болящего' },
  { id: '2', name: 'Особая молитва', tagIds: [15] },
  { id: '3', name: 'Молитва о семье' },
  { id: '4', name: 'Для родителей', tagIds: [24] },
  { id: '5', name: 'Текст', tagIds: [34] },
]
const now = new Date(2026, 11, 20, 10, 0).getTime()
const session = (id, status, prayerTextId, offset, onlineCount = 0) => ({
  id, status, prayerTextId, name: 'Эфир', visibility: 'public', onlineCount,
  approval: {status:'approved'}, plannedAt: new Date(now + offset * 60000).toISOString(),
})
const list = [
  session('a', 'live', '1', -5, 5), session('b', 'live', '2', -3, 10),
  session('c', 'scheduled', '1', 90), session('d', 'scheduled', '1', 30),
  session('e', 'scheduled', '1', -30), session('f', 'live', '5', 0, 60),
  {...session('g','live','1',0,90),visibility:'invite_only'},
  {...session('h','scheduled','1',10),approval:{status:'pending'}},
]
const health = makeFilter(tags,'О здравии','')
test('tags, user phrases and an added custom tag share the same search', () => {
  for (const filter of [health, makeFilter(tags,'','Мама заболела')]) {
    assert.deepEqual(selectCards(cards,filter).map(c=>c.id),['2','1'])
  }
  assert.deepEqual(selectCards(cards,makeFilter(tags,'Новая тема','')), [cards[4]])
  assert.ok(selectCards(cards,makeFilter(tags,'О семье','',true)).some(c=>c.id==='4'))
})
test('popular live sessions precede the nearest approved future match, with no private sessions', () => {
  const {live,next}=findBroadcasts(list,now,health,selectCards(cards,health))
  assert.deepEqual(live.map(s=>s.id),['b','a'])
  assert.deepEqual(next.map(s=>s.id),['d','c'])
  assert.match(when(next[0].plannedAt,now), /^Сегодня в 10:30/)
})
test('exact prayer selection never substitutes another text in the same topic', () => {
  for(const [filter,id] of [[health,'1'], [makeFilter(tags,'','канон За Болящего'),'']]){
    const {live,next}=findBroadcasts(list,now,filter,selectCards(cards,filter),id)
    assert.deepEqual(live.map(s=>s.id),['a'])
    assert.equal(next[0].id,'d')
  }
  assert.deepEqual(findBroadcasts(list,now,health,cards,'99'),{live:[],next:[]})
})
test('new communities are prioritised, then sorted by new members and posts', () => {
  const data = [{id:'a',newMembers:30,membership:{status:'ACTIVE'}},{id:'b',newMembers:2},{id:'c',newMembers:1,recentPosts:4}]
  assert.deepEqual(rankGroups(data).map(c=>c.id),['c','b','a'])
  assert.equal(data[0].id,'a')
})

test('broadcast tags match independently, exact prayer and visibility filters take priority', () => {
  const tagged = list.map(item => ({ ...item, tagIds: [34] }))
  const filter = makeFilter(tags, 'Новая тема', '')
  const { live, next } = findBroadcasts(tagged, now, filter, [])
  assert.deepEqual(live.map(s => s.id), ['f', 'b', 'a'])
  assert.deepEqual(next.map(s => s.id), ['d', 'c'])
  assert.deepEqual(findBroadcasts(tagged, now, filter, [], '99'), { live: [], next: [] })
})

test('tag forms require one to five different positive catalog IDs', () => {
  for (const ids of [undefined, '1', {}, [], [0], [-1], [1, 1], [1.5], ['2'], [2147483648], [1, 2, 3, 4, 5, 6]]) {
    assert.equal(validTags(ids), false)
  }
  assert.equal(validTags([42]), true)
  assert.equal(validTags([42, 3, 2, 17, 8]), true)
})
