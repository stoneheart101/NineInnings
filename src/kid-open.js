import { perkHelp, perkLine } from './home-perk.js'
import { showKidPopup } from './kid-details.js'

const VISIBLE_STATS = ['contact', 'power', 'eye', 'speed', 'glove', 'arm', 'stamina']

function displayName(kid, fallback) {
  const name = [kid?.given_name, kid?.family_name].filter(Boolean).join(' ')
  if (!name) return fallback || 'KID'
  const nick = kid?.nickname ? ` "${kid.nickname}"` : ''
  return `${name}${nick}`
}

function sameId(left, right) {
  const id = String(right || '').trim()
  return Boolean(id) && String(left || '').trim() === id
}

export function listedStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null
  const next = {}
  for (const key of VISIBLE_STATS) {
    const value = stats[key]
    if (Number.isInteger(value) && value >= 1 && value <= 100) next[key] = value
  }
  return Object.keys(next).length ? next : null
}

function listedSex(sex) {
  return sex === 'M' || sex === 'F' ? sex : undefined
}

function cardSlot(cards, id) {
  for (const card of cards || []) {
    const slots = card?.slots
    if (!Array.isArray(slots)) continue
    for (const slot of slots) {
      if (sameId(slot?.player_id, id)) return slot
    }
  }
  return null
}

export function listedKid({ kids, cards, id, name }) {
  const player = (kids || []).find((row) => sameId(row?.id, id)) || null
  if (player) {
    return {
      id: player.id,
      name: displayName(player, name || 'KID'),
      stats: listedStats(player.base_stats),
      sex: listedSex(player.sex),
      perk: player.home_perk || null,
      portrait: typeof player.portrait === 'string' ? player.portrait : '',
    }
  }
  const slot = cardSlot(cards, id)
  return {
    id: id || '',
    name: displayName(slot, name || 'KID'),
    stats: listedStats(slot?.base_stats),
    sex: listedSex(slot?.sex),
    perk: null,
    portrait: '',
  }
}

export function openListedKid({ kids, cards, games, gamesFailed, id, name, onClose, owned, onPick, onRefresh, loadUsed }) {
  const kid = listedKid({ kids, cards, id, name })
  const help = perkLine(kid.perk)
  showKidPopup({
    id: kid.id,
    name: kid.name,
    stats: kid.stats,
    sex: kid.sex,
    perk: help,
    help: perkHelp(kid.perk),
    homeHelp: Boolean(help),
    games,
    gamesFailed,
    portrait: () => {
      const player = (kids || []).find((row) => sameId(row?.id, id))
      return player?.portrait || ''
    },
    owned: Boolean(owned),
    onPick,
    onRefresh,
    onClose,
    loadUsed,
  })
}
