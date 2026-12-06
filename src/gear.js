// A packed bat belongs to the kid in that field slot.
// The visible name is for the coach. The slot is the one stored on the item.

export const USING_BAT = 'USING A BAT FOR THE NEXT GAME'

export function itemName(item) {
  const name = typeof item?.name === 'string' ? item.name.trim() : ''
  return name || 'ITEM'
}

export function isBat(item) {
  if (item?.effect?.kind === 'bat') return true
  if (item?.item_id === 'metal_bat' || item?.id === 'metal_bat') return true
  return itemName(item).toUpperCase() === 'METAL BAT'
}

export function assignedSlot(item) {
  const raw = item?.effect?.slot ?? item?.slot
  if (typeof raw === 'string' && !/^[1-9]$/.test(raw.trim())) return null
  const slot = Number(raw)
  if (!Number.isInteger(slot) || slot < 1 || slot > 9) return null
  return slot
}

export function rosterName(row) {
  if (!row?.player_id) return ''
  const name = [row.given_name, row.family_name].filter(Boolean).join(' ')
  if (!name) return ''
  const nick = row.nickname ? ` "${row.nickname}"` : ''
  return `${name}${nick}`
}

export function packedFor(item, slots) {
  const name = itemName(item)
  const slot = assignedSlot(item)
  if (slot == null) return name
  const row = (slots || []).find((seat) => Number(seat?.slot) === slot)
  const kid = rosterName(row)
  return kid ? `${name} FOR ${kid}` : name
}

function slotFor(playerId, lineup) {
  const id = String(playerId || '')
  if (!id) return null
  if (Array.isArray(lineup)) {
    const row = lineup.find((seat) => String(seat?.player_id || '') === id)
    const slot = Number(row?.slot)
    return Number.isInteger(slot) ? slot : null
  }
  if (!lineup || typeof lineup !== 'object') return null
  for (const [key, value] of Object.entries(lineup)) {
    if (String(value || '') !== id) continue
    const slot = Number(key)
    return Number.isInteger(slot) ? slot : null
  }
  return null
}

export function kidHasBat(items, playerId, lineup) {
  const slot = slotFor(playerId, lineup)
  if (slot == null || slot < 1 || slot > 9) return false
  return (items || []).some((item) => isBat(item) && assignedSlot(item) === slot)
}
