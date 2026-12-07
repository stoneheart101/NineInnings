import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ANY_TIME_NOTE,
  GAME_DAY_NOTE,
  SEASON_SLIDERS,
  TURN_NOTES,
  WINDOW_NOTE,
  controlHeading,
  seasonSlider,
  sliderHeading,
} from './season-form.js'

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

test('each open-season control keeps the note that belongs to it', () => {
  const turn = sliderHeading('turn-hours')
  assert.equal(turn, `TURN HOURS - ${TURN_NOTES.join(' ')}`)
  assert.match(turn, /TURN HOURS IS HOW LONG A COACH HAS ON THE CLOCK/)
  assert.match(turn, /DRAFT PICK IS A RANDOM KID/)
  assert.match(turn, /BID OR A TRYOUT IS PASSED/)
  assert.match(turn, /THE LINEUP LOCKS/)
  assert.match(turn, /FILLED AT RANDOM FIRST/)
  assert.equal(turn.includes('DAILY WINDOW'), false)
  assert.equal(turn.includes('ANY TIME'), false)
  assert.match(sliderHeading('practice'), /PRACTICE EVERY - /)
  assert.match(sliderHeading('practice'), /LOCAL MIDNIGHT/)
  assert.match(sliderHeading('weeks'), /WEEKS - /)
  assert.match(sliderHeading('weeks'), /DAYS YOU CHECKED/)
  assert.match(sliderHeading('rounds'), /DRAFT ROUNDS - /)
  assert.match(sliderHeading('rounds'), /FULL NINE/)
  const days = controlHeading('OFFICIAL GAME DAYS', GAME_DAY_NOTE)
  assert.match(days, /OFFICIAL GAME DAYS - /)
  assert.match(days, /ONE GAME ON EACH OF THOSE DAYS/)
  const window = controlHeading('DAILY WINDOW', WINDOW_NOTE)
  assert.match(window, /CLOCK PAUSES/)
  assert.match(window, /CARRIES THE REST TO THE NEXT DAY/)
  assert.match(window, /AT LEAST 2 HOURS/)
  assert.match(controlHeading('ANY TIME', ANY_TIME_NOTE), /RUNS THE CLOCK ALL DAY/)
})
