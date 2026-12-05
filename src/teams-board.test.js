import assert from 'node:assert/strict'
import test from 'node:test'
import { teamBoards } from './teams-board.js'

test('teams list each club and the kids on it', () => {
  const boards = teamBoards([
    { id: 'west', name: 'West' },
    { id: 'east', name: 'East' },
  ], [
    { id: 'b', team_id: 'west', given_name: 'Omar', family_name: 'Mendez', home_perk: 'moms_muffins', base_stats: { contact: 50 } },
    { id: 'a', team_id: 'west', given_name: 'Ada', family_name: 'Cole', nickname: 'Ace', base_stats: { contact: 40 } },
    { id: 'c', team_id: 'pool', given_name: 'Bea', family_name: 'Ng' },
  ])
  assert.deepEqual(boards.map((team) => team.name), ['EAST', 'WEST'])
  assert.deepEqual(boards[0].kids, [])
  assert.equal(boards[1].kids[0].name, 'ADA COLE "ACE"')
  assert.equal(boards[1].kids[1].name, 'OMAR MENDEZ')
  assert.equal(boards[1].kids[1].homePerk, 'moms_muffins')
  assert.equal(boards[1].kids[1].stats.contact, 50)
})
