import assert from 'node:assert/strict'
import test from 'node:test'
import { listedKid, listedStats } from './kid-open.js'

const RATINGS = {
  contact: 40,
  power: 55,
  eye: 61,
  speed: 48,
  glove: 70,
  arm: 33,
  stamina: 80,
}

test('a season kid keeps the roster ratings when the card differs', () => {
  const kid = listedKid({
    kids: [{
      id: 'roster',
      given_name: 'PAT',
      family_name: 'SMITH',
      nickname: 'PETE',
      sex: 'F',
      home_perk: 'moms_muffins',
      base_stats: RATINGS,
    }],
    cards: [{
      slots: [{
        player_id: 'roster',
        given_name: 'OTHER',
        family_name: 'NAME',
        sex: 'M',
        base_stats: { ...RATINGS, contact: 20 },
      }],
    }],
    id: 'roster',
    name: 'CLICKED NAME',
  })
  assert.equal(kid.id, 'roster')
  assert.equal(kid.name, 'PAT SMITH "PETE"')
  assert.equal(kid.sex, 'F')
  assert.equal(kid.perk, 'moms_muffins')
  assert.deepEqual(kid.stats, RATINGS)
})

test('a kid who is only on the lock card uses that card for the bars', () => {
  const kid = listedKid({
    kids: [],
    cards: [{
      slots: [{
        player_id: 'guest',
        given_name: 'GUEST',
        family_name: 'KID',
        sex: 'M',
        base_stats: { ...RATINGS, hidden: 99, flavor: 'nope' },
      }],
    }],
    id: 'guest',
    name: 'GUEST KID',
  })
  assert.equal(kid.name, 'GUEST KID')
  assert.equal(kid.sex, 'M')
  assert.equal(kid.perk, null)
  assert.deepEqual(kid.stats, RATINGS)
  assert.equal('hidden' in kid.stats, false)
})

test('a card without ratings does not invent bars', () => {
  const kid = listedKid({
    kids: [],
    cards: [{ slots: [{ player_id: 'guest', given_name: 'GUEST', family_name: 'KID', sex: 'X' }] }],
    id: 'guest',
    name: 'GUEST KID',
  })
  assert.equal(kid.stats, null)
  assert.equal(kid.sex, undefined)
  assert.equal(kid.name, 'GUEST KID')
})

test('a roster kid with no ratings does not borrow the card', () => {
  const kid = listedKid({
    kids: [{ id: 'roster', given_name: 'PAT', family_name: 'SMITH', sex: 'M' }],
    cards: [{ slots: [{ player_id: 'roster', sex: 'F', base_stats: RATINGS }] }],
    id: 'roster',
  })
  assert.equal(kid.stats, null)
  assert.equal(kid.sex, 'M')
  assert.equal(kid.name, 'PAT SMITH')
})

test('ratings outside 1 to 100 stay off the bars', () => {
  assert.equal(listedStats(null), null)
  assert.deepEqual(listedStats({ contact: 0, power: 101, eye: 1.5, speed: '40', glove: 40 }), { glove: 40 })
})
