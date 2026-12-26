import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyMembership, copyName, libraryGroups, membership, selectSong, songList, moveItem, moveCollection } from './library.js'

const songs = [
  { id: 'a', name: 'Track 10', date: '2026-12-04' },
  { id: 'b', name: 'Blue Hour', date: '2026-12-03' },
  { id: 'c', name: 'Track 2', date: '2026-12-02' },
]
const [all, favorites, set] = libraryGroups(songs, [
  { id: 'favorites', name: 'Favorites', songIds: ['b', 'missing'] },
  { id: 'set', name: 'Friday', songIds: ['c', 'a', 'b'] },
])
const recent = ['gone', 'b', 'c']
const view = { search: '', sort: 'date' }

test('duplicating a collection suggests a unique name within the library limit', () => {
  const groups = [{ name: 'Friday (Copy)' }, { name: 'Friday (copy 2)' }]
  assert.equal(copyName('Friday', groups), 'Friday (copy 3)')
  const name = 'x'.repeat(60)
  assert.equal(copyName(name, []), 'x'.repeat(53) + ' (copy)')
})

test('collection rows reference the library and ignore unavailable songs', () => {
  assert.deepEqual(favorites.songs, [songs[1]])
  assert.equal(favorites.songs[0], set.songs[2])
  assert.equal(favorites.songs[0], all.songs[1])
})

test('pending toggles in several collections can be replayed over each saved change', () => {
  const before = [favorites, set, { id: 'practice', songIds: ['a'] }]
  const remove = { groupId: 'set', ids: ['b'], checked: false }
  const add = { groupId: 'practice', ids: ['b'], checked: true }
  const saved = applyMembership(before, remove)
  const pending = [remove, add, { ...remove, checked: true }]
  assert.deepEqual(pending.reduce(applyMembership, saved), pending.reduce(applyMembership, before))
  assert.deepEqual(saved[1].songIds, ['c', 'a'])
  assert.deepEqual(applyMembership(saved, add)[2].songIds, ['a', 'b'])
  assert.deepEqual([add, add].reduce(applyMembership, before)[2].songIds, ['a', 'b'])
  assert.deepEqual(before[2].songIds, ['a'])
  assert.equal(saved[0], favorites)
})

test('a partial selection adds the missing songs in selection order and can be unchecked together', () => {
  const group = { id: 'practice', songIds: ['b', 'other'] }
  const ids = ['c', 'b', 'a']
  const add = { groupId: group.id, ids, checked: true }
  assert.equal(membership(group, ids), 'mixed')
  assert.equal(membership(group, ['b']), true)
  assert.equal(membership(group, []), false)
  const [full] = applyMembership([group], add)
  assert.deepEqual(full.songIds, ['b', 'other', 'c', 'a'])
  assert.equal(membership(full, ids), true)
  assert.equal(applyMembership([full], add)[0], full)
  const [empty] = applyMembership([full], { ...add, checked: false })
  assert.deepEqual(empty.songIds, ['other'])
  assert.equal(membership(empty, ids), false)
  assert.deepEqual(group.songIds, ['b', 'other'])
})

test('last opened is shown once and stays available during search and selection', () => {
  const { last, rows } = songList(all, view, recent, false)
  assert.equal(last, songs[1])
  assert.deepEqual(rows, [songs[0], songs[2]])
  assert.deepEqual(songList(all, view, recent, true).rows, songs)
  assert.deepEqual(songList(all, { ...view, search: '  bLuE  ' }, recent, false).rows, [songs[1]])
  assert.deepEqual(songList(favorites, view, recent, false).rows, [songs[1]])
})

test('Ctrl and Command toggle individual songs and leave shortcut selection when empty', () => {
  const first = selectSong(songs, 'c', null, { ctrlKey: true })
  const both = selectSong(songs, 'a', first, { metaKey: true })
  assert.deepEqual(both.ids, ['c', 'a'])
  assert.equal(both.anchor, 'a')
  const one = selectSong(songs, 'a', both, { ctrlKey: true })
  assert.deepEqual(one, first)
  assert.equal(selectSong(songs, 'c', one, { ctrlKey: true }), null)
  const manual = selectSong(songs, 'c', { ...one, viaButton: true }, {})
  assert.deepEqual(manual.ids, [])
  assert.equal(manual.viaButton, true)
})

test('Shift selects an inclusive range in either direction and keeps its original anchor', () => {
  const visible = set.songs // c, a, b
  const first = selectSong(visible, 'a', null, { ctrlKey: true })
  const forward = selectSong(visible, 'b', first, { shiftKey: true })
  assert.deepEqual(forward.ids, ['a', 'b'])
  const backward = selectSong(visible, 'c', forward, { shiftKey: true })
  assert.deepEqual(backward.ids, ['c', 'a'])
  assert.deepEqual(selectSong(visible, 'a', backward, { shiftKey: true }).ids, ['a'])
  assert.deepEqual(selectSong(visible, 'b', backward, { ctrlKey: true, shiftKey: true }).ids, ['c', 'a', 'b'])
})

test('Shift starts at the first displayed song when the anchor is missing or filtered out', () => {
  const { last, rows } = songList(all, view, recent, false)
  const initial = selectSong([last, ...rows], 'a', null, { shiftKey: true })
  assert.deepEqual(initial.ids, ['b', 'a'])
  const filtered = songList(all, { search: 'track', sort: 'title' }, recent, false).rows
  const next = selectSong(filtered, 'a', initial, { shiftKey: true })
  assert.deepEqual(next.ids, ['c', 'a'])
  assert.equal(next.anchor, 'c')
})

test('sorting never overwrites the custom order', () => {
  const list = sort => songList(set, { ...view, sort }, recent, false).rows.map(s => s.id)
  assert.deepEqual(list('title'), ['b', 'c', 'a'])
  assert.deepEqual(list('recent'), ['b', 'c', 'a'])
  assert.deepEqual(list('date'), ['a', 'b', 'c'])
  assert.deepEqual(list('order'), ['c', 'a', 'b'])
})

test('moving a song to an earlier or later row leaves the original list intact', () => {
  const ids = set.songIds
  assert.deepEqual(moveItem(ids, 'b', 'c'), ['b', 'c', 'a'])
  assert.deepEqual(moveItem(ids, 'c', 'b'), ['a', 'b', 'c'])
  assert.equal(moveItem(ids, 'b', 'b'), ids)
  assert.equal(moveItem(ids, 'b', 'missing'), ids)
  assert.deepEqual(ids, ['c', 'a', 'b'])
})

test('moving collections preserves pinned groups and every song list', () => {
  const practice = { id: 'practice', songIds: ['b', 'a'] }
  const empty = { id: 'empty', songIds: [] }
  const groups = [favorites, set, practice, empty]
  const reordered = moveCollection(groups, 'empty', 'set')
  assert.deepEqual(reordered, [favorites, empty, set, practice])
  assert.equal(reordered[2], set)
  assert.deepEqual(moveCollection(reordered, 'empty', 'practice'), groups)
  for (const id of ['all', 'favorites', 'missing', 'set']) {
    assert.equal(moveCollection(groups, 'set', id), groups)
    assert.equal(moveCollection(groups, id, 'set'), groups)
  }
})
