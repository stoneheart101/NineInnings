import assert from 'node:assert/strict'
import test from 'node:test'
import { HIDDEN_LABELS } from './clipboard.js'
import { HIDDEN_PARENTS, VISIBLE_ABBR, clipboardMarks, hiddenDots, hiddenParent, markedStatKeys } from './hidden-stats.js'

test('every hidden stat names one visible stat', () => {
  assert.deepEqual(Object.keys(HIDDEN_PARENTS).sort(), Object.keys(HIDDEN_LABELS).sort())
  assert.equal(hiddenParent('carry').label, 'ARM')
  assert.equal(hiddenParent('patience').label, 'EYE')
  assert.equal(hiddenParent('heat_weather_tolerance').key, 'stamina')
  assert.equal(hiddenParent('nope'), null)
  for (const stat of new Set(Object.values(HIDDEN_PARENTS))) {
    assert.equal(typeof VISIBLE_ABBR[stat], 'string')
  }
})

test('clipboard rows mark the visible stat on that kid', () => {
  const marks = clipboardMarks([
    { player_id: 'ada', stat_key: 'carry', stat_value: 45 },
    { player_id: 'ada', stat_key: 'accuracy', stat_value: 60 },
    { player_id: 'omar', stat_key: 'patience', stat_value: 55 },
    { player_id: '', stat_key: 'carry', stat_value: 10 },
  ])
  assert.deepEqual([...marks.get('ada')], ['arm'])
  assert.deepEqual([...marks.get('omar')], ['eye'])
  assert.equal(marks.has(''), false)
  assert.deepEqual([...markedStatKeys([
    { stat_key: 'top_speed' },
    { stat_key: 'first_step' },
    { stat_key: 'barrel_accuracy' },
  ])].sort(), ['contact', 'speed'])
})

test('a known hidden stat is a dot on its visible bar', () => {
  assert.deepEqual(hiddenDots([
    { stat_key: 'carry', stat_value: 45, kind: 'discovered' },
    { stat_key: 'patience', stat_value: 55, kind: 'scouted' },
    { stat_key: 'carry' },
    { stat_key: 'nope', stat_value: 10 },
  ]), [
    { stat: 'arm', value: 45 },
    { stat: 'eye', value: 55 },
  ])
})
