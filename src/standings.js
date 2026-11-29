function count(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.max(0, Math.trunc(number))
}

function named(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : 'TEAM'
}

// Wins first, then reputation. A matching record keeps a stable name order.
export function rankStandings(rows) {
  const list = (Array.isArray(rows) ? rows : [])
    .filter((row) => row && row.team_id)
    .map((row) => ({
      teamId: String(row.team_id),
      name: named(row.name),
      wins: count(row.wins),
      losses: count(row.losses),
      reputation: count(row.reputation),
      bottlecaps: count(row.bottlecaps),
    }))
  list.sort((left, right) => {
    if (right.wins !== left.wins) return right.wins - left.wins
    if (right.reputation !== left.reputation) return right.reputation - left.reputation
    const name = left.name.localeCompare(right.name)
    if (name) return name
    return left.teamId.localeCompare(right.teamId)
  })
  return list.map((row, index) => ({ ...row, rank: index + 1 }))
}

// Practice wins and losses for one club. Official games and dev games stay out.
export function practiceStanding(games, teamId) {
  const id = typeof teamId === 'string' ? teamId : ''
  if (!id || !Array.isArray(games)) return null
  let wins = 0
  let losses = 0
  for (const game of games) {
    if (!game?.is_practice || game.dev) continue
    if (game.home_team_id !== id && game.away_team_id !== id) continue
    const winner = game.result?.winner
    if (winner !== 'home' && winner !== 'away') continue
    const side = game.home_team_id === id ? 'home' : 'away'
    if (winner === side) wins += 1
    else losses += 1
  }
  return {
    name: 'MY PRACTICE GAMES',
    wins,
    losses,
    practice: true,
  }
}
