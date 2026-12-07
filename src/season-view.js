export function seasonIsSetup(status) {
  return status === 'forming' || status === 'drafting'
}

export function canEnterSeason({ status = '', hasTeam = false, commissioner = false, invited = false } = {}) {
  if (hasTeam || commissioner) return true
  return status === 'forming' && Boolean(invited)
}

export function dashboardShows({ status = '', hasTeam = false, commissioner = false } = {}) {
  if (seasonIsSetup(status)) {
    return {
      setup: true,
      next: false,
      play: false,
      played: false,
      outside: false,
    }
  }
  const inside = Boolean(hasTeam) || Boolean(commissioner)
  const joined = Boolean(hasTeam)
  return {
    setup: false,
    next: joined,
    play: joined,
    played: joined,
    outside: !inside,
  }
}

export function showRecruitingTab({ hasTeam = false, hasRecruits = false } = {}) {
  return Boolean(hasTeam && hasRecruits)
}

export function seasonSubtabs({ forming = false, drafting = false, pool = false, recruiting = false } = {}) {
  const tabs = []
  if (pool && !drafting) tabs.push(['pool', 'THE POOL'])
  if (recruiting) tabs.push(['recruiting', 'RECRUITING'])
  if (!forming) tabs.push(drafting ? ['draft', 'DRAFT'] : ['schedule', 'SCHEDULE'])
  tabs.push(['teams', 'DETAILS'])
  tabs.push(['messages', 'MESSAGES'])
  return tabs
}
