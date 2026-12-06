import { hiddenDots, hiddenParent } from './hidden-stats.js'

export const CLIPBOARD_FAILED = 'THE CLIPBOARD DID NOT LOAD'
export const CLIPBOARD_EMPTY = 'NOTHING YET'

export const HIDDEN_LABELS = {
  barrel_accuracy: 'BARREL ACCURACY',
  swing_timing: 'SWING TIMING',
  two_strike_fight: 'TWO-STRIKE FIGHT',
  soft_contact: 'SOFT CONTACT',
  consistency: 'CONSISTENCY',
  raw_strength: 'RAW STRENGTH',
  launch_tendency: 'LAUNCH ANGLE',
  backspin_carry: 'BACKSPIN',
  strike_zone_judgment: 'STRIKE ZONE',
  pitch_recognition: 'PITCH RECOGNITION',
  patience: 'PATIENCE',
  chase_discipline: 'LAYING OFF',
  first_step: 'FIRST STEP',
  top_speed: 'TOP SPEED',
  slide_agility: 'SLIDE',
  baserunning_reads: 'BASERUNNING',
  hands_softness: 'SOFT HANDS',
  range_first_step: 'RANGE',
  reaction: 'REACTION',
  reliability: 'RELIABILITY',
  arm_strength: 'ARM STRENGTH',
  accuracy: 'ACCURACY',
  release_quickness: 'QUICK RELEASE',
  carry: 'CARRY',
  fade_resistance: 'LATE STAMINA',
  late_game_energy: 'LATE ENERGY',
  recovery: 'RECOVERY',
  heat_weather_tolerance: 'HEAT',
  focus_endurance: 'FOCUS',
}

export function clipboardLabel(key) {
  if (HIDDEN_LABELS[key]) return HIDDEN_LABELS[key]
  return String(key || '').trim().replaceAll('_', ' ').toUpperCase()
}

export function clipboardLine(row) {
  const name = clipboardLabel(row?.stat_key)
  const value = row?.stat_value
  if (!name) return ''
  const head = Number.isInteger(value) ? `${name} ${value}` : name
  const parent = hiddenParent(row?.stat_key)
  return parent ? `${head} (${parent.label})` : head
}

export function clipboardGroups(rows) {
  const discovered = []
  const scouted = []
  for (const row of rows || []) {
    if (row?.kind === 'discovered') discovered.push(row)
    else if (row?.kind === 'scouted') scouted.push(row)
  }
  const byName = (left, right) => clipboardLine(left).localeCompare(clipboardLine(right))
  discovered.sort(byName)
  scouted.sort(byName)
  return { discovered, scouted }
}

function line(text, className) {
  const node = document.createElement('p')
  if (className) node.className = className
  node.textContent = text
  return node
}

export function clipboardSections(rows, failed = false) {
  if (failed) return { show: true, failed: true, discovered: [], scouted: [] }
  const groups = clipboardGroups(rows)
  const discovered = groups.discovered
  const scouted = groups.scouted
  return {
    show: discovered.length > 0 || scouted.length > 0,
    failed: false,
    discovered,
    scouted,
  }
}

export function clipboardShell() {
  const host = document.createElement('div')
  host.className = 'clipboard'
  host.hidden = true
  return host
}

export function paintClipboard(host, { rows = [], failed = false } = {}) {
  if (!host) return
  const sections = clipboardSections(rows, failed)
  host.replaceChildren()
  host.hidden = !sections.show
  if (!sections.show) return
  host.append(line('CLIPBOARD', 'section'))
  if (sections.failed) {
    host.append(line(CLIPBOARD_FAILED, 'alert'))
    return
  }
  if (sections.discovered.length) {
    host.append(line('DISCOVERED', 'clipboard-label'))
    for (const row of sections.discovered) host.append(line(clipboardLine(row)))
  }
  if (sections.scouted.length) {
    host.append(line('SCOUTED', 'clipboard-label'))
    for (const row of sections.scouted) host.append(line(clipboardLine(row)))
  }
}

export function paintHiddenDots(root, rows) {
  if (!root) return
  root.querySelectorAll('.stat-dot').forEach((node) => node.remove())
  const bars = root.querySelector('.stat-bars')
  if (!bars) return
  for (const dot of hiddenDots(rows)) {
    const track = bars.querySelector(`[data-stat="${dot.stat}"] .stat-bar-track`)
    if (!track) continue
    const mark = document.createElement('span')
    mark.className = 'stat-dot'
    mark.style.left = `${dot.value}%`
    mark.setAttribute('aria-hidden', 'true')
    track.append(mark)
  }
}
