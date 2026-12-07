import assert from 'node:assert/strict'
import test from 'node:test'
import { deskMenu, draftIsActive, gameIdFromRoute, inviteTokenFromRoute, menuSeasonTab, placeFromRoute, seasonIdFromRoute, teamTabs } from './menu.js'

const SEASON = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const TEAM = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'

function tab(menu, id) {
  return menu.find((item) => item.id === id)
}

test('the admin page is not a desk tab', () => {
  assert.equal(placeFromRoute('/admin'), 'admin')
  const menu = deskMenu({ place: 'admin' })
  assert.deepEqual(menu.map((item) => item.label), ['DASH'])
  assert.equal(menu[0].on, false)
})

test('an empty dash shows DASH and hides the season and the team', () => {
  const menu = deskMenu({ place: 'list' })
  assert.deepEqual(menu.map((item) => item.label), ['DASH'])
  assert.equal(menu[0].path, '/seasons')
  assert.equal(menu[0].on, true)
  assert.equal(menu[0].section, 'dashboard')
  assert.equal(tab(menu, 'team'), undefined)
  assert.equal(tab(menu, 'seasons'), undefined)
})

test('the open season lands on DASH', () => {
  const menu = deskMenu({ openSeasonId: SEASON, place: 'seasons', section: 'dashboard' })
  assert.equal(menu[0].path, `/seasons/${SEASON}`)
  assert.equal(menu[0].on, true)
  assert.equal(tab(menu, 'team'), undefined)
  assert.equal(tab(menu, 'seasons').on, false)
  assert.equal(tab(menu, 'seasons').section, 'recruiting')
  const fresh = deskMenu({ openSeasonId: SEASON, place: 'seasons' })
  assert.equal(fresh[0].on, true)
  assert.equal(tab(fresh, 'seasons').on, false)
})

test('a season with no team keeps the team tab hidden', () => {
  const menu = deskMenu({ openSeasonId: SEASON, place: 'seasons', section: 'schedule' })
  assert.equal(menu[0].on, false)
  assert.equal(tab(menu, 'team'), undefined)
  assert.equal(tab(menu, 'seasons').on, true)
  assert.equal(tab(menu, 'seasons').section, 'recruiting')
  const hidden = deskMenu({ openSeasonId: SEASON, place: 'seasons', section: 'schedule', showSeason: false })
  assert.equal(tab(hidden, 'seasons'), undefined)
})

test('the team tab uses this coach team name', () => {
  const menu = deskMenu({ openSeasonId: SEASON, teamId: TEAM, place: 'roster', teamName: 'WEST SIDE' })
  assert.equal(menu[1].label, 'WEST SIDE')
  assert.equal(menu[1].shrink, true)
  assert.equal(menu[1].path, `/teams/${TEAM}`)
  const idle = deskMenu({ openSeasonId: SEASON, place: 'seasons', section: 'dashboard' })
  assert.equal(tab(idle, 'team'), undefined)
})

test('TEAM opens the roster, and the clubhouse is a subtab', () => {
  const menu = deskMenu({ openSeasonId: SEASON, teamId: TEAM, place: 'roster' })
  assert.equal(menu[1].label, 'TEAM')
  assert.equal(menu[1].path, `/teams/${TEAM}`)
  assert.equal(menu[1].section, '')
  assert.equal(menu[1].on, true)
  assert.equal(menu[0].on, false)
  assert.equal(menu[2].on, false)
  const club = deskMenu({ openSeasonId: SEASON, teamId: TEAM, place: 'clubhouse' })
  assert.equal(club[1].on, true)
  assert.equal(club[1].path, `/teams/${TEAM}`)
  assert.deepEqual(teamTabs(TEAM).map((tab) => tab.label), ['ROSTER', 'HOME FIELD', 'CLUBHOUSE'])
  assert.equal(teamTabs(TEAM)[0].path, `/teams/${TEAM}`)
  assert.equal(teamTabs(TEAM)[1].path, `/teams/${TEAM}/field`)
  assert.equal(teamTabs(TEAM)[2].path, `/teams/${TEAM}/clubhouse`)
  const field = deskMenu({ openSeasonId: SEASON, teamId: TEAM, place: 'field' })
  assert.equal(field[1].on, true)
  assert.equal(field[1].path, `/teams/${TEAM}`)
})

test('a forming season opens DETAILS from the SEASON tab', () => {
  const menu = deskMenu({ openSeasonId: SEASON, place: 'seasons', section: 'details', forming: true })
  assert.equal(tab(menu, 'seasons').section, 'teams')
  assert.equal(tab(menu, 'seasons').on, true)
  assert.equal(menu[0].on, false)
  assert.equal(tab(menu, 'team'), undefined)
})

test('an active draft puts DRAFT on the SEASON tab', () => {
  const menu = deskMenu({ openSeasonId: SEASON, teamId: TEAM, place: 'draft', drafting: true })
  assert.equal(menu[2].on, true)
  assert.equal(menu[2].section, 'draft')
  assert.equal(menu[2].path, `/seasons/${SEASON}`)
  assert.equal(menu[0].on, false)
  const inside = deskMenu({ openSeasonId: SEASON, place: 'seasons', section: 'pool', drafting: true })
  assert.equal(tab(inside, 'seasons').section, 'draft')
  assert.equal(tab(inside, 'seasons').on, true)
  const idle = deskMenu({ openSeasonId: SEASON, place: 'seasons', section: 'details', drafting: false })
  assert.equal(tab(idle, 'seasons').section, 'recruiting')
  assert.equal(tab(idle, 'seasons').on, true)
})

