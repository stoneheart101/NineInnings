import { usedGroups } from './box.js'
import { forecastReport } from './forecast.js'
import { forfeitCall } from './forfeit.js'
import { perkById } from './home-perk.js'

const INNING_NAME = [
  '',
  'FIRST',
  'SECOND',
  'THIRD',
  'FOURTH',
  'FIFTH',
  'SIXTH',
  'SEVENTH',
  'EIGHTH',
  'NINTH',
  'TENTH',
  'ELEVENTH',
  'TWELFTH',
]

const ITEM_BLURB = {
  'EXTRA BASEBALLS': 'A SPARE BALL CUTS DOWN ON FIELDING ERRORS.',
  'ICE POPS': 'THE KIDS HOLD THEIR STAMINA THROUGH THE HEAT.',
  'BORROWED GLOVES': 'THE FIELDERS GET A SURE HAND ON THE BALL.',
  'TARP AND CHALK': 'WET DIRT DOES NOT SWALLOW THE HOPS OR THE LINES.',
  'METAL BAT': 'ONE KID GETS A LITTLE MORE POP.',
}

function clean(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : ''
}

function sentences(report) {
  return clean(report)
    .split(/\.\s+/)
    .map((part) => part.replace(/\.$/, '').trim())
    .filter(Boolean)
}

function air(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null
}

function sameAir(left, right) {
  if (!left || !right) return false
  return ['sky', 'heat', 'wind', 'wind_speed', 'temp'].every((key) => String(left[key] ?? '') === String(right[key] ?? ''))
}

function firstPitch(forecast, opening) {
  if (!forecast || !opening || sameAir(forecast, opening)) return ''
  const notes = sentences(opening.report).slice(2).filter((note) => note !== 'IT IS ABOUT WHAT WE CALLED')
  if (notes.length) return `AT FIRST PITCH. ${notes.join('. ')}.`
  return 'AT FIRST PITCH THE AIR IS A LITTLE OFF THE CALL.'
}

function skyPhrase(sky) {
  const word = clean(sky)
  if (word === 'CLEAR') return 'CLEAR'
  if (word === 'PARTLY') return 'PARTLY CLOUDY'
  if (word === 'CLOUDY') return 'MOSTLY CLOUDY'
  if (word === 'LIGHT_RAIN') return 'LIGHT RAIN'
  if (word === 'HEAVY_RAIN') return 'HEAVY RAIN'
  if (word === 'FOG') return 'FOGGY'
  return ''
}

function parkLine(weather) {
  const opening = air(weather?.opening)
  const openingReport = clean(opening?.report)
  if (openingReport) return openingReport
  const sky = skyPhrase(weather?.sky)
  const heat = clean(weather?.heat)
  if (!sky || !heat) return clean(weather?.sentence)
  const wind = clean(weather?.wind)
  if (!wind || wind === 'CALM') return `LIVE FROM THE PARK. ${sky} AND ${heat}, AND THE AIR IS STILL.`
  const breeze = clean(weather?.wind_speed) === 'BREEZE'
  const kind = breeze ? 'A LIGHT BREEZE' : 'A STEADY WIND'
  const way = wind === 'IN' ? 'BLOWING IN' : wind === 'OUT' ? 'BLOWING OUT' : wind === 'CROSS' ? 'ACROSS THE DIAMOND' : ''
  if (!way) return clean(weather?.sentence)
  return `LIVE FROM THE PARK. ${sky} AND ${heat}, WITH ${kind} ${way}.`
}

function joinBits(bits) {
  if (bits.length <= 1) return bits[0] || ''
  if (bits.length === 2) return `${bits[0]} AND ${bits[1]}`
  return `${bits.slice(0, -1).join(', ')}, AND ${bits.at(-1)}`
}

function countWord(count, one, many) {
  return `${count} ${count === 1 ? one : many}`
}

function stickLine(kid) {
  const bits = []
  if (kid.h > 0) bits.push(countWord(kid.h, 'HIT', 'HITS'))
  if (kid.rbi > 0) bits.push(countWord(kid.rbi, 'DRIVEN IN', 'DRIVEN IN'))
  if (kid.r > 0) bits.push(countWord(kid.r, 'RUN', 'RUNS'))
  if (!bits.length) return ''
  return `${kid.name} FINISHES WITH ${joinBits(bits)}.`
}

