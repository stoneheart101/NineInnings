import '@fontsource/vt323'
import './styles.css'
import { drawField } from './field.js'
import { createDesk } from './auth.js'
import { closeSeasonList, renderSeasons } from './screens/seasons.js'
import { closeDraft } from './screens/draft.js'
import { closeSeason } from './screens/season.js'
import { closeTeam, renderTeam } from './screens/team.js'
import { closeMessages } from './screens/messages.js'
import { mailWaiting } from './voicemail.js'
import { renderClubhouse } from './screens/clubhouse.js'
import { renderHomeField } from './screens/home-field.js'
import { closeMatchup, renderMatchup } from './screens/matchup.js'
import { renderReport } from './screens/report.js'
import { closeAdmin, renderAdmin } from './screens/admin.js'
import { closePopup } from './popup.js'
import { openSeasonPopup } from './open-season.js'
import { openJoinPopup } from './join-season.js'
import { routeFromHash } from './router.js'
import { deskMenu, gameIdFromRoute, menuSeasonTab, placeFromRoute, seasonIdFromRoute } from './menu.js'
import { joinableSeasons, ownedSeasonId, seasonsForCoach } from './coach-home.js'
import { inviteTokenFromRoute } from './menu.js'
import { peekInvite, rememberInvite, takeInvite } from './invite.js'
import { supabase } from './supabase.js'

const field = document.querySelector('#field')
const { prompt, setCoach, setTeam: paintTeam, setTabs, setMail, setInvite } = drawField(field, {
  onSignOut: async () => {
    const { error } = await supabase.auth.signOut()
    if (!error) return ''
    return (error.message || 'COULD NOT SIGN OUT.').toUpperCase()
  },
})

let coachName = ''
let headerTeamName = ''
let openSeasonLabel = ''
let coachSeasons = null
let coachJoins = []
let coachAdmin = false
let seasonsRequest = 0
let rememberedSeasonId = ''
let rememberedTeamId = ''
let drafting = false
let draftingSeasonId = ''
let forming = false
let formingSeasonId = ''
let nextSection = ''
let menuSection = ''
let pickActive = false
let openingActive = false

function openSeasonIdFor(route) {
  const place = placeFromRoute(route)
  if (place === 'list') return ''
  return seasonIdFromRoute(route) || rememberedSeasonId
}

function teamIdFor(route) {
  const openSeasonId = openSeasonIdFor(route)
  if (!openSeasonId || rememberedSeasonId !== openSeasonId) return ''
  return rememberedTeamId
}

function coachDetails() {
  const route = routeFromHash(window.location.hash)
  return {
    seasons: coachSeasons,
    joins: coachJoins,
    admin: coachAdmin,
    seasonId: openSeasonIdFor(route),
    onPickSeason(season) {
      const current = openSeasonIdFor(routeFromHash(window.location.hash))
      if (season.id !== current) nextSection = 'dashboard'
      go(`/seasons/${season.id}`)
    },
    onOpen() {
      refreshSeasons()
    },
    onOpenSeason({ reopen }) {
      openSeasonPopup({
        onOpened(id) {
          if (id) go(`/seasons/${id}`)
          else renderDesk()
        },
        onBack() {
          reopen?.()
        },
      })
    },
    onJoin({ seasons, reopen }) {
      openJoinPopup({
        seasons,
        onJoin(season) {
          nextSection = 'dashboard'
          go(`/seasons/${season.id}`)
        },
        onCancel() {
          reopen?.()
        },
      })
    },
    onAdmin() {
      go('/admin')
    },
  }
}

function assignDrafting(seasonId, active) {
  const nextId = seasonId || ''
  const next = Boolean(nextId && active)
  if (next === drafting && nextId === draftingSeasonId) return false
  drafting = next
  draftingSeasonId = nextId
  return true
}

function assignForming(seasonId, active) {
  const nextId = seasonId || ''
  const next = Boolean(nextId && active)
  if (next === forming && nextId === formingSeasonId) return false
  forming = next
  formingSeasonId = nextId
  return true
}

function setTeam(info) {
  paintTeam(info)
  const next = String(info?.name || '').trim()
  if (next === headerTeamName) return
  headerTeamName = next
  if (coachName) applyTabs()
}

let mailRoom = null
let mailSeason = ''
let mailToken = 0
let inviteRoom = null
let inviteUser = ''
let inviteNotice = ''
let redeeming = ''

