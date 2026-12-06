import { supabase } from '../supabase.js'
import { contentSkeleton } from '../skeleton.js'
import { fetchHeld } from '../held-purse.js'
import { clockLabel12 } from '../forecast.js'
import { barActions } from '../popup.js'
import { countdownFromStamp, stampTurn } from '../turn-clock.js'
import { expiryLine, tapeOrder, tradeKidLine, tradeMoneyLine } from '../voicemail.js'

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

let tick = null

export function closeMessages() {
  if (tick) clearInterval(tick)
  tick = null
}

export function renderMessages(prompt, { seasonId, setTeam, onDesk, onBack, onMail, embedded } = {}) {
  closeMessages()
  const token = String(Math.random())
  prompt.dataset.paint = token
  const state = {
    loaded: false,
    missing: false,
    error: '',
    userId: '',
    season: null,
    team: null,
    coaches: [],
    names: {},
    messages: [],
    trades: [],
    kids: {},
    coachId: '',
    heard: '',
    body: '',
    sendError: '',
    tradeError: '',
    busy: false,
  }

  function dropped() {
    return prompt.dataset.paint !== token
  }

  function paint() {
    if (dropped()) return
    prompt.replaceChildren()
    if (!state.loaded) {
      prompt.append(contentSkeleton())
      return
    }
    if (!embedded) {
      if (state.team) {
        setTeam?.({
          name: state.team.name,
          season: state.season?.name || 'SEASON',
          bottlecaps: state.team.bottlecaps,
          reputation: state.team.reputation,
          heldBottlecaps: state.held?.bottlecaps || 0,
          heldReputation: state.held?.reputation || 0,
          heldTrades: state.held?.trades || 0,
        })
      } else {
        setTeam?.(null)
      }
      onDesk?.({ seasonId: state.season?.id || seasonId || '', teamId: state.team?.id || '' })
    }
    const box = el('div', 'choices')
    if (state.missing) {
      box.append(el('p', '', 'YOU NEED A TEAM IN THIS SEASON'))
      prompt.append(box)
      return
    }
    if (state.error) box.append(el('p', 'alert', state.error))
    box.append(machineCard())
    if (state.coachId) {
      for (const trade of pairTrades()) box.append(tradeCard(trade))
      box.append(tapeCard())
    }
    prompt.append(box)
    armTick()
  }

  function machineCard() {
    const card = el('div', 'card')
    const head = el('div', 'card-head')
    head.append(el('span', 'card-title', 'THE MACHINE'))
    if (onBack) {
      const back = el('button', '', 'BACK')
      back.type = 'button'
      back.addEventListener('click', () => onBack())
      const actions = el('div', 'card-actions')
      actions.append(back)
      head.append(actions)
    }
    card.append(head)
    card.append(el('p', '', 'LEAVE A MESSAGE AFTER THE TONE.'))
    if (!state.coaches.length) {
      card.append(el('p', '', 'THE TAPE IS EMPTY'))
      return card
    }
    const list = el('div', 'tape-list')
    for (const coach of tapeOrder(state.coaches, state.messages, state.trades, state.userId)) {
      const waiting = coachWaiting(coach.id)
      const label = waiting ? `${coachName(coach.id)} · NEW MESSAGE` : coachName(coach.id)
      const button = el('button', state.coachId === coach.id ? 'tape-coach on' : 'tape-coach', label)
      button.type = 'button'
      if (state.coachId === coach.id) button.setAttribute('aria-current', 'true')
      button.addEventListener('click', () => openCoach(coach.id))
      list.append(button)
    }
    card.append(list)
    return card
  }

  function coachName(id) {
    return String(state.names[id] || 'COACH').toUpperCase()
  }

  function coachWaiting(id) {
    const unheard = state.messages.some((row) => row.to_coach === state.userId && row.from_coach === id && !row.heard_at)
    const offer = state.trades.some((row) => row.to_coach === state.userId && row.from_coach === id && row.status === 'open')
    return unheard || offer
  }

  function pairTrades() {
    return state.trades.filter((trade) => (
      (trade.status === 'open' || trade.status === 'accepted')
      && ((trade.from_coach === state.userId && trade.to_coach === state.coachId)
        || (trade.to_coach === state.userId && trade.from_coach === state.coachId))
    ))
  }

  function kidName(id) {
    return state.kids[id] || 'KID'
  }

  function tradeCard(trade) {
    const card = el('div', 'card')
    const mine = trade.from_coach === state.userId
    const head = el('div', 'card-head')
    head.append(el('span', 'card-title', tradeKidLine(trade, state.userId, kidName)))
    const actions = el('div', 'card-actions')
    const open = trade.status === 'open'
    const cannotPay = !mine && open && trade.pay_side === 'to' && Number(trade.bottlecaps) > Number(state.team?.bottlecaps || 0)
    if (!mine && open) {
      const take = el('button', '', 'TAKE IT')
      take.type = 'button'
      take.disabled = state.busy || cannotPay
      take.addEventListener('click', () => onAnswer(trade.id, true))
      const pass = el('button', '', 'NO THANKS')
      pass.type = 'button'
      pass.disabled = state.busy
      pass.addEventListener('click', () => onAnswer(trade.id, false))
      actions.append(take, pass)
    } else if (mine && open) {
      const pull = el('button', '', 'PULL THE TAPE')
      pull.type = 'button'
      pull.disabled = state.busy
      pull.addEventListener('click', () => onCancel(trade.id))
      actions.append(pull)
    }
    if (actions.childNodes.length) head.append(barActions(actions))
    card.append(head)
    card.append(el('p', '', tradeMoneyLine(trade, state.userId)))
    if (trade.status === 'accepted') {
      card.append(el('p', '', 'THE TRADE IS SET. IT GOES THROUGH WHEN BOTH KIDS ARE OFF A CARD.'))
    } else if (open) {
      const expiry = el('p', 'tape-expiry')
      stampTurn(expiry, state.season || {}, trade.expires_at)
      expiry.textContent = expiryLine(expiry.textContent)
      card.append(expiry)
    }
    if (mine && open) card.append(el('p', 'why', 'WAITING ON THEM'))
    if (cannotPay) card.append(el('p', 'why', 'CANNOT PAY THE BOTTLECAPS'))
    if (state.tradeError && state.tradeError.id === trade.id) card.append(el('p', 'alert', state.tradeError.text))
    return card
  }

  function tapeCard() {
    const card = el('div', 'card')
    const head = el('div', 'card-head')
    head.append(el('span', 'card-title', coachName(state.coachId)))
    card.append(head)
    const thread = state.messages
      .filter((row) => (
        (row.from_coach === state.userId && row.to_coach === state.coachId)
        || (row.to_coach === state.userId && row.from_coach === state.coachId)
      ))
      .slice()
      .sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)))
    if (!thread.length) card.append(el('p', '', 'THE TAPE IS EMPTY'))
    for (const row of thread) {
      const sent = row.from_coach === state.userId
      card.append(el('p', '', sent ? 'YOU SAID' : 'THEIR MESSAGE'))
      if (!sent && !row.heard_at) card.append(el('p', '', 'NEW MESSAGE'))
      card.append(el('p', '', row.body))
      const when = new Date(row.created_at)
      if (!Number.isNaN(when.getTime())) card.append(el('p', '', clockLabel12(when)))
    }
    const form = el('form')
    const field = document.createElement('textarea')
    field.className = 'tape-box'
    field.name = 'body'
    field.maxLength = 240
    field.rows = 3
    field.value = state.body
    field.setAttribute('aria-label', 'LEAVE A MESSAGE AFTER THE TONE')
    field.addEventListener('input', () => {
      state.body = field.value
    })
    const leave = el('button', '', 'LEAVE IT')
    leave.type = 'submit'
    leave.disabled = state.busy
    form.append(field, leave)
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      onLeave()
    })
    card.append(form)
    if (state.sendError) card.append(el('p', 'alert', state.sendError))
    return card
  }

  function armTick() {
    if (tick) clearInterval(tick)
    tick = setInterval(() => {
      if (!prompt.isConnected || dropped()) {
        closeMessages()
        return
      }
      const now = new Date()
      for (const node of prompt.querySelectorAll('.tape-expiry')) {
        const next = countdownFromStamp(node, now)
        if (next) node.textContent = expiryLine(next)
      }
    }, 1000)
  }

  async function openCoach(id) {
    if (state.busy) return
    state.coachId = id
    state.sendError = ''
    state.tradeError = ''
    paint()
    if (state.heard === id) return
    const { error } = await supabase.rpc('hear_voicemails', { season_id: seasonId, other_coach: id })
    if (dropped()) return
    if (!error) state.heard = id
    await load()
  }

  async function onLeave() {
    if (state.busy || !state.coachId) return
    const words = state.body.trim()
    if (!words) {
      state.sendError = 'SAY SOMETHING'
      paint()
      return
    }
    if (words.length > 240) {
      state.sendError = 'THE TAPE HOLDS 240 CHARACTERS'
      paint()
      return
    }
    state.busy = true
    state.sendError = ''
    paint()
    const { error } = await supabase.rpc('leave_voicemail', {
      season_id: seasonId,
      to_coach: state.coachId,
      body: words,
    })
    if (dropped()) return
    state.busy = false
    if (error) {
      state.sendError = (error.message || 'THE TAPE DID NOT TAKE THAT').toUpperCase()
      paint()
      return
    }
    state.body = ''
    await load()
  }

  async function onAnswer(tradeId, take) {
    if (state.busy) return
    state.busy = true
    state.tradeError = ''
    paint()
    const { error } = await supabase.rpc('answer_trade', { trade_id: tradeId, take })
    if (dropped()) return
    state.busy = false
    if (error) {
      state.tradeError = { id: tradeId, text: (error.message || 'THAT TRADE STAYED').toUpperCase() }
      paint()
      return
    }
    await load()
  }

  async function onCancel(tradeId) {
    if (state.busy) return
    state.busy = true
    state.tradeError = ''
    paint()
    const { error } = await supabase.rpc('cancel_trade', { trade_id: tradeId })
    if (dropped()) return
    state.busy = false
    if (error) {
      state.tradeError = { id: tradeId, text: (error.message || 'THAT TRADE STAYED').toUpperCase() }
      paint()
      return
    }
    await load()
  }

  async function load() {
    const { error: settleError } = await supabase.rpc('settle_open_trades')
    if (dropped()) return
    if (settleError && !/settle_open_trades|schema cache/i.test(settleError.message || '')) {
      state.error = (settleError.message || 'THE TRADES DID NOT SETTLE').toUpperCase()
    }
    const session = await supabase.auth.getSession()
    if (dropped()) return
    const userId = session.data.session?.user?.id || ''
    state.userId = userId
    const [season, teams, messages, trades] = await Promise.all([
      supabase
        .from('seasons')
        .select('id, name, status, interaction_any_time, window_start_minute, window_end_minute, interaction_timezone, turn_hours')
        .eq('id', seasonId)
        .maybeSingle(),
      supabase
        .from('teams')
        .select('id, name, coach_id, bottlecaps, reputation')
        .eq('season_id', seasonId),
      supabase
        .from('voicemails')
        .select('id, from_coach, to_coach, body, created_at, heard_at, trade_id')
        .eq('season_id', seasonId)
        .order('created_at', { ascending: false }),
      supabase
        .from('trades')
        .select('id, from_coach, to_coach, from_player_id, to_player_id, from_team_id, to_team_id, bottlecaps, pay_side, status, expires_at')
        .eq('season_id', seasonId),
    ])
    if (dropped()) return
    if (season.error || !season.data) {
      state.missing = true
      state.loaded = true
      state.team = null
      paint()
      return
    }
    state.season = season.data
    const clubs = teams.error ? [] : (teams.data || [])
    state.team = clubs.find((team) => team.coach_id === userId) || null
    if (!state.team) {
      state.missing = true
      state.loaded = true
      paint()
      return
    }
    state.missing = false
    const others = clubs.filter((team) => team.coach_id && team.coach_id !== userId)
    const nameIds = [...new Set(others.map((team) => team.coach_id))]
    const playerIds = [...new Set((trades.error ? [] : (trades.data || [])).flatMap((trade) => [trade.from_player_id, trade.to_player_id]).filter(Boolean))]
    const [profiles, players, held] = await Promise.all([
      nameIds.length
        ? supabase.from('profiles').select('id, coach_name').in('id', nameIds)
        : Promise.resolve({ data: [], error: null }),
      playerIds.length
        ? supabase.from('players').select('id, given_name, family_name').in('id', playerIds)
        : Promise.resolve({ data: [], error: null }),
      fetchHeld(supabase, state.team.id),
    ])
    if (dropped()) return
    state.held = held
    state.names = {}
    for (const row of profiles.error ? [] : (profiles.data || [])) {
      const name = String(row.coach_name || '').trim()
      if (name) state.names[row.id] = name
    }
    for (const team of others) {
      if (!state.names[team.coach_id]) state.names[team.coach_id] = team.name
    }
    state.coaches = others.map((team) => ({ id: team.coach_id, name: coachName(team.coach_id) }))
    state.kids = {}
    for (const kid of players.error ? [] : (players.data || [])) {
      state.kids[kid.id] = [kid.given_name, kid.family_name].filter(Boolean).join(' ') || 'KID'
    }
    if (messages.error && !/voicemails|schema cache/i.test(messages.error.message || '')) {
      state.error = (messages.error.message || 'THE TAPE DID NOT LOAD').toUpperCase()
    }
    state.messages = messages.error ? [] : (messages.data || [])
    state.trades = trades.error ? [] : (trades.data || [])
    if (state.coachId && !state.coaches.some((coach) => coach.id === state.coachId)) state.coachId = ''
    state.loaded = true
    paint()
    onMail?.()
  }

  paint()
  load()
}
