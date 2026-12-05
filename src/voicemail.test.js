import assert from 'node:assert/strict'
import test from 'node:test'
import { expiryLine, kidInTrade, mailWaiting, tapeOrder, tradeKidLine, tradeMoneyLine } from './voicemail.js'

const ME = 'me'
const THEM = 'them'

test('the bell waits on an unheard tape or an open trade', () => {
  assert.equal(mailWaiting([{ to_coach: ME, heard_at: null }], [], ME), true)
  assert.equal(mailWaiting([{ to_coach: ME, heard_at: 'today' }], [], ME), false)
  assert.equal(mailWaiting([], [{ to_coach: ME, status: 'open' }], ME), true)
  assert.equal(mailWaiting([], [{ to_coach: ME, status: 'accepted' }], ME), false)
  assert.equal(mailWaiting([{ to_coach: THEM, heard_at: null }], [], ME), false)
  assert.equal(mailWaiting([], [], ''), false)
})

test('a time sensitive tape says when it expires', () => {
  assert.equal(expiryLine('2 HR 5 MIN'), 'EXPIRES IN 2 HR 5 MIN')
  assert.equal(expiryLine('PAUSED UNTIL · 2 HR 5 MIN'), 'EXPIRES · PAUSED UNTIL · 2 HR 5 MIN')
  assert.equal(expiryLine('TIME IS UP'), 'THIS MESSAGE HAS EXPIRED')
  assert.equal(expiryLine(''), 'THIS MESSAGE HAS EXPIRED')
})

test('the bottlecaps ride with the coach who put them on the offer', () => {
  const sending = { from_coach: ME, pay_side: 'from', bottlecaps: 4 }
  const asking = { from_coach: ME, pay_side: 'to', bottlecaps: 3 }
  assert.equal(tradeMoneyLine(sending, ME), 'YOU ARE SENDING 4 BC')
  assert.equal(tradeMoneyLine(sending, THEM), 'THEY ARE SENDING 4 BC')
  assert.equal(tradeMoneyLine(asking, ME), 'YOU WANT 3 BC')
  assert.equal(tradeMoneyLine(asking, THEM), 'THEY WANT 3 BC')
  assert.equal(tradeMoneyLine({ from_coach: ME, pay_side: 'none', bottlecaps: 0 }, ME), 'NO BOTTLECAPS ON THE LINE')
})

test('a kid in an open or accepted trade stays put', () => {
  const trades = [
    { status: 'open', from_player_id: 'a', to_player_id: 'b' },
    { status: 'accepted', from_player_id: 'c', to_player_id: 'd' },
    { status: 'done', from_player_id: 'e', to_player_id: 'f' },
  ]
  assert.equal(kidInTrade(trades, 'b'), true)
  assert.equal(kidInTrade(trades, 'd'), true)
  assert.equal(kidInTrade(trades, 'e'), false)
  assert.equal(kidInTrade(trades, ''), false)
})

test('a waiting tape sits above the other coaches', () => {
  const coaches = [
    { id: 'bea', name: 'BEA' },
    { id: 'al', name: 'AL' },
    { id: 'cy', name: 'CY' },
  ]
  const messages = [{ to_coach: ME, from_coach: 'cy', heard_at: null }]
  assert.deepEqual(tapeOrder(coaches, messages, [], ME).map((coach) => coach.id), ['cy', 'al', 'bea'])
})

test('a trade names your kid and theirs', () => {
  const trade = { from_coach: ME, from_player_id: 'a', to_player_id: 'b' }
  const names = (id) => (id === 'a' ? 'Omar Mendez' : 'Pat Cole')
  assert.equal(tradeKidLine(trade, ME, names), 'YOUR OMAR MENDEZ FOR THEIR PAT COLE')
  assert.equal(tradeKidLine(trade, THEM, names), 'YOUR PAT COLE FOR THEIR OMAR MENDEZ')
})
