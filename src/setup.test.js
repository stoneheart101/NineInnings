import assert from 'node:assert/strict'
import test from 'node:test'
import { draftComplete, notReadyLine, setupRows, shouldAutoStart } from './setup.js'

const WEST = { id: 'west', name: 'WEST SIDE' }
const EAST = { id: 'east', name: 'EAST SIDE' }

test('a forming coach names a team before anything else', () => {
  const rows = setupRows({
    status: 'forming',
    commissioner: false,
    hasTeam: false,
    teamCount: 1,
    teams: [EAST],
  })
  assert.deepEqual(rows.map((row) => row.title), [
    'NAME YOUR TEAM (you)',
    'TEAMS JOINING (coaches)',
    'START THE DRAFT (commissioner)',
    'MAKE YOUR PICK (coaches)',
    'PLAY BALL (commissioner)',
  ])
  assert.equal(rows.some((row) => row.mark), false)
  assert.equal(rows[0].action, 'name')
  assert.equal(rows[0].label, 'SUBMIT')
  assert.equal(rows[0].waiting, false)
  assert.equal(rows.some((row) => row.id === 'invite'), false)
  assert.equal(rows[1].note, 'WAITING FOR MORE TEAMS TO JOIN')
  assert.equal(rows[1].waiting, true)
  assert.equal(rows[2].action, '')
  assert.equal(rows[2].waiting, true)
  assert.equal(rows[3].note, 'WAITING ON THE DRAFT')
  assert.equal(rows[3].action, '')
  assert.equal(rows[4].note, 'WAITING ON THE DRAFT')
  assert.equal(rows[4].waiting, true)
})

test('the commissioner sees who has not named a team on the open step', () => {
  assert.equal(notReadyLine([' ADA ', '', 'SAM@CLUB.ORG']), 'NOT READY: ADA, SAM@CLUB.ORG')
  assert.equal(notReadyLine([]), '')
  const waiting = setupRows({
    status: 'forming',
    commissioner: true,
    hasTeam: true,
    teamId: 'west',
    teamCount: 1,
    pending: ['ADA LOPEZ', 'SAM@CLUB.ORG'],
  })
  assert.equal(waiting.find((row) => row.id === 'teams').pending, 'NOT READY: ADA LOPEZ, SAM@CLUB.ORG')
  assert.equal(waiting.find((row) => row.id === 'draft').pending, '')
  const starting = setupRows({
    status: 'forming',
    commissioner: true,
    hasTeam: false,
    teamCount: 2,
    pending: ['YOU', 'SAM@CLUB.ORG'],
  })
  assert.equal(starting.find((row) => row.id === 'teams'), undefined)
  assert.equal(starting.find((row) => row.id === 'draft').pending, 'NOT READY: YOU, SAM@CLUB.ORG')
  assert.equal(starting.find((row) => row.id === 'draft').action, 'start')
  const guest = setupRows({
    status: 'forming',
    commissioner: false,
    hasTeam: true,
    teamCount: 1,
    pending: ['ADA LOPEZ'],
  })
  assert.equal(guest.find((row) => row.id === 'teams').pending, '')
})

test('a commissioner can start the draft before naming a team', () => {
  const rows = setupRows({
    status: 'forming',
    commissioner: true,
    hasTeam: false,
    teamCount: 2,
    teams: [WEST, EAST],
  })
  assert.deepEqual(rows.map((row) => row.id), ['name', 'invite', 'draft', 'pick', 'play'])
  assert.equal(rows[0].label, 'SUBMIT')
  assert.equal(rows[1].title, 'INVITE COACHES (commissioner)')
  assert.equal(rows[1].note, 'ANYONE WITH THIS LINK CAN JOIN.')
  assert.equal(rows[1].action, 'invite')
  assert.equal(rows[1].label, 'INVITE')
  assert.equal(rows[1].waiting, false)
  assert.equal(rows[2].title, 'START THE DRAFT (commissioner)')
  assert.equal(rows[2].action, 'start')
  assert.equal(rows[2].label, 'GO')
  assert.equal(rows[2].waiting, false)
})

test('one team leaves the draft waiting on more clubs', () => {
  const rows = setupRows({
    status: 'forming',
    commissioner: true,
    hasTeam: true,
    teamId: 'west',
    teamCount: 1,
    teams: [WEST],
  })
  assert.equal(rows[0].id, 'invite')
  assert.equal(rows[0].label, 'INVITE')
  assert.equal(rows[1].id, 'teams')
  assert.equal(rows[1].title, 'TEAMS JOINING (coaches)')
  assert.equal(rows[1].note, 'WAITING FOR MORE TEAMS TO JOIN')
  assert.equal(rows[1].action, '')
  assert.equal(rows[1].waiting, true)
  assert.equal(rows[2].action, '')
  assert.equal(rows[2].title, 'START THE DRAFT (commissioner)')
  assert.equal(rows[2].waiting, true)
})

test('two teams make starting the draft the open step', () => {
  const rows = setupRows({
    status: 'forming',
    commissioner: true,
    hasTeam: true,
    teamId: 'west',
    teamCount: 2,
    teams: [WEST, EAST],
  })
  assert.deepEqual(rows.map((row) => row.id), ['invite', 'draft', 'pick', 'play'])
  assert.equal(rows[0].action, 'invite')
  assert.equal(rows[1].action, 'start')
  assert.equal(rows[1].label, 'GO')
  assert.equal(rows[1].waiting, false)
})

