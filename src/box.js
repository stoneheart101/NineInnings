function whole(value) {
  return Number.isInteger(value) ? value : null
}

function sideOk(side) {
  return Boolean(side)
    && typeof side.name === 'string'
    && side.name.trim()
    && whole(side.runs) != null
    && whole(side.hits) != null
    && whole(side.errors) != null
}

function lineOk(row) {
  return Boolean(row)
    && typeof row.name === 'string'
    && row.name.trim()
    && ['ab', 'h', 'r', 'rbi', 'bb', 'k', 'outs'].every((key) => whole(row[key]) != null)
}

function slashLine(value) {
  if (!Number.isFinite(value)) return '-'
  const text = value.toFixed(3)
  return text.startsWith('0.') ? text.slice(1) : text
}

function average(hits, atBats) {
  if (!atBats) return '-'
  return slashLine(hits / atBats)
}

function onBase(hits, walks, atBats) {
  const chances = atBats + walks
  if (!chances) return '-'
  return slashLine((hits + walks) / chances)
}

function innings(outs) {
  const n = Number.isInteger(outs) && outs > 0 ? outs : 0
  if (!n) return '0'
  const full = Math.floor(n / 3)
  const rest = n % 3
  return rest ? `${full}.${rest}` : String(full)
}

function era(earned, outs) {
  if (!Number.isInteger(earned) || !Number.isInteger(outs) || outs <= 0) return null
  return ((earned * 9) / (outs / 3)).toFixed(2)
}

function counted(row, key) {
  return whole(row?.[key])
}

export function teamDoublePlays(rows, stored) {
  if (whole(stored) != null && stored >= 0) return stored
  const sum = (rows || []).reduce((total, row) => total + (whole(row?.dp) || 0), 0)
  return Math.floor(sum / 3)
}

export function battingTotal(rows, teamId) {
  const list = rows || []
  const sum = list.reduce((total, row) => ({
    ab: total.ab + row.ab,
    h: total.h + row.h,
    r: total.r + row.r,
    rbi: total.rbi + row.rbi,
    bb: total.bb + row.bb,
    k: total.k + row.k,
  }), { ab: 0, h: 0, r: 0, rbi: 0, bb: 0, k: 0 })
  return {
    team_id: teamId || '',
    player_id: '',
    name: 'TOTAL',
    g: list.length ? 1 : 0,
    ab: sum.ab,
    h: sum.h,
    r: sum.r,
    rbi: sum.rbi,
    bb: sum.bb,
    k: sum.k,
    avg: average(sum.h, sum.ab),
    obp: onBase(sum.h, sum.bb, sum.ab),
  }
}

function kid(row, detailed) {
  const batting = {
    team_id: row.team_id || '',
    player_id: row.player_id || '',
    name: row.name.trim(),
    g: 1,
    ab: row.ab,
    h: row.h,
    r: row.r,
    rbi: row.rbi,
    bb: row.bb,
    k: row.k,
    avg: average(row.h, row.ab),
    obp: onBase(row.h, row.bb, row.ab),
  }
  const faced = row.outs > 0 || (detailed && ['ph', 'pr', 'per', 'pbb', 'pk'].some((key) => (counted(row, key) || 0) > 0))
  const pitching = faced
    ? {
      team_id: batting.team_id,
      player_id: batting.player_id,
      name: batting.name,
      ip: innings(row.outs),
      h: detailed ? counted(row, 'ph') ?? 0 : null,
      r: detailed ? counted(row, 'pr') ?? 0 : null,
      er: detailed ? counted(row, 'per') ?? 0 : null,
      bb: detailed ? counted(row, 'pbb') ?? 0 : null,
      k: detailed ? counted(row, 'pk') ?? 0 : null,
      era: detailed ? era(counted(row, 'per') ?? 0, row.outs) : null,
    }
    : null
  const defense = detailed
    ? {
      team_id: batting.team_id,
      player_id: batting.player_id,
      name: batting.name,
      po: counted(row, 'po') ?? 0,
      a: counted(row, 'a') ?? 0,
      e: counted(row, 'e') ?? 0,
      dp: counted(row, 'dp') ?? 0,
    }
    : null
  return { batting, pitching, defense }
}