test('a draft is active only while picks are still being made', () => {
  const season = { status: 'drafting' }
  assert.equal(draftIsActive({ status: 'forming' }, null), false)
  assert.equal(draftIsActive({ status: 'active' }, { order: ['a'], pick_index: 0 }), false)
  assert.equal(draftIsActive(season, null), true)
  assert.equal(draftIsActive(season, { order: ['a', 'b'], pick_index: 1 }), true)
  assert.equal(draftIsActive(season, { order: ['a', 'b'], pick_index: 2 }), false)
})

test('the recruiting route keeps the season tab on and names that season', () => {
  const menu = deskMenu({ openSeasonId: SEASON, place: 'recruiting', seasonName: 'SUMMER BLOCK' })
  assert.equal(menu[0].on, false)
  assert.equal(tab(menu, 'seasons').on, true)
  assert.equal(tab(menu, 'seasons').label, 'SUMMER BLOCK')
  assert.equal(tab(menu, 'seasons').shrink, true)
  assert.equal(tab(menu, 'seasons').section, 'recruiting')
  const unnamed = deskMenu({ openSeasonId: SEASON, place: 'recruiting' })
  assert.equal(tab(unnamed, 'seasons').label, 'SEASON')
  assert.equal(tab(unnamed, 'seasons').shrink, false)
})

test('messages keeps the season tab on', () => {
  const menu = deskMenu({ openSeasonId: SEASON, teamId: TEAM, place: 'messages', seasonName: 'FALL', teamName: 'WEST' })
  assert.deepEqual(menu.map((item) => item.on), [false, false, true])
  assert.equal(tab(menu, 'seasons').section, 'recruiting')
})

test('a game leaves the three tabs up and DASH returns to that season', () => {
  for (const place of ['matchup', 'report']) {
    const menu = deskMenu({ openSeasonId: SEASON, teamId: TEAM, place })
    assert.deepEqual(menu.map((item) => item.on), [false, false, false])
    assert.equal(menu[0].path, `/seasons/${SEASON}`)
    assert.equal(menu[0].section, 'dashboard')
    assert.equal(menu[1].path, `/teams/${TEAM}`)
    assert.equal(menu[1].label, 'TEAM')
  }
})

test('a deleted season drops its tab, and no open season uses the one still on the list', () => {
  const seasons = [{ id: SEASON, name: 'FALL' }]
  assert.equal(menuSeasonTab({ openSeasonId: SEASON, seasons }), SEASON)
  assert.equal(menuSeasonTab({ openSeasonId: SEASON, seasons: [], homeId: '' }), '')
  assert.equal(menuSeasonTab({ openSeasonId: '', seasons, homeId: SEASON }), SEASON)
  assert.equal(menuSeasonTab({ openSeasonId: '', seasons: [], homeId: '' }), '')
  assert.equal(menuSeasonTab({ openSeasonId: SEASON, seasons: [], joining: true }), SEASON)
})

test('routes name the place and the season', () => {
  const token = 'b'.repeat(64)
  assert.equal(placeFromRoute(`/invite/${token}`), 'invite')
  assert.equal(inviteTokenFromRoute(`/invite/${token.toUpperCase()}`), token)
  assert.equal(inviteTokenFromRoute('/invite/short'), '')
  assert.equal(placeFromRoute('/'), 'list')
  assert.equal(placeFromRoute('/seasons'), 'list')
  assert.equal(placeFromRoute(`/seasons/${SEASON}`), 'seasons')
  assert.equal(placeFromRoute(`/seasons/${SEASON}/draft`), 'draft')
  assert.equal(placeFromRoute(`/seasons/${SEASON}/recruiting`), 'recruiting')
  assert.equal(placeFromRoute(`/seasons/${SEASON}/messages`), 'messages')
  assert.equal(placeFromRoute(`/teams/${TEAM}`), 'roster')
  assert.equal(placeFromRoute(`/teams/${TEAM}/clubhouse`), 'clubhouse')
  assert.equal(placeFromRoute(`/teams/${TEAM}/field`), 'field')
  assert.equal(placeFromRoute(`/games/${TEAM}`), 'matchup')
  assert.equal(placeFromRoute(`/games/${TEAM}/report`), 'report')
  assert.equal(gameIdFromRoute(`/games/${TEAM}`), TEAM)
  assert.equal(gameIdFromRoute(`/games/${TEAM}/report`), TEAM)
  assert.equal(gameIdFromRoute(`/seasons/${SEASON}`), '')
  assert.equal(seasonIdFromRoute(`/seasons/${SEASON}`), SEASON)
  assert.equal(seasonIdFromRoute(`/seasons/${SEASON}/draft`), SEASON)
  assert.equal(seasonIdFromRoute(`/seasons/${SEASON}/recruiting`), SEASON)
  assert.equal(seasonIdFromRoute(`/seasons/${SEASON}/messages`), SEASON)
  assert.equal(seasonIdFromRoute(`/teams/${TEAM}`), '')
})
