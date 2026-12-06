import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { PORTRAITS } from './portraits.js'
import { pickerPortraits, portraitGroups, portraitId, portraitMix, portraitUrl, visiblePortraits } from './kid-face.js'

const SAMPLE = [
  { id: 'girl-1', sex: 'F' },
  { id: 'girl-2', sex: 'F' },
  { id: 'boy-1', sex: 'M' },
]

test('the library is 400 pictures, half girls and half boys', () => {
  assert.equal(PORTRAITS.length, 400)
  assert.equal(new Set(PORTRAITS.map((row) => row.id)).size, 400)
  assert.equal(PORTRAITS.filter((row) => row.sex === 'F').length, 200)
  assert.equal(PORTRAITS.filter((row) => row.sex === 'M').length, 200)
  assert.equal(PORTRAITS[0].id, 'a001')
  assert.equal(PORTRAITS[0].sex, 'F')
  assert.equal(PORTRAITS[1].sex, 'M')
  assert.equal(PORTRAITS[199].id, 'b100')
  assert.equal(PORTRAITS[199].sex, 'M')
  assert.equal(PORTRAITS[200].id, 'c001')
  assert.equal(PORTRAITS[200].sex, 'F')
  assert.equal(PORTRAITS[399].id, 'c200')
  assert.equal(PORTRAITS[399].sex, 'M')
})

test('each picture file is a 64 by 64 png', () => {
  let bytes = 0
  for (const row of PORTRAITS) {
    const file = readFileSync(new URL(`../public/portraits/${row.id}.png`, import.meta.url))
    assert.equal(file.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(file.readUInt32BE(16), 64)
    assert.equal(file.readUInt32BE(20), 64)
    bytes += file.length
  }
  assert.equal(bytes, 993720)
})

test('a picture already on a kid in this season stays hidden until the library is used up', () => {
  const library = [
    { id: 'a001', sex: 'F' },
    { id: 'a002', sex: 'M' },
    { id: 'a003', sex: 'F' },
  ]
  const open = visiblePortraits(['a002', 'a003'], 'a001', library).map((row) => row.id)
  assert.deepEqual(open, ['a001'])
  const shared = visiblePortraits(['a001', 'a001'], 'a001', library).map((row) => row.id)
  assert.deepEqual(shared, ['a002', 'a003'])
  const full = visiblePortraits(['a001', 'a001', 'a002', 'a003'], 'a001', library).map((row) => row.id)
  assert.deepEqual(full, ['a001', 'a002', 'a003'])
})

test('a stored picture wins, and a missing one follows the sex', () => {
  assert.equal(portraitId({ id: 'kid', sex: 'F', portrait: 'boy-1' }, SAMPLE), 'boy-1')
  assert.equal(portraitId({ id: 'kid', sex: 'F', portrait: 'nope' }, SAMPLE), portraitId({ id: 'kid', sex: 'F' }, SAMPLE))
  assert.equal(portraitId({ id: 'kid', sex: 'M' }, SAMPLE), 'boy-1')
  assert.equal(portraitId({ id: 'kid', sex: 'F' }, SAMPLE).startsWith('girl'), true)
  assert.equal(portraitId({ id: 'kid', sex: 'F' }, SAMPLE), portraitId({ id: 'kid', sex: 'F' }, SAMPLE))
  assert.equal(portraitId({ id: 'kid', sex: 'X' }, SAMPLE), '')
  assert.equal(portraitMix('kid'), portraitMix('kid'))
})

test('a picture address stays under the site and refuses an unknown id', () => {
  assert.equal(portraitUrl('a001', '/NineInnings/'), '/NineInnings/portraits/a001.png')
  assert.equal(portraitUrl('a001', '/'), '/portraits/a001.png')
  assert.equal(portraitUrl('nope', '/'), '')
  assert.equal(portraitUrl('../a001', '/'), '')
})

test('the picker offers only this kid\'s sex', () => {
  const girls = portraitGroups('F', SAMPLE)
  const boys = portraitGroups('M', SAMPLE)
  assert.deepEqual(girls.map((group) => group[0]), ['GIRLS'])
  assert.deepEqual(boys.map((group) => group[0]), ['BOYS'])
  assert.equal(girls[0][1].length, 2)
  assert.equal(boys[0][1].length, 1)
  assert.deepEqual(portraitGroups('X', SAMPLE), [])
  assert.deepEqual(pickerPortraits('M', [], '', SAMPLE).map((row) => row.id), ['boy-1'])
  assert.deepEqual(
    pickerPortraits('F', ['girl-1', 'girl-1', 'girl-2'], 'girl-1', SAMPLE).map((row) => row.id),
    ['girl-1', 'girl-2'],
  )
  assert.deepEqual(
    pickerPortraits('F', ['girl-2', 'boy-1'], 'girl-1', SAMPLE).map((row) => row.id),
    ['girl-1'],
  )
})
