export function bidHistoryLines(log, teams, bidId, fallback) {
  const rows = (Array.isArray(log) ? log : [])
    .filter((row) => row && (!bidId || row.bid_id === bidId))
    .slice()
    .sort((left, right) => {
      const at = Date.parse(left.created_at) - Date.parse(right.created_at)
      if (at) return at
      return String(left.id || '').localeCompare(String(right.id || ''))
    })
  const lines = rows.map((row) => {
    const team = (teams || []).find((item) => item.id === row.team_id)
    const name = typeof team?.name === 'string' && team.name.trim() ? team.name.trim() : 'TEAM'
    const caps = Number.isInteger(row.bottlecaps) ? row.bottlecaps : Number(row.bottlecaps) || 0
    return `${name} ${caps} BC`
  })
  if (lines.length || !fallback) return lines
  const team = (teams || []).find((item) => item.id === fallback.teamId)
  const name = typeof team?.name === 'string' && team.name.trim() ? team.name.trim() : 'TEAM'
  const caps = Number.isInteger(fallback.bottlecaps) ? fallback.bottlecaps : Number(fallback.bottlecaps) || 0
  return [`${name} ${caps} BC`]
}
