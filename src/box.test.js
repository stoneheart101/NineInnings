import assert from 'node:assert/strict'
import test from 'node:test'
import { battingTotal, boxCsv, boxScore, csvFileName, teamDoublePlays, usedGroups } from './box.js'
import { scoreNumberClass, scoreTone } from './summary.js'

const AWAY = 'away-team'
const HOME = 'home-team'

function result() {
  return {
    innings: [
      { inning: 1, away: 0, home: 1 },
      { inning: 9, away: 2, home: null },
    ],
    away: { team_id: AWAY, name: '  VISITORS ', runs: 2, hits: 4, errors: 1 },
    home: { team_id: HOME, name: 'HOME', runs: 1, hits: 3, errors: 0 },
    lines: [
      { team_id: HOME, name: 'Pat', ab: 3, h: 1, r: 1, rbi: 0, bb: 0, k: 1, outs: 0 },
      { team_id: AWAY, name: 'Sam', ab: 4, h: 2, r: 2, rbi: 1, bb: 1, k: 0, outs: 2 },
    ],
  }
}

test('the line score keeps each inning and the totals', () => {
  const box = boxScore(result())
  assert.deepEqual(box.innings, [1, 9])
  assert.deepEqual(box.sides[0], { team_id: AWAY, name: 'VISITORS', marks: ['0', '2'], runs: 2, hits: 4, errors: 1, lob: null })
  assert.equal(box.sides[1].marks[1], 'x')
  assert.deepEqual(box.groups.map((group) => group.name), ['VISITORS', 'HOME'])
  assert.equal(box.groups[0].team_id, AWAY)
  assert.equal(box.sides[0].lob, null)
  assert.deepEqual(box.groups[0].batting[0], {
    team_id: AWAY, player_id: '', name: 'Sam', g: 1, ab: 4, h: 2, r: 2, rbi: 1, bb: 1, k: 0, avg: '.500', obp: '.600',
  })
  assert.deepEqual(box.groups[0].pitching[0], {
    team_id: AWAY, player_id: '', name: 'Sam', ip: '0.2', h: null, r: null, er: null, bb: null, k: null, era: null,
  })
  assert.equal(box.groups[0].defense, null)
  assert.equal(box.groups[1].pitching.length, 0)
})

test('a line without a team stays in one grid', () => {
  const game = result()
  game.lines[0].team_id = 'other'
  game.lines[1].team_id = 'other'
  const box = boxScore(game)
  assert.equal(box.groups.length, 1)
  assert.equal(box.groups[0].name, 'THE LINE')
  assert.equal(box.groups[0].batting.length, 2)
})

test('a broken line does not become a grid', () => {
  const game = result()
  game.lines[0].h = '1'
  assert.equal(boxScore(game), null)
})

test('used items stay with the team that packed them', () => {
  const groups = usedGroups([
    { team_id: HOME, name: ' ICE POPS ' },
    { team_id: AWAY, name: 'TARP AND CHALK' },
    { team_id: HOME, name: '' },
  ], result())
  assert.deepEqual(groups, [
    { id: AWAY, name: 'VISITORS', items: [{ name: 'TARP AND CHALK', kid: '' }] },
    { id: HOME, name: 'HOME', items: [{ name: 'ICE POPS', kid: '' }, { name: 'ITEM', kid: '' }] },
  ])
})

test('this coach is blue on the line and a zero is dim', () => {
  assert.equal(scoreTone(HOME, HOME, AWAY, HOME), 'recap-mine')
  assert.equal(scoreTone(AWAY, HOME, AWAY, HOME), 'recap-foe')
  assert.equal(scoreTone(AWAY, 'stranger', AWAY, HOME), '')
  assert.equal(scoreTone('', HOME, AWAY, HOME), '')
  assert.equal(scoreNumberClass(0), 'score-n score-zero')
  assert.equal(scoreNumberClass('0'), 'score-n score-zero')
  assert.equal(scoreNumberClass('x'), 'score-n')
  assert.equal(scoreNumberClass(2), 'score-n')
})

