import assert from 'node:assert/strict'
import test from 'node:test'
import { SEASON_SLIDERS, TURN_NOTES, seasonSlider, sliderHeading } from './season-form.js'

test('open-season sliders keep the old defaults and limits', () => {
  assert.deepEqual(SEASON_SLIDERS.map((row) => [row.name, row.min, row.max, row.value]), [
    ['practice', 1, 14, '1'],
    ['weeks', 1, 20, '8'],
    ['rounds', 9, 15, '10'],
    ['turn-hours', 1, 24, '4'],
  ])
  assert.equal(seasonSlider('rounds').label, 'DRAFT ROUNDS')
  assert.equal(seasonSlider('missing'), undefined)
})

test('turn hours explains the clock, the window, and any time', () => {
  const note = sliderHeading('turn-hours')
  assert.equal(note, `TURN HOURS - ${TURN_NOTES.join(' ')}`)
  assert.equal(sliderHeading('weeks'), 'WEEKS')
  assert.match(note, /TURN HOURS IS HOW LONG A COACH HAS ON THE CLOCK/)
  assert.match(note, /TURN CLOCK COUNTS THOSE HOURS ONLY WHILE THE DAILY WINDOW IS OPEN/)
  assert.match(note, /CLOCK PAUSES/)
  assert.match(note, /CARRIES THE REST TO THE NEXT DAY/)
  assert.match(note, /DAILY WINDOW IS AT LEAST 2 HOURS/)
  assert.match(note, /ANY TIME RUNS THE CLOCK ALL DAY/)
  assert.match(note, /DRAFT PICK IS A RANDOM KID/)
  assert.match(note, /BID OR A TRYOUT IS PASSED/)
  assert.match(note, /READY LINEUP LOCKS/)
})
