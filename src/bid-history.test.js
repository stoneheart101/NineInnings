import assert from 'node:assert/strict'
import test from 'node:test'
import { bidHistoryLines } from './bid-history.js'

const TEAMS = [
  { id: 'a', name: 'GOONIES' },
  { id: 'b', name: 'RIVER RATS' },
]

test('bidding history follows the raises', () => {
  const lines = bidHistoryLines([
    { id: '2', bid_id: 'bid', team_id: 'b', bottlecaps: 4, created_at: '2026-06-02T00:00:00Z' },
    { id: '1', bid_id: 'bid', team_id: 'a', bottlecaps: 2, created_at: '2026-06-01T00:00:00Z' },
    { id: '3', bid_id: 'other', team_id: 'a', bottlecaps: 9, created_at: '2026-06-03T00:00:00Z' },
  ], TEAMS, 'bid')
  assert.deepEqual(lines, ['GOONIES 2 BC', 'RIVER RATS 4 BC'])
})

test('a bid with no log still names the standing high bid', () => {
  assert.deepEqual(bidHistoryLines([], TEAMS, 'bid', { teamId: 'a', bottlecaps: 6 }), ['GOONIES 6 BC'])
  assert.deepEqual(bidHistoryLines(null, [], 'bid'), [])
})
