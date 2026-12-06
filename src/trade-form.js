import { clipboardShell, paintClipboard } from './clipboard.js'
import { markedStatKeys } from './hidden-stats.js'
import { kidStatGrid } from './stat-color.js'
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

function shownName(player) {
  const name = String(player?.name || 'KID').trim() || 'KID'
  const nick = String(player?.nickname || '').trim()
  return nick ? `${name} "${nick}"` : name
}

function optionLabel(player) {
  const who = shownName(player)
  const club = String(player?.club || '').trim()
  return (club ? `${who} — ${club}` : who).toUpperCase()
}

export function markedTradeKids(players, marks, trades) {
  const wanted = new Set((marks || []).filter(Boolean))
  return (players || [])
    .filter((player) => player?.id && wanted.has(player.id) && !kidInTrade(trades, player.id))
    .map((player) => ({
      id: player.id,
      label: optionLabel(player),
      name: shownName(player),
      stats: player.stats || null,
    }))
    .sort((left, right) => left.label.localeCompare(right.label) || left.id.localeCompare(right.id))
}

function tradeSide(kid) {
  const side = document.createElement('div')
  side.className = 'trade-side'
  const title = document.createElement('p')
  title.className = 'trade-name'
  title.textContent = kid?.name || 'KID'
  const board = clipboardShell()
  paintClipboard(board, { rows: kid?.notes || [], failed: Boolean(kid?.notesFailed) })
  side.append(title, kidStatGrid(kid?.stats, markedStatKeys(kid?.notes)), board)
  return side
}

export function tradeCompare({ mine, theirs }) {
  const node = document.createElement('div')
  node.className = 'trade-compare'
  node.append(tradeSide(mine), tradeSide(theirs))
  return node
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