function openMessages() {
  const id = openSeasonIdFor(routeFromHash(window.location.hash))
  if (id) go(`/seasons/${id}/messages`)
}

function openInvites(seasons) {
  openJoinPopup({
    seasons,
    onJoin(season) {
      nextSection = 'dashboard'
      go(`/seasons/${season.id}`)
    },
  })
}

function watchInvites(userId) {
  const next = userId || ''
  if (next === inviteUser && (next ? inviteRoom : !inviteRoom)) return
  if (inviteRoom) supabase.removeChannel(inviteRoom)
  inviteRoom = null
  inviteUser = next
  if (!next) return
  const channel = supabase.channel(`invites:${next}`)
  channel.on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'season_invite_notices',
    filter: `user_id=eq.${next}`,
  }, () => {
    refreshSeasons()
  })
  inviteRoom = channel.subscribe()
}

function watchMail(seasonId) {
  const next = seasonId || ''
  if (next === mailSeason && (next ? mailRoom : !mailRoom)) return
  if (mailRoom) supabase.removeChannel(mailRoom)
  mailRoom = null
  mailSeason = next
  if (!next) return
  const channel = supabase.channel(`mail:${next}`)
  const ping = () => {
    refreshMail()
  }
  channel.on('postgres_changes', { event: '*', schema: 'public', table: 'voicemails', filter: `season_id=eq.${next}` }, ping)
  channel.on('postgres_changes', { event: '*', schema: 'public', table: 'trades', filter: `season_id=eq.${next}` }, ping)
  mailRoom = channel.subscribe()
}

async function refreshMail() {
  const token = mailToken + 1
  mailToken = token
  const seasonId = openSeasonIdFor(routeFromHash(window.location.hash))
  if (!coachName || !seasonId) {
    watchMail('')
    setMail(false, openMessages)
    return
  }
  watchMail(seasonId)
  const session = await supabase.auth.getSession()
  if (token !== mailToken) return
  const userId = session.data.session?.user?.id || ''
  if (!userId) {
    setMail(false, openMessages)
    return
  }
  const [messages, trades] = await Promise.all([
    supabase.from('voicemails').select('to_coach, heard_at').eq('season_id', seasonId).eq('to_coach', userId).is('heard_at', null),
    supabase.from('trades').select('to_coach, status').eq('season_id', seasonId).eq('to_coach', userId).eq('status', 'open'),
  ])
  if (token !== mailToken) return
  setMail(
    mailWaiting(messages.error ? [] : messages.data, trades.error ? [] : trades.data, userId),
    openMessages,
  )
}

function leaveToDash(seasonId) {
  const route = routeFromHash(window.location.hash)
  const gone = seasonId || seasonIdFromRoute(route) || rememberedSeasonId
  if (gone && Array.isArray(coachSeasons)) {
    coachSeasons = coachSeasons.filter((season) => season.id !== gone)
  }
  if (gone && formingSeasonId === gone) assignForming('', false)
  if (gone && draftingSeasonId === gone) assignDrafting('', false)
  rememberedSeasonId = ''
  rememberedTeamId = ''
  openSeasonLabel = ''
  nextSection = ''
  menuSection = ''
  headerTeamName = ''
  setTeam(null)
  applyTabs()
  go('/seasons')
  refreshSeasons()
}

function applyTabs() {
  if (!coachName) return
  const route = routeFromHash(window.location.hash)
  const place = placeFromRoute(route)
  const openSeasonId = openSeasonIdFor(route)
  if (place === 'list') menuSection = ''
  const section = place === 'draft' ? 'draft' : place === 'recruiting' ? 'recruiting' : place === 'seasons' ? (nextSection || menuSection || 'dashboard') : ''
  const joining = openSeasonId !== '' && openSeasonId === formingSeasonId && forming
  const seasonTabId = menuSeasonTab({
    openSeasonId,
    seasons: coachSeasons || [],
    joining,
    homeId: ownedSeasonId(coachSeasons),
  })
  const seasonRow = (coachSeasons || []).find((season) => season.id === seasonTabId)
  const seasonName = seasonRow?.name || (seasonTabId && seasonTabId === rememberedSeasonId ? openSeasonLabel : '')
  const items = deskMenu({
    openSeasonId: seasonTabId,
    teamId: seasonTabId ? teamIdFor(route) : '',
    place,
    section,
    seasonName,
    teamName: headerTeamName,
    showSeason: Boolean(seasonTabId),
    drafting: seasonTabId !== '' && seasonTabId === draftingSeasonId && drafting,
    forming: seasonTabId !== '' && seasonTabId === formingSeasonId && forming,
  })
  setTabs(items.map((item) => ({
    label: item.label,
    shrink: item.shrink,
    on: item.on,
    disabled: item.disabled,
    onClick() {
      if (item.disabled || item.on) return
      if (item.section) nextSection = item.section
      go(item.path)
    },
  })))
}