test('a coach who is not on the clock still opens the draft', () => {
  const rows = setupRows({
    status: 'drafting',
    commissioner: false,
    hasTeam: true,
    teamId: 'west',
    teamCount: 2,
    teams: [WEST, EAST],
    draft: { pick_index: 0, order: ['east', 'west'] },
  })
  const pick = rows.find((row) => row.id === 'pick')
  assert.equal(rows.some((row) => row.id === 'invite'), false)
  assert.equal(pick.title, 'MAKE YOUR PICK (coaches)')
  assert.equal(pick.action, 'pick')
  assert.equal(pick.label, 'NEXT')
  assert.equal(pick.note, '')
  assert.equal(pick.waiting, false)
  assert.equal(rows.find((row) => row.id === 'play').note, 'WAITING ON THE DRAFT')
})

test('the coach on the clock gets the same draft link', () => {
  const rows = setupRows({
    status: 'drafting',
    hasTeam: true,
    teamId: 'west',
    teamCount: 2,
    teams: [WEST, EAST],
    draft: { pick_index: 1, order: ['east', 'west'] },
  })
  const pick = rows.find((row) => row.id === 'pick')
  assert.equal(pick.action, 'pick')
  assert.equal(pick.label, 'NEXT')
  assert.equal(pick.title, 'MAKE YOUR PICK (coaches)')
  assert.equal(pick.waiting, false)
})

test('a coach whose picks are done leaves that step off the list', () => {
  const rows = setupRows({
    status: 'drafting',
    hasTeam: true,
    teamId: 'west',
    teamCount: 2,
    teams: [WEST, EAST],
    draft: { pick_index: 1, order: ['west', 'east'] },
  })
  assert.equal(rows.some((row) => row.id === 'pick'), false)
  const play = rows.find((row) => row.id === 'play')
  assert.equal(play.note, 'WAITING ON THE DRAFT')
  assert.equal(play.action, '')
})

test('a finished draft starts on its own until that fails', () => {
  const quiet = setupRows({
    status: 'drafting',
    commissioner: true,
    hasTeam: true,
    teamId: 'west',
    teamCount: 2,
    teams: [WEST, EAST],
    draft: { pick_index: 2, order: ['west', 'east'] },
  })
  const play = quiet.find((row) => row.id === 'play')
  assert.equal(play.title, 'PLAY BALL (commissioner)')
  assert.equal(play.note, 'STARTING THE SEASON')
  assert.equal(play.action, '')
  assert.equal(play.waiting, false)

  const waiting = setupRows({
    status: 'drafting',
    commissioner: false,
    hasTeam: true,
    teamId: 'east',
    teamCount: 2,
    teams: [WEST, EAST],
    draft: { pick_index: 2, order: ['west', 'east'] },
  })
  const held = waiting.find((row) => row.id === 'play')
  assert.equal(held.title, 'PLAY BALL (commissioner)')
  assert.equal(held.note, '')
  assert.equal(held.action, '')
  assert.equal(held.waiting, true)

  const failed = setupRows({
    status: 'drafting',
    commissioner: true,
    hasTeam: true,
    teamId: 'west',
    teamCount: 2,
    teams: [WEST, EAST],
    draft: { pick_index: 2, order: ['west', 'east'] },
    startError: 'NEED AT LEAST TWO TEAMS',
  })
  const retry = failed.find((row) => row.id === 'play')
  assert.equal(retry.note, 'NEED AT LEAST TWO TEAMS')
  assert.equal(retry.action, 'play')
  assert.equal(retry.label, 'GO')
  assert.equal(retry.waiting, false)
  assert.equal(draftComplete({ pick_index: 2, order: ['west', 'east'] }), true)
  assert.equal(draftComplete({ pick_index: 1, order: ['west', 'east'] }), false)
})

test('an active season leaves the setup list empty', () => {
  const rows = setupRows({
    status: 'active',
    commissioner: true,
    hasTeam: true,
    teamId: 'west',
    teamCount: 2,
    teams: [WEST, EAST],
    draft: { pick_index: 2, order: ['west', 'east'] },
  })
  assert.deepEqual(rows, [])
})

test('a coach who missed the forming window cannot name a team', () => {
  const rows = setupRows({
    status: 'drafting',
    hasTeam: false,
    teamCount: 2,
    teams: [WEST, EAST],
    draft: { pick_index: 0, order: ['west', 'east'] },
  })
  assert.equal(rows[0].id, 'name')
  assert.equal(rows[0].title, 'NAME YOUR TEAM (you)')
  assert.equal(rows[0].action, '')
  assert.equal(rows[0].note, 'TEAMS JOIN WHILE THE SEASON IS FORMING')
  assert.equal(rows[0].waiting, true)
  const pick = rows.find((row) => row.id === 'pick')
  assert.equal(pick.action, 'pick')
  assert.equal(pick.label, 'NEXT')
})

test('the commissioner opens play ball once, and a stored failure stops that', () => {
  const draft = { pick_index: 2, order: ['west', 'east'] }
  assert.equal(shouldAutoStart({ status: 'drafting', commissioner: true, draft }), true)
  assert.equal(shouldAutoStart({ status: 'drafting', commissioner: false, draft }), false)
  assert.equal(shouldAutoStart({
    status: 'drafting',
    commissioner: true,
    draft,
    startError: 'THE RULES ARE NOT HERE',
  }), false)
  assert.equal(shouldAutoStart({
    status: 'drafting',
    commissioner: true,
    draft,
    playError: 'NEED AT LEAST TWO TEAMS',
  }), false)
  assert.equal(shouldAutoStart({ status: 'active', commissioner: true, draft }), false)
})
