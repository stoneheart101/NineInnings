import { DRAFTED_STATS } from './draft-board.js'
import { homeStar } from './home-perk.js'

const STOPS = [
  [21, [214, 69, 69]],
  [41, [224, 122, 34]],
  [61, [224, 198, 58]],
  [81, [62, 168, 90]],
]

export function statColor(value) {
  const raw = Number(value)
  const n = Number.isFinite(raw) ? Math.max(21, Math.min(81, raw)) : 21
  let index = 1
  while (index < STOPS.length - 1 && n > STOPS[index][0]) index += 1
  const [leftAt, left] = STOPS[index - 1]
  const [rightAt, right] = STOPS[index]
  const span = rightAt - leftAt
  const t = span === 0 ? 0 : (n - leftAt) / span
  const rgb = left.map((channel, channelIndex) => Math.round(channel + (right[channelIndex] - channel) * t))
  return `rgb(${rgb.join(' ')})`
}

function knownStats(marked) {
  if (!marked) return new Set()
  if (marked instanceof Set) return marked
  return new Set(marked)
}

export function statChip(label, value, marked = false) {
  const chip = document.createElement('span')
  chip.className = 'kid-stat'
  const name = document.createElement('span')
  name.className = 'stat-label'
  name.textContent = label
  if (marked) name.append(homeStar())
  const num = document.createElement('span')
  num.className = 'stat-num'
  if (Number.isInteger(value)) {
    num.textContent = String(value)
    num.style.color = statColor(value)
  } else {
    num.textContent = '-'
  }
  chip.append(name, num)
  return chip
}

export function kidStatGrid(stats, marked) {
  const known = knownStats(marked)
  const node = document.createElement('div')
  node.className = 'kid-stats'
  for (const [stat, label] of DRAFTED_STATS) node.append(statChip(label, stats?.[stat], known.has(stat)))
  return node
}
