const STAT_KEYS = ['contact', 'power', 'eye', 'speed', 'glove', 'arm', 'stamina']

export const DRAFTED_STATS = [
  ['contact', 'CON'],
  ['power', 'POW'],
  ['eye', 'EYE'],
  ['speed', 'SPD'],
  ['glove', 'GLV'],
  ['arm', 'ARM'],
  ['stamina', 'STA'],
]

export function draftedLine(count, rounds) {
  const kids = Number(count)
  const total = Number(rounds)
  return `${Number.isFinite(kids) ? kids : 0} OF ${Number.isFinite(total) ? total : 0}`
}

export function draftedKids(kids, open) {
  if (!open) return []
  return (kids || []).map((kid) => {
    const stats = {}
    for (const key of STAT_KEYS) stats[key] = kid?.base_stats?.[key]
    const name = [kid?.given_name, kid?.family_name].filter(Boolean).join(' ') || 'KID'
    return { id: kid?.id, name, stats, home_perk: kid?.home_perk || null }
  })
}

export function poolPick({ myTurn = false, busy = false } = {}) {
  if (!myTurn) return { enabled: false, reason: '' }
  if (busy) return { enabled: false, reason: 'THAT PICK IS IN PROGRESS' }
  return { enabled: true, reason: '' }
}

export function clockLine(name, mine) {
  const who = name || 'TEAM'
  return mine ? `ON THE CLOCK: ${who} (YOUR PICK)` : `ON THE CLOCK: ${who}`
}

export function picksToggle(open) {
  return open ? 'LESS PICKS...' : 'MORE PICKS...'
}

export function turnAnnounceKey(pickIndex, teamId, clockTeam) {
  if (!teamId || clockTeam !== teamId) return ''
  const index = Number(pickIndex)
  if (!Number.isInteger(index) || index < 0) return ''
  return String(index)
}
