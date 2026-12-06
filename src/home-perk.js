export const HOME_PERKS = [
  {
    id: 'short_fence',
    label: 'SHORT FENCE',
    blurb: 'THE PARK PLAYS SMALL. HOME HITTERS GAIN A LITTLE POWER.',
  },
  {
    id: 'fast_grass',
    label: 'FAST GRASS',
    blurb: 'THE INFIELD IS QUICK. HOME RUNNERS GAIN A LITTLE SPEED.',
  },
  {
    id: 'loud_block',
    label: 'LOUD BLOCK',
    blurb: 'THE CROWD HELPS. HOME HITTERS GAIN A LITTLE CONTACT.',
  },
  {
    id: 'high_sun',
    label: 'HIGH SUN',
    blurb: 'THE VISITORS LOSE THE BALL. HOME FIELDERS GAIN A LITTLE GLOVE.',
  },
  {
    id: 'familiar_mound',
    label: 'FAMILIAR MOUND',
    blurb: 'THE PITCHER KNOWS THE HILL. HOME PITCHING HOLDS A LITTLE LONGER.',
  },
]

export const KID_PERKS = [
  {
    id: 'moms_muffins',
    label: "MOM'S MUFFINS",
    blurb: 'MOM BAKES FOR THE GAME. THE CLUB HOLDS UP A LITTLE LONGER.',
  },
  {
    id: 'brothers_van',
    label: "BROTHER'S VAN",
    blurb: 'AN OLDER BROTHER DRIVES THEM OVER. HOME RUNNERS KEEP A LITTLE SPEED.',
  },
  {
    id: 'sisters_sewing',
    label: "SISTER'S SEWING",
    blurb: 'A SISTER MENDS THE MITTS. HOME FIELDERS GAIN A LITTLE GLOVE.',
  },
  {
    id: 'careful_raking',
    label: 'CAREFUL RAKING',
    blurb: 'THE KID RAKES THE MOUND THE SAME WAY. HOME PITCHING KEEPS A LITTLE COMMAND.',
  },
  {
    id: 'mowed_grass',
    label: 'MOWED GRASS',
    blurb: 'THE KID MOWS THE GRASS SHORT. THE BALL RUNS A LITTLE FARTHER.',
  },
]

export const FIELD_NOTE = 'YOU ONLY GET ONE HOME FIELD ADVANTAGE THIS WAY. OTHERS COME FROM KIDS. IT STAYS ON FOR EVERY HOME GAME. AN AWAY GAME DOES NOT USE IT. A GAME DOES NOT SPEND IT.'

export const KID_FIELD_HEAD = 'ADVANTAGES FROM THE KIDS ON THE TEAM (DUPLICATES DO NOT STACK)'

export function fieldIntro(chosen) {
  if (chosen) return ''
  return `PICK ONE. IT CANNOT BE CHANGED. ${FIELD_NOTE}`
}

export function kidFieldNote(same) {
  return same ? 'THIS ONE IS ALREADY THE HOME FIELD.' : ''
}

export function perkById(id) {
  return HOME_PERKS.find((perk) => perk.id === id) || KID_PERKS.find((perk) => perk.id === id) || null
}

export function perkLine(id) {
  const perk = KID_PERKS.find((row) => row.id === id)
  return perk ? `BRINGS ${perk.label}` : ''
}

export function perkHelp(id) {
  const perk = KID_PERKS.find((row) => row.id === id)
  return perk ? perk.blurb : ''
}

export const HOME_STAR = '★'

export function homeStar() {
  const star = document.createElement('span')
  star.className = 'home-star'
  star.setAttribute('aria-hidden', 'true')
  const glyph = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  glyph.setAttribute('viewBox', '0 0 20 20')
  glyph.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('fill', 'currentColor')
  path.setAttribute('d', 'M10 1.1 12.5 7.2 19 7.6 14.2 11.8 15.8 18.2 10 14.8 4.2 18.2 5.8 11.8 1 7.6 7.5 7.2Z')
  glyph.append(path)
  star.append(glyph)
  return star
}

export function withHomeStar(node, perkId) {
  if (node && perkLine(perkId)) node.append(homeStar())
  return node
}

export function nameClass(_id, base = 'season-name') {
  return base
}

export function homeFieldNames(ids) {
  const wanted = new Set()
  for (const id of ids || []) {
    if (perkById(id)) wanted.add(id)
  }
  const coach = HOME_PERKS.filter((perk) => wanted.has(perk.id)).map((perk) => perk.label)
  const brought = KID_PERKS.filter((perk) => wanted.has(perk.id)).map((perk) => perk.label)
  return [...coach, ...brought]
}

export function homeFieldLine(id) {
  const names = homeFieldNames([id])
  return names.length ? `HOME FIELD: ${names[0]}` : ''
}

export function homeFieldsLine(ids) {
  const names = homeFieldNames(ids)
  return names.length ? `HOME FIELD: ${names.join(', ')}` : ''
}

export function perkChoices(kids) {
  const held = new Map()
  for (const kid of kids || []) {
    const perk = perkById(kid?.home_perk)
    if (!perk) continue
    const name = [kid.given_name, kid.family_name].filter(Boolean).join(' ') || 'KID'
    const names = held.get(perk.id) || []
    names.push({
      id: kid.id || '',
      name,
      sex: kid.sex || '',
      stats: kid.base_stats || null,
      nickname: kid.nickname || '',
      perk: kid.home_perk || '',
      portrait: kid.portrait || '',
    })
    held.set(perk.id, names)
  }
  return KID_PERKS.filter((perk) => held.has(perk.id)).map((perk) => ({
    id: perk.id,
    label: perk.label,
    blurb: perk.blurb,
    kids: held.get(perk.id),
  }))
}

export function homePerkIdsForGame({
  final = false,
  homeLocked = false,
  lockPerk = null,
  livePerk = null,
  lockKidPerks = null,
  liveKidPerks = null,
  locksKnown = true,
} = {}) {
  if (!locksKnown) return []
  const frozen = final || homeLocked
  const chosen = frozen ? lockPerk : livePerk
  const extras = frozen ? lockKidPerks : liveKidPerks
  const wanted = new Set()
  for (const id of [chosen, ...(extras || [])]) {
    if (perkById(id)) wanted.add(id)
  }
  return [
    ...HOME_PERKS.filter((perk) => wanted.has(perk.id)).map((perk) => perk.id),
    ...KID_PERKS.filter((perk) => wanted.has(perk.id)).map((perk) => perk.id),
  ]
}

export function homePerkForGame(args) {
  return homeFieldsLine(homePerkIdsForGame(args))
}
