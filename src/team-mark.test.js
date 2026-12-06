import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { markSrc, pngSize, rabbleMarkUrl, sideMark } from './team-mark.js'

test('a team mark has to be a 64 by 64 png', () => {
  const rabble = readFileSync(new URL('../public/marks/rabble.png', import.meta.url))
  assert.equal(rabble.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.deepEqual(pngSize(rabble), { width: 64, height: 64 })
  assert.equal(pngSize(new Uint8Array([1, 2, 3])), null)
  assert.equal(pngSize(rabble.subarray(0, 20)), null)
})

test('the neighborhood mark is a site file and a stored icon is a data url', () => {
  assert.equal(rabbleMarkUrl('/NineInnings/'), '/NineInnings/marks/rabble.png')
  assert.equal(rabbleMarkUrl('/'), '/marks/rabble.png')
  assert.equal(markSrc('abc'), 'data:image/png;base64,abc')
  assert.equal(markSrc(''), '')
})

test('a missing real club stays an empty frame and the rabble uses the shared mark', () => {
  const teams = [{ id: 'home', icon: 'abc' }]
  assert.equal(sideMark({ teamId: 'home', teams, practice: true }), 'data:image/png;base64,abc')
  assert.equal(sideMark({ teamId: 'home', teams: [{ id: 'home' }], practice: false }), '')
  assert.equal(sideMark({ teamId: 'away', teams, practice: true, base: '/' }), '/marks/rabble.png')
  assert.equal(sideMark({ teamId: 'away', teams, practice: false, base: '/' }), '')
})
