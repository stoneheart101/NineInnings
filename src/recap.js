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

function packedPiece(item) {
  if (typeof item === 'string') return { name: clean(item), kid: '' }
  return { name: clean(item?.name), kid: clean(item?.kid) }
}

function packedItems(group) {
  const items = []
  for (const item of group?.items || []) {
    const piece = packedPiece(item)
    if (!piece.name) continue
    const shown = piece.kid ? `${piece.name} FOR ${piece.kid}` : piece.name
    items.push({ name: piece.name, shown, blurb: spoken(ITEM_BLURB[piece.name]) })
  }
  return items
}

function packedLead(team, items) {
  return `${team} PACKED ${joinBits(items.map((item) => item.shown))}.`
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
  if (homeItems.length) bits.push(perks.length ? `THEY PACKED ${joinBits(homeItems.map((item) => item.shown))}.` : packedLead(homeName, homeItems))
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

const STAT_LINES = {
  barrel_accuracy: {
    pos: [
      'NAME TURNS ON ONE AND THE BALL JUMPS OFF THE BAT.',
      'NAME CATCHES THE BALL SQUARE AND IT LEAVES THE BAT HARD.',
    ],
    neg: [
      'NAME GETS UNDER IT AND THE BALL DIES IN A GLOVE.',
      'NAME MISSES THE SWEET SPOT AND ROLLS ONE OVER.',
    ],
  },
  swing_timing: {
    pos: [
      'NAME IS RIGHT ON TIME AND DRIVES IT.',
      'NAME TIMES IT CLEAN AND THE BAT STAYS THROUGH THE BALL.',
    ],
    neg: [
      'NAME IS OUT IN FRONT AND CHOPS IT.',
      'NAME IS LATE AND THE BALL BEATS THE BAT.',
    ],
  },
  two_strike_fight: {
    pos: [
      'NAME FIGHTS OFF A TOUGH ONE AND STAYS ALIVE.',
      'NAME SPOILS THE PITCH WITH TWO STRIKES AND WORKS THE AT BAT.',
    ],
    neg: [
      'NAME GOES AROUND WITH TWO STRIKES AND MISSES IT.',
      'NAME CANNOT HOLD UP WITH TWO STRIKES.',
    ],
  },
  soft_contact: {
    pos: [
      'NAME FINDS A SOFT SPOT AND DROPS ONE IN.',
      'NAME TAKES A LITTLE OFF AND PUTS IT WHERE THEY ARE NOT.',
    ],
    neg: [
      'NAME TAPS IT AND THE BALL FINDS A GLOVE.',
      'NAME CANNOT GET ENOUGH ON IT AND IT DIES.',
    ],
  },
  consistency: {
    pos: [
      'NAME PUTS ANOTHER GOOD SWING ON IT.',
      'NAME LOOKS THE SAME SWING AFTER SWING AND THIS ONE CONNECTS.',
    ],
    neg: [
      'NAME HAS A SWING THAT DOES NOT MATCH THE LAST ONE.',
      'NAME COMES UP EMPTY ON A PITCH THAT SHOULD HAVE BEEN HIT.',
    ],
  },
  raw_strength: {
    pos: [
      'NAME MUSCLES ONE AND IT CARRIES.',
      'NAME GETS ALL OF IT AND THE BALL JUMPS.',
    ],
    neg: [
      'NAME CANNOT DRIVE IT AND THE BALL STAYS IN THE PARK.',
      'NAME GETS THE BARREL AND STILL CANNOT MUSCLE IT OUT.',
    ],
  },
  launch_tendency: {
    pos: [
      'NAME GETS THE BALL UP AND IT KEEPS GOING.',
      'NAME LIFTS ONE ON A LINE THAT DOES NOT COME DOWN.',
    ],
    neg: [
      'NAME GETS ON TOP AND BEATS IT INTO THE DIRT.',
      'NAME CANNOT LIFT IT AND THE BALL STAYS ON THE GROUND.',
    ],
  },
  backspin_carry: {
    pos: [
      'NAME PUTS BACKSPIN ON IT AND THE BALL CARRIES.',
      'NAME CATCHES IT CLEAN AND IT RIDES OUT.',
    ],
    neg: [
      'NAME GETS UNDERSPIN AND THE BALL DIES.',
      'NAME ONE-HOPS THE TRACK AND IT STOPS SHORT.',
    ],
  },
  strike_zone_judgment: {
    pos: [
      'NAME LAYS OFF THE ONE OFF THE PLATE AND TAKES THE WALK.',
      'NAME KNOWS THE EDGES AND WORKS A FREE PASS.',
    ],
    neg: [
      'NAME CHASES ONE OFF THE PLATE AND COMES UP EMPTY.',
      'NAME OFFERS AT A PITCH THAT WAS NEVER A STRIKE.',
    ],
  },
  pitch_recognition: {
    pos: [
      'NAME PICKS UP THE PITCH EARLY AND HANDLES IT.',
      'NAME READS IT OUT OF THE HAND AND IS READY.',
    ],
    neg: [
      'NAME READS IT WRONG AND THE PITCH BEATS THE SWING.',
      'NAME DOES NOT PICK IT UP AND THE BAT IS LATE.',
    ],
  },
  patience: {
    pos: [
      'NAME WAITS IT OUT AND TAKES THE BASE.',
      'NAME SPOILS THE CLOSE ONES AND EARNS THE WALK.',
    ],
    neg: [
      'NAME RUNS OUT OF PATIENCE AND OFFERS TOO SOON.',
      'NAME CANNOT WAIT AND SWINGS THROUGH A PITCH TO TAKE.',
    ],
  },
  chase_discipline: {
    pos: [
      'NAME LETS THE CHASE PITCH GO AND STAYS IN THE COUNT.',
      'NAME KEEPS THE BAT ON THE SHOULDER AND TAKES THE BAIT AWAY.',
    ],
    neg: [
      'NAME BITES ON ONE IN THE DIRT.',
      'NAME FISHES AND THE EMPTY SWING ENDS IT.',
    ],
  },
  first_step: {
    pos: [
      'NAME GETS A JUMP AND BEATS THE PLAY.',
      'NAME IS GONE ON THE FIRST STEP.',
    ],
    neg: [
      'NAME IS SLOW OFF THE MARK AND THE PLAY BEATS THE RUNNER.',
      'NAME HESITATES AND THE THROW WINS.',
    ],
  },
  top_speed: {
    pos: [
      'NAME TURNS IT ON AND TAKES THE EXTRA BASE.',
      'NAME IS FULL SPEED AND THE BALL CANNOT CATCH UP.',
    ],
    neg: [
      'NAME CANNOT GET TO TOP SPEED AND HOLDS AT THE BAG.',
      'NAME RUNS OUT OF SPEED AND THE THROW WINS.',
    ],
  },
  slide_agility: {
    pos: [
      'NAME SLIDES IN CLEAN AND BEATS THE TAG.',
      'NAME GETS DOWN AND THE TAG MISSES.',
    ],
    neg: [
      'NAME SLIDES PAST THE BAG AND THE TAG IS THERE.',
      'NAME CANNOT GET THE SLIDE DOWN AND IS OUT.',
    ],
  },
  baserunning_reads: {
    pos: [
      'NAME READS IT AND TAKES THE BAG.',
      'NAME KNOWS WHEN TO GO AND THE EXTRA BASE IS THERE.',
    ],
    neg: [
      'NAME READS IT WRONG AND IS OUT AT THE NEXT BAG.',
      'NAME GOES WHEN THE PLAY SAYS TO HOLD.',
    ],
  },
  hands_softness: {
    pos: [
      'NAME GATHERS IT SOFT AND THE PLAY IS MADE.',
      'NAME LETS THE BALL FIND THE GLOVE.',
    ],
    neg: [
      'NAME STABS AT IT AND THE BALL KICKS AWAY.',
      'NAME CANNOT SOFTEN THE HOP AND IT GETS THROUGH.',
    ],
  },
  range_first_step: {
    pos: [
      'NAME COVERS THE GROUND AND GETS TO THE BALL.',
      'NAME TAKES A STEP AND THE BALL IS IN THE GLOVE.',
    ],
    neg: [
      'NAME CANNOT GET THERE AND THE BALL FALLS IN.',
      'NAME IS A STEP SHORT AND IT DROPS.',
    ],
  },
  reaction: {
    pos: [
      'NAME REACTS AND THE BALL STICKS.',
      'NAME IS ON IT THE MOMENT IT COMES OFF THE BAT.',
    ],
    neg: [
      'NAME IS LATE TO REACT AND THE BALL IS BY.',
      'NAME FREEZES AND THE HOP GETS THROUGH.',
    ],
  },
  reliability: {
    pos: [
      'NAME MAKES THE PLAY THAT HAS TO BE MADE.',
      'NAME IS STEADY AND THE OUT IS THERE.',
    ],
    neg: [
      'NAME LETS A PLAYABLE BALL GET AWAY.',
      'NAME BOOTS THE ONE THAT SHOULD HAVE BEEN AN OUT.',
    ],
  },
  arm_strength: {
    pos: [
      'NAME THROWS IT HARD AND THE RUNNER IS OUT.',
      'NAME FIRES IT AND THE BALL BEATS THE RUNNER.',
    ],
    neg: [
      'NAME CANNOT GET ENOUGH ON THE THROW AND THE RUNNER IS SAFE.',
      'NAME LOBS IT AND THE RUNNER TAKES THE BAG.',
    ],
  },
  accuracy: {
    pos: [
      'NAME PUTS THE THROW ON THE BAG.',
      'NAME HITS THE TARGET AND THE TAG IS THERE.',
    ],
    neg: [
      'NAME SAILS THE THROW AND THE RUNNER MOVES UP.',
      'NAME MISSES THE BAG AND THE PLAY GETS AWAY.',
    ],
  },
  release_quickness: {
    pos: [
      'NAME GETS RID OF IT QUICK AND THE RUNNER IS OUT.',
      'NAME THROWS BEFORE THE RUNNER CAN TAKE THE NEXT STEP.',
    ],
    neg: [
      'NAME HOLDS IT AND THE RUNNER BEATS THE THROW.',
      'NAME IS SLOW TO LET IT GO AND THE PLAY IS LATE.',
    ],
  },
  carry: {
    pos: [
      'NAME THROWS IT ON A LINE AND IT GETS THERE.',
      'THE THROW FROM NAME HOLDS ITS LINE AND THE RUNNER IS OUT.',
    ],
    neg: [
      'THE THROW FROM NAME DIES AND THE RUNNER IS SAFE.',
      'NAME LETS THE THROW FALL SHORT OF THE BAG.',
    ],
  },
  fade_resistance: {
    pos: [
      'NAME STAYS STRONG LATE AND THE PITCH STILL HAS LIFE.',
      'NAME DOES NOT FADE AND THE LATE INNING STAYS SHARP.',
    ],
    neg: [
      'NAME FADES AND THE LATE PITCHES LOSE THEIR EDGE.',
      'NAME RUNS OUT OF ARM AND THE LAST INNINGS SHOW IT.',
    ],
  },
  late_game_energy: {
    pos: [
      'NAME STILL HAS SOMETHING LEFT AND WORKS THROUGH THE LINEUP.',
      'NAME FINISHES THE LATE WORK WITH THE SAME ENERGY.',
    ],
    neg: [
      'NAME LOOKS SPENT AND THE LATE AT BATS COME EASIER.',
      'NAME HAS NOTHING LEFT AND THE BALL SITS UP.',
    ],
  },
  recovery: {
    pos: [
      'NAME BOUNCES BACK AND THE NEXT PITCH IS BETTER.',
      'NAME SHAKES OFF THE LONG INNING AND COMES BACK SHARP.',
    ],
    neg: [
      'NAME CANNOT RECOVER AND THE NEXT HITTER SEES A SOFTER ONE.',
      'NAME STAYS DOWN AFTER THE LONG STRETCH.',
    ],
  },
  heat_weather_tolerance: {
    pos: [
      'NAME HANDLES THE HEAT AND KEEPS THE SAME STUFF.',
      'NAME DOES NOT WILT AND THE HOT AIR DOES NOT CHANGE THE PITCH.',
    ],
    neg: [
      'NAME WILTS IN THE HEAT AND THE PITCH LOSES ITS BITE.',
      'THE HOT DAY SITS ON NAME AND THE STUFF COMES DOWN.',
    ],
  },
  focus_endurance: {
    pos: [
      'NAME STAYS LOCKED IN AND MAKES THE PITCH.',
      'NAME KEEPS THE FOCUS AND THE LATE ONES STILL FIND THE ZONE.',
    ],
    neg: [
      'NAME LOSES THE FOCUS AND A PITCH GETS AWAY.',
      'NAME DRIFTS AND THE COMMAND GOES WITH IT.',
    ],
  },
}

export function statSpeech(event) {
  const pole = event?.pole === 'neg' ? 'neg' : 'pos'
  const bank = STAT_LINES[event?.stat]?.[pole]
  if (!bank?.length) return ''
  const name = clean(event?.name) || 'A KID'
  return pickLine(bank, `${event?.inning}:${event?.half}:${event?.stat}:${pole}`).replaceAll('NAME', name)
}

function eventLine(event, heard) {
  const name = clean(event?.name)
  const tag = event?.tag
  if (tag === 'stat') return statSpeech(event)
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
