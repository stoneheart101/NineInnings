import { supabase } from '../supabase.js'
import { contentSkeleton } from '../skeleton.js'
import { fetchHeld } from '../held-purse.js'
import { clipboardMarks } from '../hidden-stats.js'
import { kidStatGrid } from '../stat-color.js'
import { barActions, closePopup, mountPopup, popupKind } from '../popup.js'
import { markedTradeKids, tradeCompare } from '../trade-form.js'
import { clearRosterKid, rosterKidId, watchRoster } from '../roster-focus.js'
import { kidInTrade } from '../voicemail.js'
import { WHY } from '../why.js'
import { hideToast, showToast } from '../toast.js'
import { teamTabRow } from '../team-tabs.js'
import { nameClass, perkHelp, perkLine, withHomeStar } from '../home-perk.js'
import { kidNameButton, markSeenCard, showKidPopup } from '../kid-details.js'
import { kidBlurb, openPortraitLibrary, portraitId, saveKidPortrait, seasonPortraits } from '../kid-face.js'
import { sortedByStat, statSortRow } from '../stat-sort.js'
import { choiceLabel } from '../lineup-pick.js'

const SLOTS = [
  [1, 'MOUND'],
  [2, 'CATCHER'],
  [3, 'FIRST'],
  [4, 'SECOND'],
  [5, 'THIRD'],
  [6, 'SHORT'],
  [7, 'LEFT'],
  [8, 'CENTER'],
  [9, 'RIGHT'],
]

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function counted(value, one, many) {
  return `${value} ${value === 1 ? one : many}`
}

function kidName(kid) {
  return [kid.given_name, kid.family_name].filter(Boolean).join(' ') || 'KID'
}

function seasonOf(team) {
  const season = Array.isArray(team?.seasons) ? team.seasons[0] : team?.seasons
  return season || null
}

let room = null
let stopRosterWatch = null

export function closeTeam() {
  hideToast()
  stopRosterWatch?.()
  stopRosterWatch = null
  if (!room) return
  const current = room
  room = null
  supabase.removeChannel(current)
}

