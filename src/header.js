function shownAmount(value) {
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : 0
}

function purseLine(amount, held, unit, trades) {
  const line = `${shownAmount(amount)} ${unit}`
  const parts = []
  const tied = shownAmount(held)
  const parked = unit === 'BC' ? shownAmount(trades) : 0
  if (tied > 0) parts.push(`${tied} in bids`)
  if (parked > 0) parts.push(`${parked} in trades`)
  if (!parts.length) return line
  return `${line} (${parts.join(', ')})`
}

export function headerLines(info) {
  if (!info?.name) return null
  return [
    { role: 'reputation', text: purseLine(info.reputation, info.heldReputation, 'REP') },
    { role: 'bottlecaps', text: purseLine(info.bottlecaps, info.heldBottlecaps, 'BC', info.heldTrades) },
  ]
}

export function seasonMenuLabel(season) {
  const name = season?.name || ''
  const status = String(season?.status || '').trim().toLowerCase()
  if (!status || status === 'active') return name
  return `${name} (${status})`
}

export function coachMenuBlocks(details) {
  const blocks = []
  const seasons = details?.seasons
  if (Array.isArray(seasons) && seasons.length) {
    blocks.push({
      kind: 'seasons',
      seasons: seasons.map((season) => ({
        season,
        label: seasonMenuLabel(season),
        open: season.id === details.seasonId,
      })),
    })
  } else if (Array.isArray(seasons)) {
    blocks.push({ kind: 'empty', text: 'NO SEASONS YET' })
  }
  blocks.push({ kind: 'open' })
  const joins = (Array.isArray(details?.joins) ? details.joins : []).filter((season) => season?.id)
  if (joins.length) blocks.push({ kind: 'join', seasons: joins })
  if (details?.seasonId) blocks.push({ kind: 'messages' })
  blocks.push({ kind: 'sign-out' })
  return blocks
}