test('the export lists the score grid and each stat grid', () => {
  const game = result()
  game.away.name = 'Visitors, Jr'
  assert.equal(csvFileName(game), 'VISITORS-JR-VS-HOME.csv')
  assert.equal(boxCsv(game), [
    ',1,9,R,H,E',
    '"Visitors, Jr",0,2,2,4,1',
    'HOME,1,x,1,3,0',
    '',
    '"Visitors, Jr"',
    'BATTING',
    ',G,AB,H,R,RBI,BB,K,AVG,OBP',
    'Sam,1,4,2,2,1,1,0,.500,.600',
    'TOTAL,1,4,2,2,1,1,0,.500,.600',
    'PITCHING',
    ',IP,H,R,ER,BB,K,ERA',
    'Sam,0.2,-,-,-,-,-,-',
    '',
    'HOME',
    'BATTING',
    ',G,AB,H,R,RBI,BB,K,AVG,OBP',
    'Pat,1,3,1,1,0,0,1,.333,.333',
    'TOTAL,1,3,1,1,0,0,1,.333,.333',
    '',
  ].join('\n'))
  game.lines[0].h = '1'
  assert.equal(boxCsv(game), '')
})

test('a detailed line separates pitching and defense and keeps the team left on base', () => {
  const game = result()
  game.away.lob = 6
  game.home.lob = 4
  game.lines[0] = {
    team_id: HOME, player_id: 'pat', name: 'Pat',
    ab: 3, h: 1, r: 1, rbi: 0, bb: 0, k: 1, outs: 0,
    po: 2, a: 1, e: 0, dp: 1, ph: 0, pr: 0, per: 0, pbb: 0, pk: 0,
  }
  game.lines[1] = {
    team_id: AWAY, player_id: 'sam', name: 'Sam',
    ab: 4, h: 2, r: 2, rbi: 1, bb: 1, k: 0, outs: 6,
    po: 1, a: 2, e: 1, dp: 0, ph: 5, pr: 3, per: 2, pbb: 1, pk: 4,
  }
  const box = boxScore(game)
  assert.equal(box.sides[0].lob, 6)
  assert.equal(box.sides[1].lob, 4)
  assert.equal(box.groups[0].defenseTotal.po, 1)
  assert.equal(box.groups[0].defenseTotal.e, 1)
  assert.equal(box.groups[0].pitching[0].era, '9.00')
  assert.equal(box.groups[0].pitching[0].h, 5)
  assert.equal(box.groups[1].defense[0].po, 2)
  assert.equal(box.groups[0].defenseTotal.dp, 0)
  assert.equal(box.groups[1].defenseTotal.dp, 0)
  assert.equal(box.groups[0].battingTotal.g, 1)
  assert.equal(box.groups[0].battingTotal.h, 2)
  game.home.dp = 1
  assert.equal(boxScore(game).groups[1].defenseTotal.dp, 1)
  assert.equal(boxCsv(game).includes(',1,9,R,H,E,LOB'), true)
  assert.equal(boxCsv(game).includes('DEFENSE'), true)
  assert.equal(boxCsv(game).includes('TOTAL,1,2,1,0'), true)
  assert.equal(boxCsv(game).includes('Sam,2,5,3,2,1,4,9.00'), true)
})

test('a team double play is the event, and the batting total is one game', () => {
  assert.equal(teamDoublePlays([{ dp: 1 }, { dp: 1 }, { dp: 1 }], null), 1)
  assert.equal(teamDoublePlays([{ dp: 3 }, { dp: 3 }, { dp: 3 }], 2), 2)
  const rows = [
    { team_id: 'west', ab: 3, h: 1, r: 1, rbi: 0, bb: 0, k: 1 },
    { team_id: 'west', ab: 4, h: 2, r: 0, rbi: 2, bb: 1, k: 0 },
  ]
  const total = battingTotal(rows, 'west')
  assert.equal(total.g, 1)
  assert.equal(total.ab, 7)
  assert.equal(total.h, 3)
  assert.equal(total.rbi, 2)
  assert.equal(total.avg, '.429')
  assert.equal(total.obp, '.500')
})

test('a game with no packed items has no used list', () => {
  assert.deepEqual(usedGroups([], result()), [])
  assert.deepEqual(usedGroups(null, result()), [])
})
