// The lock card names the nine, then the batting order, then what is packed.
// A saved card from before the batting order has no spots, so it reads in slot order.

const LABELS = [null, 'MOUND', 'CATCHER', 'FIRST', 'SECOND', 'THIRD', 'SHORT', 'LEFT', 'CENTER', 'RIGHT']

function kidName(row) {
  const name = [row?.given_name, row?.family_name].filter(Boolean).join(' ') || 'KID'
  const nick = row?.nickname ? ` "${row.nickname}"` : ''
  const sex = row?.sex === 'M' || row?.sex === 'F' ? ` ${row.sex}` : ''
  return `${name}${nick}${sex}`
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
  if (!row?.player_id) return `${spot} — OPEN`
  const place = LABELS[Number(row?.slot)] || 'SLOT'
  return `${spot} — ${place} — ${kidName(row)}`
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
  const order = []
  for (let spot = 1; spot <= 9; spot += 1) order.push(orderLine(spot, batting.get(spot)))
  const items = (Array.isArray(card?.items) ? card.items : []).map((item) => {
    const name = typeof item?.name === 'string' ? item.name.trim() : ''
    return name || 'ITEM'
  })
  return { positions, order, items }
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
