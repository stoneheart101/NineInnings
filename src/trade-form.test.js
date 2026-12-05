import assert from 'node:assert/strict'
import test from 'node:test'
import { tradeClubs, tradeKids } from './trade-form.js'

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

test('a kid already in a trade stays off the list', () => {
  const trades = [{ status: 'open', from_player_id: 'a', to_player_id: 'z' }]
  assert.deepEqual(tradeKids([
    { id: 'a', teamId: 'east', name: 'Ada' },
    { id: 'b', teamId: 'east', name: 'Bea' },
  ], 'east', trades), [{ id: 'b', label: 'BEA' }])
})