function onDrafting(seasonId, active) {
  if (!assignDrafting(seasonId, active)) return
  applyTabs()
}

function onDesk(ctx) {
  const seasonId = ctx?.seasonId || ''
  const teamId = ctx?.teamId || ''
  if (ctx && Object.hasOwn(ctx, 'seasonName')) openSeasonLabel = String(ctx.seasonName || '')
  const reported = ctx != null && Object.hasOwn(ctx, 'drafting')
  const draftChanged = reported
    ? assignDrafting(seasonId, ctx.drafting)
    : seasonId !== rememberedSeasonId
      ? assignDrafting(seasonId, false)
      : false
  const reportedForming = ctx != null && Object.hasOwn(ctx, 'forming')
  const formingChanged = reportedForming
    ? assignForming(seasonId, ctx.forming)
    : seasonId !== rememberedSeasonId
      ? assignForming(seasonId, false)
      : false
  const reportedSection = ctx != null && Object.hasOwn(ctx, 'section')
  const section = reportedSection ? String(ctx.section || '') : menuSection
  const sectionChanged = section !== menuSection
  if (seasonId === rememberedSeasonId && teamId === rememberedTeamId && !draftChanged && !formingChanged && !sectionChanged) return
  rememberedSeasonId = seasonId
  rememberedTeamId = teamId
  if (reportedSection) menuSection = section
  applyTabs()
  setCoach(coachName, coachDetails())
  if (seasonId && Array.isArray(coachSeasons) && !coachSeasons.some((season) => season.id === seasonId)) refreshSeasons()
}

async function refreshSeasons() {
  const request = ++seasonsRequest
  const session = await supabase.auth.getSession()
  if (request !== seasonsRequest) return
  const userId = session.data.session?.user?.id
  if (!userId) {
    coachSeasons = []
    coachJoins = []
    coachAdmin = false
    watchInvites('')
    if (coachName) {
      setCoach(coachName, coachDetails())
      setInvite([])
    }
    return
  }
  watchInvites(userId)
  const [seasons, teams, admin, invites] = await Promise.all([
    supabase.from('seasons').select('id, name, status, commissioner_id').order('created_at', { ascending: false }),
    supabase.from('teams').select('season_id').eq('coach_id', userId),
    supabase.rpc('caller_is_admin'),
    supabase.rpc('my_season_invites'),
  ])
  if (request !== seasonsRequest) return
  coachAdmin = admin.data === true
  if (seasons.error || teams.error) {
    if (coachName) {
      setCoach(coachName, coachDetails())
      setInvite(coachJoins, openInvites)
    }
    return
  }
  const teamSeasonIds = (teams.data || []).map((row) => row.season_id)
  const listed = seasons.data || []
  const invitedIds = invites.error ? [] : (invites.data || []).map((row) => row.id)
  coachSeasons = seasonsForCoach(listed, userId, teamSeasonIds).map((row) => ({
    id: row.id,
    name: row.name,
    status: String(row.status || '').toUpperCase(),
  }))
  coachJoins = joinableSeasons(listed, userId, teamSeasonIds, invitedIds).map((row) => ({
    id: row.id,
    name: row.name,
    status: String(row.status || '').toUpperCase(),
  }))
  if (coachName) {
    setCoach(coachName, coachDetails())
    setInvite(coachJoins, openInvites)
    applyTabs()
  }
}

