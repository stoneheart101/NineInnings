import assert from 'node:assert/strict'
import test from 'node:test'
import { clipboardGroups, clipboardLine, clipboardSections } from './clipboard.js'

test('a clipboard line names the hidden stat, the number, and the visible stat', () => {
  assert.equal(clipboardLine({ stat_key: 'barrel_accuracy', stat_value: 62 }), 'BARREL ACCURACY 62 (CON)')
  assert.equal(clipboardLine({ stat_key: 'heat_weather_tolerance', stat_value: 40 }), 'HEAT 40 (STA)')
  assert.equal(clipboardLine({ stat_key: 'carry', stat_value: 45 }), 'CARRY 45 (ARM)')
  assert.equal(clipboardLine({ stat_key: 'barrel_accuracy' }), 'BARREL ACCURACY (CON)')
})

test('discovered and scouted stay in their own sections', () => {
  const groups = clipboardGroups([
    { kind: 'scouted', stat_key: 'top_speed', stat_value: 70 },
    { kind: 'discovered', stat_key: 'patience', stat_value: 55 },
    { kind: 'discovered', stat_key: 'barrel_accuracy', stat_value: 62 },
    { kind: 'other', stat_key: 'carry', stat_value: 10 },
  ])
  assert.deepEqual(groups.discovered.map(clipboardLine), ['BARREL ACCURACY 62 (CON)', 'PATIENCE 55 (EYE)'])
  assert.deepEqual(groups.scouted.map(clipboardLine), ['TOP SPEED 70 (SPD)'])
})

test('an empty clipboard stays hidden and a failed load still shows', () => {
  assert.equal(clipboardSections([]).show, false)
  assert.equal(clipboardSections([{ kind: 'discovered', stat_key: 'carry', stat_value: 45 }]).show, true)
  assert.deepEqual(clipboardSections([{ kind: 'scouted', stat_key: 'carry', stat_value: 45 }]).discovered, [])
  assert.equal(clipboardSections([], true).show, true)
  assert.equal(clipboardSections([], true).failed, true)
})
