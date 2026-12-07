import { INVITE_NOTE } from './invite.js'

export function notReadyLine(labels) {
  const names = []
  for (const label of labels || []) {
    const name = String(label || '').trim()
    if (name) names.push(name)
  }
  if (!names.length) return ''
  return `NOT READY: ${names.join(', ')}`
}

export function draftComplete(draft) {
  if (!draft) return false
  const order = Array.isArray(draft.order) ? draft.order : []
  const pickIndex = Number(draft.pick_index)
  return order.length > 0 && Number.isInteger(pickIndex) && pickIndex >= order.length
}

const ACTION_LABEL = {
  name: 'SUBMIT',
  start: 'GO',
  play: 'GO',
  pick: 'NEXT',
  invite: 'INVITE',
}

function picksLeft(draft, teamId) {
  const order = Array.isArray(draft?.order) ? draft.order : []
  const pickIndex = Number(draft?.pick_index)
  const start = Number.isInteger(pickIndex) ? pickIndex : 0
  if (!teamId) return 0
  return order.slice(start).filter((id) => id === teamId).length
}

export function setupRows({
  status = '',
  commissioner = false,
  hasTeam = false,
  teamId = '',
  teamCount = 0,
  draft = null,
  startError = '',
  pending = [],
} = {}) {
  const active = status === 'active' || status === 'completed'
  const forming = status === 'forming'
  const drafting = status === 'drafting'
  const complete = draftComplete(draft)
  const order = Array.isArray(draft?.order) ? draft.order : []
  const mineLeft = picksLeft(draft, teamId)
  const rows = []

  const name = {
    id: 'name',
    title: 'NAME YOUR TEAM',
    who: 'you',
    done: Boolean(hasTeam),
    note: '',
    action: '',
    ready: false,
  }
  if (!hasTeam && forming) name.action = 'name'
  else if (!hasTeam) name.note = 'TEAMS JOIN WHILE THE SEASON IS FORMING'
  rows.push(name)

  if (forming && commissioner) {
    rows.push({
      id: 'invite',
      title: 'INVITE COACHES',
      who: 'commissioner',
      done: false,
      note: INVITE_NOTE,
      action: 'invite',
      ready: false,
    })
  }

  rows.push({
    id: 'teams',
    title: 'TEAMS JOINING',
    who: 'coaches',
    done: teamCount >= 2,
    note: 'WAITING FOR MORE TEAMS TO JOIN',
    action: '',
    ready: false,
  })

  const draftRow = {
    id: 'draft',
    title: 'START THE DRAFT',
    who: 'commissioner',
    done: !forming,
    note: '',
    action: '',
    ready: false,
  }
  if (forming && commissioner && teamCount >= 2) draftRow.action = 'start'
  const gap = commissioner && forming ? notReadyLine(pending) : ''
  if (gap && teamCount < 2) {
    rows[rows.length - 1].pending = gap
  }
  if (gap && teamCount >= 2) draftRow.pending = gap
  rows.push(draftRow)

  const pick = {
    id: 'pick',
    title: 'MAKE YOUR PICK',
    who: 'coaches',
    done: false,
    note: '',
    action: '',
    ready: false,
  }
  if (active || (drafting && complete)) pick.done = true
  else if (hasTeam && drafting && order.length && mineLeft === 0) pick.done = true
  else if (drafting) pick.action = 'pick'
  else pick.note = 'WAITING ON THE DRAFT'
  rows.push(pick)

  const play = {
    id: 'play',
    title: 'PLAY BALL',
    who: 'commissioner',
    done: active,
    note: '',
    action: '',
    ready: false,
  }
  if (!active) {
    const error = String(startError || '').trim()
    if (complete && drafting && error) {
      play.note = error
      if (commissioner) play.action = 'play'
    } else if (complete && drafting && commissioner) {
      play.note = 'STARTING THE SEASON'
      play.ready = true
    } else if (!complete || !drafting) {
      play.note = 'WAITING ON THE DRAFT'
    }
  }
  rows.push(play)

  return rows.filter((row) => !row.done).map((row) => ({
    id: row.id,
    title: `${row.title} (${row.who})`,
    note: row.note,
    pending: row.pending || '',
    action: row.action,
    label: ACTION_LABEL[row.action] || '',
    waiting: !row.action && !row.ready,
  }))
}

export function shouldAutoStart({
  status = '',
  commissioner = false,
  draft = null,
  startError = '',
  playError = '',
} = {}) {
  if (!commissioner || status !== 'drafting' || !draftComplete(draft)) return false
  if (String(startError || '').trim() || String(playError || '').trim()) return false
  return true
}
