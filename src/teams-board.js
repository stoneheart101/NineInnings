function kidName(kid) {
  const name = [kid?.given_name, kid?.family_name].filter(Boolean).join(' ')
  const nick = kid?.nickname ? ` "${kid.nickname}"` : ''
  return `${name || 'KID'}${nick}`.toUpperCase()
}

export function teamBoards(teams, kids) {
  return (teams || [])
    .filter((team) => team?.id)
    .map((team) => ({
      id: team.id,
      name: String(team.name || 'TEAM').trim().toUpperCase() || 'TEAM',
      kids: (kids || [])
        .filter((kid) => kid?.team_id === team.id)
        .map((kid) => ({
          id: kid.id,
          name: kidName(kid),
          stats: kid.base_stats || null,
          homePerk: kid.home_perk || '',
          sex: kid.sex,
          flavor: kid.flavor || '',
          nickname: kid.nickname || '',
          given_name: kid.given_name,
          family_name: kid.family_name,
        }))
        .sort((left, right) => left.name.localeCompare(right.name) || String(left.id).localeCompare(String(right.id))),
    }))
    .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id))
}
