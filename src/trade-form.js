import { kidInTrade } from './voicemail.js'

export function tradeClubs(teams, names, myTeamId) {
  return (teams || [])
    .filter((team) => team && team.id && team.id !== myTeamId && team.coach_id)
    .map((team) => {
      const coach = String(names?.[team.coach_id] || 'COACH').trim() || 'COACH'
      const club = String(team.name || 'TEAM').trim() || 'TEAM'
      return {
        coachId: team.coach_id,
        teamId: team.id,
        label: `${coach} — ${club}`.toUpperCase(),
      }
    })
    .sort((left, right) => left.label.localeCompare(right.label) || left.teamId.localeCompare(right.teamId))
}

export function tradeKids(players, teamId, trades) {
  if (!teamId) return []
  return (players || [])
    .filter((player) => player && player.teamId === teamId && !kidInTrade(trades, player.id))
    .map((player) => ({
      id: player.id,
      label: String(player.name || 'KID').toUpperCase(),
    }))
    .sort((left, right) => left.label.localeCompare(right.label) || left.id.localeCompare(right.id))
}
