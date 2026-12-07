import assert from 'node:assert/strict'
import test from 'node:test'
import { routeFromHash } from './router.js'

const GAME = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const SEASON = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'

test('the admin desk is its own route', () => {
  assert.equal(routeFromHash('#/admin'), '/admin')
  assert.equal(routeFromHash('#/admin?stay=1'), '/admin')
  assert.equal(routeFromHash('#/admin/extra'), '/')
})

test('home field is a team route', () => {
  const team = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
  assert.equal(routeFromHash(`#/teams/${team}/field`), `/teams/${team}/field`)
  assert.equal(routeFromHash(`#/teams/${team}/clubhouse`), `/teams/${team}/clubhouse`)
  assert.equal(routeFromHash(`#/teams/${team}/field/extra`), '/')
})

test('the recruiting board is a season route', () => {
  assert.equal(routeFromHash(`#/seasons/${SEASON}/recruiting`), `/seasons/${SEASON}/recruiting`)
  assert.equal(routeFromHash(`#/seasons/${SEASON}`), `/seasons/${SEASON}`)
  assert.equal(routeFromHash(`#/seasons/${SEASON}/recruiting/extra`), '/')
  assert.equal(routeFromHash(`#/seasons/${SEASON}/messages`), `/seasons/${SEASON}/messages`)
  assert.equal(routeFromHash(`#/seasons/${SEASON}/messages/extra`), '/')
})

test('an invite link keeps its token', () => {
  const token = 'a'.repeat(64)
  assert.equal(routeFromHash(`#/invite/${token}`), `/invite/${token}`)
  assert.equal(routeFromHash(`#/invite/${token.toUpperCase()}`), `/invite/${token}`)
  assert.equal(routeFromHash('#/invite/short'), '/')
  assert.equal(routeFromHash(`#/invite/${token}/extra`), '/')
})

test('a finished game keeps a report route beside the matchup', () => {
  assert.equal(routeFromHash(`#/games/${GAME}`), `/games/${GAME}`)
  assert.equal(routeFromHash(`#/games/${GAME}/report`), `/games/${GAME}/report`)
  assert.equal(routeFromHash(`#/games/${GAME}/report/extra`), '/')
})
