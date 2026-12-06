import { vsSides } from './played.js'

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

export function pngSize(bytes) {
  const list = bytes instanceof Uint8Array ? bytes : null
  if (!list || list.length < 24) return null
  for (let index = 0; index < PNG.length; index += 1) {
    if (list[index] !== PNG[index]) return null
  }
  if (list[12] !== 73 || list[13] !== 72 || list[14] !== 68 || list[15] !== 82) return null
  const width = ((list[16] << 24) | (list[17] << 16) | (list[18] << 8) | list[19]) >>> 0
  const height = ((list[20] << 24) | (list[21] << 16) | (list[22] << 8) | list[23]) >>> 0
  return { width, height }
}

export function pngBase64(bytes) {
  const list = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || [])
  let binary = ''
  const step = 0x8000
  for (let index = 0; index < list.length; index += step) {
    binary += String.fromCharCode(...list.subarray(index, index + step))
  }
  return btoa(binary)
}

export function rabbleMarkUrl(base) {
  const root = base == null ? (import.meta.env?.BASE_URL || '/') : String(base)
  const prefix = root.endsWith('/') ? root : `${root}/`
  return `${prefix}marks/rabble.png`
}

export function markSrc(icon) {
  const text = String(icon || '').trim()
  if (!text) return ''
  if (text.startsWith('data:image/')) return text
  return `data:image/png;base64,${text}`
}

export function sideMark({ teamId, teams, practice, base } = {}) {
  const club = (teams || []).find((row) => row?.id === teamId)
  if (club?.icon) return markSrc(club.icon)
  if (practice && !club) return rabbleMarkUrl(base)
  return ''
}

function markFrame(src, { onPick, busy } = {}) {
  const frame = document.createElement(onPick ? 'button' : 'span')
  frame.className = 'team-mark'
  if (onPick) {
    frame.type = 'button'
    frame.setAttribute('aria-label', 'TEAM MARK')
    frame.disabled = Boolean(busy)
    frame.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      if (frame.disabled) return
      onPick()
    })
  }
  if (src) {
    const img = document.createElement('img')
    img.src = src
    img.width = 64
    img.height = 64
    img.alt = ''
    img.draggable = false
    frame.append(img)
  }
  return frame
}

function vsWord() {
  const word = document.createElement('span')
  word.className = 'vs-word'
  word.textContent = 'VS'
  return word
}

export function teamMark(src, options) {
  return markFrame(src, options)
}

export function vsMarkRow(leftSrc, rightSrc) {
  const row = document.createElement('div')
  row.className = 'vs-marks'
  row.append(markFrame(leftSrc), vsWord(), markFrame(rightSrc))
  return row
}

export function gameMarks(game, { teams, mineId, base } = {}) {
  const away = { id: game?.away_team_id || '' }
  const home = { id: game?.home_team_id || '' }
  const [first, second] = vsSides(away, home, mineId || '')
  const neighborhood = Boolean(game?.is_practice || game?.dev)
  const src = (side) => sideMark({
    teamId: side.id,
    teams,
    practice: neighborhood && !(teams || []).some((team) => team.id === side.id),
    base,
  })
  return vsMarkRow(src(first), src(second))
}
