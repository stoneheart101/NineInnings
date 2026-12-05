import assert from 'node:assert/strict'
import test from 'node:test'
import { clipboardGroups, clipboardLine } from './clipboard.js'

test('a clipboard line names the hidden stat and the number', () => {
  assert.equal(clipboardLine({ stat_key: 'barrel_accuracy', stat_value: 62 }), 'BARREL ACCURACY 62')
  assert.equal(clipboardLine({ stat_key: 'heat_weather_tolerance', stat_value: 40 }), 'HEAT 40')
  assert.equal(clipboardLine({ stat_key: 'barrel_accuracy' }), 'BARREL ACCURACY')
})

test('discovered and scouted stay in their own sections', () => {
  const groups = clipboardGroups([
    { kind: 'scouted', stat_key: 'top_speed', stat_value: 70 },
    { kind: 'discovered', stat_key: 'patience', stat_value: 55 },
    { kind: 'discovered', stat_key: 'barrel_accuracy', stat_value: 62 },
    { kind: 'other', stat_key: 'carry', stat_value: 10 },
  ])
  assert.deepEqual(groups.discovered.map(clipboardLine), ['BARREL ACCURACY 62', 'PATIENCE 55'])
  assert.deepEqual(groups.scouted.map(clipboardLine), ['TOP SPEED 70'])
})
