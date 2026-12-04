import assert from 'node:assert/strict'
import test from 'node:test'
import { DRAFTED_STATS, clockLine, draftedKids, draftedLine, picksToggle, poolPick, turnAnnounceKey } from './draft-board.js'

const KID = {
  id: 'kid-1',
  given_name: 'ADA',
  family_name: 'LOVELACE',
  flavor: 'THROWS HEAT',
  base_stats: {
    contact: 50,
    power: 40,
    eye: 60,
    speed: 55,
    glove: 48,
    arm: 52,
    stamina: 51,
  },
}

test('a drafted club is a count until it is opened', () => {
  assert.equal(draftedLine(4, 10), '4 OF 10')
  assert.equal(draftedKids([KID], false).length, 0)
})

test('an open drafted list is the name and the seven stats', () => {
  const kids = draftedKids([KID], true)
  assert.equal(kids.length, 1)
  assert.equal(kids[0].name, 'ADA LOVELACE')
  assert.deepEqual(Object.keys(kids[0].stats), ['contact', 'power', 'eye', 'speed', 'glove', 'arm', 'stamina'])
  assert.equal(JSON.stringify(kids).includes('THROWS HEAT'), false)
  assert.equal(draftedKids([{ ...KID, home_perk: 'moms_muffins' }], true)[0].home_perk, 'moms_muffins')
  assert.equal(JSON.stringify(kids).includes('flavor'), false)
})

test('pick is enabled only on your turn, and a pick in progress says so', () => {
  assert.deepEqual(poolPick({ myTurn: true, busy: false }), { enabled: true, reason: '' })
  assert.deepEqual(poolPick({ myTurn: true, busy: true }), { enabled: false, reason: 'THAT PICK IS IN PROGRESS' })
  assert.deepEqual(poolPick({ myTurn: false, busy: false }), { enabled: false, reason: '' })
})

test('a drafted grid uses the short stat labels', () => {
  assert.deepEqual(DRAFTED_STATS.map((row) => row[1]), ['CON', 'POW', 'EYE', 'SPD', 'GLV', 'ARM', 'STA'])
})

test('your turn pops again for the next pick in a row', () => {
  assert.equal(turnAnnounceKey(3, 'west', 'west'), '3')
  assert.equal(turnAnnounceKey(4, 'west', 'west'), '4')
  assert.equal(turnAnnounceKey(4, 'west', 'east'), '')
  assert.notEqual(turnAnnounceKey(3, 'west', 'west'), turnAnnounceKey(4, 'west', 'west'))
})

test('the clock names your pick, and the order toggle says more picks', () => {
  assert.equal(clockLine('FUNNYBUNNYS', true), 'ON THE CLOCK: FUNNYBUNNYS (YOUR PICK)')
  assert.equal(clockLine('FUNNYBUNNYS', false), 'ON THE CLOCK: FUNNYBUNNYS')
  assert.equal(picksToggle(false), 'MORE PICKS...')
  assert.equal(picksToggle(true), 'LESS PICKS...')
})
