import assert from 'node:assert/strict'
import test from 'node:test'
import { practiceStanding, rankStandings } from './standings.js'

test('wins come first, then reputation', () => {
  const rows = rankStandings([
    { team_id: 'b', name: 'BEARS', wins: 1, losses: 0, reputation: 20 },
    { team_id: 'a', name: 'ACES', wins: 3, losses: 0, reputation: 4 },
    { team_id: 'c', name: 'CUBS', wins: 3, losses: 4, reputation: 9 },
    { team_id: 'd', name: 'DOGS', wins: 1, losses: 2, reputation: 20 },
  ])
  assert.deepEqual(rows.map((row) => row.name), ['CUBS', 'ACES', 'BEARS', 'DOGS'])
  assert.deepEqual(rows.map((row) => row.rank), [1, 2, 3, 4])
  assert.equal(rows[0].losses, 4)
  assert.equal(rows[2].reputation, 20)
  assert.equal(rows[0].bottlecaps, 0)
})

test('bottlecaps ride along and do not change the order', () => {
  const rows = rankStandings([
    { team_id: 'a', name: 'ACES', wins: 1, losses: 0, reputation: 4, bottlecaps: 90 },
    { team_id: 'b', name: 'BEARS', wins: 3, losses: 1, reputation: 2, bottlecaps: 1 },
  ])
  assert.deepEqual(rows.map((row) => row.name), ['BEARS', 'ACES'])
  assert.equal(rows[0].bottlecaps, 1)
  assert.equal(rows[1].bottlecaps, 90)
})

test('a blank list and a row with no team stay empty', () => {
  assert.deepEqual(rankStandings(null), [])
  assert.deepEqual(rankStandings([{ name: 'GHOST', wins: 4 }]), [])
})

test('practice standings count only this club and leave official and dev games out', () => {
  const row = practiceStanding([
    { is_practice: true, dev: false, home_team_id: 'mine', away_team_id: 'rabble', result: { winner: 'home' } },
    { is_practice: true, dev: false, home_team_id: 'rabble', away_team_id: 'mine', result: { winner: 'home' } },
    { is_practice: true, dev: false, home_team_id: 'mine', away_team_id: 'rabble', result: { winner: 'tie' } },
    { is_practice: true, dev: true, home_team_id: 'mine', away_team_id: 'rabble', result: { winner: 'home' } },
    { is_practice: false, dev: false, home_team_id: 'mine', away_team_id: 'east', result: { winner: 'home' } },
    { is_practice: true, dev: false, home_team_id: 'east', away_team_id: 'west', result: { winner: 'away' } },
  ], 'mine')
  assert.equal(row.name, 'MY PRACTICE GAMES')
  assert.equal(row.wins, 1)
  assert.equal(row.losses, 1)
  assert.equal(row.practice, true)
  assert.equal(practiceStanding(null, 'mine'), null)
  assert.equal(practiceStanding([], ''), null)
})
