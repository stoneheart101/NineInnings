import assert from 'node:assert/strict'
import test from 'node:test'
import { heldPurse, tradeHold } from './held-purse.js'

test('the header hold is the open bids this team leads', () => {
  const bids = [
    { status: 'open', high_team_id: 'west', reputation_bid: 4, bottlecap_bid: 5 },
    { status: 'open', high_team_id: 'west', reputation_bid: 1, bottlecap_bid: 2 },
    { status: 'open', high_team_id: 'east', reputation_bid: 9, bottlecap_bid: 9 },
    { status: 'closed', high_team_id: 'west', reputation_bid: 8, bottlecap_bid: 8 },
  ]
  assert.deepEqual(heldPurse(bids, 'west'), { reputation: 5, bottlecaps: 7, trades: 0 })
  assert.deepEqual(heldPurse(bids, 'east'), { reputation: 9, bottlecaps: 9, trades: 0 })
  assert.deepEqual(heldPurse(bids, ''), { reputation: 0, bottlecaps: 0, trades: 0 })
})

test('a trade hold is the bottlecaps parked on an open offer or an accepted ask', () => {
  const trades = [
    { status: 'open', pay_side: 'from', from_team_id: 'west', to_team_id: 'east', bottlecaps: 4 },
    { status: 'accepted', pay_side: 'to', from_team_id: 'east', to_team_id: 'west', bottlecaps: 2 },
    { status: 'open', pay_side: 'to', from_team_id: 'west', to_team_id: 'east', bottlecaps: 9 },
    { status: 'done', pay_side: 'from', from_team_id: 'west', to_team_id: 'east', bottlecaps: 8 },
  ]
  assert.equal(tradeHold(trades, 'west'), 6)
  assert.equal(tradeHold(trades, 'east'), 0)
  assert.equal(tradeHold(trades, ''), 0)
})
