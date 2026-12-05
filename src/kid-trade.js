import { kidDetailAction } from './kid-details.js'
import { barActions, closePopup, popupKind } from './popup.js'
import { askRoster } from './roster-focus.js'
import { supabase } from './supabase.js'

const MARK = 'MARK FOR TRADE'
const MARK_FAILED = 'THE MARK DID NOT SAVE'

function popupFor(id, token) {
  const popup = document.querySelector('.popup')
  if (!popup || !popup.isConnected) return null
  if (popupKind() !== 'kid' || popup.dataset.kidId !== id || popup.dataset.tradeToken !== token) return null
  return popup
}

function setPressed(button, on) {
  button.classList.toggle('on', on)
  button.setAttribute('aria-pressed', on ? 'true' : 'false')
}

function markError(detail, text) {
  let line = detail.querySelector('.mark-error')
  if (!text) {
    line?.remove()
    return
  }
  if (!line) {
    line = document.createElement('p')
    line.className = 'alert mark-error'
    detail.append(line)
  }
  line.textContent = text
}

function placeRosterButton(popup, teamId, playerId) {
  const head = popup.querySelector('.card-head')
  if (!head || head.querySelector('.see-roster')) return
  const actions = head.querySelector('.card-actions') || document.createElement('div')
  if (!actions.parentElement) {
    actions.className = 'card-actions'
    head.append(actions)
  }
  const close = [...actions.querySelectorAll('button')].find((button) => button.textContent === 'CLOSE')
  const roster = document.createElement('button')
  roster.type = 'button'
  roster.className = 'see-roster'
  roster.textContent = 'SEE ON ROSTER'
  roster.addEventListener('click', () => {
    askRoster(teamId, playerId)
  })
  actions.replaceChildren(roster)
  if (close) actions.append(close)
  else {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = 'CLOSE'
    button.addEventListener('click', () => closePopup())
    actions.append(button)
  }
  barActions(actions)
}

function placeMark(popup, id, on) {
  const detail = popup.querySelector('.kid-detail')
  if (!detail || detail.querySelector('.mark-trade')) return
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'mark-trade'
  button.textContent = MARK
  setPressed(button, on)
  button.addEventListener('click', () => flipMark(popup, id, button))
  detail.append(button)
}

async function flipMark(popup, id, button) {
  const detail = popup.querySelector('.kid-detail')
  const want = button.getAttribute('aria-pressed') !== 'true'
  button.disabled = true
  markError(detail, '')
  const { data } = await supabase.auth.getSession()
  const uid = data.session?.user?.id
  const result = !uid
    ? { error: { message: MARK_FAILED } }
    : want
      ? await supabase.from('trade_marks').insert({ coach_id: uid, player_id: id })
      : await supabase.from('trade_marks').delete().eq('coach_id', uid).eq('player_id', id)
  if (!popup.isConnected || popup.dataset.kidId !== id) return
  button.disabled = false
  if (result.error && result.error.code !== '23505') {
    markError(detail, MARK_FAILED)
    return
  }
  setPressed(button, want || result.error?.code === '23505')
}

export async function armKidTrade(id) {
  const open = document.querySelector('.popup')
  if (!open || popupKind() !== 'kid' || open.dataset.kidId !== id) return
  const token = String(Math.random())
  open.dataset.tradeToken = token
  const [session, player] = await Promise.all([
    supabase.auth.getSession(),
    supabase.from('players').select('id, team_id').eq('id', id).maybeSingle(),
  ])
  const popup = popupFor(id, token)
  if (!popup) return
  const userId = session.data.session?.user?.id || ''
  const teamId = player.data?.team_id || ''
  if (player.error || !userId || !teamId) return
  const team = await supabase.from('teams').select('id, coach_id').eq('id', teamId).maybeSingle()
  const still = popupFor(id, token)
  if (!still || team.error) return
  const action = kidDetailAction({
    userId,
    coachId: team.data?.coach_id,
    teamId: team.data?.id,
  })
  if (action === 'roster') {
    placeRosterButton(still, team.data.id, id)
    return
  }
  if (action !== 'mark') return
  const mark = await supabase.from('trade_marks').select('player_id').eq('player_id', id).maybeSingle()
  const host = popupFor(id, token)
  if (!host) return
  placeMark(host, id, !mark.error && Boolean(mark.data))
}
