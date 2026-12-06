import assert from 'node:assert/strict'
import test from 'node:test'
import { USING_BAT, assignedSlot, isBat, kidHasBat, packedFor } from './gear.js'

const slots = [
  { slot: 7, player_id: 'omar', given_name: 'OMAR', family_name: 'MENDEZ', nickname: 'O' },
  { slot: 1, player_id: 'ace', given_name: 'ACE', family_name: 'ONE' },
]

test('a bat packed for a slot names that kid', () => {
  const item = { name: ' METAL BAT ', effect: { kind: 'bat', slot: 7 } }
  assert.equal(isBat(item), true)
  assert.equal(assignedSlot(item), 7)
  assert.equal(packedFor(item, slots), 'METAL BAT FOR OMAR MENDEZ "O"')
  assert.equal(USING_BAT, 'USING A BAT FOR THE NEXT GAME')
})

test('an item with no kid stays the item name', () => {
  assert.equal(packedFor({ name: ' ICE POPS ' }, slots), 'ICE POPS')
  assert.equal(packedFor({ name: 'METAL BAT', effect: { kind: 'bat', slot: 4 } }, slots), 'METAL BAT')
  assert.equal(packedFor({}, slots), 'ITEM')
})

test('the kid in the bat slot is using it for the next game', () => {
  const items = [
    { item_id: 'ice_pops', effect: { kind: 'ice' } },
    { item_id: 'metal_bat', effect: { kind: 'bat', slot: '7' } },
  ]
  assert.equal(kidHasBat(items, 'omar', { 7: 'omar', 1: 'ace' }), true)
  assert.equal(kidHasBat(items, 'ace', slots), false)
  assert.equal(kidHasBat(items, 'omar', slots), true)
  assert.equal(kidHasBat(items, 'bench', { 7: 'omar' }), false)
})
