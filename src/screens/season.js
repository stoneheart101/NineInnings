import { supabase } from '../supabase.js'
import { clipboardMarks } from '../hidden-stats.js'
import { kidStatGrid } from '../stat-color.js'
import { clockLabel, clockLabel12, dayKey, deskForecast, weatherReport } from '../forecast.js'
import { gameOpens, nextScheduleView, scheduleDays } from '../schedule-view.js'
import { neighborhoodPlayLabel, practiceGate } from '../practice-wait.js'
import { draftIsActive } from '../menu.js'
import { forfeitCall } from '../forfeit.js'
import { gameKind, historyPage, playedGames, playedScore, vsSides } from '../played.js'
import { practiceStanding, rankStandings } from '../standings.js'
import { closeDraft, renderDraft } from './draft.js'
import { closeMessages, renderMessages } from './messages.js'
import { barActions, closePopup, mountPopup, popupKind } from '../popup.js'
import { sameSeasonName } from '../season-name.js'
import { lockStatus, nextOfficial } from '../next-game.js'
import { draftComplete as draftIsComplete, setupRows, shouldAutoStart } from '../setup.js'
import { canEnterSeason, dashboardShows, seasonSubtabs, showRecruitingTab } from '../season-view.js'
import { bindChanges, seasonPendingChanges, seasonReadyChanges } from '../live.js'
import { openChores } from '../chores.js'
import { filledNine, filledOrder } from '../nine.js'
import { WHY, deleteReason, scrimmageReason } from '../why.js'
import { bidSteps, recruitPrice } from '../recruit-price.js'
import { countdownFromStamp, stampTurn, turnHoursLabel, windowFace } from '../turn-clock.js'
import { coachesWaiting, compareRecruits, highBidNote, leaveLabel, tryoutWaitLine } from '../recruit-board.js'
import { bidHistoryLines } from '../bid-history.js'
import { heldPurse, tradeHold } from '../held-purse.js'
import { placeLine, placeStake, rewardVersions, rewardsReady, sideOf } from '../game-purse.js'
import { nameClass, perkHelp, perkLine, withHomeStar } from '../home-perk.js'
import { CLUB_NAME_ERROR, CLUB_NAME_LIMIT, cleanClubName, clubNameOk } from '../club-name.js'
import { kidNameButton, markSeenCard, showKidPopup } from '../kid-details.js'
import { kidBlurb, saveKidPortrait, seasonPortraits } from '../kid-face.js'
import { gameMarks } from '../team-mark.js'
import { teamBoards } from '../teams-board.js'
import { filterBar, sortedByStat, statSortRow } from '../stat-sort.js'
import { contentSkeleton } from '../skeleton.js'
import { invitePack, inviteShareText, inviteUrl, renderInviteCard, splitEmails, emailOk } from '../invite.js'

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function counted(value, one, many) {
  return `${value} ${value === 1 ? one : many}`
}

function draftComplete(season, draft) {
  return season?.status === 'drafting' && draftIsComplete(draft)
}

const SEASON_COLUMNS = 'id, name, commissioner_id, status, official_weekdays, practice_every_days, weeks, draft_rounds, roster_cap, dev_mode, interaction_any_time, window_start_minute, window_end_minute, interaction_timezone, turn_hours'
const SEASON_COLUMNS_PLAIN = 'id, name, commissioner_id, status, official_weekdays, practice_every_days, weeks, draft_rounds, roster_cap, dev_mode, start_error'

let seasonRoom = null
let seasonTick = null
let seasonPendingRoom = null

export function closeSeason() {
  for (const current of [seasonRoom, seasonPendingRoom]) {
    if (current) supabase.removeChannel(current)
  }
  seasonRoom = null
  seasonPendingRoom = null
  if (seasonTick) clearInterval(seasonTick)
  seasonTick = null
}

function statusLabel(season, draft) {
  if (draftComplete(season, draft)) return 'THE DRAFT IS COMPLETE'
  return season.status.toUpperCase()
}

function fact(label, value) {
  const row = el('div', 'fact')
  row.append(el('span', 'fact-label', label), el('span', '', value))
  return row
}

function practiceValue(season) {
  if (season?.dev_mode) return 'UNLIMITED'
  const count = Number(season?.practice_every_days)
  return count === 1 ? 'EVERY DAY' : `EVERY ${count} DAYS`
}

function commissionerName(season) {
  const row = Array.isArray(season?.commissioner) ? season.commissioner[0] : season?.commissioner
  const name = typeof row?.coach_name === 'string' ? row.coach_name.trim() : ''
  return (name || 'COACH').toUpperCase()
}

function weeksValue(weeks) {
  const count = Number(weeks)
  return count === 1 ? '1 WEEK' : `${count} WEEKS`
}

function roundsValue(rounds) {
  const count = Number(rounds)
  return count === 1 ? '1 ROUND' : `${count} ROUNDS`
}

function chosenSection(section) {
  if (section === 'dashboard' || section === 'schedule' || section === 'pool' || section === 'draft' || section === 'recruiting' || section === 'teams' || section === 'messages') return section
  if (section === 'details' || section === 'season') return 'teams'
  return ''
}

function shownSection(section, draftingNow) {
  if (section === 'schedule' && draftingNow) return 'draft'
  if (section === 'draft' && !draftingNow) return 'schedule'
  return section || 'dashboard'
}

