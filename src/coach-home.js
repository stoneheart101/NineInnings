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

export function joinableSeasons(seasons, userId, teamSeasonIds, invitedIds) {
  const invited = invitedIds instanceof Set ? invitedIds : new Set(invitedIds || [])
  return (Array.isArray(seasons) ? seasons : []).filter((season) => {
    if (seasonStatus(season) !== 'forming') return false
    if (!invited.has(season?.id)) return false
    return !coachOwnsSeason(season, userId, teamSeasonIds)
  })
}

export function dashIsOpenOnly(links, seasons) {
  const rows = Array.isArray(seasons) ? seasons : []
  const list = Array.isArray(links) ? links : []
  return rows.length === 0 && list.length === 1 && list[0]?.kind === 'open'
}

export function ownedSeasonId(seasons) {
  const rows = Array.isArray(seasons) ? seasons : []
  const active = rows.find((season) => seasonStatus(season) === 'active')
  return active?.id || rows[0]?.id || ''
}

export function dashHomeLinks(seasons, userId, teamSeasonIds, { joins = true, invitedIds = [] } = {}) {
  const links = [{ kind: 'open', label: 'OPEN A SEASON' }]
  if (!joins) return links
  for (const season of joinableSeasons(seasons, userId, teamSeasonIds, invitedIds)) {
    const name = String(season?.name || '').trim()
    if (!season?.id || !name) continue
    links.push({ kind: 'join', seasonId: season.id, label: `JOIN ${name}` })
  }
  return links
}
