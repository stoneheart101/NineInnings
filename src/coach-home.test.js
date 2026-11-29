import assert from 'node:assert/strict'
import test from 'node:test'
import { dashHomeLinks, joinableSeasons, ownedSeasonId, seasonsForCoach } from './coach-home.js'

const ME = 'coach-1'
const FALL = { id: 'fall', name: 'FALL', status: 'forming', commissioner_id: 'other' }
const SUMMER = { id: 'summer', name: 'SUMMER', status: 'active', commissioner_id: 'other' }
const MINE = { id: 'mine', name: 'WINTER', status: 'forming', commissioner_id: ME }
const OLD = { id: 'old', name: 'SPRING', status: 'completed', commissioner_id: 'other' }

test('a coach menu keeps only seasons this coach started or joined', () => {
  const seasons = seasonsForCoach([FALL, SUMMER, MINE, OLD], ME, ['old'])
  assert.deepEqual(seasons.map((season) => season.id), ['mine', 'old'])
})

test('a forming season this coach has not joined can still be joined', () => {
  const open = joinableSeasons([FALL, SUMMER, MINE, OLD], ME, [])
  assert.deepEqual(open.map((season) => season.id), ['fall'])
  assert.deepEqual(joinableSeasons([FALL], ME, ['fall']).map((season) => season.id), [])
})

test('sign-in opens an active season this coach is in', () => {
  const home = { id: 'home', name: 'SUMMER', status: 'active', commissioner_id: 'other' }
  const mine = seasonsForCoach([FALL, SUMMER, MINE, home, OLD], ME, ['home', 'old'])
  assert.equal(ownedSeasonId(mine), 'home')
  assert.equal(ownedSeasonId(seasonsForCoach([FALL, MINE, OLD], ME, [])), 'mine')
  assert.equal(ownedSeasonId(seasonsForCoach([FALL, SUMMER], ME, [])), '')
})

test('an empty dash offers open, and a join link for each forming season', () => {
  assert.deepEqual(dashHomeLinks([FALL, SUMMER, MINE], ME, []), [
    { kind: 'open', label: 'OPEN A SEASON' },
    { kind: 'join', seasonId: 'fall', label: 'JOIN FALL' },
  ])
  assert.deepEqual(dashHomeLinks([SUMMER], ME, [], { joins: false }), [
    { kind: 'open', label: 'OPEN A SEASON' },
  ])
})
