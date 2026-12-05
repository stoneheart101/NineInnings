let kidId = ''
let onSameRoster = null

export function rosterKidId() {
  return kidId
}

export function clearRosterKid() {
  kidId = ''
}

export function watchRoster(fn) {
  onSameRoster = fn
  return () => {
    if (onSameRoster === fn) onSameRoster = null
  }
}

export function askRoster(teamId, playerId) {
  const id = String(playerId || '')
  const team = String(teamId || '')
  if (!id || !team) return
  const path = `#/teams/${team}`
  if (window.location.hash === path && onSameRoster?.(id)) return
  kidId = id
  if (window.location.hash === path) {
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    return
  }
  window.location.hash = path
}