export function renderSeason(host, { seasonId, section, onOpenDraft, onOpenGame, onOpenReport, onOpenTeam, onLeave, setTeam, onDesk, onSection, onMail }) {
  closeSeason()
  const token = String(Math.random())
  host.dataset.paint = token
  const state = {
    season: null,
    teams: [],
    userId: '',
    error: '',
    missing: false,
    busy: false,
    name: '',
    kids: null,
    draftError: '',
    draft: null,
    draftFailed: false,
    draftClosed: false,
    games: [],
    gamesFailed: false,
    marks: new Map(),
    standings: [],
    standingsFailed: false,
    scrimmageBusy: false,
    scrimmageError: '',
    scrimmageKind: '',
    lineup: [],
    lineupFailed: false,
    locks: [],
    locksFailed: false,
    boardAsked: false,
    boardError: '',
    bids: [],
    trades: [],
    offers: [],
    passes: [],
    bidLog: [],
    bidsFailed: false,
    bidLogFailed: false,
    strengths: {},
    strengthFailed: false,
    rewards: {},
    rewardsFailed: false,
    bidBusy: false,
    bidError: '',
    bidKid: '',
    bidAmounts: {},
    coverKid: '',
    historyOpen: false,
    playError: '',
    playAsked: false,
    invited: false,
    inviteToken: '',
    inviteEmails: [],
    inviteNames: {},
    inviteError: '',
    inviteNotice: '',
    inviteDraft: '',
    inviteBusy: false,
    inviteRevoke: false,
    unready: [],
    confirmDelete: false,
    deleteTyped: '',
    deleteError: '',
    detailId: '',
    confirmTryout: '',
    confirmPass: '',
    confirmBid: null,
    historyBid: '',
    clocks: [],
    clocksFailed: false,
    seenId: '',
    focusId: '',
    openTeams: {},
    recruitSort: '',
    gamesView: 'all',
    section: chosenSection(section),
    loaded: false,
    left: false,
  }

  function leaveSeason() {
    if (state.left) return
    state.left = true
    onLeave?.(seasonId)
  }

  function paint() {
    if (host.dataset.paint !== token || !host.isConnected) return
    const keptDraft = host.querySelector('.draft-host')
    if (keptDraft) keptDraft.remove()
    const keptMessages = host.querySelector('.messages-host')
    if (keptMessages) keptMessages.remove()
    host.replaceChildren()
    if (!state.loaded) {
      if (keptDraft) closeDraft()
      if (keptMessages) closeMessages()
      host.append(contentSkeleton())
      return
    }
    if (state.missing) {
      if (keptDraft) closeDraft()
      if (keptMessages) closeMessages()
      leaveSeason()
      return
    }
    const season = state.season
    const myTeam = season ? state.teams.find((team) => team.coach_id === state.userId) : null
    const commissioner = Boolean(season && season.commissioner_id === state.userId)
    if (season && !canEnterSeason({ status: season.status, hasTeam: Boolean(myTeam), commissioner, invited: state.invited })) {
      setTeam?.(null)
      leaveSeason()
      return
    }
    if (myTeam && season) {
      const held = heldPurse(state.bids, myTeam.id)
      held.trades = tradeHold(state.trades, myTeam.id)
      setTeam?.({
        name: myTeam.name,
        season: season.name,
        bottlecaps: myTeam.bottlecaps,
        reputation: myTeam.reputation,
        heldBottlecaps: held.bottlecaps,
        heldReputation: held.reputation,
        heldTrades: held.trades,
      })
    } else {
      setTeam?.(null)
    }
    if (!state.section) state.section = 'dashboard'
    const draftingNow = draftIsActive(season, state.draftFailed ? null : state.draft) && !state.draftClosed
    const visible = keptSection(state.section, draftingNow)
    state.section = visible
    onDesk?.({
      seasonId: season?.id || '',
      seasonName: season?.name || '',
      teamId: myTeam?.id || '',
      drafting: draftingNow,
      forming: Boolean(season && season.status === 'forming'),
      section: visible,
    })
    if (!state.season) {
      if (keptDraft) closeDraft()
      if (keptMessages) closeMessages()
      const box = el('div', 'choices')
      if (state.error) box.append(el('p', 'alert', state.error))
      host.append(box)
      state.detailId = ''
      if (popupKind() === 'kid') closePopup()
      return
    }

    const box = el('div', visible === 'dashboard' ? 'choices dashboard' : 'choices')
    if (visible === 'dashboard') {
      closeDraft()
      closeMessages()
      const shown = dashboardShows({ status: season.status, hasTeam: Boolean(myTeam), commissioner })
      if (shown.setup) {
        const setup = setupBlock()
        if (setup) box.append(setup)
      }
      else if (!shown.outside) {
        const turns = turnBlock()
        if (turns) box.append(turns)
        const chores = choreBlock()
        if (chores) box.append(chores)
        const bids = bidBlock()
        if (bids) box.append(bids)
        const tryouts = tryoutBlock()
        if (tryouts) box.append(tryouts)
        if (shown.next) box.append(futureBlock())
        if (shown.play) {
          const play = playCards()
          if (play) box.append(play)
        }
        const standings = standingsSection()
        if (standings) box.append(standings)
        if (shown.played) box.append(historyBlock())
      }
      if (state.boardError && !recruitShown()) box.append(el('p', 'alert', state.boardError))
    } else {
      const frame = el('div', 'section-frame')
      frame.append(subtabs(visible, draftingNow))
      if (visible === 'teams') frame.append(teamsBlock(), detailsBlock())
      else if (visible === 'pool') frame.append(poolBlock())
      else if (visible === 'draft') frame.append(keptDraft || draftBlock())
      else if (visible === 'recruiting') frame.append(recruitingBlock())
      else if (visible === 'messages') frame.append(keptMessages || messagesBlock())
      else frame.append(scheduleBlock())
      if (visible !== 'draft') closeDraft()
      if (visible !== 'messages') closeMessages()
      box.append(frame)
    }

    if (state.error) box.append(el('p', 'alert', state.error))
    host.append(box)
    const deleting = Boolean(state.confirmDelete && season && season.commissioner_id === state.userId)
    if (deleting) deletePopup(season)
    else if (state.confirmPass) passPopup()
    else if (state.historyBid) historyPopup()
    else if (state.confirmBid) bidPopup()
    else if (state.confirmTryout) tryoutPopup()
    else if (visible !== 'draft' && popupKind() !== 'portrait') presentKid()
    if (visible !== 'draft' && popupKind() === 'turn') closePopup()
    armTurnTick()
    revealRecruit()
  }

  function revealRecruit() {
    const id = state.focusId
    if (!id) return
    if (state.section !== 'recruiting') {
      state.focusId = ''
      return
    }
    if (!state.kids) return
    const card = host.querySelector(`.recruiting-list [data-kid="${CSS.escape(id)}"]`)
    state.focusId = ''
    if (!card) return
    card.scrollIntoView({ block: 'center', inline: 'nearest' })
  }

  function armTurnTick() {
    if (seasonTick) clearInterval(seasonTick)
    seasonTick = setInterval(() => {
      if (!host.isConnected || host.dataset.paint !== token) {
        clearInterval(seasonTick)
        seasonTick = null
        return
      }
      const now = new Date()
      for (const node of host.querySelectorAll('.turn-left')) {
        const next = countdownFromStamp(node, now)
        if (next) node.textContent = next
      }
    }, 1000)
  }

  function myClock(kind, subjectId) {
    const team = myTeam()
    if (!team || state.clocksFailed) return null
    return (state.clocks || []).find((clock) => {
      if (clock.kind !== kind || clock.team_id !== team.id) return false
      if (subjectId == null) return true
      return clock.subject_id === subjectId
    }) || null
  }

  function turnLine(clock) {
    const line = el('p', 'turn-left', '')
    stampTurn(line, state.season, clock.due_at)
    return line
  }

  function turnBlock() {
    if (state.clocksFailed || state.season?.status !== 'active') return null
    const team = myTeam()
    if (!team) return null
    const order = ['draft', 'bid', 'tryout', 'lock']
    const mine = (state.clocks || []).filter((clock) => clock.team_id === team.id)
    mine.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || String(a.due_at).localeCompare(String(b.due_at)))
    if (!mine.length) return null
    const wrap = el('div', 'played-list')
    wrap.append(el('p', 'section', 'YOUR TURN'))
    for (const clock of mine) wrap.append(turnCard(clock))
    return wrap
  }

  function turnTitle(clock) {
    if (clock.kind === 'draft') return 'MAKE YOUR PICK'
    if (clock.kind === 'lock') {
      const game = (state.games || []).find((item) => item.id === clock.subject_id)
      const foe = game
        ? sideName(game, game.home_team_id === clock.team_id ? 'away' : 'home')
        : null
      return `LOCK · VS ${foe?.name || 'TEAM'}`
    }
    const kidId = clock.kind === 'bid'
      ? (state.bids || []).find((bid) => bid.id === clock.subject_id)?.player_id
      : clock.subject_id
    const kid = (state.kids || []).find((item) => item.id === kidId)
    const name = kid ? kidName(kid) : 'KID'
    if (clock.kind === 'tryout') return `TRYOUT · ${name}`
    return `BID · ${name}`
  }

  function turnCard(clock) {
    const open = () => {
      if (clock.kind === 'draft') {
        state.section = 'draft'
        paint()
        return
      }
      if (clock.kind === 'lock') {
        onOpenGame?.(clock.subject_id)
        return
      }
      const kidId = clock.kind === 'tryout'
        ? clock.subject_id
        : (state.bids || []).find((bid) => bid.id === clock.subject_id)?.player_id || ''
      state.section = 'recruiting'
      if (kidId) {
        state.seenId = kidId
        state.focusId = kidId
      }
      paint()
    }
    const card = linkCard('', open)
    const head = el('div', 'card-head')
    head.append(el('span', 'card-title', turnTitle(clock)), cardAction('OPEN', open))
    card.append(head, turnLine(clock))
    return card
  }

  function tryoutPopup() {
    const kid = (state.kids || []).find((item) => item.id === state.confirmTryout)
    if (!kid) {
      state.confirmTryout = ''
      if (popupKind() !== 'kid') closePopup()
      return
    }
    mountPopup(host, {
      title: 'TRYOUT',
      note: 'THE LOWEST REPUTATION TEAM THAT WANTS THIS KID GETS THE TRYOUT. IF THAT TEAM DOES NOT WIN THE KID\'S FIRST OFFICIAL GAME, THE KID IS BACK UP FOR BID.',
      actions: [
        {
          label: 'PROCEED',
          onClick() {
            closePopup()
            onBid('tryout', kid.id)
          },
        },
        { label: 'BACK', onClick() { closePopup() } },
      ],
      onClose() {
        if (!state.confirmTryout) return
        state.confirmTryout = ''
        paint()
      },
    })
  }

  function passPopup() {
    const kid = (state.kids || []).find((item) => item.id === state.confirmPass)
    if (!kid) {
      state.confirmPass = ''
      if (popupKind() !== 'kid') closePopup()
      return
    }
    mountPopup(host, {
      title: 'PASS',
      note: 'YOU WILL NOT BE ABLE TO BID ON OR ENTER A TRYOUT WITH THIS KID.',
      actions: [
        {
          label: 'PASS',
          onClick() {
            const id = state.confirmPass
            state.confirmPass = ''
            closePopup()
            onBid('pass', id)
          },
        },
        { label: 'BACK', onClick() { closePopup() } },
      ],
      onClose() {
        if (!state.confirmPass) return
        state.confirmPass = ''
        paint()
      },
    })
  }

  function linesFor(bid) {
    if (!bid || state.bidLogFailed) return []
    return bidHistoryLines(state.bidLog, state.teams, bid.id, {
      teamId: bid.high_team_id,
      bottlecaps: Number(bid.bottlecap_bid) || 0,
    })
  }

  function historyNodes(bid, { empty = false, labeled = false } = {}) {
    if (state.bidLogFailed) return [el('p', 'alert', 'THE BIDS DID NOT LOAD')]
    const lines = linesFor(bid)
    if (!lines.length) return empty ? [el('p', '', 'NO BIDS YET')] : []
    const nodes = labeled ? [el('p', 'section', 'BIDDING HISTORY')] : []
    for (const line of lines) nodes.push(el('p', '', line))
    return nodes
  }

  function historyBody(bid) {
    const body = el('div', 'bid-log')
    for (const node of historyNodes(bid, { empty: true })) body.append(node)
    return body
  }

  function historyPopup() {
    const bid = (state.bids || []).find((row) => row.id === state.historyBid)
    if (!bid) {
      state.historyBid = ''
      if (popupKind() !== 'kid') closePopup()
      return
    }
    mountPopup(host, {
      title: 'BIDDING HISTORY',
      content: historyBody(bid),
      actions: [{
        label: 'BACK',
        onClick() {
          state.historyBid = ''
          closePopup()
        },
      }],
      onClose() {
        if (!state.historyBid) return
        state.historyBid = ''
        paint()
      },
    })
  }

  function bidPopup() {
    const pick = state.confirmBid
    const kid = (state.kids || []).find((item) => item.id === pick?.id)
    if (!kid || !pick) {
      state.confirmBid = null
      if (popupKind() !== 'kid') closePopup()
      return
    }
    const offer = bidOffer(kid, pick.high)
    const content = el('div', 'bid-log')
    for (const node of historyNodes(openBid(kid), { labeled: true })) content.append(node)
    content.append(el('p', '', 'BIDDING TOO MUCH HURTS YOUR REPUTATION.'))
    mountPopup(host, {
      title: 'BID',
      note: 'YOU WILL LOSE 1 REP IF YOU BID. YOU WILL LOSE THE BC IF YOU WIN THE BID.',
      content,
      actions: [
        ...offer.steps.map((step) => ({
          label: `BID ${step.step}`,
          disabled: Boolean(step.broke),
          reason: step.broke,
          onClick() {
            const amount = pick.kind === 'raise' ? step.step : step.bottlecaps
            state.confirmBid = null
            closePopup()
            onBid(pick.kind, kid.id, amount)
          },
        })),
        { label: 'BACK', onClick() { closePopup() } },
      ],
      onClose() {
        if (!state.confirmBid) return
        state.confirmBid = null
        paint()
      },
    })
  }

  function presentKid() {
    const kid = (state.kids || []).find((item) => item.id === state.detailId)
    if (!kid) {
      state.detailId = ''
      if (popupKind() === 'kid') closePopup()
      return
    }
    showKidPopup({
      id: kid.id,
      name: kidName(kid),
      stats: kid.base_stats,
      sex: kid.sex,
      perk: perkLine(kid.home_perk),
      help: perkHelp(kid.home_perk),
      homeHelp: Boolean(perkLine(kid.home_perk)),
      games: state.games,
      gamesFailed: state.gamesFailed,
      portrait: () => kid.portrait,
      owned: Boolean(myTeam() && kid.team_id === myTeam().id),
      onPick: myTeam() && kid.team_id === myTeam().id ? (picture) => saveFace(kid, picture) : null,
      loadUsed: () => seasonPortraits(supabase, seasonId),
      onRefresh() { paint() },
      onClose() { state.detailId = '' },
    })
  }

  async function saveFace(kid, picture) {
    await saveKidPortrait(supabase, kid.id, picture)
    kid.portrait = picture
  }

  function seasonBlock() {
    const season = state.season
    const card = el('div', 'card')
    const days = (season.official_weekdays || []).map((day) => DAYS[day] || '').filter(Boolean)
    const facts = el('div', 'facts')
    facts.append(
      fact('OFFICIAL DAYS', days.join(' ') || 'NONE'),
      fact('PRACTICE', practiceValue(season)),
      fact('WEEKS', weeksValue(season.weeks)),
      fact('DRAFT', roundsValue(season.draft_rounds)),
      fact('COMMISSIONER', commissionerName(season)),
    )
    if (season.turn_hours != null) {
      const face = windowFace(season)
      if (face) facts.append(fact('PLAY WINDOW', face))
      const hours = turnHoursLabel(Number(season.turn_hours))
      if (hours) facts.append(fact('TURN', hours))
    }
    card.append(
      el('p', 'season-status', statusLabel(season, state.draftFailed ? null : state.draft)),
      facts,
    )
    return card
  }

  function seasonAction(label, onClick) {
    const button = el('button', '', label)
    button.type = 'button'
    button.disabled = state.busy
    button.addEventListener('click', onClick)
    return button
  }

  function setupBlock() {
    const season = state.season
    const team = myTeam()
    const rows = setupRows({
      status: season.status,
      commissioner: season.commissioner_id === state.userId,
      hasTeam: Boolean(team),
      teamId: team?.id || '',
      teamCount: state.teams.length,
      draft: state.draftFailed ? null : state.draft,
      startError: season.start_error || state.playError || '',
      pending: state.unready,
    })
    if (!rows.length) return null
    const wrap = el('div', 'played-list setup-list')
    wrap.append(el('p', 'section', 'SET UP'))
    for (const row of rows) wrap.append(setupCard(row))
    return wrap
  }

  function setupCard(row) {
    const naming = row.action === 'name'
    const card = naming ? document.createElement('form') : el('div')
    card.className = row.waiting ? 'card waiting' : 'card'
    if (naming) {
      card.classList.add('name-team')
      card.addEventListener('submit', onSubmit)
    }
    const head = el('div', 'card-head')
    head.append(el('span', 'card-title', row.title))
    const actions = el('div', 'card-actions')
    if (naming) {
      const save = el('button', '', row.label)
      save.type = 'submit'
      save.disabled = state.busy
      actions.append(save)
    } else if (row.action === 'start') {
      actions.append(seasonAction(row.label, onStart))
    } else if (row.action === 'play') {
      actions.append(seasonAction(row.label, onPlay))
    } else if (row.action === 'pick') {
      const open = el('button', '', row.label)
      open.type = 'button'
      open.addEventListener('click', () => {
        state.section = 'draft'
        paint()
      })
      actions.append(open)
    }
    if (actions.childNodes.length) head.append(actions)
    card.append(head)
    if (row.note) card.append(el('p', '', row.note))
    if (row.pending) card.append(el('p', '', row.pending))
    if (naming) {
      const name = document.createElement('input')
      name.name = 'team-name'
      name.required = true
      name.maxLength = CLUB_NAME_LIMIT
      name.autocomplete = 'off'
      name.spellcheck = false
      name.value = state.name
      const nameLabel = el('label')
      nameLabel.append(el('span', '', 'NAME'), name)
      card.append(nameLabel)
    }
    if (row.id === 'draft' && state.draftError) card.append(el('p', 'alert', state.draftError))
    if (row.id === 'play' && state.playError && state.playError !== row.note) {
      card.append(el('p', 'alert', state.playError))
    }
    if (naming && state.busy) card.append(el('p', 'why', WHY.nameSaving))
    else if (state.busy && row.action) card.append(el('p', 'why', WHY.inProgress))
    if (row.id === 'pick') {
      const clock = myClock('draft')
      if (clock) card.append(turnLine(clock))
    }
    return card
  }

  function detailsBlock() {
    const wrap = el('div', 'details')
    wrap.append(seasonBlock())
    const invite = inviteBlock()
    if (invite) wrap.append(invite)
    const remove = deleteSeasonLink()
    if (remove) wrap.append(remove)
    return wrap
  }

  function inviteBlock() {
    const season = state.season
    if (!season || season.commissioner_id !== state.userId || season.status !== 'forming') return null
    return renderInviteCard({
      seasonName: season.name,
      token: state.inviteToken,
      emails: state.inviteEmails,
      names: state.inviteNames,
      draft: state.inviteDraft,
      error: state.inviteError,
      notice: state.inviteNotice,
      busy: state.inviteBusy,
      confirming: state.inviteRevoke,
      canShare: typeof navigator !== 'undefined' && typeof navigator.share === 'function',
      origin: window.location.origin,
      base: import.meta.env.BASE_URL,
      onDraft(value) {
        state.inviteDraft = value
      },
      onAdd: addInvites,
      onRemove: removeInvite,
      onCopy: copyInvite,
      onShare: shareInvite,
      onAskRevoke() {
        state.inviteRevoke = true
        state.inviteNotice = ''
        paint()
      },
      onRevoke: revokeInvite,
      onCancelRevoke() {
        state.inviteRevoke = false
        paint()
      },
    })
  }

  async function reloadInvites(mine) {
    const [tokenRow, emailRows, opened] = await Promise.all([
      supabase.from('season_invites').select('token').eq('season_id', seasonId).maybeSingle(),
      supabase.from('season_invite_emails').select('email').eq('season_id', seasonId).order('created_at', { ascending: true }),
      supabase.rpc('my_season_invites'),
    ])
    if (mine != null && mine !== pull) return
    const failed = tokenRow.error || emailRows.error
    let names = []
    const emails = failed ? [] : (emailRows.data || []).map((row) => row.email)
    if (!failed && emails.length && state.season?.commissioner_id === state.userId) {
      const named = await supabase.rpc('coach_names_for_emails', { season_id: seasonId, emails })
      if (mine != null && mine !== pull) return
      if (!named.error) names = named.data || []
    }
    if (mine != null && mine !== pull) return
    const pack = invitePack(tokenRow.data, emailRows.data, names, failed ? 'THE INVITES DID NOT LOAD' : '')
    state.inviteToken = pack.token
    state.inviteEmails = pack.emails
    state.inviteNames = pack.names
    state.inviteError = pack.error
    state.invited = !opened.error && (opened.data || []).some((row) => row.id === seasonId)
    state.inviteBusy = false
  }

  async function addInvites(raw) {
    if (state.inviteBusy) return
    const emails = splitEmails(raw).filter((email) => emailOk(email))
    if (!splitEmails(raw).length || emails.length !== splitEmails(raw).length) {
      state.inviteError = 'USE A GOOGLE ACCOUNT EMAIL'
      state.inviteNotice = ''
      paint()
      return
    }
    state.inviteBusy = true
    state.inviteError = ''
    state.inviteNotice = ''
    paint()
    const { error } = await supabase.rpc('add_season_invites', { season_id: seasonId, emails })
    if (host.dataset.paint !== token || !host.isConnected) return
    if (error) {
      state.inviteBusy = false
      state.inviteError = (error.message || 'THE INVITE WAS NOT SAVED').toUpperCase()
      paint()
      return
    }
    state.inviteDraft = ''
    await reloadInvites()
    if (host.dataset.paint !== token || !host.isConnected) return
    paint()
  }

  async function removeInvite(email) {
    if (state.inviteBusy) return
    state.inviteBusy = true
    state.inviteError = ''
    state.inviteNotice = ''
    paint()
    const { error } = await supabase.rpc('remove_season_invite', { season_id: seasonId, email })
    if (host.dataset.paint !== token || !host.isConnected) return
    if (error) {
      state.inviteBusy = false
      state.inviteError = (error.message || 'THAT ACCOUNT STAYS ON THE INVITE').toUpperCase()
      paint()
      return
    }
    await reloadInvites()
    if (host.dataset.paint !== token || !host.isConnected) return
    paint()
  }

  async function copyInvite() {
    const season = state.season
    if (!state.inviteToken || !season) return
    const text = `${inviteShareText(season.name)} ${inviteUrl(state.inviteToken, window.location.origin, import.meta.env.BASE_URL)}`
    try {
      await navigator.clipboard.writeText(text)
      state.inviteNotice = 'LINK COPIED'
      state.inviteError = ''
    } catch {
      state.inviteNotice = ''
      state.inviteError = 'THE LINK WAS NOT COPIED'
    }
    if (host.dataset.paint !== token || !host.isConnected) return
    paint()
  }

  async function shareInvite() {
    const season = state.season
    if (!state.inviteToken || !season || !navigator.share) return
    const url = inviteUrl(state.inviteToken, window.location.origin, import.meta.env.BASE_URL)
    try {
      await navigator.share({ title: season.name, text: inviteShareText(season.name), url })
    } catch (error) {
      if (error?.name === 'AbortError') return
      state.inviteError = 'THE LINK WAS NOT SHARED'
      state.inviteNotice = ''
      if (host.dataset.paint !== token || !host.isConnected) return
      paint()
    }
  }

  async function revokeInvite() {
    if (state.inviteBusy) return
    state.inviteBusy = true
    state.inviteError = ''
    state.inviteNotice = ''
    paint()
    const { error } = await supabase.rpc('revoke_season_invite', { season_id: seasonId })
    if (host.dataset.paint !== token || !host.isConnected) return
    state.inviteRevoke = false
    if (error) {
      state.inviteBusy = false
      state.inviteError = (error.message || 'THE LINK STAYS').toUpperCase()
      paint()
      return
    }
    await reloadInvites()
    if (host.dataset.paint !== token || !host.isConnected) return
    state.inviteNotice = 'THE OLD LINK STOPPED WORKING'
    paint()
  }

  function deleteSeasonLink() {
    const season = state.season
    if (!season || season.commissioner_id !== state.userId) return null
    const wrap = el('div', 'play-link')
    wrap.append(playLink('DELETE SEASON', () => {
      state.confirmDelete = true
      state.deleteTyped = ''
      state.deleteError = ''
      paint()
    }, state.busy))
    if (state.busy) wrap.append(el('p', 'why', WHY.inProgress))
    return wrap
  }

  function standingsSection() {
    const table = standingsBlock()
    if (!table) return null
    const wrap = el('div', 'standings-list')
    wrap.append(table)
    return wrap
  }

  function standingsBlock() {
    const status = state.season?.status
    const started = status === 'active' || status === 'completed'
    if (!started && !state.standings.length && !state.standingsFailed) return null
    const card = el('div', 'card standings')
    const head = el('div', 'card-head')
    head.append(el('span', 'card-title', 'STANDINGS'))
    card.append(head)
    if (state.standingsFailed) {
      card.append(el('p', 'alert', 'THE STANDINGS DID NOT LOAD'))
      return card
    }
    const byId = new Map(state.teams.map((team) => [team.id, team]))
    const rows = rankStandings(state.standings.map((row) => {
      const team = byId.get(row.team_id)
      if (!team) return null
      return {
        team_id: team.id,
        name: team.name,
        wins: row.wins,
        losses: row.losses,
        reputation: team.reputation,
        bottlecaps: team.bottlecaps,
      }
    }).filter(Boolean))
    if (!rows.length) {
      card.append(el('p', '', 'STANDINGS OPEN ON PLAY BALL'))
      return card
    }
    const practice = practiceStanding(state.gamesFailed ? null : state.games, myTeam()?.id)
    card.append(standingsGrid(rows, practice))
    return card
  }

  function standingsGrid(rows, practice) {
    const node = el('div', 'standings-grid')
    const mine = myTeam()?.id || ''
    for (const label of ['', '', 'W', 'L', 'REP', 'BC']) node.append(el('span', 'score-h', label))
    for (const row of rows) {
      const tone = row.teamId === mine ? ' recap-mine' : ''
      node.append(el('span', `score-n${tone}`, String(row.rank)))
      node.append(el('span', `score-name${tone}`, row.name))
      node.append(el('span', `score-n${tone}`, String(row.wins)))
      node.append(el('span', `score-n${tone}`, String(row.losses)))
      node.append(el('span', `score-n${tone}`, String(row.reputation)))
      node.append(el('span', `score-n${tone}`, String(row.bottlecaps)))
    }
    if (practice) {
      node.append(el('span', 'score-n', ''))
      node.append(el('span', 'score-name', practice.name))
      node.append(el('span', 'score-n', String(practice.wins)))
      node.append(el('span', 'score-n', String(practice.losses)))
      node.append(el('span', 'score-n', ''))
      node.append(el('span', 'score-n', ''))
    }
    return node
  }

  function linkCard(className, onOpen) {
    const card = el('div', `card ${className}`)
    card.tabIndex = 0
    card.setAttribute('role', 'link')
    card.addEventListener('click', () => onOpen())
    card.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      onOpen()
    })
    return card
  }

  function cardAction(label, onOpen) {
    const button = el('button', '', label)
    button.type = 'button'
    button.addEventListener('click', (event) => {
      event.stopPropagation()
      onOpen()
    })
    const actions = el('div', 'card-actions')
    actions.append(button)
    return actions
  }

  function futureBlock() {
    const wrap = el('div', 'played-list')
    wrap.append(el('p', 'section', 'GAMES'))
    const team = myTeam()
    if (!team) {
      wrap.append(el('p', '', 'NO GAME COMING'))
      return wrap
    }
    if (state.gamesFailed) {
      wrap.append(el('p', 'alert', 'THE NEXT GAME DID NOT LOAD'))
      return wrap
    }
    const game = nextOfficial(state.games, team.id, state.teams)
    wrap.append(game ? nextGameNode(game) : el('p', '', 'NO GAME COMING'))
    return wrap
  }

  function choreBlock() {
    const season = state.season
    const team = myTeam()
    if (!team || season?.status !== 'active') return null
    const known = state.kids != null && !state.lineupFailed
    const mineKids = known ? state.kids.filter((kid) => kid.team_id === team.id) : []
    const full = known && filledNine(state.lineup, mineKids)
    const orderFull = known && filledOrder(state.lineup, mineKids)
    const chores = openChores({
      active: true,
      nineKnown: known,
      nineFull: full,
      orderKnown: known,
      orderFull,
    })
    if (!chores.length) return null
    const wrap = el('div', 'played-list')
    wrap.append(el('p', 'section', 'TODOS'))
    for (const chore of chores) {
      const open = () => onOpenTeam?.(team.id)
      const card = linkCard('', open)
      const head = el('div', 'card-head')
      head.append(el('span', 'card-title', chore.title), cardAction(chore.action, open))
      card.append(head, el('p', '', chore.note))
      wrap.append(card)
    }
    return wrap
  }

  function nextGameNode(game) {
    const when = new Date(game.starts_at)
    if (Number.isNaN(when.getTime())) return null
    const open = () => onOpenGame?.(game.id)
    const card = linkCard('next-game', open)
    const head = el('div', 'card-head')
    const foe = game.opponent || 'TEAM'
    head.append(el('span', 'card-title', `NEXT GAME VS ${foe}`), cardAction('OPEN', open))
    card.append(head, gameMarkRow(game), el('p', 'game-date', clockLabel(when)))
    card.append(placeStakeNode(game))
    const words = deskForecast(game)
    if (words) card.append(el('p', 'game-forecast', words))
    const note = nextLockNote(game)
    if (note) card.append(el('p', 'why', note))
    const clock = myClock('lock', game.id)
    if (clock) card.append(turnLine(clock))
    return card
  }

  function nextLockNote(game) {
    const team = myTeam()
    if (!team) return ''
    const foeId = game.home_team_id === team.id ? game.away_team_id : game.home_team_id
    const rows = state.locks.filter((row) => row.game_id === game.id)
    return lockStatus({
      locked: rows.some((row) => row.team_id === team.id),
      foeLocked: rows.some((row) => row.team_id === foeId),
      known: !state.locksFailed,
    })
  }

  function myTeam() {
    return state.teams.find((team) => team.coach_id === state.userId) || null
  }

  function lastPracticeAt(teamId) {
    let best = null
    for (const game of state.games) {
      if (!game?.is_practice || game.dev) continue
      if (game.home_team_id !== teamId && game.away_team_id !== teamId) continue
      const at = Date.parse(game.starts_at)
      if (Number.isNaN(at)) continue
      if (best == null || at > best) best = at
    }
    return best
  }

  function playLink(label, onPlay, disabled) {
    const button = el('button', 'edge', label)
    button.type = 'button'
    button.disabled = disabled
    button.addEventListener('click', () => {
      if (button.disabled) return
      onPlay()
    })
    return button
  }

  function playCards() {
    const team = myTeam()
    if (!team) return null
    const season = state.season
    const gate = state.gamesFailed
      ? { note: 'THE LAST PRACTICE DID NOT LOAD', open: false }
      : practiceGate({
        status: season?.status,
        everyDays: season?.practice_every_days,
        lastPractice: lastPracticeAt(team.id),
        now: Date.now(),
        unlimited: Boolean(season?.dev_mode),
        timeZone: season?.interaction_timezone || 'UTC',
      })
    const busy = state.scrimmageBusy
    const known = state.kids != null && !state.lineupFailed
    const mineKids = known ? state.kids.filter((kid) => kid.team_id === team.id) : []
    const full = known && filledNine(state.lineup, mineKids)
    const orderFull = known && filledOrder(state.lineup, mineKids)
    const ready = full && orderFull
    const wrap = el('div', 'play-cards')
    if (state.lineupFailed) wrap.append(el('p', 'alert', 'THE LINEUP DID NOT LOAD'))
    const practice = el('div', 'play-link')
    practice.append(playLink(
      neighborhoodPlayLabel(season?.practice_every_days, Boolean(season?.dev_mode)),
      () => startScrimmage('start_practice', 'practice', !gate.open || !ready),
      !gate.open || busy || !ready,
    ))
    if (gate.note) practice.append(el('p', state.gamesFailed ? 'alert' : '', gate.note))
    const practiceWhy = scrimmageReason({ busy, open: gate.open, full, order: orderFull, known })
    if (practiceWhy) practice.append(el('p', 'why', practiceWhy))
    if (state.scrimmageKind === 'practice' && state.scrimmageError) practice.append(el('p', 'alert', state.scrimmageError))
    wrap.append(practice)
    return wrap
  }

  async function startScrimmage(rpc, kind, refused) {
    const team = myTeam()
    if (refused || state.scrimmageBusy || !team) return
    state.scrimmageBusy = true
    state.scrimmageKind = kind
    state.scrimmageError = ''
    paint()
    const { data, error } = await supabase.rpc(rpc, { team_id: team.id })
    if (host.dataset.paint !== token || !host.isConnected) return
    state.scrimmageBusy = false
    if (error || !data) {
      state.scrimmageError = (error?.message || 'THAT GAME DID NOT START.').toUpperCase()
      paint()
      return
    }
    onOpenReport?.(data)
  }

  function placeStakeNode(game) {
    const mine = myTeam()?.id || ''
    const home = sideName(game, 'home')
    const side = sideOf(game, mine)
    const rewards = state.rewardsFailed ? null : state.rewards[String(game.settings_version)]
    return el('p', 'game-stake', placeStake(home.name, side, rewards))
  }

  function sideName(game, side) {
    const id = side === 'home' ? game.home_team_id : game.away_team_id
    const team = state.teams.find((item) => item.id === id)
    if (team?.name) return { id, name: team.name }
    const named = game.result?.[side]?.name
    const name = typeof named === 'string' && named.trim() ? named.trim() : 'TEAM'
    return { id, name }
  }

  function matchTitle(game) {
    const title = el('span', 'card-title game-match')
    const [first, second] = vsSides(sideName(game, 'away'), sideName(game, 'home'), myTeam()?.id || '')
    title.append(document.createTextNode(`${first.name} VS ${second.name}`))
    return title
  }

  function historyBlock() {
    const wrap = el('div', 'played-list')
    wrap.append(el('p', 'section', 'HISTORY'))
    if (state.gamesFailed) {
      wrap.append(el('p', 'alert', 'THE GAMES DID NOT LOAD'))
      return wrap
    }
    const games = playedGames(state.games)
    if (!games.length) {
      wrap.append(el('p', '', 'NO GAMES PLAYED YET'))
      return wrap
    }
    const page = historyPage(games, state.historyOpen)
    for (const game of page.shown) wrap.append(playedCard(game))
    if (page.more) {
      const more = el('button', 'edge', 'MORE...')
      more.type = 'button'
      more.addEventListener('click', () => {
        state.historyOpen = true
        paint()
      })
      wrap.append(more)
    }
    return wrap
  }

  function playedCard(game) {
    const open = () => (onOpenReport || onOpenGame)?.(game.id)
    const card = linkCard('played-card', open)
    if (game?.dev || game?.is_practice) card.classList.add('scrimmage')
    const head = el('div', 'card-head')
    head.append(matchTitle(game), cardAction('REVIEW', open))
    const when = new Date(game.starts_at)
    const bits = [playedScore(game, myTeam()?.id || ''), gameKind(game)]
    if (!Number.isNaN(when.getTime())) bits.push(clockLabel12(when))
    const detail = bits.filter(Boolean).join(' · ')
    card.append(head, gameMarkRow(game), el('p', '', detail))
    return card
  }

  function teamsBlock() {
    const wrap = el('div', 'season-panel')
    const boards = teamBoards(state.teams, state.kids)
    if (!boards.length) {
      wrap.append(el('p', '', 'NO TEAMS YET'))
      return wrap
    }
    for (const team of boards) {
      const open = Boolean(state.openTeams[team.id])
      const card = el('div', 'card')
      const head = el('div', 'card-head')
      head.append(el('span', 'card-title', team.name))
      const toggle = el('button', '', open ? 'HIDE' : 'KIDS')
      toggle.type = 'button'
      toggle.addEventListener('click', () => {
        state.openTeams[team.id] = !open
        paint()
      })
      const actions = el('div', 'card-actions')
      actions.append(toggle)
      head.append(actions)
      card.append(head)
      if (open) {
        if (!team.kids.length) {
          card.append(el('p', '', 'NO KIDS YET'))
        } else {
          const list = el('div', 'team-kids')
          for (const kid of team.kids) {
            const row = el('div', 'team-kid')
            const title = el('span', 'kid-title')
            title.append(withHomeStar(kidNameButton(kid.name, nameClass(kid.homePerk), () => {
              state.seenId = kid.id
              state.detailId = kid.id
              markSeenCard(host, card)
              presentKid()
            }), kid.homePerk))
            row.append(title, kidStatGrid(kid.stats, state.marks.get(kid.id)))
            list.append(row)
          }
          card.append(list)
        }
      }
      wrap.append(card)
    }
    return wrap
  }

  function poolKids() {
    return (state.kids || []).filter((kid) => !kid.team_id && !kid.offer)
  }

  function poolShown() {
    return poolKids().length > 0
  }

  function recruitShown() {
    return showRecruitingTab({
      hasTeam: Boolean(myTeam()),
      hasRecruits: (state.kids || []).some((kid) => !kid.team_id && kid.offer),
    })
  }

  function keptSection(section, draftingNow) {
    const forming = state.season?.status === 'forming'
    const idle = forming ? 'teams' : draftingNow ? 'draft' : 'schedule'
    let next = shownSection(section, draftingNow)
    if (forming && (next === 'schedule' || next === 'draft')) next = 'teams'
    if (next === 'pool' && (draftingNow || !poolShown())) next = idle
    if (next === 'recruiting' && !recruitShown()) next = idle
    return next
  }

  function comingShown() {
    if (!myTeam()) return false
    if (state.gamesFailed) return true
    return Boolean(nextOfficial(state.games, myTeam().id, state.teams))
  }

  function playedShown() {
    if (state.gamesFailed) return true
    return playedGames(state.games).length > 0
  }

  function subtabs(visible, draftingNow) {
    const row = el('div', 'subtabs')
    const forming = state.season?.status === 'forming'
    const tabs = seasonSubtabs({
      forming,
      drafting: draftingNow,
      pool: poolShown(),
      recruiting: recruitShown(),
    })
    for (const [id, label] of tabs) {
      const button = el('button', visible === id ? 'on' : '', label)
      button.type = 'button'
      button.setAttribute('aria-pressed', visible === id ? 'true' : 'false')
      button.addEventListener('click', () => {
        if (state.section === id) return
        if ((id === 'messages' || state.section === 'messages') && onSection) {
          onSection(id)
          return
        }
        state.section = id
        paint()
        if (id === 'recruiting') maybeOpenBoard()
      })
      row.append(button)
    }
    return row
  }

  function messagesBlock() {
    const node = el('div', 'messages-host')
    renderMessages(node, {
      seasonId,
      embedded: true,
      onMail,
    })
    return node
  }

  function gameMarkRow(game) {
    return gameMarks(game, {
      teams: state.teams,
      mineId: myTeam()?.id || '',
      base: import.meta.env.BASE_URL,
    })
  }

  function draftBlock() {
    const node = el('div', 'draft-host')
    renderDraft(node, {
      seasonId,
      setTeam,
      heading: false,
      onLeave,
      onDesk: (ctx) => {
        if (ctx?.draftKnown && ctx.drafting === false && !state.draftClosed) {
          state.draftClosed = true
          state.section = 'schedule'
          window.setTimeout(() => {
            if (host.dataset.paint === token) paint()
          }, 0)
        }
        onDesk?.({
          ...ctx,
          section: state.draftClosed ? 'schedule' : 'draft',
          forming: state.season?.status === 'forming',
        })
      },
    })
    return node
  }

  function poolBlock() {
    const wrap = el('div', 'season-panel')
    if (state.kids) {
      const pool = state.kids.filter((kid) => !kid.team_id && !kid.offer)
      if (!state.kids.length) {
        wrap.append(el('p', '', 'NO KIDS YET'))
      } else if (!pool.length) {
        wrap.append(el('p', '', 'NO KIDS LEFT'))
      } else {
        wrap.append(el('p', '', counted(pool.length, 'KID', 'KIDS')))
        const list = el('div', 'kid-list')
        for (const kid of pool) list.append(kidCard(kid))
        wrap.append(list)
      }
    }
    return wrap
  }

  function recruitingBlock() {
    const wrap = el('div', 'season-panel')
    if (state.boardError) wrap.append(el('p', 'alert', state.boardError))
    if (!state.kids) {
      wrap.append(el('p', 'alert', 'THE BOARD DID NOT LOAD'))
      return wrap
    }
    const board = state.kids.filter((kid) => !kid.team_id && kid.offer)
    if (!board.length) {
      wrap.append(el('p', '', 'THE BOARD IS QUIET'))
      return wrap
    }
    const ordered = state.recruitSort
      ? sortedByStat(board, state.recruitSort)
      : board.slice().sort((left, right) => compareRecruits(
        { ...left, bidOpen: Boolean(openBid(left)), passed: myPass(left)?.choice === 'pass' },
        { ...right, bidOpen: Boolean(openBid(right)), passed: myPass(right)?.choice === 'pass' },
      ))
    wrap.append(statSortRow(state.recruitSort, (sort) => {
      state.recruitSort = sort
      paint()
    }))
    const list = el('div', 'recruiting-list')
    for (const kid of ordered) list.append(kidCard(kid))
    wrap.append(list)
    return wrap
  }

  async function maybeOpenBoard() {
    const season = state.season
    const commissioner = season && season.commissioner_id === state.userId && season.status === 'active'
    if (!state.boardAsked && commissioner) {
      state.boardAsked = true
      const { data, error } = await supabase.rpc('open_recruiting_board', { season_id: seasonId })
      if (host.dataset.paint !== token || !host.isConnected) return
      if (error) state.boardError = (error.message || 'THE BOARD DID NOT OPEN.').toUpperCase()
      else if (Number(data) > 0) {
        await load()
        return
      }
    }
    paint()
  }

  function scheduleBlock() {
    const season = state.season
    if (state.gamesFailed && season.status === 'active') {
      return el('p', 'alert', 'THE SCHEDULE DID NOT LOAD')
    }
    const games = (state.games || []).filter((game) => !game.is_practice)
    if (!games.length) return el('p', '', 'NO GAMES YET')
    const mineId = myTeam()?.id || ''
    const days = scheduleDays({
      games,
      teams: state.teams,
      teamId: mineId,
      view: state.gamesView,
      dayKey,
      now: Date.now(),
    })
    const wrap = el('div', 'schedule')
    wrap.append(scheduleFilter())
    if (!days.length) {
      wrap.append(el('p', '', state.gamesView === 'mine' ? 'NO GAMES FOR YOUR TEAM' : 'NO GAMES COMING'))
      return wrap
    }
    for (const day of days) {
      const block = el('div', 'game-day')
      for (const game of day.games) {
        const open = () => onOpenGame?.(game.id)
        const card = linkCard('game-box', open)
        const head = el('div', 'card-head')
        head.append(matchTitle(game), cardAction(gameOpens(game, mineId) ? 'OPEN' : 'VIEW', open))
        card.append(head, gameMarkRow(game))
        const when = new Date(game.starts_at)
        if (!Number.isNaN(when.getTime())) card.append(el('p', 'game-date', clockLabel(when)))
        const forfeited = forfeitCall(game.result)
        if (forfeited) {
          const home = sideName(game, 'home')
          card.append(el('p', 'game-stake', placeLine(home.name, sideOf(game, myTeam()?.id || '') === 'home')))
          card.append(el('p', '', forfeited))
        } else {
          card.append(placeStakeNode(game))
          const played = game.status === 'final' || Boolean(game.result)
          const words = played ? weatherReport(game) : deskForecast(game)
          if (words) card.append(el('p', 'game-forecast', words))
        }
        block.append(card)
      }
      for (const team of day.byes) block.append(el('p', 'game-bye', `${team.name} HAS A BYE`))
      wrap.append(block)
    }
    return wrap
  }

  function scheduleFilter() {
    const buttons = []
    for (const [view, label] of [['mine', 'MY GAMES'], ['all', 'ALL GAMES']]) {
      const on = (state.gamesView === 'mine' ? 'mine' : 'all') === view
      const button = el('button', on ? 'on' : '', label)
      button.type = 'button'
      button.setAttribute('aria-pressed', on ? 'true' : 'false')
      button.addEventListener('click', () => {
        state.gamesView = nextScheduleView(state.gamesView, view)
        paint()
      })
      buttons.push(button)
    }
    return filterBar(buttons)
  }

  function reputations() {
    return state.teams.map((team) => Number(team.reputation) || 0)
  }

  function coachPrice(kid) {
    const team = myTeam()
    if (!team || kid?.offer !== 'price') return null
    const strength = Number(state.strengths[kid.settings_version])
    if (!Number.isFinite(strength)) return null
    return recruitPrice({
      reputationCost: kid.reputation_cost,
      bottlecapCost: kid.bottlecap_cost,
      preference: kid.preference,
      strength,
      reputation: Number(team.reputation) || 0,
      reputations: reputations(),
    })
  }

  function openBid(kid) {
    return (state.bids || []).find((bid) => bid.player_id === kid.id && bid.status === 'open') || null
  }

  function offerFor(bid, teamId) {
    if (!bid || !teamId) return null
    return (state.offers || []).find((row) => row.bid_id === bid.id && row.team_id === teamId) || null
  }

  function myPass(kid) {
    const team = myTeam()
    if (!team || !kid) return null
    return (state.passes || []).find((row) => row.player_id === kid.id && row.team_id === team.id) || null
  }

  function rosterFull() {
    const team = myTeam()
    const cap = Number(state.season?.roster_cap)
    if (!team || !Number.isInteger(cap) || !state.kids) return false
    return state.kids.filter((kid) => kid.team_id === team.id).length >= cap
  }

  function canPay(team, due) {
    if (!team || !due) return false
    return Number(team.reputation) >= due.reputation && Number(team.bottlecaps) >= due.bottlecaps
  }

  function bidButton(label, onOpen) {
    const button = el('button', '', label)
    button.type = 'button'
    button.addEventListener('click', (event) => {
      event.stopPropagation()
      onOpen()
    })
    return button
  }

  function kidName(kid) {
    const nick = kid.nickname ? ` "${kid.nickname}"` : ''
    const name = [kid.given_name, kid.family_name].filter(Boolean).join(' ')
    return `${name || 'KID'}${nick}`
  }

  function highBidLine(bid) {
    return `HIGH BID ${Number(bid.bottlecap_bid) || 0} BC`
  }

  function highBidButton(bid) {
    const button = el('button', 'bid-history', highBidLine(bid))
    button.type = 'button'
    button.addEventListener('click', (event) => {
      event.stopPropagation()
      state.historyBid = bid.id
      state.confirmBid = null
      state.confirmPass = ''
      state.confirmTryout = ''
      state.detailId = ''
      state.bidError = ''
      paint()
    })
    return button
  }

  function bidPurse(price, caps) {
    if (!price || !Number.isInteger(caps) || caps < 0) return null
    return { reputation: 1, bottlecaps: caps }
  }

  function recruitReason(kid) {
    if (state.bidBusy) return 'THAT BID IS IN PROGRESS'
    if (rosterFull()) return 'RELEASE SOMEONE FIRST'
    if (kid.offer === 'tryout') return ''
    const team = myTeam()
    if (!coachPrice(kid) || !team) return 'THE PRICE DID NOT LOAD'
    const bid = openBid(kid)
    if (offerFor(bid, team.id)) return ''
    const smallest = bidSteps(bid ? Number(bid.bottlecap_bid) : 0)[0]
    if (Number(team.reputation) < 1) return 'CANNOT PAY THE REPUTATION'
    if (Number(team.bottlecaps) < smallest.bottlecaps) return 'CANNOT PAY THE BOTTLECAPS'
    return ''
  }

  function bidOffer(kid, high) {
    const team = myTeam()
    const steps = bidSteps(high).map((step) => ({ ...step, broke: '' }))
    let shared = ''
    if (state.bidBusy) shared = 'THAT BID IS IN PROGRESS'
    else if (rosterFull()) shared = 'RELEASE SOMEONE FIRST'
    else if (!coachPrice(kid)) shared = 'THE PRICE DID NOT LOAD'
    else if (Number(team?.reputation) < 1) shared = 'CANNOT PAY THE REPUTATION'
    let open = false
    for (const step of steps) {
      step.broke = shared || (Number(team?.bottlecaps) < step.bottlecaps ? 'CANNOT PAY THE BOTTLECAPS' : '')
      if (!step.broke) open = true
    }
    return { steps, why: open ? '' : (shared || 'CANNOT PAY THE BOTTLECAPS') }
  }

  function openBidPopup(kid, kind, high) {
    state.confirmBid = { id: kid.id, kind, high: Number(high) || 0 }
    state.confirmPass = ''
    state.confirmTryout = ''
    state.detailId = ''
    state.bidError = ''
    paint()
  }

  function askPass(playerId) {
    state.confirmPass = playerId
    state.confirmBid = null
    state.confirmTryout = ''
    state.detailId = ''
    state.bidError = ''
    paint()
  }

  function kidTitle(name, perkId, className, onOpen) {
    return withHomeStar(kidNameButton(name, className, onOpen), perkId)
  }

  function bidBlock() {
    const team = myTeam()
    if (!team || !state.kids || state.season?.status !== 'active') return null
    const passed = new Set(
      (state.passes || []).filter((row) => row.team_id === team.id && row.choice === 'pass').map((row) => row.player_id),
    )
    const mine = (state.offers || []).filter((row) => row.team_id === team.id)
    const open = []
    for (const row of mine) {
      const bid = (state.bids || []).find((item) => item.id === row.bid_id && item.status === 'open')
      const kid = bid && state.kids.find((item) => item.id === bid.player_id)
      if (bid && kid && !passed.has(kid.id)) open.push({ bid, kid })
    }
    if (!open.length && !state.bidsFailed) return null
    const wrap = el('div', 'played-list')
    wrap.append(el('p', 'section', 'BIDS'))
    if (state.bidsFailed) {
      wrap.append(el('p', 'alert', 'THE BIDS DID NOT LOAD'))
      return wrap
    }
    for (const item of open) wrap.append(bidCard(item.bid, item.kid))
    return wrap
  }

  function tryoutBlock() {
    const team = myTeam()
    if (!team || !state.kids || state.bidsFailed || state.season?.status !== 'active') return null
    const mine = (state.passes || []).filter((row) => row.team_id === team.id && row.choice === 'tryout')
    const open = []
    for (const row of mine) {
      const kid = state.kids.find((item) => item.id === row.player_id && !item.team_id && item.offer === 'tryout')
      if (kid) open.push(kid)
    }
    if (!open.length) return null
    open.sort(compareRecruits)
    const wrap = el('div', 'played-list')
    wrap.append(el('p', 'section', 'TRYOUTS'))
    for (const kid of open) {
      const card = el('div', 'card tryout')
      if (state.seenId === kid.id) card.classList.add('seen')
      const head = el('div', 'card-head')
      head.append(kidTitle(kidName(kid), kid.home_perk, nameClass(kid.home_perk, 'card-title'), () => openDetails(kid, card)))
      card.append(head)
      const blurb = kidBlurb(kid)
      if (blurb) card.append(blurb)
      card.append(el('p', 'card-wait', tryoutWaitLine(coachesLeft(kid))))
      wrap.append(card)
    }
    return wrap
  }

  function coachesLeft(kid) {
    return coachesWaiting(state.teams.map((team) => team.id), state.passes, kid.id)
  }

  function bidCard(bid, kid) {
    const card = el('div', 'card')
    if (state.seenId === kid.id) card.classList.add('seen')
    const head = el('div', 'card-head')
    head.append(kidTitle(kidName(kid), kid.home_perk, nameClass(kid.home_perk, 'card-title'), () => openDetails(kid, card)))
    const team = myTeam()
    const leader = bid.high_team_id === team?.id
    const note = highBidNote(leader)
    const blurb = kidBlurb(kid)
    if (note) {
      card.append(head)
      if (blurb) card.append(blurb)
      if (state.bidError && state.bidKid === kid.id) card.append(el('p', 'alert', state.bidError))
      card.append(highBidButton(bid), el('p', 'card-wait high-bid', note))
      return card
    }
    const offer = bidOffer(kid, Number(bid.bottlecap_bid) || 0)
    const choose = bidButton('BID', () => openBidPopup(kid, 'raise', Number(bid.bottlecap_bid) || 0))
    choose.disabled = Boolean(offer.why)
    const actions = el('div', 'card-actions')
    actions.append(choose)
    head.append(actions)
    card.append(head)
    if (blurb) card.append(blurb)
    card.append(highBidButton(bid))
    if (!coachPrice(kid)) card.append(el('p', 'alert', 'THE PRICE DID NOT LOAD'))
    if (state.bidError && state.bidKid === kid.id) card.append(el('p', 'alert', state.bidError))
    if (offer.why) card.append(el('p', 'why', offer.why))
    const clock = myClock('bid', bid.id)
    if (clock) card.append(turnLine(clock))
    return card
  }

  async function onBid(kind, playerId, bottlecaps) {
    if (state.bidBusy) return
    state.bidBusy = true
    state.bidError = ''
    state.bidKid = playerId
    state.coverKid = ''
    state.confirmTryout = ''
    state.confirmPass = ''
    state.confirmBid = null
    paint()
    const args = { player_id: playerId }
    const call = kind === 'enter'
      ? supabase.rpc('enter_recruit_bid', { ...args, bottlecaps })
      : kind === 'tryout'
        ? supabase.rpc('join_tryout', args)
        : kind === 'pass'
          ? supabase.rpc('pass_recruit', args)
          : supabase.rpc('raise_recruit_bid', { ...args, bottlecaps })
    const { error } = await call
    if (host.dataset.paint !== token || !host.isConnected) return
    state.bidBusy = false
    if (error) {
      state.bidError = (error.message || 'THAT BID DID NOT LAND.').toUpperCase()
      state.coverKid = ''
      paint()
      return
    }
    state.bidError = ''
    state.bidKid = ''
    await load()
  }

  function kidCard(kid) {
    const passed = myPass(kid)?.choice === 'pass'
    const offered = myPass(kid)?.choice === 'tryout'
    const tone = passed ? 'card kid-card passed' : kid.offer === 'tryout' ? 'card kid-card tryout' : 'card kid-card'
    const card = el('div', tone)
    card.dataset.kid = kid.id
    if (state.seenId === kid.id) card.classList.add('seen')
    const head = el('div', 'card-head')
    const title = el('span', 'kid-title')
    title.append(kidTitle(kidName(kid), kid.home_perk, nameClass(kid.home_perk), () => openDetails(kid, card)))
    head.append(title)
    const actions = el('div', 'card-actions')
    const team = myTeam()
    const bid = openBid(kid)
    const joined = offerFor(bid, team?.id)
    const leading = Boolean(bid && team && bid.high_team_id === team.id)
    const why = el('p', 'why', '')
    if (kid.offer && team && !passed) {
      if (kid.offer === 'tryout' && !offered) {
        const closed = recruitReason(kid)
        const button = bidButton('TRYOUT', () => {
          state.confirmTryout = kid.id
          state.confirmPass = ''
          state.confirmBid = null
          state.detailId = ''
          state.bidError = ''
          paint()
        })
        button.disabled = Boolean(closed)
        const pass = bidButton('PASS', () => askPass(kid.id))
        pass.disabled = state.bidBusy
        actions.append(button, pass)
        why.textContent = closed || ''
      } else if (kid.offer !== 'tryout') {
        const leave = leaveLabel({ inBid: Boolean(joined) || leading, leading })
        if (!joined && !leading) {
          const standing = bid ? Number(bid.bottlecap_bid) || 0 : 0
          const offer = bidOffer(kid, standing)
          const choose = bidButton('BID', () => openBidPopup(kid, 'enter', standing))
          choose.disabled = Boolean(offer.why)
          actions.append(choose)
          why.textContent = offer.why
        } else if (joined && state.bidBusy) {
          why.textContent = 'THAT BID IS IN PROGRESS'
        }
        if (leave) {
          const pass = bidButton(leave, () => {
            if (leave === 'PASS') askPass(kid.id)
            else onBid('pass', kid.id)
          })
          pass.disabled = state.bidBusy
          actions.append(pass)
        }
      }
    }
    if (actions.childNodes.length) head.append(barActions(actions))
    card.append(head, kidStatGrid(kid.base_stats, state.marks.get(kid.id)))
    const face = kidBlurb(kid)
    if (face) card.append(face)
    const brought = perkLine(kid.home_perk)
    if (brought) card.append(el('span', '', brought))
    if (!passed && kid.offer && kid.offer !== 'tryout') {
      if (state.bidsFailed) card.append(el('p', 'alert', 'THE BIDS DID NOT LOAD'))
      else if (state.strengthFailed || !coachPrice(kid)) card.append(el('p', 'alert', 'THE PRICE DID NOT LOAD'))
    }
    if (why.textContent) card.append(why)
    if (passed) card.append(el('p', 'card-wait', 'PASSED'))
    else if (offered) {
      card.append(state.bidsFailed
        ? el('p', 'alert', 'THE BIDS DID NOT LOAD')
        : el('p', 'card-wait', tryoutWaitLine(coachesLeft(kid))))
    } else if (bid && kid.offer && kid.offer !== 'tryout') {
      card.append(highBidButton(bid))
      card.append(el('p', leading ? 'card-wait high-bid' : 'card-wait', leading ? 'YOU HAVE THE HIGH BID' : 'BIDDING IS IN PROGRESS'))
    }
    if (!passed && kid.offer === 'tryout' && !offered) {
      const clock = myClock('tryout', kid.id)
      if (clock) card.append(turnLine(clock))
    } else if (!passed && !offered && bid && kid.offer && kid.offer !== 'tryout') {
      const clock = myClock('bid', bid.id)
      if (clock) card.append(turnLine(clock))
    }
    return card
  }

  function openDetails(kid, card) {
    state.seenId = kid.id
    state.detailId = kid.id
    state.coverKid = ''
    state.confirmPass = ''
    state.confirmBid = null
    state.confirmTryout = ''
    markSeenCard(host, card)
    presentKid()
  }

  function deletePopup(season) {
    const form = document.createElement('form')
    form.id = 'delete-season'
    form.className = 'open-season'
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      onDelete(season)
    })
    const name = document.createElement('input')
    name.name = 'season-name'
    name.required = true
    name.maxLength = CLUB_NAME_LIMIT
    name.autocomplete = 'off'
    name.spellcheck = false
    name.value = state.deleteTyped
    const nameLabel = el('label')
    nameLabel.append(el('span', '', 'SEASON NAME'), name)
    form.append(nameLabel)
    if (state.deleteError) form.append(el('p', 'alert', state.deleteError))
    mountPopup(host, {
      title: 'DELETE THIS SEASON',
      note: `TYPE ${season.name}. THE TEAMS, GAMES, AND KIDS GO WITH IT.`,
      actions: [
        {
          label: 'DELETE',
          submit: true,
          form: 'delete-season',
          disabled: state.busy || !sameSeasonName(state.deleteTyped, season.name),
          reason: deleteReason({
            busy: state.busy,
            named: sameSeasonName(state.deleteTyped, season.name),
          }),
        },
        {
          label: 'BACK',
          onClick() {
            state.confirmDelete = false
            state.deleteError = ''
            closePopup()
          },
        },
      ],
      content: form,
      onClose() {
        state.confirmDelete = false
      },
      focus(box) {
        const input = box.querySelector('input')
        const del = box.querySelector('.card-actions button')
        const sync = () => {
          state.deleteTyped = input.value
          const named = sameSeasonName(input.value, season.name)
          if (del) del.disabled = state.busy || !named
          const reason = deleteReason({ busy: state.busy, named })
          const note = box.querySelector('.why')
          if (note) {
            note.hidden = !reason
            note.textContent = reason
          }
        }
        input.addEventListener('input', sync)
        sync()
        input.focus()
      },
    })
    state.confirmDelete = true
  }

  async function onDelete(season) {
    if (state.busy || !sameSeasonName(state.deleteTyped, season?.name)) return
    state.busy = true
    state.deleteError = ''
    state.confirmDelete = true
    paint()
    const { error } = await supabase.rpc('delete_season', {
      season_id: seasonId,
      season_name: cleanClubName(state.deleteTyped),
    })
    if (host.dataset.paint !== token || !host.isConnected) return
    state.busy = false
    if (error) {
      state.deleteError = (error.message || 'THE SEASON WAS NOT DELETED.').toUpperCase()
      state.confirmDelete = true
      paint()
      return
    }
    state.confirmDelete = false
    closePopup()
    leaveSeason()
  }

  async function onPlay() {
    if (state.busy) return
    state.busy = true
    state.playError = ''
    paint()
    const { error } = await supabase.rpc('play_ball', { season_id: seasonId })
    if (host.dataset.paint !== token || !host.isConnected) return
    state.busy = false
    if (error) {
      state.playError = (error.message || 'PLAY BALL DID NOT START.').toUpperCase()
      paint()
      return
    }
    state.section = 'dashboard'
    await load()
  }

  async function onStart() {
    if (state.busy) return
    state.busy = true
    state.draftError = ''
    paint()
    const { error } = await supabase.rpc('start_draft', { season_id: seasonId })
    if (host.dataset.paint !== token || !host.isConnected) return
    state.busy = false
    if (error) {
      state.draftError = (error.message || 'THE DRAFT DID NOT START.').toUpperCase()
      paint()
      return
    }
    onOpenDraft?.()
  }

  async function onSubmit(event) {
    event.preventDefault()
    if (state.busy) return
    const data = new FormData(event.currentTarget)
    const teamName = cleanClubName(String(data.get('team-name') || ''))
    state.name = teamName
    if (!clubNameOk(teamName)) {
      state.error = CLUB_NAME_ERROR
      paint()
      return
    }
    state.busy = true
    state.error = ''
    paint()
    const { error } = await supabase.rpc('create_team', {
      season_id: seasonId,
      team_name: teamName,
    })
    if (host.dataset.paint !== token || !host.isConnected) return
    state.busy = false
    if (error) {
      state.error = (error.message || 'THAT TEAM WAS NOT NAMED.').toUpperCase()
      paint()
      return
    }
    state.name = ''
    await load()
  }

  async function seasonRow() {
    const embed = 'commissioner:profiles!seasons_commissioner_id_fkey(coach_name)'
    const full = await supabase.from('seasons').select(`${SEASON_COLUMNS}, start_error, ${embed}`).eq('id', seasonId).maybeSingle()
    if (!full.error) return full
    const message = full.error.message || ''
    const droppedWindow = /interaction_any_time|window_start_minute|window_end_minute|interaction_timezone|turn_hours/i.test(message)
    const columns = droppedWindow ? SEASON_COLUMNS_PLAIN : `${SEASON_COLUMNS}, start_error`
    if (droppedWindow || /commissioner|profiles|start_error|dev_mode/i.test(message)) {
      const named = await supabase.from('seasons').select(`${columns}, ${embed}`).eq('id', seasonId).maybeSingle()
      if (!named.error) return named
      const bare = await supabase.from('seasons').select(columns).eq('id', seasonId).maybeSingle()
      if (!bare.error || droppedWindow) return bare
      if (/start_error|dev_mode/i.test(bare.error.message || '')) {
        return supabase.from('seasons').select('id, name, commissioner_id, status, official_weekdays, practice_every_days, weeks, draft_rounds, roster_cap, start_error').eq('id', seasonId).maybeSingle()
      }
      return bare
    }
    return full
  }

  async function maybeStartSeason() {
    const season = state.season
    if (state.playAsked || state.busy || !season) return
    if (!shouldAutoStart({
      status: season.status,
      commissioner: season.commissioner_id === state.userId,
      draft: state.draftFailed ? null : state.draft,
      startError: season.start_error || '',
      playError: state.playError,
    })) return
    state.playAsked = true
    state.busy = true
    paint()
    const { error } = await supabase.rpc('play_ball', { season_id: seasonId })
    if (host.dataset.paint !== token || !host.isConnected) return
    state.busy = false
    if (error) {
      const message = (error.message || 'PLAY BALL DID NOT START.').toUpperCase()
      if (message.includes('ALREADY STARTED')) {
        state.playError = ''
        await load()
        return
      }
      state.playError = message
      paint()
      return
    }
    state.playError = ''
    state.section = 'dashboard'
    await load()
  }

  let pull = 0

  async function loadStrengths(kids, ticket) {
    const versions = [...new Set(
      (kids || []).filter((kid) => kid.offer === 'price').map((kid) => kid.settings_version),
    )]
    if (!versions.length) {
      if (ticket !== pull) return
      state.strengths = {}
      state.strengthFailed = false
      return
    }
    const rows = await Promise.all(versions.map(async (version) => {
      const { data, error } = await supabase.rpc('recruiting_strength', { settings_version: version })
      return { version, data, error }
    }))
    if (ticket !== pull) return
    if (rows.some((row) => row.error || !Number.isFinite(Number(row.data)))) {
      state.strengthFailed = true
      state.strengths = {}
      return
    }
    state.strengthFailed = false
    state.strengths = Object.fromEntries(rows.map((row) => [row.version, Number(row.data)]))
  }

  async function loadRewards(games, ticket) {
    const versions = rewardVersions(games)
    if (!versions.length) {
      if (ticket !== pull) return
      state.rewards = {}
      state.rewardsFailed = false
      return
    }
    const rows = await Promise.all(versions.map(async (version) => {
      const { data, error } = await supabase.rpc('game_rewards', { settings_version: version })
      return { version, data, error }
    }))
    if (ticket !== pull) return
    if (rows.some((row) => row.error || !rewardsReady(row.data))) {
      state.rewardsFailed = true
      state.rewards = {}
      return
    }
    state.rewardsFailed = false
    state.rewards = Object.fromEntries(rows.map((row) => [String(row.version), row.data]))
  }

  async function load() {
    const mine = ++pull
    const session = await supabase.auth.getSession()
    if (mine !== pull || host.dataset.paint !== token || !host.isConnected) return
    if (session.data.session) {
      try {
        await supabase.rpc('settle_due_turns')
      } catch {
        // A missing clock settles on the next visit.
      }
    }
    if (mine !== pull || host.dataset.paint !== token || !host.isConnected) return
    const [season, teams, kids, draft, games, standings, lineup, locks, bids, trades, offers, passes, clocks, bidLog, notes] = await Promise.all([
      seasonRow(),
      supabase
        .from('teams')
        .select('id, name, coach_id, bottlecaps, reputation, icon')
        .eq('season_id', seasonId)
        .order('created_at', { ascending: true }),
      supabase
        .from('players')
        .select('id, team_id, given_name, family_name, nickname, sex, flavor, base_stats, offer, reputation_cost, bottlecap_cost, preference, home_perk, portrait, settings_version, created_at')
        .eq('season_id', seasonId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true }),
      supabase
        .from('draft_state')
        .select('pick_index,order')
        .eq('season_id', seasonId)
        .maybeSingle(),
      supabase
        .from('games')
        .select('id, home_team_id, away_team_id, starts_at, status, weather, is_practice, dev, result, narrative, settings_version')
        .eq('season_id', seasonId)
        .order('starts_at', { ascending: true })
        .order('id', { ascending: true }),
      supabase
        .from('standings')
        .select('team_id, wins, losses')
        .eq('season_id', seasonId),
      supabase.from('lineups').select('team_id, player_id, slot, batting_order'),
      supabase.from('lineup_locks').select('game_id, team_id'),
      supabase
        .from('recruit_bids')
        .select('id, player_id, status, reputation_bid, bottlecap_bid, high_team_id, closes_at')
        .eq('season_id', seasonId)
        .eq('status', 'open'),
      supabase
        .from('trades')
        .select('bottlecaps, pay_side, status, from_team_id, to_team_id')
        .eq('season_id', seasonId)
        .in('status', ['open', 'accepted']),
      supabase
        .from('recruit_offers')
        .select('id, bid_id, season_id, team_id')
        .eq('season_id', seasonId),
      supabase
        .from('recruit_passes')
        .select('id, player_id, season_id, team_id, choice')
        .eq('season_id', seasonId),
      supabase
        .from('turn_clocks')
        .select('id, kind, subject_id, team_id, turn_key, due_at')
        .eq('season_id', seasonId),
      supabase
        .from('recruit_bid_log')
        .select('id, bid_id, season_id, team_id, bottlecaps, created_at')
        .eq('season_id', seasonId)
        .order('created_at', { ascending: true }),
      supabase.from('coach_clipboard').select('player_id, stat_key'),
    ])
    if (mine !== pull || host.dataset.paint !== token || !host.isConnected) return
    state.userId = session.data.session?.user?.id ?? ''
    state.marks = notes.error ? new Map() : clipboardMarks(notes.data)
    state.clocksFailed = Boolean(clocks.error)
    state.clocks = clocks.error ? [] : (clocks.data || [])
    state.kids = null
    state.lineupFailed = false
    state.lineup = []
    state.locksFailed = false
    state.locks = []
    const logMissing = Boolean(bidLog.error) && /recruit_bid_log|schema cache/i.test(bidLog.error.message || '')
    state.bidsFailed = Boolean(bids.error || offers.error || passes.error)
    state.bidLogFailed = Boolean(bidLog.error) && !logMissing
    state.bids = bids.error ? [] : (bids.data || [])
    state.trades = trades.error ? [] : (trades.data || [])
    state.offers = offers.error ? [] : (offers.data || [])
    state.passes = passes.error ? [] : (passes.data || [])
    state.bidLog = bidLog.error ? [] : (bidLog.data || [])
    state.draftFailed = Boolean(draft.error)
    state.draft = draft.error ? null : draft.data
    state.gamesFailed = Boolean(games.error)
    state.games = games.error ? [] : (games.data || [])
    state.standingsFailed = Boolean(standings.error)
    state.standings = standings.error ? [] : (standings.data || [])
    if (season.error || teams.error) {
      state.error = ((season.error || teams.error).message || 'THE SEASON DID NOT LOAD.').toUpperCase()
      state.season = null
      state.teams = []
      state.games = []
      state.gamesFailed = false
      state.standings = []
      state.standingsFailed = false
      state.missing = false
      state.draft = null
      state.draftFailed = false
      state.bids = []
      state.offers = []
      state.passes = []
      state.bidLog = []
      state.bidsFailed = false
      state.bidLogFailed = false
      state.clocks = []
      state.clocksFailed = false
    } else if (!season.data) {
      state.missing = true
      state.season = null
      state.teams = []
      state.games = []
      state.gamesFailed = false
      state.standings = []
      state.standingsFailed = false
      state.draft = null
      state.draftFailed = false
      state.bids = []
      state.offers = []
      state.passes = []
      state.bidLog = []
      state.bidsFailed = false
      state.bidLogFailed = false
      state.clocks = []
      state.clocksFailed = false
    } else {
      state.missing = false
      state.season = season.data
      state.teams = teams.data || []
      const mineId = state.teams.find((team) => team.coach_id === state.userId)?.id || ''
      state.lineupFailed = Boolean(lineup.error)
      state.lineup = lineup.error ? [] : (lineup.data || []).filter((row) => row.team_id === mineId)
      state.locksFailed = Boolean(locks.error)
      state.locks = locks.error ? [] : (locks.data || [])
      if (kids.error) {
        state.error = (kids.error.message || 'THE KIDS DID NOT LOAD.').toUpperCase()
        state.strengths = {}
        state.strengthFailed = false
      } else {
        state.kids = kids.data || []
        await loadStrengths(state.kids, mine)
      }
      if (mine !== pull) return
      if (state.gamesFailed) {
        state.rewards = {}
        state.rewardsFailed = false
      } else {
        await loadRewards(state.games, mine)
      }
    }
    if (mine !== pull || host.dataset.paint !== token || !host.isConnected) return
    await reloadInvites(mine)
    if (mine !== pull || host.dataset.paint !== token || !host.isConnected) return
    state.unready = []
    const openSeason = state.season
    if (openSeason && openSeason.status === 'forming' && openSeason.commissioner_id === state.userId) {
      const gaps = await supabase.rpc('unready_coaches', { season_id: seasonId })
      if (mine !== pull || host.dataset.paint !== token || !host.isConnected) return
      if (!gaps.error) {
        state.unready = (gaps.data || []).map((row) => String(row.label || '').trim()).filter(Boolean)
      }
    }
    state.loaded = true
    await maybeOpenBoard()
    if (mine !== pull || host.dataset.paint !== token || !host.isConnected) return
    await maybeStartSeason()
  }

  function retire(channel) {
    supabase.removeChannel(channel)
    if (seasonRoom === channel) seasonRoom = null
    if (seasonPendingRoom === channel) seasonPendingRoom = null
  }

  function onRemote() {
    if (host.dataset.paint !== token || !host.isConnected) {
      retire(ready)
      retire(pending)
      return
    }
    load()
  }

  // Players and the draft are already published. The other tables stay on a
  // second channel so a missing publication does not drop those picks.
  const ready = supabase.channel(`season:${seasonId}`)
  bindChanges(ready, seasonReadyChanges(seasonId), onRemote)
  seasonRoom = ready.subscribe()
  const pending = supabase.channel(`season-pending:${seasonId}`)
  bindChanges(pending, seasonPendingChanges(seasonId), onRemote)
  seasonPendingRoom = pending.subscribe()

  paint()
  load()
}