async function redeemInvite(token) {
  const cleaned = String(token || '').trim().toLowerCase()
  if (!cleaned || redeeming === cleaned) return
  redeeming = cleaned
  prompt.replaceChildren()
  const note = document.createElement('p')
  note.textContent = 'OPENING THE INVITE'
  prompt.append(note)
  const { data, error } = await supabase.rpc('redeem_season_invite', { token: cleaned })
  redeeming = ''
  if (!coachName) return
  if (error || !data) {
    inviteNotice = (error?.message || 'THAT INVITE IS NOT HERE').toUpperCase()
    go('/seasons')
    refreshSeasons()
    return
  }
  takeInvite(window.sessionStorage)
  inviteNotice = ''
  nextSection = 'dashboard'
  refreshSeasons()
  go(`/seasons/${data}`)
}

async function openActiveSeason() {
  prompt.classList.remove('sign-in')
  prompt.replaceChildren()
  setCoach(coachName, coachDetails())
  applyTabs()
  await refreshSeasons()
  if (!coachName) return
  const route = routeFromHash(window.location.hash)
  if (route !== '/' && route !== '/seasons') {
    renderDesk()
    return
  }
  const id = ownedSeasonId(coachSeasons)
  if (id) go(`/seasons/${id}`)
  else renderDesk()
}

function renderDesk() {
  prompt.classList.remove('sign-in')
  closePopup()
  closeDraft()
  closeTeam()
  closeMatchup()
  closeMessages()
  closeAdmin()
  if (!coachName) {
    const pending = inviteTokenFromRoute(routeFromHash(window.location.hash))
    if (pending) rememberInvite(pending, window.sessionStorage)
    closeSeason()
    closeSeasonList()
    setCoach('')
    setTeam(null)
    return
  }
  const route = routeFromHash(window.location.hash)
  const place = placeFromRoute(route)
  if (place === 'invite') {
    setCoach(coachName, coachDetails())
    applyTabs()
    redeemInvite(inviteTokenFromRoute(route))
    return
  }
  if (place === 'admin') {
    setCoach(coachName, coachDetails())
    applyTabs()
    renderAdmin(prompt, {
      openSeasonId: rememberedSeasonId,
      onRefuse() {
        go('/seasons')
      },
      onDeleted(seasonId) {
        if (seasonId && seasonId === rememberedSeasonId) leaveToDash(seasonId)
        else refreshSeasons()
      },
    })
    return
  }
  if (place === 'list') setTeam(null)
  else paintTeam(null)
  setCoach(coachName, coachDetails())
  applyTabs()
  refreshMail()
  if (place === 'list' || place === 'seasons' || place === 'draft' || place === 'recruiting' || place === 'messages') {
    const section = place === 'draft' ? 'draft' : place === 'recruiting' ? 'recruiting' : place === 'messages' ? 'messages' : nextSection
    nextSection = ''
    if (section) menuSection = section
    const notice = inviteNotice
    inviteNotice = ''
    renderSeasons(prompt, {
      seasonId: seasonIdFromRoute(route),
      notice,
      section,
      onOpen: (id) => go(`/seasons/${id}`),
      onOpenSeason() {
        openSeasonPopup({
          onOpened(id) {
            if (id) go(`/seasons/${id}`)
            else renderDesk()
          },
        })
      },
      onOpenDraft: () => go(`/seasons/${seasonIdFromRoute(route)}/draft`),
      onOpenGame: (id) => go(`/games/${id}`),
      onOpenReport: (id) => go(`/games/${id}/report`),
      onOpenTeam: (id) => go(`/teams/${id}`),
      onLeave: (seasonId) => {
        leaveToDash(seasonId)
      },
      setTeam,
      onDesk,
      onDrafting,
      onMail: refreshMail,
      onSection(id) {
        const current = routeFromHash(window.location.hash)
        const sid = seasonIdFromRoute(current)
        if (!sid) return
        if (id === 'messages') {
          if (placeFromRoute(current) !== 'messages') go(`/seasons/${sid}/messages`)
          return
        }
        if (placeFromRoute(current) === 'messages') {
          nextSection = id
          go(`/seasons/${sid}`)
        }
      },
    })
    return
  }
  closeSeason()
  closeSeasonList()
  if (place === 'report') {
    renderReport(prompt, { gameId: gameIdFromRoute(route), setTeam, onDesk })
    return
  }
  if (place === 'matchup') {
    renderMatchup(prompt, { gameId: gameIdFromRoute(route), setTeam, onDesk })
    return
  }
  if (place === 'clubhouse') {
    const teamId = route.slice('/teams/'.length, -'/clubhouse'.length)
    renderClubhouse(prompt, {
      teamId,
      setTeam,
      onDesk,
      onLeave: (seasonId) => leaveToDash(seasonId),
      onOpen(tab) {
        openTeamTab(teamId, tab)
      },
    })
    return
  }
  if (place === 'field') {
    const teamId = route.slice('/teams/'.length, -'/field'.length)
    renderHomeField(prompt, {
      teamId,
      setTeam,
      onDesk,
      onLeave: (seasonId) => leaveToDash(seasonId),
      onOpen(tab) {
        openTeamTab(teamId, tab)
      },
    })
    return
  }
  if (place === 'roster') {
    const teamId = route.slice('/teams/'.length)
    renderTeam(prompt, {
      teamId,
      setTeam,
      onDesk,
      onLeave: (seasonId) => leaveToDash(seasonId),
      onOpen(tab) {
        openTeamTab(teamId, tab)
      },
    })
  }
}