function standouts(rows) {
  return rows
    .map((row) => ({
      name: clean(row?.name),
      h: Number.isInteger(row?.h) ? row.h : 0,
      rbi: Number.isInteger(row?.rbi) ? row.rbi : 0,
      r: Number.isInteger(row?.r) ? row.r : 0,
      team_id: row?.team_id,
    }))
    .filter((row) => row.name && row.h + row.rbi + row.r > 0)
    .sort((left, right) => (right.h * 3 + right.rbi * 2 + right.r) - (left.h * 3 + left.rbi * 2 + left.r) || right.h - left.h || left.name.localeCompare(right.name))
    .slice(0, 2)
}

function highlightLines(result) {
  const lines = Array.isArray(result?.lines) ? result.lines : []
  const chunks = []
  for (const side of [result?.away, result?.home]) {
    const name = clean(side?.name)
    if (!name || !side?.team_id) continue
    const kids = standouts(lines.filter((row) => row?.team_id === side.team_id)).map(stickLine).filter(Boolean)
    if (kids.length) chunks.push(`FOR ${name}, ${kids.join(' ')}`)
  }
  return chunks
}

function spoken(text) {
  const line = clean(text).replace(/\.+$/, '')
  return line ? `${line}.` : ''
}

function packedItems(group) {
  const items = []
  for (const item of group?.items || []) {
    const name = clean(item)
    if (!name) continue
    items.push({ name, blurb: spoken(ITEM_BLURB[name]) })
  }
  return items
}

function packedLead(team, items) {
  return `${team} PACKED ${joinBits(items.map((item) => item.name))}.`
}

function advantageLine(result, used, perkIds) {
  const homeName = clean(result?.home?.name) || 'THE HOME CLUB'
  const homeId = result?.home?.team_id || ''
  const perks = []
  for (const id of perkIds || []) {
    const perk = perkById(id)
    if (perk) perks.push(perk)
  }
  const groups = usedGroups(used, result)
  const homeItems = packedItems(groups.find((group) => group.id === homeId))
  const bits = []
  if (perks.length === 1) bits.push(`THE HOME ADVANTAGE FOR ${homeName} IS ${clean(perks[0].label)}.`)
  else if (perks.length) bits.push(`THE HOME ADVANTAGES FOR ${homeName} ARE ${joinBits(perks.map((perk) => clean(perk.label)))}.`)
  for (const perk of perks) {
    const note = spoken(perk.blurb)
    if (note) bits.push(note)
  }
  if (homeItems.length) bits.push(perks.length ? `THEY PACKED ${joinBits(homeItems.map((item) => item.name))}.` : packedLead(homeName, homeItems))
  for (const item of homeItems) if (item.blurb) bits.push(item.blurb)
  for (const group of groups) {
    if (group.id === homeId) continue
    const items = packedItems(group)
    if (!items.length) continue
    bits.push(packedLead(clean(group.name) || 'A CLUB', items))
    for (const item of items) if (item.blurb) bits.push(item.blurb)
  }
  return bits.join(' ')
}

function pickLine(lines, key) {
  let hash = 0
  const text = String(key)
  for (let i = 0; i < text.length; i += 1) hash = (hash * 33 + text.charCodeAt(i)) >>> 0
  return lines[hash % lines.length]
}

function fadeSpeech(event, heard) {
  const name = clean(event?.name)
  const times = heard.get(name) || 0
  if (times >= 2) return ''
  heard.set(name, times + 1)
  const spot = `${event?.inning}:${event?.half}`
  if (times === 0) {
    const bank = name
      ? [
        `${name} LOOKS FLAT IN THE LATE GOING.`,
        `THE LATE INNINGS SIT HEAVY ON ${name}.`,
        `${name} RUNS OUT OF GAS AFTER THE SIXTH.`,
        `${name} IS A STEP BEHIND WHEN THE LIGHT GOES.`,
      ]
      : [
        'SOMEBODY LOOKS FLAT IN THE LATE GOING.',
        'THE LATE INNINGS COME ON HEAVY.',
        'THE LEGS GET TIRED AFTER THE SIXTH.',
        'THE LAST INNINGS ARE A GRIND.',
      ]
    return pickLine(bank, `fade:${name}:${spot}`)
  }
  return pickLine([
    'THE TIRED STRETCH COMES BACK.',
    'THE LEGS DO NOT COME BACK WITH THE INNING.',
    'THAT LATE STRETCH SHOWS UP AGAIN.',
    'ANOTHER INNING SITS HEAVY.',
  ], `again:${name}:${spot}`)
}

