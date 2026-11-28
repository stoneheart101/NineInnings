import assert from 'node:assert/strict'
import test from 'node:test'
import { cardCopy, historyBlocks, orderLine, positionLine, withLiveOrder } from './lineup-card.js'

function kid(slot, order, name) {
  const [given, family] = name.split(' ')
  return {
    slot,
    batting_order: order,
    player_id: `kid-${slot}`,
    given_name: given,
    family_name: family,
    sex: 'F',
  }
}

test('a position line names the spot and an empty chair', () => {
  assert.equal(positionLine({ slot: 1, player_id: 'a', given_name: 'PAT', family_name: 'SMITH', nickname: 'PETE', sex: 'M' }), 'MOUND — PAT SMITH "PETE" M')
  assert.equal(positionLine({ slot: 8 }), 'CENTER — EMPTY')
  assert.equal(positionLine({ slot: 0, player_id: 'a' }), 'SLOT — KID')
})

test('the order line names the spot, the position, and an open chair', () => {
  assert.equal(orderLine(3, { slot: 7, player_id: 'a', given_name: 'JO', family_name: 'LEE', sex: 'F' }), '3 — LEFT — JO LEE F')
  assert.equal(orderLine(4, null), '4 — OPEN')
  assert.equal(orderLine(4, { slot: 2 }), '4 — OPEN')
})

test('the lock card lists the nine, then the batting order, then the pack', () => {
  const card = {
    slots: [
      kid(1, 9, 'ACE ONE'),
      kid(2, 1, 'BEE TWO'),
      { slot: 3 },
      kid(4, 2, 'DEE FOUR'),
      kid(5, null, 'EEE FIVE'),
      kid(6, 4, 'EFF SIX'),
      kid(7, 5, 'GEE SEVEN'),
      kid(8, 6, 'AIT EIGHT'),
      kid(9, 7, 'EYE NINE'),
    ],
    items: [{ name: '  ICE POPS ' }, { name: '' }, {}],
  }
  const copy = cardCopy(card)
  assert.equal(copy.positions[0], 'MOUND — ACE ONE F')
  assert.equal(copy.positions[2], 'FIRST — EMPTY')
  assert.equal(copy.order[0], '1 — CATCHER — BEE TWO F')
  assert.equal(copy.order[2], '3 — OPEN')
  assert.equal(copy.order[7], '8 — OPEN')
  assert.equal(copy.order[8], '9 — MOUND — ACE ONE F')
  assert.deepEqual(copy.items, ['ICE POPS', 'ITEM', 'ITEM'])
})

test('an open order stays open instead of copying the field', () => {
  const slots = []
  for (let slot = 1; slot <= 9; slot += 1) {
    slots.push({
      slot,
      batting_order: null,
      player_id: `kid-${slot}`,
      given_name: 'KID',
      family_name: String(slot),
      sex: 'M',
    })
  }
  const copy = cardCopy({ slots, items: [] })
  assert.equal(copy.order[0], '1 — OPEN')
  assert.equal(copy.order[8], '9 — OPEN')
  assert.equal(copy.positions[0], 'MOUND — KID 1 M')
})

test('a card from before the batting order reads in slot order', () => {
  const slots = []
  for (let slot = 1; slot <= 9; slot += 1) {
    slots.push({ slot, player_id: `kid-${slot}`, given_name: 'KID', family_name: String(slot), sex: 'M' })
  }
  const copy = cardCopy({ slots, items: [] })
  assert.equal(copy.order[0], '1 — MOUND — KID 1 M')
  assert.equal(copy.order[8], '9 — RIGHT — KID 9 M')
  assert.equal(cardCopy({ slots: slots.slice(0, 3) }).error, 'THE CARD DID NOT LOAD')
  assert.equal(cardCopy(null).error, 'THE CARD DID NOT LOAD')
})

test('a fresh lock picks up the order the coach just saved', () => {
  const card = {
    slots: [
      { slot: 1, player_id: 'a', given_name: 'A', family_name: 'ONE' },
      { slot: 2, player_id: 'b', given_name: 'B', family_name: 'TWO' },
    ],
  }
  const live = {
    slots: [
      { slot: 1, player_id: 'a', batting_order: 2 },
      { slot: 2, player_id: 'b', batting_order: 1 },
    ],
  }
  const merged = withLiveOrder(card, live)
  assert.equal(merged.slots[0].batting_order, 2)
  assert.equal(merged.slots[1].batting_order, 1)
  assert.equal(withLiveOrder(card, { slots: [] }), card)
  const kept = withLiveOrder({ slots: [{ slot: 1, player_id: 'a', batting_order: 4 }] }, live)
  assert.equal(kept.slots[0].batting_order, 4)
})

test('a finished game lists positions and the batting order, with this coach first', () => {
  const away = 'away-team'
  const home = 'home-team'
  const slots = (order) => order.map((row, index) => ({
    slot: index + 1,
    batting_order: row.spot,
    player_id: row.id,
    given_name: row.given,
    family_name: row.family,
    sex: 'M',
  }))
  const blocks = historyBlocks([
    {
      team_id: away,
      slots: slots([
        { id: 'a1', spot: 2, given: 'ACE', family: 'ONE' },
        { id: 'a2', spot: 1, given: 'BEE', family: 'TWO' },
      ]),
    },
    {
      team_id: home,
      slots: slots([
        { id: 'h1', spot: 1, given: 'JO', family: 'LEE' },
      ]),
    },
  ], {
    away: { team_id: away, name: 'GOONIES' },
    home: { team_id: home, name: 'RIVER RATS' },
  }, home)
  assert.deepEqual(blocks.map((block) => block.name), ['RIVER RATS', 'GOONIES'])
  assert.equal(blocks[0].positions[0], 'MOUND — JO LEE')
  assert.equal(blocks[0].positions.join(' ').includes(' M'), false)
  assert.deepEqual(blocks[0].order, ['1 — MOUND — JO LEE'])
  assert.equal(blocks[1].positions[0], 'MOUND — ACE ONE')
  assert.equal(blocks[1].positions[1], 'CATCHER — BEE TWO')
  assert.equal(blocks[1].order[0], '1 — CATCHER — BEE TWO')
  assert.equal(blocks[1].order[1], '2 — MOUND — ACE ONE')
})

test('without a locked card the positions come from the line and the order stays off', () => {
  const blocks = historyBlocks([], {
    away: { team_id: 'away', name: 'GOONIES' },
    home: { team_id: 'home', name: 'RIVER RATS' },
    lines: [
      { team_id: 'away', slot: 1, player_id: 'a', name: 'ACE ONE' },
      { team_id: 'home', slot: 7, player_id: 'h', name: 'JO LEE' },
    ],
  }, '')
  assert.equal(blocks[0].name, 'GOONIES')
  assert.deepEqual(blocks[0].positions, ['MOUND — ACE ONE'])
  assert.deepEqual(blocks[0].order, [])
  assert.deepEqual(blocks[1].positions, ['LEFT — JO LEE'])
  assert.deepEqual(blocks[1].order, [])
  assert.deepEqual(historyBlocks(null, { away: { team_id: 'away', name: 'GOONIES' }, home: { team_id: 'home', name: 'RATS' } }, ''), [])
})
