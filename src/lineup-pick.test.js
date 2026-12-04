import assert from 'node:assert/strict'
import test from 'node:test'
import { choiceLabel } from './lineup-pick.js'

test('an open spot keeps its name and a taken spot says it was picked', () => {
  assert.equal(choiceLabel('RIGHT', false), 'RIGHT')
  assert.equal(choiceLabel('RIGHT', true), 'RIGHT — PICKED')
  assert.equal(choiceLabel('4', false), '4')
  assert.equal(choiceLabel(4, true), '4 — PICKED')
  assert.equal(choiceLabel('BENCH', false), 'BENCH')
})
