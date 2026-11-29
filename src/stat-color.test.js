import assert from 'node:assert/strict'
import test from 'node:test'
import { statColor } from './stat-color.js'

test('visible stats use the full color range from 21 to 81', () => {
  assert.equal(statColor(21), 'rgb(214 69 69)')
  assert.equal(statColor(1), 'rgb(214 69 69)')
  assert.equal(statColor(81), 'rgb(62 168 90)')
  assert.equal(statColor(100), 'rgb(62 168 90)')
  assert.equal(statColor(50), 'rgb(224 156 45)')
  assert.equal(statColor(Number.NaN), 'rgb(214 69 69)')
})
