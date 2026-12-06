import { supabase } from '../supabase.js'
import { contentSkeleton } from '../skeleton.js'
import { fetchHeld } from '../held-purse.js'
import { draftIsActive } from '../menu.js'
import { clipboardMarks } from '../hidden-stats.js'
import { kidStatGrid } from '../stat-color.js'
import { clockLine, draftedKids, draftedLine, picksToggle, poolPick, turnAnnounceKey } from '../draft-board.js'
import { nameClass, perkHelp, perkLine, withHomeStar } from '../home-perk.js'
import { closePopup, mountPopup, popupKind } from '../popup.js'
import { countdownFromStamp, stampTurn } from '../turn-clock.js'
import { kidNameButton, markSeenCard, showKidPopup } from '../kid-details.js'
import { kidBlurb } from '../kid-face.js'
import { sortedByStat, statSortRow } from '../stat-sort.js'

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function kidName(kid) {
  return [kid.given_name, kid.family_name].filter(Boolean).join(' ') || 'KID'
}

function counted(value, one, many) {
  return `${value} ${value === 1 ? one : many}`
}

let room = null
let draftTick = null

export function closeDraft() {
  if (draftTick) clearInterval(draftTick)
  draftTick = null
  if (!room) return
  const current = room
  room = null
  supabase.removeChannel(current)
}

