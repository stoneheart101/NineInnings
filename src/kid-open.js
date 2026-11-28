import { perkHelp, perkLine } from './home-perk.js'
import { showKidPopup } from './kid-details.js'

function listedName(kid) {
  const name = [kid?.given_name, kid?.family_name].filter(Boolean).join(' ') || 'KID'
  const nick = kid?.nickname ? ` "${kid.nickname}"` : ''
  return `${name}${nick}`
}

export function openListedKid({ kids, games, gamesFailed, id, name, onClose }) {
  const kid = (kids || []).find((row) => row?.id && row.id === id) || null
  const help = perkLine(kid?.home_perk)
  showKidPopup({
    id: kid?.id || id || '',
    name: kid ? listedName(kid) : (name || 'KID'),
    stats: kid?.base_stats || null,
    sex: kid?.sex,
    perk: help,
    help: perkHelp(kid?.home_perk),
    homeHelp: Boolean(help),
    games,
    gamesFailed,
    onClose,
  })
}
