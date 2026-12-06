export const HIDDEN_PARENTS = {
  barrel_accuracy: 'contact',
  swing_timing: 'contact',
  two_strike_fight: 'contact',
  soft_contact: 'contact',
  consistency: 'contact',
  raw_strength: 'power',
  launch_tendency: 'power',
  backspin_carry: 'power',
  strike_zone_judgment: 'eye',
  pitch_recognition: 'eye',
  patience: 'eye',
  chase_discipline: 'eye',
  first_step: 'speed',
  top_speed: 'speed',
  slide_agility: 'speed',
  baserunning_reads: 'speed',
  hands_softness: 'glove',
  range_first_step: 'glove',
  reaction: 'glove',
  reliability: 'glove',
  arm_strength: 'arm',
  accuracy: 'arm',
  release_quickness: 'arm',
  carry: 'arm',
  fade_resistance: 'stamina',
  late_game_energy: 'stamina',
  recovery: 'stamina',
  heat_weather_tolerance: 'stamina',
  focus_endurance: 'stamina',
}

export const VISIBLE_ABBR = {
  contact: 'CON',
  power: 'POW',
  eye: 'EYE',
  speed: 'SPD',
  glove: 'GLV',
  arm: 'ARM',
  stamina: 'STA',
}

export function hiddenParent(key) {
  const stat = HIDDEN_PARENTS[key]
  if (!stat) return null
  return { key: stat, label: VISIBLE_ABBR[stat] }
}

export function markedStatKeys(rows) {
  const keys = new Set()
  for (const row of rows || []) {
    const parent = hiddenParent(row?.stat_key)
    if (parent) keys.add(parent.key)
  }
  return keys
}

export function clipboardMarks(rows) {
  const marks = new Map()
  for (const row of rows || []) {
    const parent = hiddenParent(row?.stat_key)
    const id = String(row?.player_id || '').trim()
    if (!parent || !id) continue
    let known = marks.get(id)
    if (!known) {
      known = new Set()
      marks.set(id, known)
    }
    known.add(parent.key)
  }
  return marks
}

export function hiddenDots(rows) {
  const dots = []
  for (const row of rows || []) {
    const parent = hiddenParent(row?.stat_key)
    const value = row?.stat_value
    if (!parent || !Number.isInteger(value)) continue
    dots.push({
      stat: parent.key,
      value: Math.max(0, Math.min(100, value)),
    })
  }
  return dots
}
