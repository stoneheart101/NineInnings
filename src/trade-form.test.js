import assert from 'node:assert/strict'
import test from 'node:test'
import { markedTradeKids, tradeClubs, tradeKids } from './trade-form.js'

test('a trade lists the other coaches before their kids', () => {
  const clubs = tradeClubs([
    { id: 'mine', coach_id: 'me', name: 'West' },
    { id: 'east', coach_id: 'pat', name: 'East' },
    { id: 'north', coach_id: 'sam', name: 'North' },
    { id: 'ghost', name: 'Nobody' },
  ], { pat: 'Pat Cole', sam: 'Sam' }, 'mine')
  assert.deepEqual(clubs.map((club) => club.label), ['PAT COLE — EAST', 'SAM — NORTH'])
  assert.deepEqual(tradeKids([
    { id: 'b', teamId: 'east', name: 'Omar Mendez' },
    { id: 'a', teamId: 'east', name: 'Ada Cole' },
    { id: 'c', teamId: 'north', name: 'Bea' },
  ], 'east', []), [
    { id: 'a', label: 'ADA COLE' },
    { id: 'b', label: 'OMAR MENDEZ' },
  ])
  assert.deepEqual(tradeKids([{ id: 'a', teamId: 'east', name: 'Ada' }], '', []), [])
})

test('a trade offers only kids marked for trade', () => {
  const players = [
    { id: 'a', name: 'Ada Cole', club: 'East', stats: { contact: 40 } },
    { id: 'b', name: 'Omar Mendez', club: 'North', stats: { contact: 55 } },
    { id: 'c', name: 'Bea', club: 'East' },
  ]
  assert.deepEqual(markedTradeKids(players, ['c', 'a'], []), [
    { id: 'a', label: 'ADA COLE — EAST', name: 'Ada Cole', stats: { contact: 40 } },
    { id: 'c', label: 'BEA — EAST', name: 'Bea', stats: null },
  ])
  assert.deepEqual(markedTradeKids(players, [], []), [])
})

test('a marked kid already in a trade stays off the offer', () => {
  const trades = [{ status: 'open', from_player_id: 'a', to_player_id: 'z' }]
  assert.deepEqual(markedTradeKids([
    { id: 'a', name: 'Ada', club: 'East' },
    { id: 'b', name: 'Bea', nickname: 'Bee', club: 'North' },
  ], ['a', 'b'], trades), [
    { id: 'b', label: 'BEA "BEE" — NORTH', name: 'Bea "Bee"', stats: null },
  ])
})

test('a kid already in a trade stays off the list', () => {
  const trades = [{ status: 'open', from_player_id: 'a', to_player_id: 'z' }]
  assert.deepEqual(tradeKids([
    { id: 'a', teamId: 'east', name: 'Ada' },
    { id: 'b', teamId: 'east', name: 'Bea' },
  ], 'east', trades), [{ id: 'b', label: 'BEA' }])
})