function openTeamTab(teamId, tab) {
  if (tab === 'clubhouse') go(`/teams/${teamId}/clubhouse`)
  else if (tab === 'field') go(`/teams/${teamId}/field`)
  else go(`/teams/${teamId}`)
}

function go(path) {
  const next = `#${path}`
  if (window.location.hash === next) renderDesk()
  else window.location.hash = next
}

const desk = createDesk(prompt, {
  setTabs,
  onNamed(name) {
    coachName = name
    if (routeFromHash(window.location.hash) == null) {
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`)
    }
    const route = routeFromHash(window.location.hash)
    const pending = inviteTokenFromRoute(route) || peekInvite(window.sessionStorage)
    if (pending && !inviteTokenFromRoute(route)) {
      pickActive = true
      redeemInvite(pending)
      return
    }
    if (inviteTokenFromRoute(route)) {
      pickActive = true
      renderDesk()
      refreshSeasons()
      return
    }
    const landing = !pickActive && (route === '/' || route === '/seasons')
    pickActive = true
    if (landing) {
      openingActive = true
      openActiveSeason().finally(() => {
        openingActive = false
      })
      return
    }
    if (openingActive) return
    renderDesk()
    refreshSeasons()
  },
})

window.addEventListener('hashchange', () => {
  const pending = inviteTokenFromRoute(routeFromHash(window.location.hash))
  if (pending) rememberInvite(pending, window.sessionStorage)
  renderDesk()
})

const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
const queryParams = new URLSearchParams(window.location.search)
const oauthError = hashParams.get('error_description') || queryParams.get('error_description') || hashParams.get('error') || queryParams.get('error') || ''
if (oauthError && routeFromHash(window.location.hash) == null) {
  desk.note(oauthError.replace(/\+/g, ' ').toUpperCase())
}

supabase.auth.onAuthStateChange((event, session) => {
  window.setTimeout(() => {
    if (event === 'SIGNED_OUT') {
      coachName = ''
      openSeasonLabel = ''
      coachSeasons = null
      coachJoins = []
      seasonsRequest += 1
      rememberedSeasonId = ''
      rememberedTeamId = ''
      drafting = false
      draftingSeasonId = ''
      forming = false
      formingSeasonId = ''
      nextSection = ''
      menuSection = ''
      pickActive = false
      openingActive = false
      closeDraft()
      closeTeam()
      closeSeason()
      closeSeasonList()
      closeMatchup()
      closeMessages()
      closeAdmin()
      closePopup()
      coachAdmin = false
      mailToken += 1
      watchMail('')
      watchInvites('')
      setMail(false)
      setInvite([])
      inviteNotice = ''
      setTeam(null)
      setCoach('')
    }
    desk.onEvent(event, session)
  }, 0)
})

const { data } = await supabase.auth.getSession()
{
  const url = new URL(window.location.href)
  const route = routeFromHash(url.hash)
  const pendingInvite = inviteTokenFromRoute(route)
  if (pendingInvite) rememberInvite(pendingInvite, window.sessionStorage)
  url.searchParams.delete('error')
  url.searchParams.delete('error_code')
  url.searchParams.delete('error_description')
  if (route == null || url.hash === '' || url.hash === '#') url.hash = '#/'
  const search = url.searchParams.toString()
  const next = `${url.pathname}${search ? `?${search}` : ''}${url.hash}`
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`
  if (next !== current) history.replaceState(null, '', next)
}
if (!data.session) desk.onEvent('INITIAL_SESSION', null)