export function renderTeam(prompt, { teamId, setTeam, onDesk, onLeave, onOpen }) {
  closeTeam()
  const token = String(Math.random())
  prompt.dataset.paint = token
  const state = {
    team: null,
    kids: [],
    userId: '',
    error: '',
    releaseError: '',
    releaseKid: '',
    confirmKid: '',
    lineup: {},
    order: {},
    lineupError: '',
    lineupKid: '',
    lineupBusy: false,
    busy: false,
    missing: false,
    mine: false,
    loaded: false,
    held: { bottlecaps: 0, reputation: 0, trades: 0 },
    trades: [],
    marks: new Map(),
    tradeKid: '',
    tradeOthers: [],
    tradeMarks: [],
    tradeMarkCount: 0,
    tradeNotes: {},
    tradeNotesFailed: false,
    tradePick: '',
    tradeCaps: '0',
    tradeSide: '',
    tradeError: '',
    tradeLoading: false,
    keepTrade: false,
    detailId: '',
    seenId: '',
    sort: '',
    games: [],
    gamesFailed: false,
  }

  function dropped() {
    if (prompt.dataset.paint === token) return false
    hideToast(token)
    return true
  }

  function holdPickers() {
    prompt.querySelectorAll('.card-pickers select, .kid-card button').forEach((control) => {
      control.disabled = true
    })
    document.querySelectorAll('.popup .lineup-slot select').forEach((control) => {
      control.disabled = true
    })
    showToast(WHY.rosterChange, token)
  }

  function paint() {
    if (prompt.dataset.paint !== token) return
    if (state.busy || state.lineupBusy) showToast(WHY.rosterChange, token)
    else hideToast(token)
    if (popupKind() !== 'coach' && popupKind() !== 'season' && popupKind() !== 'kid' && popupKind() !== 'join' && popupKind() !== 'trade' && popupKind() !== 'portrait') closePopup()
    prompt.replaceChildren()
    const box = el('div', 'choices')

    if (!state.loaded) {
      prompt.append(contentSkeleton())
      return
    }
    if (state.missing) {
      onLeave?.(state.team?.season_id || '')
      return
    }
    if (!state.team) {
      setTeam?.(null)
      onDesk?.({ seasonId: '', teamId: '' })
      if (state.error) box.append(el('p', 'alert', state.error))
      if (box.childNodes.length) prompt.append(box)
      state.detailId = ''
      if (popupKind() === 'kid') closePopup()
      return
    }
    if (!state.mine) {
      clearRosterKid()
      setTeam?.(null)
      onDesk?.({ seasonId: state.team.season_id, teamId: '' })
      box.append(el('p', '', 'THAT TEAM IS NOT YOURS'))
      prompt.append(box)
      state.detailId = ''
      if (popupKind() === 'kid') closePopup()
      return
    }

    onDesk?.({ seasonId: state.team.season_id, teamId: state.team.id })
    const season = seasonOf(state.team)
    setTeam?.({
      name: state.team.name,
      season: season?.name || 'SEASON',
      bottlecaps: state.team.bottlecaps,
      reputation: state.team.reputation,
      heldBottlecaps: state.held?.bottlecaps || 0,
      heldReputation: state.held?.reputation || 0,
      heldTrades: state.held?.trades || 0,
    })
    prompt.append(teamTabRow('roster', onOpen))
    const cap = Number(season?.roster_cap)
    if (Number.isInteger(cap) && state.kids.length >= cap) {
      box.append(el('p', 'season-role', 'THE BENCH IS FULL'))
    }
    if (state.error) box.append(el('p', 'alert', state.error))
    if (state.lineupError && !state.lineupKid) box.append(el('p', 'alert', state.lineupError))
    if (box.childNodes.length) prompt.append(box)

    const focusKid = rosterTarget()
    const board = el('div', 'choices')
    if (!state.kids.length) {
      board.append(el('p', '', 'NO KIDS YET'))
    } else {
      board.append(el('p', '', counted(state.kids.length, 'KID', 'KIDS')))
      board.append(statSortRow(state.sort, (sort) => {
        state.sort = sort
        paint()
      }))
      const list = el('div', 'kid-list')
      const kids = state.sort ? sortedByStat(state.kids, state.sort) : state.kids
      for (const kid of kids) list.append(kidCard(kid))
      board.append(list)
    }
    prompt.append(board)
    if (focusKid) scrollRosterKid(focusKid)
    const pending = state.kids.length > 9 ? state.kids.find((kid) => kid.id === state.confirmKid) : null
    if (state.kids.length <= 9) state.confirmKid = ''
    if (state.tradeKid) {
      tradePopup()
    } else if (pending) {
      mountPopup(prompt, {
        title: `RELEASE ${kidLabel(pending)}?`,
        note: pending.tryout_status === 'playing' && pending.offer === 'tryout'
          ? 'THIS KID WILL LEAVE THE TEAM AND GO BACK ON THE BOARD FOR A BID'
          : 'THIS KID WILL BE REMOVED FROM THE TEAM AND PLACED BACK IN THE POOL',
        actions: [
          { label: 'RELEASE', onClick: () => onRelease(pending.id) },
          {
            label: 'BACK',
            onClick() {
              state.confirmKid = ''
              paint()
            },
          },
        ],
        onClose() {
          state.confirmKid = ''
          paint()
        },
      })
    } else if (popupKind() !== 'portrait') {
      presentKid()
    }
  }

  async function saveFace(kid, picture) {
    await saveKidPortrait(supabase, kid.id, picture)
    kid.portrait = picture
  }

  async function changeFace(kid) {
    const used = await seasonPortraits(supabase, state.team?.season_id).catch(() => [])
    if (prompt.dataset.paint !== token) return
    openPortraitLibrary({
      sex: kid.sex,
      current: portraitId(kid),
      used,
      onChoose: (picture) => saveFace(kid, picture),
      onClose() { paint() },
    })
  }

  function presentKid() {
    const kid = state.kids.find((item) => item.id === state.detailId)
    if (!kid) {
      state.detailId = ''
      if (popupKind() === 'kid') closePopup()
      return
    }
    showKidPopup({
      id: kid.id,
      name: kidLabel(kid),
      stats: kid.base_stats,
      sex: kid.sex,
      perk: perkLine(kid.home_perk),
      help: perkHelp(kid.home_perk),
      homeHelp: Boolean(perkLine(kid.home_perk)),
      position: detailPosition(kid),
      games: state.games,
      gamesFailed: state.gamesFailed,
      portrait: () => kid.portrait,
      owned: state.mine,
      onPick: state.mine ? (picture) => saveFace(kid, picture) : null,
      loadUsed: () => seasonPortraits(supabase, state.team?.season_id),
      onRefresh() { paint() },
      onClose() { state.detailId = '' },
    })
  }

  function detailPosition(kid) {
    const spot = el('div')
    spot.append(positionPicker(kid))
    if (state.lineupError && state.lineupKid === kid.id) {
      spot.append(el('p', 'alert', state.lineupError))
    }
    return spot
  }

  function kidLabel(kid) {
    const nick = kid.nickname ? ` "${kid.nickname}"` : ''
    return `${kidName(kid)}${nick}`
  }

  function rosterTarget() {
    const id = rosterKidId()
    if (!id || !state.loaded || !state.mine) return ''
    if (!state.kids.some((kid) => kid.id === id)) {
      clearRosterKid()
      return ''
    }
    state.seenId = id
    return id
  }

  function scrollRosterKid(id) {
    clearRosterKid()
    const card = prompt.querySelector(`[data-kid="${CSS.escape(id)}"]`)
    if (!card) return
    requestAnimationFrame(() => {
      if (prompt.dataset.paint !== token || !card.isConnected) return
      card.scrollIntoView({ block: 'center', inline: 'nearest' })
    })
  }

  function showKidOnRoster(id) {
    if (!state.loaded || !state.mine || !state.kids.some((kid) => kid.id === id)) return false
    clearRosterKid()
    state.detailId = ''
    state.tradeKid = ''
    state.confirmKid = ''
    state.seenId = id
    if (popupKind() === 'kid') closePopup()
    paint()
    scrollRosterKid(id)
    return true
  }

  function kidCard(kid) {
    const card = el('div', 'card kid-card')
    card.dataset.kid = kid.id
    if (state.seenId === kid.id) card.classList.add('seen')
    const head = el('div', 'card-head')
    const title = el('span', 'kid-title')
    title.append(withHomeStar(kidNameButton(kidLabel(kid), nameClass(kid.home_perk), () => {
      state.seenId = kid.id
      state.detailId = kid.id
      markSeenCard(prompt, card)
      presentKid()
    }), kid.home_perk))
    if (kid.tryout_status === 'playing') title.append(el('span', 'tryout-mark', 'TRYOUT'))
    head.append(title)
    const pendingTrade = kidInTrade(state.trades, kid.id)
    const actions = el('div', 'card-actions')
    if (seasonOf(state.team)?.status === 'active' && !pendingTrade) {
      const trade = el('button', '', 'TRADE')
      trade.type = 'button'
      trade.disabled = state.busy || state.lineupBusy
      trade.addEventListener('click', () => {
        if (state.busy || state.lineupBusy) return
        openTrade(kid)
      })
      actions.append(trade)
    }
    if (state.kids.length > 9 && !pendingTrade) {
      const release = el('button', '', 'RELEASE')
      release.type = 'button'
      release.disabled = state.busy || state.lineupBusy
      release.addEventListener('click', () => {
        if (state.busy || state.lineupBusy) return
        state.confirmKid = kid.id
        state.tradeKid = ''
        state.releaseError = ''
        paint()
      })
      actions.append(release)
    }
    if (actions.childNodes.length) head.append(barActions(actions))
    card.append(head, kidStatGrid(kid.base_stats, state.marks.get(kid.id)))
    const blurb = kidBlurb(kid, state.mine ? { onPick: () => changeFace(kid) } : {})
    if (blurb) card.append(blurb)
    const brought = perkLine(kid.home_perk)
    if (brought) card.append(el('span', '', brought))
    if (kid.tryout_status === 'playing' && kid.offer === 'tryout') {
      card.append(el('p', '', 'IF THE FIRST OFFICIAL GAME IS NOT A WIN, THIS KID IS BACK UP FOR BID.'))
    }
    if (kid.penalty_until_game_id) card.append(el('p', '', 'PLAYING FLAT'))
    card.append(pickers(kid))
    if (state.lineupError && state.lineupKid === kid.id) {
      card.append(el('p', 'alert', state.lineupError))
    }
    if (state.releaseError && state.releaseKid === kid.id) {
      card.append(el('p', 'alert', state.releaseError))
    }
    if (pendingTrade) card.append(el('p', 'why', 'THAT KID IS IN A TRADE'))
    return card
  }

  function capAmount() {
    const amount = Number(state.tradeCaps)
    if (!Number.isInteger(amount) || amount < 0 || amount > 1000000) return null
    return amount
  }

  function tradePopup() {
    const kid = state.kids.find((item) => item.id === state.tradeKid)
    if (!kid) {
      state.tradeKid = ''
      return
    }
    const caps = capAmount()
    const sending = state.tradeSide === 'from' && caps > 0
    const cannotPay = sending && caps > Number(state.team?.bottlecaps || 0)
    const kids = markedTradeKids(state.tradeOthers, state.tradeMarks, state.trades)
    const picked = kids.find((item) => item.id === state.tradePick) || null
    const noMarks = !state.tradeLoading && state.tradeMarkCount === 0
    const noKids = !state.tradeLoading && state.tradeMarkCount > 0 && kids.length === 0
    const needKid = !state.tradeLoading && !noMarks && !noKids && !picked
    const needSide = caps > 0 && state.tradeSide !== 'from' && state.tradeSide !== 'to'
    const content = el('div', 'tape-picks')
    const pick = document.createElement('select')
    pick.className = 'tape-pick'
    const blank = document.createElement('option')
    blank.value = ''
    blank.textContent = 'CHOOSE A KID'
    pick.append(blank)
    for (const other of kids) {
      const option = document.createElement('option')
      option.value = other.id
      option.textContent = other.label
      pick.append(option)
    }
    pick.value = picked ? picked.id : ''
    pick.disabled = state.busy || state.tradeLoading || kids.length === 0
    pick.addEventListener('change', () => {
      state.tradePick = pick.value
      state.tradeError = ''
      paint()
    })
    const money = el('label', 'tape-money')
    const capsField = document.createElement('input')
    capsField.type = 'number'
    capsField.min = '0'
    capsField.max = '1000000'
    capsField.step = '1'
    capsField.inputMode = 'numeric'
    capsField.value = state.tradeCaps
    capsField.disabled = state.busy
    capsField.setAttribute('aria-label', 'BC')
    capsField.addEventListener('input', () => {
      state.tradeCaps = capsField.value
    })
    money.append(capsField, el('span', 'tape-unit', 'BC'))
    const withKid = el('button', state.tradeSide === 'from' ? 'tape-coach on' : 'tape-coach', 'SEND THEM WITH YOUR KID')
    withKid.type = 'button'
    withKid.disabled = state.busy
    withKid.addEventListener('click', () => {
      state.tradeSide = 'from'
      state.tradeError = ''
      paint()
    })
    const ask = el('button', state.tradeSide === 'to' ? 'tape-coach on' : 'tape-coach', 'ASK FOR THEM WITH THEIRS')
    ask.type = 'button'
    ask.disabled = state.busy
    ask.addEventListener('click', () => {
      state.tradeSide = 'to'
      state.tradeError = ''
      paint()
    })
    content.append(pick)
    if (picked) {
      content.append(tradeCompare({
        mine: {
          name: kidLabel(kid),
          stats: kid.base_stats,
          notes: state.tradeNotes?.[kid.id] || [],
          notesFailed: state.tradeNotesFailed,
        },
        theirs: {
          name: picked.name,
          stats: picked.stats,
          notes: state.tradeNotes?.[picked.id] || [],
          notesFailed: state.tradeNotesFailed,
        },
      }))
    }
    content.append(money, withKid, ask)
    content.append(el('p', '', 'THE NUMBER IS BC.'))
    content.append(el('p', '', 'THEY HAVE A TURN TO ANSWER. IF THE TIME RUNS OUT, THE TRADE IS OFF.'))
    content.append(el('p', '', 'A LOCKED KID CAN STILL BE OFFERED. THE SWAP WAITS UNTIL BOTH KIDS ARE OFF A CARD.'))
    if (noMarks) content.append(el('p', 'why', 'MARK A KID FOR TRADE FIRST'))
    if (noKids) content.append(el('p', 'why', 'NO KIDS TO TRADE'))
    if (needKid) content.append(el('p', 'why', 'CHOOSE A KID'))
    if (cannotPay) content.append(el('p', 'why', 'CANNOT PAY THE BOTTLECAPS'))
    if (needSide) content.append(el('p', 'why', 'PICK WHO SENDS THE BOTTLECAPS'))
    if (state.tradeError) content.append(el('p', 'alert', state.tradeError))
    state.keepTrade = true
    mountPopup(prompt, {
      kind: 'trade',
      title: `TRADE ${kidLabel(kid)}`,
      content,
      actions: [
        {
          label: 'OFFER',
          disabled: state.busy || state.tradeLoading || noMarks || noKids || needKid || cannotPay || needSide || !picked,
          onClick: () => onOffer(),
        },
        {
          label: 'BACK',
          onClick() {
            state.keepTrade = false
            state.tradeKid = ''
            closePopup()
          },
        },
      ],
      onClose() {
        if (state.keepTrade) return
        state.tradeKid = ''
        paint()
      },
    })
    state.keepTrade = false
  }

  async function openTrade(kid) {
    state.tradeKid = kid.id
    state.confirmKid = ''
    state.detailId = ''
    state.tradePick = ''
    state.tradeCaps = '0'
    state.tradeSide = ''
    state.tradeError = ''
    state.tradeOthers = []
    state.tradeMarks = []
    state.tradeMarkCount = 0
    state.tradeNotes = {}
    state.tradeNotesFailed = false
    state.tradeLoading = true
    paint()
    const marks = await supabase.from('trade_marks').select('player_id')
    if (dropped() || state.tradeKid !== kid.id) return
    if (marks.error) {
      state.tradeLoading = false
      state.tradeError = (marks.error.message || 'THE MARKS DID NOT LOAD').toUpperCase()
      paint()
      return
    }
    const markIds = (marks.data || []).map((row) => row.player_id).filter(Boolean)
    state.tradeMarks = markIds
    state.tradeMarkCount = markIds.length
    const [players, teams] = await Promise.all([
      markIds.length
        ? supabase
          .from('players')
          .select('id, given_name, family_name, nickname, team_id, base_stats')
          .in('id', markIds)
          .eq('season_id', state.team.season_id)
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from('teams')
        .select('id, name')
        .eq('season_id', state.team.season_id),
    ])
    if (dropped() || state.tradeKid !== kid.id) return
    if (players.error || teams.error) {
      state.tradeLoading = false
      state.tradeError = ((players.error || teams.error).message || 'THE KIDS DID NOT LOAD').toUpperCase()
      state.tradeOthers = []
      paint()
      return
    }
    const clubs = {}
    for (const team of teams.data || []) {
      if (team?.id) clubs[team.id] = team.name || ''
    }
    state.tradeOthers = (players.data || [])
      .filter((player) => player?.team_id && player.team_id !== state.team.id && clubs[player.team_id])
      .map((player) => ({
        id: player.id,
        name: [player.given_name, player.family_name].filter(Boolean).join(' ') || 'KID',
        nickname: player.nickname || '',
        club: clubs[player.team_id] || '',
        stats: player.base_stats,
      }))
    const noteIds = [kid.id, ...state.tradeOthers.map((player) => player.id)]
    const notes = await supabase
      .from('coach_clipboard')
      .select('player_id, stat_key, stat_value, kind')
      .in('player_id', noteIds)
    if (dropped() || state.tradeKid !== kid.id) return
    state.tradeLoading = false
    if (notes.error) {
      state.tradeNotesFailed = true
      state.tradeNotes = {}
    } else {
      const grouped = {}
      for (const row of notes.data || []) {
        if (!grouped[row.player_id]) grouped[row.player_id] = []
        grouped[row.player_id].push(row)
      }
      state.tradeNotes = grouped
    }
    paint()
  }

  async function onOffer() {
    if (state.busy || !state.tradeKid || !state.tradePick) return
    const caps = capAmount()
    if (caps == null) {
      state.tradeError = 'THAT BID IS TOO HIGH'
      paint()
      return
    }
    if (caps > 0 && state.tradeSide !== 'from' && state.tradeSide !== 'to') {
      state.tradeError = 'PICK WHO SENDS THE BOTTLECAPS'
      paint()
      return
    }
    if (state.tradeSide === 'from' && caps > Number(state.team?.bottlecaps || 0)) {
      state.tradeError = 'CANNOT PAY THE BOTTLECAPS'
      paint()
      return
    }
    state.busy = true
    state.tradeError = ''
    paint()
    const { error } = await supabase.rpc('offer_trade', {
      my_player: state.tradeKid,
      their_player: state.tradePick,
      bottlecaps: caps,
      pay_side: caps === 0 ? 'none' : state.tradeSide,
    })
    if (dropped()) return
    state.busy = false
    if (error) {
      state.tradeError = (error.message || 'THAT TRADE STAYED.').toUpperCase()
      paint()
      return
    }
    state.keepTrade = false
    state.tradeKid = ''
    closePopup()
    await load()
  }

  function slotFor(playerId) {
    for (const [slot, id] of Object.entries(state.lineup)) {
      if (id === playerId) return Number(slot)
    }
    return 0
  }

  function orderFor(playerId) {
    for (const [spot, id] of Object.entries(state.order)) {
      if (id === playerId) return Number(spot)
    }
    return 0
  }

  function pickers(kid) {
    const row = el('div', 'card-pickers')
    row.append(positionPicker(kid))
    if (slotFor(kid.id) > 0) row.append(orderPicker(kid))
    return row
  }

  function positionPicker(kid) {
    const row = el('label', 'lineup-slot card-foot')
    const select = document.createElement('select')
    select.dataset.player = kid.id
    select.disabled = state.busy || state.lineupBusy
    const bench = document.createElement('option')
    bench.value = ''
    bench.textContent = 'BENCH'
    select.append(bench)
    for (const [slot, label] of SLOTS) {
      const option = document.createElement('option')
      option.value = String(slot)
      const holder = state.lineup[slot]
      const taken = Boolean(holder && holder !== kid.id)
      option.textContent = choiceLabel(label, taken)
      if (taken) option.className = 'taken'
      select.append(option)
    }
    const current = slotFor(kid.id)
    select.value = current ? String(current) : ''
    select.classList.toggle('bench', current === 0)
    select.addEventListener('change', () => {
      if (state.lineupBusy || state.busy) return
      const chosen = select.value
      // Replacing the selects inside this event also changes the next kid.
      setTimeout(() => {
        if (prompt.dataset.paint !== token || state.lineupBusy || state.busy) return
        onPosition(kid.id, chosen)
      }, 0)
    })
    row.append(select)
    return row
  }

  function orderPicker(kid) {
    const row = el('label', 'lineup-slot card-foot')
    const select = document.createElement('select')
    select.dataset.player = kid.id
    select.dataset.order = 'batting'
    const playing = slotFor(kid.id) > 0
    select.disabled = state.busy || state.lineupBusy || !playing
    const open = document.createElement('option')
    open.value = ''
    open.textContent = 'ORDER'
    select.append(open)
    for (let spot = 1; spot <= 9; spot += 1) {
      const option = document.createElement('option')
      option.value = String(spot)
      const holder = state.order[spot]
      const taken = Boolean(holder && holder !== kid.id)
      option.textContent = choiceLabel(spot, taken)
      if (taken) option.className = 'taken'
      select.append(option)
    }
    const current = playing ? orderFor(kid.id) : 0
    select.value = current ? String(current) : ''
    select.classList.toggle('bench', current === 0)
    select.addEventListener('change', () => {
      if (state.lineupBusy || state.busy || !playing) return
      const chosen = select.value
      setTimeout(() => {
        if (prompt.dataset.paint !== token || state.lineupBusy || state.busy) return
        onOrder(kid.id, chosen)
      }, 0)
    })
    row.append(select)
    return row
  }

  function slotsFromLineup(lineup) {
    const slots = {}
    for (const [slot] of SLOTS) slots[String(slot)] = null
    for (const [slot, playerId] of Object.entries(lineup)) {
      const number = Number(slot)
      if (number >= 1 && number <= 9 && playerId) slots[String(number)] = playerId
    }
    return slots
  }

  async function onPosition(playerId, raw) {
    if (state.lineupBusy || state.busy || !state.team) return
    const slot = raw === '' ? 0 : Number(raw)
    if (raw !== '' && (!Number.isInteger(slot) || slot < 1 || slot > 9)) return
    const previous = slotFor(playerId)
    if (previous === slot) return
    const slots = slotsFromLineup(state.lineup)
    const occupant = slot ? slots[String(slot)] : null
    for (const key of Object.keys(slots)) {
      if (slots[key] === playerId) slots[key] = null
    }
    if (slot) slots[String(slot)] = playerId
    if (occupant && occupant !== playerId && previous) slots[String(previous)] = occupant
    state.lineup = {}
    for (const [key, id] of Object.entries(slots)) {
      if (id) state.lineup[Number(key)] = id
    }
    const still = new Set(Object.values(state.lineup))
    const kept = {}
    for (const [spot, id] of Object.entries(state.order)) {
      if (still.has(id)) kept[Number(spot)] = id
    }
    state.order = kept
    state.lineupBusy = true
    state.lineupError = ''
    state.lineupKid = playerId
    holdPickers()
    const { error } = await supabase.rpc('set_lineup', { team_id: state.team.id, slots })
    if (dropped()) return
    state.lineupBusy = false
    if (error) {
      const message = (error.message || 'THE LINEUP STAYED.').toUpperCase()
      await load()
      if (dropped()) return
      state.lineupError = message
      state.lineupKid = playerId
      paint()
      return
    }
    state.lineupError = ''
    state.lineupKid = ''
    await load()
  }

  function ordersFrom(order) {
    const orders = {}
    for (let spot = 1; spot <= 9; spot += 1) orders[String(spot)] = null
    for (const [spot, playerId] of Object.entries(order)) {
      const number = Number(spot)
      if (number >= 1 && number <= 9 && playerId) orders[String(number)] = playerId
    }
    return orders
  }

  async function onOrder(playerId, raw) {
    if (state.lineupBusy || state.busy || !state.team) return
    if (!slotFor(playerId)) return
    const spot = raw === '' ? 0 : Number(raw)
    if (raw !== '' && (!Number.isInteger(spot) || spot < 1 || spot > 9)) return
    const previous = orderFor(playerId)
    if (previous === spot) return
    const orders = ordersFrom(state.order)
    const occupant = spot ? orders[String(spot)] : null
    for (const key of Object.keys(orders)) {
      if (orders[key] === playerId) orders[key] = null
    }
    if (spot) orders[String(spot)] = playerId
    if (occupant && occupant !== playerId && previous) orders[String(previous)] = occupant
    state.order = {}
    for (const [key, id] of Object.entries(orders)) {
      if (id) state.order[Number(key)] = id
    }
    state.lineupBusy = true
    state.lineupError = ''
    state.lineupKid = playerId
    holdPickers()
    const { error } = await supabase.rpc('set_batting_order', { team_id: state.team.id, orders })
    if (dropped()) return
    state.lineupBusy = false
    if (error) {
      const message = (error.message || 'THE ORDER STAYED.').toUpperCase()
      await load()
      if (dropped()) return
      state.lineupError = message
      state.lineupKid = playerId
      paint()
      return
    }
    state.lineupError = ''
    state.lineupKid = ''
    await load()
  }

  async function onRelease(playerId) {
    if (state.busy) return
    state.confirmKid = ''
    state.busy = true
    state.releaseError = ''
    state.releaseKid = playerId
    paint()
    const { error } = await supabase.rpc('release_player', { player_id: playerId })
    if (dropped()) return
    state.busy = false
    if (error) {
      state.releaseError = (error.message || 'THAT KID STAYED.').toUpperCase()
      paint()
      return
    }
    state.releaseError = ''
    await load()
  }

  function listen(seasonId) {
    if (room || !seasonId) return
    const channel = supabase.channel(`team:${teamId}`)
    const refresh = () => {
      if (prompt.dataset.paint !== token) {
        supabase.removeChannel(channel)
        if (room === channel) room = null
        return
      }
      load()
    }
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'players', filter: `season_id=eq.${seasonId}` },
      refresh,
    )
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'games', filter: `season_id=eq.${seasonId}` },
      refresh,
    )
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'trades', filter: `season_id=eq.${seasonId}` },
      refresh,
    )
    room = channel.subscribe()
  }

  async function load() {
    await supabase.rpc('settle_open_trades')
    if (prompt.dataset.paint !== token) return
    const [session, team] = await Promise.all([
      supabase.auth.getSession(),
      supabase
        .from('teams')
        .select('id, name, coach_id, bottlecaps, reputation, season_id, seasons!teams_season_id_fkey(name, roster_cap, status)')
        .eq('id', teamId)
        .maybeSingle(),
    ])
    if (prompt.dataset.paint !== token) return
    state.userId = session.data.session?.user?.id ?? ''
    if (team.error) {
      state.error = (team.error.message || 'THE TEAM DID NOT LOAD.').toUpperCase()
      state.team = null
      state.kids = []
      state.missing = false
      state.mine = false
      state.loaded = true
      paint()
      return
    }
    if (!team.data) {
      state.missing = true
      state.team = null
      state.kids = []
      state.mine = false
      state.error = ''
      state.loaded = true
      paint()
      return
    }
    state.missing = false
    state.team = team.data
    state.mine = team.data.coach_id === state.userId
    state.error = ''
    if (!state.mine) {
      state.kids = []
      state.loaded = true
      paint()
      return
    }
    const [kids, lineup, held, games, trades, notes] = await Promise.all([
      supabase
        .from('players')
        .select('id, team_id, given_name, family_name, nickname, sex, flavor, base_stats, tryout_status, offer, penalty_until_game_id, home_perk, portrait, created_at')
        .eq('team_id', teamId)
        .eq('season_id', team.data.season_id)
        .order('family_name', { ascending: true })
        .order('given_name', { ascending: true })
        .order('id', { ascending: true }),
      supabase
        .from('lineups')
        .select('slot, player_id, batting_order')
        .eq('team_id', teamId)
        .order('slot', { ascending: true }),
      fetchHeld(supabase, teamId),
      supabase
        .from('games')
        .select('id, result')
        .eq('season_id', team.data.season_id),
      supabase
        .from('trades')
        .select('id, status, from_player_id, to_player_id')
        .eq('season_id', team.data.season_id)
        .in('status', ['open', 'accepted']),
      supabase.from('coach_clipboard').select('player_id, stat_key'),
    ])
    if (prompt.dataset.paint !== token) return
    state.held = held
    state.trades = trades.error ? [] : (trades.data || [])
    state.marks = notes.error ? new Map() : clipboardMarks(notes.data)
    state.gamesFailed = Boolean(games.error)
    state.games = games.error ? [] : (games.data || [])
    if (kids.error) {
      state.error = (kids.error.message || 'THE KIDS DID NOT LOAD.').toUpperCase()
      state.kids = []
    } else {
      state.kids = kids.data || []
    }
    const onTeam = new Set(state.kids.map((kid) => kid.id))
    state.lineup = {}
    state.order = {}
    if (lineup.error) {
      state.lineupError = (lineup.error.message || 'THE LINEUP DID NOT LOAD.').toUpperCase()
    } else {
      state.lineupError = ''
      for (const row of lineup.data || []) {
        if (!onTeam.has(row.player_id)) continue
        state.lineup[row.slot] = row.player_id
        const spot = Number(row.batting_order)
        if (Number.isInteger(spot) && spot >= 1 && spot <= 9) state.order[spot] = row.player_id
      }
    }
    state.loaded = true
    listen(team.data.season_id)
    paint()
  }

  stopRosterWatch = watchRoster(showKidOnRoster)
  paint()
  load()
}
