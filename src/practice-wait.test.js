import assert from 'node:assert/strict'
import test from 'node:test'
import { clockLabel12 } from './forecast.js'
import { neighborhoodPlayLabel, practiceGate, practiceRate, practiceReadyAt, practiceWaitLabel } from './practice-wait.js'

const NOW = Date.parse('2026-11-23T18:00:00.000Z')

test('the wait names the next local day and time', () => {
  const when = new Date('2026-11-25T15:05:00.000Z')
  assert.equal(practiceWaitLabel(when), `PRACTICE AGAIN ${clockLabel12(when)}`)
  assert.match(practiceWaitLabel(when), /PRACTICE AGAIN .+ · \d{1,2}:\d{2} (AM|PM)$/)
})

test('practice stays shut until the season is active', () => {
  const gate = practiceGate({ status: 'forming', everyDays: 2, lastPractice: null, now: NOW })
  assert.equal(gate.open, false)
  assert.equal(gate.note, 'PRACTICE STARTS WHEN THE SEASON DOES')
})

test('the first practice in an active season is open', () => {
  const gate = practiceGate({ status: 'active', everyDays: 2, lastPractice: null, now: NOW })
  assert.equal(gate.open, true)
  assert.equal(gate.note, '')
})

test('a second practice waits until the calendar morning', () => {
  const gate = practiceGate({
    status: 'active',
    everyDays: 2,
    lastPractice: '2026-11-23T15:00:00.000Z',
    now: NOW,
    timeZone: 'UTC',
  })
  assert.equal(gate.open, false)
  const ready = new Date('2026-11-25T00:00:00.000Z')
  assert.equal(gate.note, `PRACTICE AGAIN ${clockLabel12(ready)}`)
})

test('a daily practice opens at the next midnight, not 24 hours later', () => {
  const last = '2026-11-23T23:30:00.000Z'
  const sameNight = practiceGate({
    status: 'active',
    everyDays: 1,
    lastPractice: last,
    now: Date.parse('2026-11-23T23:45:00.000Z'),
    timeZone: 'UTC',
  })
  assert.equal(sameNight.open, false)
  const morning = practiceGate({
    status: 'active',
    everyDays: 1,
    lastPractice: last,
    now: Date.parse('2026-11-24T00:05:00.000Z'),
    timeZone: 'UTC',
  })
  assert.equal(morning.open, true)
  assert.equal(morning.note, '')
})

test('a longer gap opens on that calendar morning', () => {
  const waiting = practiceGate({
    status: 'active',
    everyDays: 3,
    lastPractice: '2026-11-23T22:00:00.000Z',
    now: Date.parse('2026-11-25T23:00:00.000Z'),
    timeZone: 'UTC',
  })
  assert.equal(waiting.open, false)
  assert.equal(waiting.note, practiceWaitLabel(new Date('2026-11-26T00:00:00.000Z')))
  const open = practiceGate({
    status: 'active',
    everyDays: 3,
    lastPractice: '2026-11-23T22:00:00.000Z',
    now: Date.parse('2026-11-26T00:30:00.000Z'),
    timeZone: 'UTC',
  })
  assert.equal(open.open, true)
})

test('the practice day follows the season timezone', () => {
  assert.equal(
    practiceReadyAt('2026-11-24T03:30:00.000Z', 1, 'America/New_York').toISOString(),
    '2026-11-24T05:00:00.000Z',
  )
  const before = practiceGate({
    status: 'active',
    everyDays: 1,
    lastPractice: '2026-11-24T03:30:00.000Z',
    now: Date.parse('2026-11-24T04:30:00.000Z'),
    timeZone: 'America/New_York',
  })
  assert.equal(before.open, false)
  const ready = practiceGate({
    status: 'active',
    everyDays: 1,
    lastPractice: '2026-11-24T03:30:00.000Z',
    now: Date.parse('2026-11-24T05:00:00.000Z'),
    timeZone: 'America/New_York',
  })
  assert.equal(ready.open, true)
  assert.equal(
    practiceReadyAt('2026-03-08T06:00:00.000Z', 1, 'America/New_York').toISOString(),
    '2026-03-09T04:00:00.000Z',
  )
  assert.equal(
    practiceReadyAt('2026-11-23T23:30:00.000Z', 1, 'Nope/Nope').toISOString(),
    '2026-11-24T00:00:00.000Z',
  )
})

test('the neighborhood link names the practice rate', () => {
  assert.equal(practiceRate(1), '1 PER DAY')
  assert.equal(practiceRate(2), '1 PER 2 DAYS')
  assert.equal(practiceRate(0), '')
  assert.equal(neighborhoodPlayLabel(1), 'PLAY A GAME VS THE NEIGHBORHOOD RABBLE (1 PER DAY)')
  assert.equal(neighborhoodPlayLabel(3), 'PLAY A GAME VS THE NEIGHBORHOOD RABBLE (1 PER 3 DAYS)')
  assert.equal(neighborhoodPlayLabel(null), 'PLAY A GAME VS THE NEIGHBORHOOD RABBLE')
  assert.equal(neighborhoodPlayLabel(1, true), 'PLAY A GAME VS THE NEIGHBORHOOD RABBLE (UNLIMITED)')
})

test('dev mode skips the practice gap', () => {
  const gate = practiceGate({
    status: 'active',
    everyDays: 2,
    lastPractice: '2026-11-23T15:00:00.000Z',
    now: NOW,
    unlimited: true,
  })
  assert.equal(gate.open, true)
  assert.equal(gate.note, '')
  const forming = practiceGate({ status: 'forming', unlimited: true, now: NOW })
  assert.equal(forming.open, false)
})

test('a practice after the gap is open', () => {
  const gate = practiceGate({
    status: 'active',
    everyDays: 2,
    lastPractice: '2026-11-20T15:00:00.000Z',
    now: NOW,
    timeZone: 'UTC',
  })
  assert.equal(gate.open, true)
  assert.equal(gate.note, '')
})
