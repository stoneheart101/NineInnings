function seasonStatus(season) {
  return String(season?.status || '').trim().toLowerCase()
}

function ownedIds(teamSeasonIds) {
  return teamSeasonIds instanceof Set ? teamSeasonIds : new Set(teamSeasonIds || [])
}

export function coachOwnsSeason(season, userId, teamSeasonIds) {
  if (!season?.id) return false
  if (userId && season.commissioner_id === userId) return true
  return ownedIds(teamSeasonIds).has(season.id)
}

export function seasonsForCoach(seasons, userId, teamSeasonIds) {
  return (Array.isArray(seasons) ? seasons : []).filter((season) => coachOwnsSeason(season, userId, teamSeasonIds))
}

export function joinableSeasons(seasons, userId, teamSeasonIds) {
  return (Array.isArray(seasons) ? seasons : []).filter((season) => {
    if (seasonStatus(season) !== 'forming') return false
    return !coachOwnsSeason(season, userId, teamSeasonIds)
  })
}

export function ownedSeasonId(seasons) {
  const rows = Array.isArray(seasons) ? seasons : []
  const active = rows.find((season) => seasonStatus(season) === 'active')
  return active?.id || rows[0]?.id || ''
}

export function dashHomeLinks(seasons, userId, teamSeasonIds, { joins = true } = {}) {
  const links = [{ kind: 'open', label: 'OPEN A SEASON' }]
  if (!joins) return links
  for (const season of joinableSeasons(seasons, userId, teamSeasonIds)) {
    const name = String(season?.name || '').trim()
    if (!season?.id || !name) continue
    links.push({ kind: 'join', seasonId: season.id, label: `JOIN ${name}` })
  }
  return links
}
