// The lock card names the nine in batting order. Packed items stay off that card.
// A saved card from before the batting order has no spots, so it reads in slot order.

import { vsSides } from './played.js'

const LABELS = [null, 'MOUND', 'CATCHER', 'FIRST', 'SECOND', 'THIRD', 'SHORT', 'LEFT', 'CENTER', 'RIGHT']

export const LINEUP_HEAD = 'BATTING ORDER AND POSITIONS'

function kidName(row) {
  const name = [row?.given_name, row?.family_name].filter(Boolean).join(' ') || 'KID'
  const nick = row?.nickname ? ` "${row.nickname}"` : ''
  return `${name}${nick}`
}

function spotOf(row) {
  const spot = Number(row?.batting_order)
  if (!Number.isInteger(spot) || spot < 1 || spot > 9) return null
  return spot
}

export function positionLine(row) {
  const label = LABELS[Number(row?.slot)] || 'SLOT'
  if (!row?.player_id) return `${label} — EMPTY`
  return `${label} — ${kidName(row)}`
}

export function orderLine(spot, row) {
  return orderRow(spot, row).line
}

export function orderRow(spot, row) {
  if (!row?.player_id) return { spot, place: '', name: '', playerId: '', line: `${spot} — OPEN` }
  const place = LABELS[Number(row?.slot)] || 'SLOT'
  const name = kidName(row)
  return {
    spot,
    place,
    name,
    playerId: row.player_id,
    line: `${spot} — ${place} — ${name}`,
  }
}

function knowsOrder(slots) {
  return slots.some((row) => row != null && Object.prototype.hasOwnProperty.call(row, 'batting_order'))
}

function orderMap(slots) {
  const listed = Array.isArray(slots) ? slots : []
  const known = knowsOrder(listed)
  const bySpot = new Map()
  for (const row of listed) {
    const spot = known ? spotOf(row) : Number(row?.slot)
    if (!Number.isInteger(spot) || spot < 1 || spot > 9 || bySpot.has(spot)) continue
    bySpot.set(spot, row)
  }
  return bySpot
}

export function cardCopy(card) {
  const slots = Array.isArray(card?.slots) ? card.slots : null
  if (!slots || slots.length !== 9) return { error: 'THE CARD DID NOT LOAD' }
  const positions = [...slots]
    .sort((left, right) => Number(left?.slot) - Number(right?.slot))
    .map((row) => positionLine(row))
  const batting = orderMap(slots)
  const rows = []
  for (let spot = 1; spot <= 9; spot += 1) rows.push(orderRow(spot, batting.get(spot)))
  const order = rows.map((row) => row.line)
  const items = (Array.isArray(card?.items) ? card.items : []).map((item) => {
    const name = typeof item?.name === 'string' ? item.name.trim() : ''
    return name || 'ITEM'
  })
  return { positions, order, rows, items }
}

function nineSlots(slots) {
  const bySlot = new Map()
  for (const row of slots || []) {
    const slot = Number(row?.slot)
    if (!Number.isInteger(slot) || slot < 1 || slot > 9 || bySlot.has(slot)) continue
    const next = { ...row }
    delete next.sex
    bySlot.set(slot, next)
  }
  const listed = []
  for (let slot = 1; slot <= 9; slot += 1) listed.push(bySlot.get(slot) || { slot })
  return listed
}

function linesCard(result, teamId) {
  const lines = (Array.isArray(result?.lines) ? result.lines : []).filter((row) => row?.team_id === teamId)
  if (!lines.length) return null
  const slots = []
  for (let slot = 1; slot <= 9; slot += 1) {
    const row = lines.find((line) => Number(line?.slot) === slot)
    const name = typeof row?.name === 'string' ? row.name.trim() : ''
    if (!name) {
      slots.push({ slot })
      continue
    }
    const parts = name.split(/\s+/)
    slots.push({
      slot,
      player_id: row.player_id || `slot-${slot}`,
      given_name: parts[0] || 'KID',
      family_name: parts.slice(1).join(' '),
    })
  }
  return { slots }
}

export function historyBlocks(cards, result, myTeamId, leadIds) {
  const away = result?.away
  const home = result?.home
  if (!away && !home) return []
  const listed = Array.isArray(cards) ? cards : null
  const cardFor = (teamId) => {
    if (listed) {
      const found = listed.find((row) => row?.team_id === teamId)
      if (found && Array.isArray(found.slots)) return { slots: nineSlots(found.slots), fromCard: true }
    }
    const lined = linesCard(result, teamId)
    return lined ? { ...lined, fromCard: false } : null
  }
  const side = (row) => ({
    id: row?.team_id || '',
    name: typeof row?.name === 'string' && row.name.trim() ? row.name.trim() : 'TEAM',
    card: cardFor(row?.team_id),
  })
  const awaySide = side(away)
  const homeSide = side(home)
  const ordered = Array.isArray(leadIds)
    ? [awaySide, homeSide].slice().sort((left, right) => {
      const rank = (id) => {
        const at = leadIds.indexOf(id)
        return at < 0 ? leadIds.length + 1 : at
      }
      return rank(left.id) - rank(right.id)
    })
    : vsSides(awaySide, homeSide, myTeamId || '')
  const blocks = []
  for (const item of ordered) {
    if (!item.card) continue
    const copy = cardCopy(item.card)
    if (copy.error) {
      blocks.push({ name: item.name, teamId: item.id, order: [], error: copy.error })
      continue
    }
    const order = item.card.fromCard ? copy.rows.filter((row) => row.playerId) : []
    if (!order.length) continue
    blocks.push({ name: item.name, teamId: item.id, order, error: '' })
  }
  return blocks
}

export function withLiveOrder(card, live) {
  const slots = card?.slots
  if (!Array.isArray(slots)) return card
  const orders = new Map()
  for (const row of live?.slots || []) {
    const spot = spotOf(row)
    if (row?.player_id && spot != null) orders.set(row.player_id, spot)
  }
  if (!orders.size) return card
  return {
    ...card,
    slots: slots.map((row) => {
      if (!row?.player_id || spotOf(row) != null) return row
      const spot = orders.get(row.player_id)
      if (spot == null) return row
      return { ...row, batting_order: spot }
    }),
  }
}
