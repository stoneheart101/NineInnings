import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clockToMinute,
  countdownFromStamp,
  countdownText,
  inWindow,
  stampTurn,
  turnDue,
  turnHoursLabel,
  turnLeftLabel,
  windowFace,
  windowMillis,
  windowMinutes,
} from './turn-clock.js'

const EVENING = {
  interaction_any_time: false,
  window_start_minute: 18 * 60,
  window_end_minute: 20 * 60,
  interaction_timezone: 'America/New_York',
  turn_hours: 1,
}

test('a window is at least two hours and can cross midnight', () => {
  assert.equal(windowMinutes(18 * 60, 20 * 60), 120)
  assert.equal(windowMinutes(23 * 60, 60), 120)
  assert.equal(windowMinutes(18 * 60, 18 * 60), 0)
  assert.equal(windowMinutes(20 * 60, 18 * 60), 22 * 60)
  assert.equal(clockToMinute(6, 0, 'PM'), 18 * 60)
  assert.equal(clockToMinute(12, 0, 'AM'), 0)
  assert.equal(clockToMinute(12, 15, 'PM'), 12 * 60 + 15)
  assert.equal(clockToMinute(8, 0, 'AM'), 8 * 60)
})

test('the turn timer ticks only inside the window and can be acted on outside it', () => {
  const started = new Date('2026-06-15T23:30:00.000Z')
  assert.equal(inWindow(started, EVENING), true)
  assert.equal(turnDue(started, EVENING).toISOString(), '2026-06-16T22:30:00.000Z')
  const paused = new Date('2026-06-16T01:00:00.000Z')
  assert.equal(inWindow(paused, EVENING), false)
  assert.equal(windowMillis(paused, new Date('2026-06-16T22:30:00.000Z'), EVENING), 30 * 60 * 1000)
  const anyTime = { ...EVENING, interaction_any_time: true }
  assert.equal(turnDue(started, anyTime).toISOString(), '2026-06-16T00:30:00.000Z')
  assert.equal(inWindow(paused, anyTime), true)
})

test('the countdown names a pause and the local due time', () => {
  const due = new Date('2026-06-16T22:30:00.000Z')
  const paused = new Date('2026-06-16T01:00:00.000Z')
  const text = countdownText(EVENING, due, paused)
  assert.match(text, /^PAUSED UNTIL /)
  assert.match(text, /30 MIN$/)
  const ticking = new Date('2026-06-16T22:00:00.000Z')
  assert.match(countdownText(EVENING, due, ticking), /^30 MIN · DUE /)
  assert.equal(countdownText(EVENING, due, due), 'TIME IS UP')
  assert.equal(turnLeftLabel(60 * 60 * 1000), '1 HR')
  assert.equal(turnLeftLabel(90 * 60 * 1000), '1 HR 30 MIN')
  assert.equal(turnHoursLabel(1), '1 HOUR')
  assert.equal(turnHoursLabel(4), '4 HOURS')
})

test('a stamped countdown keeps the stored due time', () => {
  const node = { dataset: {}, textContent: '' }
  const due = new Date('2026-06-16T22:30:00.000Z')
  stampTurn(node, EVENING, due)
  const paused = new Date('2026-06-16T01:00:00.000Z')
  const text = countdownFromStamp(node, paused)
  assert.match(text, /^PAUSED UNTIL /)
  assert.match(text, /30 MIN$/)
  assert.equal(node.dataset.turnDue, due.toISOString())
})

test('the play window is shown in the coach local clock', () => {
  const face = windowFace(EVENING, new Date('2026-06-15T16:00:00.000Z'))
  assert.match(face, /–/)
  assert.equal(windowFace({ interaction_any_time: true }, new Date()), 'ANY TIME')
})
