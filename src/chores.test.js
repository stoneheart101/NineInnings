import assert from 'node:assert/strict'
import test from 'node:test'
import { openChores } from './chores.js'

const open = {
  active: true,
  nineKnown: true,
  nineFull: false,
  nextGameId: 'game-1',
  locksKnown: true,
  locked: false,
}

test('a short nine asks for positions and does not ask for a lock', () => {
  const chores = openChores(open)
  assert.deepEqual(chores.map((chore) => chore.id), ['assign'])
  assert.equal(chores[0].action, 'ROSTER')
  assert.equal(chores[0].note, 'THE NINE IS SHORT')
})

test('a full nine drops the position chore', () => {
  assert.deepEqual(openChores({ ...open, nineFull: true }), [])
})

test('a full nine with no batting order asks for the order', () => {
  const chores = openChores({ ...open, nineFull: true, orderKnown: true, orderFull: false })
  assert.deepEqual(chores.map((chore) => chore.id), ['order'])
  assert.equal(chores[0].title, 'ASSIGN BATTING ORDER')
  assert.equal(chores[0].action, 'ROSTER')
  assert.equal(chores[0].note, 'THE ORDER IS SHORT')
})

test('a short nine stays on positions when the order is also open', () => {
  const chores = openChores({ ...open, orderKnown: true, orderFull: false })
  assert.deepEqual(chores.map((chore) => chore.id), ['assign'])
})

test('a filled nine and order has no chores', () => {
  assert.deepEqual(
    openChores({ ...open, nineFull: true, orderKnown: true, orderFull: true, locked: false }),
    [],
  )
})

test('an open next game does not add a lock chore', () => {
  assert.deepEqual(
    openChores({ ...open, nineFull: true, orderKnown: true, orderFull: true }),
    [],
  )
})

test('a coach who is caught up has no chores', () => {
  assert.deepEqual(openChores({ ...open, nineFull: true, locked: true }), [])
  assert.deepEqual(openChores({ ...open, nineFull: true, nextGameId: '' }), [])
})

test('a season that is not active has no chores', () => {
  assert.deepEqual(openChores({ ...open, active: false }), [])
})

test('an unknown nine stays off the list', () => {
  assert.deepEqual(openChores({ ...open, nineKnown: false, nineFull: false }), [])
})
