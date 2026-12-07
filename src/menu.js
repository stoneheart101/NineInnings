// The signed-in menu is DASH, then this coach's team, then the open season.
// The team tab waits until this coach has created a team.
// The season tab waits until this coach has started or joined a season.
// The open season keeps the tab. Nothing open falls back to another season this coach still has.
// A season that is gone does not keep the tab.
export function menuSeasonTab({ openSeasonId = '', seasons = [], joining = false, homeId = '' } = {}) {
  const id = String(openSeasonId || '')
  const rows = Array.isArray(seasons) ? seasons : []
  if (id && (joining || rows.some((season) => season.id === id))) return id
  if (!id) return String(homeId || '')
  return ''
}

export function draftIsActive(season, draft) {
  if (season?.status !== 'drafting') return false
  if (!draft) return true
  const order = Array.isArray(draft.order) ? draft.order : []
  const pickIndex = Number(draft.pick_index)
  const complete = order.length > 0 && Number.isInteger(pickIndex) && pickIndex >= order.length
  return !complete
}

export function deskMenu({ openSeasonId = '', teamId = '', place = 'list', drafting = false, forming = false, section = '', seasonName = '', teamName = '', showSeason } = {}) {
  const seasonPath = openSeasonId ? `/seasons/${openSeasonId}` : '/seasons'
  const inSeason = place === 'seasons' || place === 'draft' || place === 'recruiting' || place === 'messages'
  const shown = place === 'draft' ? 'draft' : place === 'recruiting' ? 'recruiting' : place === 'messages' ? 'messages' : section
  const onDashboard = place === 'list' || (place === 'seasons' && (shown === 'dashboard' || shown === ''))
  const onSeason = !onDashboard && (place === 'draft' || place === 'recruiting' || place === 'messages' || (inSeason && shown !== ''))
  const seasonSection = forming ? 'teams' : drafting ? 'draft' : 'recruiting'
  const named = String(seasonName || '').trim()
  const club = String(teamName || '').trim()
  const seasonVisible = showSeason == null ? Boolean(openSeasonId) : Boolean(showSeason)
  const items = [
    {
      id: 'dashboard',
      label: 'DASH',
      path: seasonPath,
      section: 'dashboard',
      on: onDashboard,
    },
  ]
  if (teamId) {
    items.push({
      id: 'team',
      label: club || 'TEAM',
      shrink: Boolean(club),
      path: `/teams/${teamId}`,
      section: '',
      on: place === 'roster' || place === 'clubhouse' || place === 'field',
    })
  }
  if (seasonVisible) {
    items.push({
      id: 'seasons',
      label: named || 'SEASON',
      shrink: Boolean(named),
      path: seasonPath,
      section: seasonSection,
      on: onSeason,
    })
  }
  return items
}

export function teamTabs(teamId = '') {
  const id = teamId || ''
  return [
    { id: 'roster', label: 'ROSTER', path: id ? `/teams/${id}` : '' },
    { id: 'field', label: 'HOME FIELD', path: id ? `/teams/${id}/field` : '' },
    { id: 'clubhouse', label: 'CLUBHOUSE', path: id ? `/teams/${id}/clubhouse` : '' },
  ]
}

export function inviteTokenFromRoute(route) {
  if (typeof route !== 'string') return ''
  const match = route.match(/^\/invite\/([0-9a-f]{64})$/i)
  return match ? match[1].toLowerCase() : ''
}

export function placeFromRoute(route) {
  if (inviteTokenFromRoute(route)) return 'invite'
  if (route === '/' || route === '/seasons') return 'list'
  if (route === '/admin') return 'admin'
  if (typeof route !== 'string') return 'list'
  if (/^\/seasons\/[^/]+\/draft$/.test(route)) return 'draft'
  if (/^\/seasons\/[^/]+\/recruiting$/.test(route)) return 'recruiting'
  if (/^\/seasons\/[^/]+\/messages$/.test(route)) return 'messages'
  if (route.startsWith('/seasons/')) return 'seasons'
  if (/^\/teams\/[^/]+\/clubhouse$/.test(route)) return 'clubhouse'
  if (/^\/teams\/[^/]+\/field$/.test(route)) return 'field'
  if (route.startsWith('/teams/')) return 'roster'
  if (/^\/games\/[^/]+\/report$/.test(route)) return 'report'
  if (route.startsWith('/games/')) return 'matchup'
  return 'list'
}

export function gameIdFromRoute(route) {
  if (typeof route !== 'string') return ''
  const match = route.match(/^\/games\/([^/]+)(?:\/report)?$/)
  return match ? match[1] : ''
}

export function seasonIdFromRoute(route) {
  if (typeof route !== 'string') return ''
  const match = route.match(/^\/seasons\/([^/]+)(?:\/draft|\/recruiting|\/messages)?$/)
  return match ? match[1] : ''
}