export function renderDraft(prompt, { seasonId, setTeam, onDesk, onLeave, heading = true }) {
  closeDraft()
  const token = String(Math.random())
  prompt.dataset.paint = token
  const state = {
    season: null,
    teams: [],
    kids: [],
    draft: null,
    userId: '',
    error: '',
    pickError: '',
    pickKid: '',
    busy: false,
    more: false,
    sort: '',
    missing: false,
    loaded: false,
    openClubs: {},
    held: { bottlecaps: 0, reputation: 0 },
    detailId: '',
    seenId: '',
    games: [],
    gamesFailed: false,
    marks: new Map(),
    clocks: [],
    pendingTurn: '',
  }
  let announced = ''

  function teamName(id) {
    return state.teams.find((team) => team.id === id)?.name || 'TEAM'
  }

  function paint() {
    if (prompt.dataset.paint !== token) return
    prompt.replaceChildren()
    const box = el('div', 'choices')

    if (!state.loaded) {
      prompt.append(contentSkeleton())
      return
    }
    if (state.missing) {
      onLeave?.(seasonId)
      return
    }
    const mine = state.teams.find((team) => team.coach_id === state.userId)
    if (mine && state.season) {
      setTeam?.({
        name: mine.name,
        season: state.season.name,
        bottlecaps: mine.bottlecaps,
        reputation: mine.reputation,
        heldBottlecaps: state.held?.bottlecaps || 0,
        heldReputation: state.held?.reputation || 0,
        heldTrades: state.held?.trades || 0,
      })
    } else {
      setTeam?.(null)
    }
    onDesk?.({
      seasonId: state.season?.id || '',
      teamId: mine?.id || '',
      drafting: draftIsActive(state.season, state.draft),
      draftKnown: Boolean(state.season),
    })
    if (!state.season) {
      if (state.error) box.append(el('p', 'alert', state.error))
      if (box.childNodes.length) prompt.append(box)
      state.detailId = ''
      if (popupKind() === 'kid') closePopup()
      return
    }

    if (heading) box.append(el('p', 'season-title', state.season.name))
    const order = Array.isArray(state.draft?.order) ? state.draft.order : []
    const pickIndex = Number(state.draft?.pick_index)
    const clock = Number.isInteger(pickIndex) ? order[pickIndex] : undefined
    if (!state.draft) {
      box.append(el('p', '', 'THE DRAFT HAS NOT STARTED'))
    } else if (clock) {
      box.append(el('p', 'season-role', clockLine(teamName(clock), Boolean(mine && mine.id === clock))))
    } else if (order.length) {
      box.append(el('p', 'season-role', 'THE DRAFT IS COMPLETE'))
    }
    if (state.error) box.append(el('p', 'alert', state.error))
    prompt.append(box)
    if (clock && mine && mine.id === clock) {
      const due = (state.clocks || []).find((row) => row.kind === 'draft' && row.team_id === mine.id)
      if (due) box.append(turnStamp(due))
    }
    if (clock && order.length) prompt.append(orderMore(order, pickIndex))
    if (state.draft) prompt.append(board(order, clock))
    presentKid()
    announceTurn()
    armDraftTick()
  }

  function turnStamp(clock) {
    const line = el('p', 'turn-left', '')
    stampTurn(line, state.season, clock.due_at)
    return line
  }

  function armDraftTick() {
    if (draftTick) clearInterval(draftTick)
    draftTick = setInterval(() => {
      if (!prompt.isConnected || prompt.dataset.paint !== token) {
        clearInterval(draftTick)
        draftTick = null
        return
      }
      const now = new Date()
      for (const node of prompt.querySelectorAll('.turn-left')) {
        const next = countdownFromStamp(node, now)
        if (next) node.textContent = next
      }
    }, 1000)
  }

  function announcedPick() {
    if (announced) return announced
    try {
      return sessionStorage.getItem(`nine-turn:${seasonId}`) || ''
    } catch {
      return ''
    }
  }

  function rememberPick(key) {
    announced = key
    try {
      sessionStorage.setItem(`nine-turn:${seasonId}`, key)
    } catch {
      // A private window still shows the popup once for this visit.
    }
  }

  function announceTurn() {
    const order = Array.isArray(state.draft?.order) ? state.draft.order : []
    const pickIndex = Number(state.draft?.pick_index)
    const clock = Number.isInteger(pickIndex) ? order[pickIndex] : undefined
    const mine = state.teams.find((team) => team.coach_id === state.userId)
    const key = turnAnnounceKey(pickIndex, mine?.id, clock)
    if (!key) {
      state.pendingTurn = ''
      if (popupKind() === 'turn') closePopup()
      return
    }
    if (announcedPick() === key) return
    if (popupKind() === 'kid' || state.detailId) {
      state.pendingTurn = key
      return
    }
    state.pendingTurn = ''
    rememberPick(key)
    mountPopup(prompt, {
      kind: 'turn',
      title: 'YOUR TURN',
      note: 'PICK A KID',
      actions: [{ label: 'OK', onClick() { closePopup() } }],
    })
  }

  function kidLabel(kid) {
    const nick = kid.nickname ? ` "${kid.nickname}"` : ''
    return `${kidName(kid)}${nick}`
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
      games: state.games,
      gamesFailed: state.gamesFailed,
      portrait: () => kid.portrait,
      onClose() {
        state.detailId = ''
        announceTurn()
      },
    })
  }

  function orderMore(order, pickIndex) {
    const node = el('div', 'choices')
    const more = el('button', '', picksToggle(state.more))
    more.type = 'button'
    more.addEventListener('click', () => {
      state.more = !state.more
      paint()
    })
    node.append(more)
    if (!state.more) return node
    const rounds = Number(state.draft.rounds) || 0
    const perRound = rounds > 0 && order.length % rounds === 0 ? order.length / rounds : 0
    if (!perRound) node.append(orderList(order, 0, pickIndex))
    else {
      for (let round = 0; round < rounds; round += 1) {
        node.append(el('p', 'section', `ROUND ${round + 1}`))
        node.append(orderList(order.slice(round * perRound, (round + 1) * perRound), round * perRound, pickIndex))
      }
    }
    return node
  }

  function orderList(ids, start, pickIndex) {
    const list = el('div', 'draft-list')
    ids.forEach((id, index) => {
      const pick = start + index
      const row = el('div', 'card draft-pick')
      const head = el('div', 'card-head')
      head.append(el('span', 'card-title', `${pick + 1} ${teamName(id)}`))
      if (pick === pickIndex) {
        row.classList.add('on-clock')
        head.append(el('span', 'season-role', 'ON THE CLOCK'))
      }
      row.append(head)
      list.append(row)
    })
    return list
  }

  function board(order, clock) {
    const node = el('div', 'choices')
    const mine = state.teams.find((team) => team.coach_id === state.userId)
    const myTurn = Boolean(clock && mine && mine.id === clock)
    const seen = []
    for (const id of order) {
      if (id && !seen.includes(id)) seen.push(id)
    }

    node.append(el('p', 'section', 'DRAFTED'))
    const roster = el('div', 'draft-roster')
    for (const id of seen) {
      const card = el('div', 'card team-card')
      const head = el('div', 'card-head')
      const drafted = state.kids.filter((kid) => kid.team_id === id)
      const open = Boolean(state.openClubs[id])
      head.append(el('span', 'card-title', teamName(id)))
      const toggle = el('button', '', draftedLine(drafted.length, state.draft?.rounds))
      toggle.type = 'button'
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false')
      toggle.addEventListener('click', () => {
        state.openClubs[id] = !open
        paint()
      })
      const actions = el('div', 'card-actions')
      actions.append(toggle)
      head.append(actions)
      card.append(head)
      if (open) {
        const shown = draftedKids(drafted, true)
        if (!shown.length) card.append(el('p', '', 'NO KIDS YET'))
        else {
          const grid = el('div', 'drafted-grid')
          for (const kid of shown) grid.append(draftedKid(kid))
          card.append(grid)
        }
      }
      roster.append(card)
    }
    node.append(roster)

    node.append(el('p', 'section', 'THE POOL'))
    if (myTurn && state.busy) node.append(el('p', 'why', poolPick({ myTurn: true, busy: true }).reason))
    const pool = sortedPool(state.kids.filter((kid) => !kid.team_id))
    node.append(sortRow())
    const poolList = el('div', 'draft-pool')
    if (!pool.length) poolList.append(el('p', '', 'NO KIDS LEFT'))
    else for (const kid of pool) poolList.append(kidCard(kid, myTurn))
    if (state.pickError && !pool.some((kid) => kid.id === state.pickKid)) {
      poolList.prepend(el('p', 'alert', state.pickError))
    }
    node.append(poolList)
    return node
  }

  function sortedPool(pool) {
    if (!state.sort) return pool
    return sortedByStat(pool, state.sort)
  }

  function sortRow() {
    return statSortRow(state.sort, (sort) => {
      state.sort = sort
      paint()
    })
  }

  function draftedKid(kid) {
    const row = el('div', 'drafted-kid')
    const name = el('span', nameClass(kid.home_perk), kid.name)
    withHomeStar(name, kid.home_perk)
    row.append(name, kidStatGrid(kid.stats, state.marks.get(kid.id)))
    return row
  }

  function kidCard(kid, myTurn) {
    const pick = poolPick({ myTurn, busy: state.busy })
    const card = el('div', 'card kid-card')
    if (state.seenId === kid.id) card.classList.add('seen')
    const head = el('div', 'card-head')
    const title = el('span', 'kid-title')
    const nick = kid.nickname ? ` "${kid.nickname}"` : ''
    title.append(withHomeStar(kidNameButton(`${kidName(kid)}${nick}`, nameClass(kid.home_perk), () => {
      state.seenId = kid.id
      state.detailId = kid.id
      markSeenCard(prompt, card)
      presentKid()
    }), kid.home_perk))
    head.append(title)
    const actions = el('div', 'card-actions')
    const choose = el('button', '', 'PICK')
    choose.type = 'button'
    choose.disabled = !pick.enabled
    if (pick.enabled) choose.addEventListener('click', () => onPick(kid.id))
    actions.append(choose)
    head.append(actions)
    card.append(head, kidStatGrid(kid.base_stats, state.marks.get(kid.id)))
    const blurb = kidBlurb(kid)
    if (blurb) card.append(blurb)
    const brought = perkLine(kid.home_perk)
    if (brought) card.append(el('span', '', brought))
    if (state.pickError && state.pickKid === kid.id) card.append(el('p', 'alert', state.pickError))
    return card
  }

  async function onPick(playerId) {
    if (state.busy) return
    state.busy = true
    state.pickError = ''
    state.pickKid = playerId
    paint()
    const { error } = await supabase.rpc('draft_pick', {
      season_id: seasonId,
      player_id: playerId,
    })
    if (prompt.dataset.paint !== token) return
    state.busy = false
    if (error) {
      state.pickError = (error.message || 'THAT PICK DID NOT LAND.').toUpperCase()
      paint()
      return
    }
    state.pickError = ''
    await load()
  }

  async function seasonDraftRow() {
    const columns = 'id, name, status, roster_cap, interaction_any_time, window_start_minute, window_end_minute, interaction_timezone, turn_hours'
    const full = await supabase.from('seasons').select(columns).eq('id', seasonId).maybeSingle()
    if (!full.error) return full
    if (/interaction_any_time|window_start_minute|window_end_minute|interaction_timezone|turn_hours/i.test(full.error.message || '')) {
      return supabase.from('seasons').select('id, name, status, roster_cap').eq('id', seasonId).maybeSingle()
    }
    return full
  }

  async function load() {
    const session = await supabase.auth.getSession()
    if (prompt.dataset.paint !== token) return
    if (session.data.session) {
      try {
        await supabase.rpc('settle_due_turns')
      } catch {
        // A missing clock settles on the next visit.
      }
    }
    if (prompt.dataset.paint !== token) return
    const [season, teams, draft, kids, games, clocks, notes] = await Promise.all([
      seasonDraftRow(),
      supabase
        .from('teams')
        .select('id, name, coach_id, bottlecaps, reputation')
        .eq('season_id', seasonId)
        .order('name', { ascending: true }),
      supabase
        .from('draft_state')
        .select('season_id, pick_index, order, rounds')
        .eq('season_id', seasonId)
        .maybeSingle(),
      supabase
        .from('players')
        .select('id, team_id, given_name, family_name, nickname, sex, flavor, base_stats, home_perk, portrait, created_at')
        .eq('season_id', seasonId)
        .order('family_name', { ascending: true })
        .order('given_name', { ascending: true })
        .order('id', { ascending: true }),
      supabase
        .from('games')
        .select('id, result')
        .eq('season_id', seasonId),
      supabase
        .from('turn_clocks')
        .select('id, kind, subject_id, team_id, due_at')
        .eq('season_id', seasonId),
      supabase.from('coach_clipboard').select('player_id, stat_key'),
    ])
    if (prompt.dataset.paint !== token) return
    state.gamesFailed = Boolean(games.error)
    state.games = games.error ? [] : (games.data || [])
    state.marks = notes.error ? new Map() : clipboardMarks(notes.data)
    state.clocks = clocks.error ? [] : (clocks.data || [])
    const failed = season.error || teams.error || draft.error || kids.error
    if (failed) {
      state.error = (failed.message || 'THE DRAFT DID NOT LOAD.').toUpperCase()
      state.season = null
      state.teams = []
      state.kids = []
      state.draft = null
      state.missing = false
    } else if (!season.data) {
      state.missing = true
      state.season = null
      state.teams = []
      state.kids = []
      state.draft = null
    } else {
      state.missing = false
      state.userId = session.data.session?.user?.id ?? ''
      state.season = season.data
      state.teams = teams.data || []
      state.kids = kids.data || []
      state.draft = draft.data
      state.error = ''
      const mineTeam = state.teams.find((team) => team.coach_id === state.userId)
      state.held = await fetchHeld(supabase, mineTeam?.id)
      if (prompt.dataset.paint !== token) return
    }
    state.loaded = true
    paint()
  }

  function onRemote() {
    if (prompt.dataset.paint !== token) {
      supabase.removeChannel(channel)
      if (room === channel) room = null
      return
    }
    load()
  }

  const channel = supabase.channel(`draft:${seasonId}`)
  channel.on(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'draft_state', filter: `season_id=eq.${seasonId}` },
    onRemote,
  )
  channel.on(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'players', filter: `season_id=eq.${seasonId}` },
    onRemote,
  )
  room = channel.subscribe()

  paint()
  load()
}