function eventLine(event, heard) {
  const name = clean(event?.name)
  const tag = event?.tag
  if (tag === 'late_fade') return fadeSpeech(event, heard)
  if (tag === 'awkward_slide') return name ? `HERE COMES ${name}, AND THE SLIDE ARRIVES IN A TANGLE.` : 'HERE COMES A SLIDE, AND IT ARRIVES IN A TANGLE.'
  if (tag === 'fog_lost') return 'THE FOG TAKES ONE AWAY.'
  if (tag === 'rain_misplay') return 'A WET HOP GETS PAST THE GLOVE.'
  if (tag === 'wind_carried') return name ? `${name} PUTS ONE UP AND THE WIND TAKES IT OUT.` : 'SOMEBODY PUTS ONE UP AND THE WIND TAKES IT OUT.'
  if (tag === 'tryout_spark') return name ? `${name} IS OUT THERE PLAYING FOR A PLACE ON THE CLUB.` : 'A KID IS OUT THERE PLAYING FOR A PLACE ON THE CLUB.'
  if (tag === 'penalty_effort') return name ? `${name} PLAYS IT A LITTLE FLAT.` : 'A KID PLAYS IT A LITTLE FLAT.'
  return ''
}

function shiftNews(shift) {
  const change = sentences(shift?.report)[1]
  if (!change) return ''
  if (/DEGREES/.test(change)) return ''
  return `${change}.`
}

function halfCall(half, inning, mark, team, events, shift, heard) {
  const here = (events || []).filter((event) => Number(event?.inning) === inning && event?.half === half)
  const broke = shift && Number(shift.inning) === inning && shift.half === half
  const runs = Number.isInteger(mark) ? mark : null
  if (runs == null) return ''
  const spoken = []
  for (const event of here) {
    const line = eventLine(event, heard)
    if (line) spoken.push(line)
  }
  if (!runs && !spoken.length && !broke) return ''
  const name = INNING_NAME[inning] || String(inning)
  const which = half === 'bottom' ? 'BOTTOM' : 'TOP'
  const bits = [`THE ${which} OF THE ${name}.`]
  if (broke) {
    const news = shiftNews(shift)
    bits.push(news ? `WE BREAK IN. ${news}` : 'WE BREAK IN.')
  }
  if (runs > 0) bits.push(runs === 1 ? `${team} SCORES A RUN.` : `${team} SCORES ${runs} RUNS.`)
  bits.push(...spoken)
  return bits.join(' ')
}

function rundown(result, shift) {
  const innings = Array.isArray(result?.innings) ? result.innings : []
  const events = Array.isArray(result?.events) ? result.events : []
  const away = clean(result?.away?.name) || 'THE VISITORS'
  const home = clean(result?.home?.name) || 'THE HOME CLUB'
  const heard = new Map()
  const parts = []
  for (const inning of innings) {
    const number = Number(inning?.inning)
    if (!number) continue
    const top = halfCall('top', number, inning.away, away, events, shift, heard)
    const bottom = halfCall('bottom', number, inning.home, home, events, shift, heard)
    const line = [top, bottom].filter(Boolean).join(' ')
    if (line) parts.push(line)
  }
  return parts
}

function callLine(result) {
  const awayRuns = result?.away?.runs
  const homeRuns = result?.home?.runs
  if (!Number.isInteger(awayRuns) || !Number.isInteger(homeRuns)) return ''
  const away = clean(result.away?.name) || 'THE VISITORS'
  const home = clean(result.home?.name) || 'THE HOME CLUB'
  const winner = result?.winner
  if (winner === 'home' || (winner !== 'away' && winner !== 'tie' && homeRuns > awayRuns)) {
    return `AND THAT IS YOUR BALLGAME. ${home} TAKES IT AT HOME, ${homeRuns} TO ${awayRuns}.`
  }
  if (winner === 'away' || (winner !== 'tie' && awayRuns > homeRuns)) {
    return `AND THE VISITORS TAKE THIS ONE HOME. ${away} LEAVES WITH IT, ${awayRuns} TO ${homeRuns}.`
  }
  return `AND WE ARE STILL EVEN, ${awayRuns} TO ${homeRuns}.`
}