function csvCell(value) {
  const text = value == null ? '' : String(value)
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`
  return text
}

function csvLine(cells) {
  return cells.map(csvCell).join(',')
}

function mark(value) {
  return value == null || value === '' ? '-' : value
}

export function csvFileName(result) {
  const piece = (name) => String(name || 'TEAM').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'TEAM'
  return `${piece(result?.away?.name)}-VS-${piece(result?.home?.name)}.csv`
}

export function boxCsv(result) {
  const box = boxScore(result)
  if (!box) return ''
  const lobbed = box.sides.some((side) => Number.isInteger(side.lob))
  const rows = [[
    '',
    ...box.innings.map(String),
    'R',
    'H',
    'E',
    ...(lobbed ? ['LOB'] : []),
  ]]
  for (const side of box.sides) {
    rows.push([
      side.name,
      ...side.marks,
      side.runs,
      side.hits,
      side.errors,
      ...(lobbed ? [Number.isInteger(side.lob) ? side.lob : '-'] : []),
    ])
  }
  for (const group of box.groups) {
    rows.push([])
    rows.push([group.name])
    rows.push(['BATTING'])
    rows.push(['', 'G', 'AB', 'H', 'R', 'RBI', 'BB', 'K', 'AVG', 'OBP'])
    for (const row of group.batting) {
      rows.push([row.name, row.g, row.ab, row.h, row.r, row.rbi, row.bb, row.k, row.avg, row.obp])
    }
    if (group.battingTotal) {
      const total = group.battingTotal
      rows.push(['TOTAL', total.g, total.ab, total.h, total.r, total.rbi, total.bb, total.k, total.avg, total.obp])
    }
    if (group.pitching.length) {
      rows.push(['PITCHING'])
      rows.push(['', 'IP', 'H', 'R', 'ER', 'BB', 'K', 'ERA'])
      for (const row of group.pitching) {
        rows.push([row.name, row.ip, mark(row.h), mark(row.r), mark(row.er), mark(row.bb), mark(row.k), mark(row.era)])
      }
    }
    if (group.defense) {
      rows.push(['DEFENSE'])
      rows.push(['', 'PO', 'A', 'E', 'DP'])
      for (const row of group.defense) rows.push([row.name, row.po, row.a, row.e, row.dp])
      const total = group.defenseTotal
      rows.push(['TOTAL', total.po, total.a, total.e, total.dp])
    }
  }
  return `${rows.map(csvLine).join('\n')}\n`
}

export function boxScore(result) {
  const innings = Array.isArray(result?.innings) ? result.innings : null
  const lines = Array.isArray(result?.lines) ? result.lines : null
  const away = result?.away
  const home = result?.home
  const inningsOk = Boolean(innings?.length) && innings.every((inn) => {
    const homeMark = inn?.home
    return whole(inn?.inning) != null
      && whole(inn?.away) != null
      && (homeMark == null || whole(homeMark) != null)
  })
  if (!inningsOk || !lines || !sideOk(away) || !sideOk(home) || lines.some((row) => !lineOk(row))) {
    return null
  }
  const detailed = lines.some((row) => whole(row?.po) != null)
  const lob = (row) => whole(row?.lob)
  const side = (row, key) => ({
    team_id: row.team_id || '',
    name: row.name.trim(),
    marks: innings.map((inn) => (inn[key] == null ? 'x' : String(inn[key]))),
    runs: row.runs,
    hits: row.hits,
    errors: row.errors,
    lob: lob(row),
  })
  const grouped = (rows, storedDp, teamId) => {
    const kids = rows.map((row) => kid(row, detailed))
    const defense = detailed ? kids.map((item) => item.defense) : null
    const defenseTotal = defense
      ? {
        po: defense.reduce((sum, row) => sum + row.po, 0),
        a: defense.reduce((sum, row) => sum + row.a, 0),
        e: defense.reduce((sum, row) => sum + row.e, 0),
        dp: teamDoublePlays(defense, storedDp),
      }
      : null
    const batting = kids.map((item) => item.batting)
    return {
      batting,
      battingTotal: battingTotal(batting, teamId),
      pitching: kids.map((item) => item.pitching).filter(Boolean),
      defense,
      defenseTotal,
    }
  }
  const groups = [
    { team_id: away.team_id || '', name: away.name.trim(), ...grouped(lines.filter((row) => row.team_id === away.team_id), away.dp, away.team_id) },
    { team_id: home.team_id || '', name: home.name.trim(), ...grouped(lines.filter((row) => row.team_id === home.team_id), home.dp, home.team_id) },
  ]
  const placed = groups[0].batting.length + groups[1].batting.length
  const loose = grouped(lines, null, '')
  const shown = placed || !lines.length
    ? groups.filter((group) => group.batting.length)
    : [{ team_id: '', name: 'THE LINE', ...loose }]
  return {
    innings: innings.map((inn) => inn.inning),
    sides: [side(away, 'away'), side(home, 'home')],
    groups: shown,
  }
}

function itemName(item) {
  return typeof item?.name === 'string' && item.name.trim() ? item.name.trim() : 'ITEM'
}

function itemKid(item) {
  return typeof item?.kid === 'string' ? item.kid.trim() : ''
}

export function usedGroups(items, result, leadIds) {
  if (!Array.isArray(items) || !items.length) return []
  const buckets = new Map()
  const order = []
  for (const item of items) {
    const id = typeof item?.team_id === 'string' ? item.team_id : ''
    if (!buckets.has(id)) {
      buckets.set(id, [])
      order.push(id)
    }
    buckets.get(id).push({ name: itemName(item), kid: itemKid(item) })
  }
  const away = result?.away?.team_id
  const home = result?.home?.team_id
  const rank = (id) => {
    if (Array.isArray(leadIds) && leadIds.length) {
      const at = leadIds.indexOf(id)
      return at < 0 ? leadIds.length + 1 : at
    }
    return id && id === away ? 0 : id && id === home ? 1 : 2
  }
  const label = (id) => {
    if (id && id === away && typeof result?.away?.name === 'string' && result.away.name.trim()) return result.away.name.trim()
    if (id && id === home && typeof result?.home?.name === 'string' && result.home.name.trim()) return result.home.name.trim()
    return 'TEAM'
  }
  return order
    .map((id, index) => ({ id, index }))
    .sort((left, right) => rank(left.id) - rank(right.id) || left.index - right.index)
    .map(({ id }) => ({ id, name: label(id), items: buckets.get(id) }))
}
