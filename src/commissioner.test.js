import assert from 'node:assert/strict'
import test from 'node:test'
import { commissionerActions } from './commissioner.js'

test('someone who is not the commissioner has no actions', () => {
  assert.deepEqual(commissionerActions({ status: 'forming', teamCount: 2 }), [])
})

test('a forming commissioner with two teams can start the draft and can delete', () => {
  const rows = commissionerActions({ commissioner: true, status: 'forming', teamCount: 2 })
  assert.deepEqual(rows.map((row) => row.id), ['start', 'play', 'delete'])
  assert.equal(rows[0].title, 'START THE DRAFT')
  assert.equal(rows[0].action, 'START THE DRAFT')
  assert.equal(rows[0].note, '')
  assert.equal(rows[1].action, '')
  assert.equal(rows[1].note, 'WAITING ON THE DRAFT')
  assert.equal(rows[2].action, 'DELETE SEASON')
})

test('one team blocks the draft', () => {
  const rows = commissionerActions({ commissioner: true, status: 'forming', teamCount: 1 })
  assert.equal(rows[0].action, '')
  assert.equal(rows[0].note, 'NEED AT LEAST TWO TEAMS')
})

test('a finished draft starts on its own until that fails', () => {
  const quiet = commissionerActions({
    commissioner: true,
    status: 'drafting',
    teamCount: 2,
    draftReady: true,
  })
  assert.deepEqual(quiet.map((row) => row.id), ['play', 'delete'])
  assert.equal(quiet[0].note, 'STARTING THE SEASON')
  assert.equal(quiet[0].action, '')

  const failed = commissionerActions({
    commissioner: true,
    status: 'drafting',
    teamCount: 2,
    draftReady: true,
    startError: 'NEED AT LEAST TWO TEAMS',
  })
  assert.equal(failed[0].action, 'PLAY BALL')
  assert.equal(failed[0].note, 'NEED AT LEAST TWO TEAMS')
  assert.equal(failed[0].title, 'PLAY BALL')
})

test('an open draft is still waiting on the draft', () => {
  const rows = commissionerActions({
    commissioner: true,
    status: 'drafting',
    teamCount: 2,
    draftReady: false,
  })
  assert.equal(rows[0].id, 'play')
  assert.equal(rows[0].note, 'WAITING ON THE DRAFT')
  assert.equal(rows[0].action, '')
})

test('an active commissioner keeps delete and drops the setup actions', () => {
  assert.deepEqual(
    commissionerActions({ commissioner: true, status: 'active', teamCount: 4, draftReady: true }).map((row) => row.id),
    ['delete'],
  )
  assert.deepEqual(
    commissionerActions({ commissioner: true, status: 'completed' }).map((row) => row.id),
    ['delete'],
  )
})