export function recapParts(game, extras = {}) {
  const result = game?.result
  if (!result || typeof result !== 'object') return []
  const forfeited = forfeitCall(result)
  if (forfeited) return [forfeited]
  const weather = game?.weather
  const forecast = air(weather?.forecast)
  const opening = air(weather?.opening)
  const shift = air(weather?.shift)
  const parts = []
  const called = forecastReport(game)
  if (called) {
    const note = firstPitch(forecast, opening)
    parts.push(note ? `${called} ${note}` : called)
  } else {
    const park = parkLine(weather)
    if (park) parts.push(park)
  }
  const advantages = advantageLine(result, extras.used, extras.perkIds)
  if (advantages) parts.push(advantages)
  parts.push(...rundown(result, shift))
  parts.push(...highlightLines(result))
  const close = callLine(result)
  if (close) parts.push(close)
  return parts
}

export function recapClose(game) {
  return forfeitCall(game?.result) || callLine(game?.result)
}

function teamAt(line, name) {
  const upper = String(line || '').toUpperCase()
  const token = String(name || '').trim().toUpperCase()
  if (token.length < 2) return -1
  let at = upper.indexOf(token)
  while (at >= 0) {
    const before = at === 0 || !/[A-Z0-9']/.test(upper[at - 1])
    const after = at + token.length >= upper.length || !/[A-Z0-9']/.test(upper[at + token.length])
    if (before && after) return at
    at = upper.indexOf(token, at + 1)
  }
  return -1
}

// The first recap line that names a club sets the order. The other club follows.
export function narrativeTeamOrder(parts, away, home) {
  const sides = [away, home].map((side) => ({
    id: side?.team_id || side?.id || '',
    name: clean(side?.name),
  })).filter((side) => side.id && side.name)
  const found = []
  for (const part of parts || []) {
    const hits = sides
      .map((side) => ({ id: side.id, at: teamAt(part, side.name) }))
      .filter((side) => side.at >= 0 && !found.includes(side.id))
      .sort((left, right) => left.at - right.at)
    if (!hits.length) continue
    for (const hit of hits) found.push(hit.id)
    break
  }
  for (const side of sides) if (!found.includes(side.id)) found.push(side.id)
  return found
}

function sideMarks(result, teamId, tone) {
  const marks = []
  const side = result?.away?.team_id === teamId ? result.away : result?.home?.team_id === teamId ? result.home : null
  const team = clean(side?.name)
  if (team) marks.push({ name: team, tone, kind: 'team' })
  for (const row of Array.isArray(result?.lines) ? result.lines : []) {
    if (row?.team_id !== teamId) continue
    const name = clean(row?.name)
    if (name) marks.push({ name, tone, kind: 'kid', playerId: row.player_id || '' })
  }
  return marks
}

export function recapMarks(game, myTeamId) {
  const result = game?.result
  if (!result || !myTeamId) return []
  const awayId = result.away?.team_id
  const homeId = result.home?.team_id
  const mineId = myTeamId === awayId || myTeamId === homeId ? myTeamId : ''
  if (!mineId) return []
  const foeId = mineId === awayId ? homeId : awayId
  return [...sideMarks(result, mineId, 'mine'), ...sideMarks(result, foeId, 'foe')]
}

function boundary(text, index) {
  return index < 0 || index >= text.length || !/[A-Z0-9']/.test(text[index])
}

export function recapPieces(text, marks) {
  const source = typeof text === 'string' ? text : ''
  const list = []
  const seen = new Set()
  for (const mark of marks || []) {
    const name = clean(mark?.name)
    const tone = mark?.tone === 'mine' || mark?.tone === 'foe' ? mark.tone : ''
    if (!tone || name.length < 2 || seen.has(`${tone}:${name}`)) continue
    seen.add(`${tone}:${name}`)
    list.push({
      name,
      tone,
      kind: mark?.kind === 'kid' ? 'kid' : 'team',
      playerId: mark?.playerId || '',
    })
  }
  list.sort((left, right) => right.name.length - left.name.length || left.name.localeCompare(right.name))
  const upper = source.toUpperCase()
  const pieces = []
  let plain = ''
  const flush = () => {
    if (!plain) return
    pieces.push({ text: plain, tone: '' })
    plain = ''
  }
  let index = 0
  while (index < source.length) {
    let hit = null
    for (const mark of list) {
      if (!upper.startsWith(mark.name, index)) continue
      const end = index + mark.name.length
      if (boundary(upper, index - 1) && boundary(upper, end)) {
        hit = mark
        break
      }
    }
    if (hit) {
      flush()
      pieces.push({
        text: source.slice(index, index + hit.name.length),
        tone: hit.tone,
        kind: hit.kind,
        playerId: hit.playerId,
      })
      index += hit.name.length
    } else {
      plain += source[index]
      index += 1
    }
  }
  flush()
  return pieces
}
