import { clipboardShell, paintClipboard } from './clipboard.js'
import { kidFace, openPortraitLibrary, portraitId } from './kid-face.js'
import { homeStar } from './home-perk.js'
import { closePopup, mountPopup, popupKind, replacePopupBody } from './popup.js'
import { statColor } from './stat-color.js'

let quietClose = false
let holdKid = false

function shownPortrait({ id, sex, portrait }) {
  const stored = typeof portrait === 'function' ? portrait() : portrait
  return portraitId({ id, sex, portrait: stored || '' })
}

function detailFace(args) {
  const picture = shownPortrait(args)
  const kid = { id: args.id, sex: args.sex, portrait: picture }
  if (!(args.owned && args.onPick)) return kidFace(kid)
  return kidFace(kid, {
    onPick() {
      holdKid = true
      const open = (used) => {
        openPortraitLibrary({
          sex: args.sex,
          current: picture,
          used,
          onChoose: args.onPick,
          onClose() {
            holdKid = false
            if (args.onRefresh) args.onRefresh()
            else showKidPopup(args)
          },
        })
      }
      Promise.resolve(args.loadUsed ? args.loadUsed() : []).then(open).catch(() => open([]))
    },
  })
}

export const KID_STATS = [
  ['contact', 'CONTACT'],
  ['power', 'POWER'],
  ['eye', 'EYE'],
  ['speed', 'SPEED'],
  ['glove', 'GLOVE'],
  ['arm', 'ARM'],
  ['stamina', 'STAMINA'],
]

export function statBars(stats) {
  return KID_STATS.map(([key, label]) => {
    const raw = stats?.[key]
    const value = Number.isInteger(raw) ? raw : null
    return {
      key,
      label,
      value,
      text: value == null ? '-' : String(value),
      width: value == null ? 0 : Math.max(0, Math.min(100, value)),
    }
  })
}

export function kidDetailBars(stats) {
  const bars = document.createElement('div')
  bars.className = 'stat-bars'
  for (const bar of statBars(stats)) {
    const row = document.createElement('div')
    row.className = 'stat-bar'
    row.dataset.stat = bar.key
    const label = document.createElement('span')
    label.className = 'stat-bar-label'
    label.textContent = bar.label
    const track = document.createElement('span')
    track.className = 'stat-bar-track'
    const fill = document.createElement('span')
    fill.className = 'stat-bar-fill'
    fill.style.width = `${bar.width}%`
    if (bar.value != null) fill.style.background = statColor(bar.value)
    track.append(fill)
    const num = document.createElement('span')
    num.className = 'stat-num'
    num.textContent = bar.text
    if (bar.value != null) num.style.color = statColor(bar.value)
    row.append(label, track, num)
    bars.append(row)
  }
  return bars
}

export function sexWord(sex) {
  if (sex === 'M') return 'MALE'
  if (sex === 'F') return 'FEMALE'
  return ''
}

export function perkDetail(perk, help) {
  const name = typeof perk === 'string' ? perk.trim() : ''
  const note = typeof help === 'string' ? help.trim() : ''
  if (name && note) return `${name} -${note}`
  return name || note
}

const COUNTING = ['ab', 'h', 'r', 'rbi', 'bb', 'k', 'outs']

function sameKid(left, right) {
  const id = String(right || '').trim().toLowerCase()
  return Boolean(id) && String(left || '').trim().toLowerCase() === id
}

export function careerFromGames(games, playerId) {
  const totals = { g: 0, ab: 0, h: 0, r: 0, rbi: 0, bb: 0, k: 0, outs: 0 }
  for (const game of games || []) {
    const lines = game?.result?.lines
    if (!Array.isArray(lines)) continue
    let played = false
    for (const row of lines) {
      if (!sameKid(row?.player_id, playerId)) continue
      played = true
      for (const key of COUNTING) {
        const n = row?.[key]
        if (Number.isInteger(n) && n > 0) totals[key] += n
      }
    }
    if (played) totals.g += 1
  }
  return totals.g ? totals : null
}

export function slashLine(value) {
  if (!Number.isFinite(value)) return '-'
  const text = value.toFixed(3)
  return text.startsWith('0.') ? text.slice(1) : text
}

export function battingAverage(hits, atBats) {
  if (!atBats) return '-'
  return slashLine(hits / atBats)
}

export function onBaseAverage(hits, walks, atBats) {
  const chances = atBats + walks
  if (!chances) return '-'
  return slashLine((hits + walks) / chances)
}

export function inningsPitched(outs) {
  const n = Number.isInteger(outs) && outs > 0 ? outs : 0
  if (!n) return ''
  const full = Math.floor(n / 3)
  const rest = n % 3
  return rest ? `${full}.${rest}` : String(full)
}

export const NO_GAMES_YET = 'HAS NOT PLAYED ANY GAMES YET'
export const GAMES_DID_NOT_LOAD = 'THE GAMES DID NOT LOAD'

export function kidDetailAction({ userId, coachId, teamId } = {}) {
  const user = String(userId || '').trim()
  const coach = String(coachId || '').trim()
  const team = String(teamId || '').trim()
  if (!user || !coach || !team) return ''
  return coach === user ? 'roster' : 'mark'
}

export function careerRows(totals) {
  if (!totals) return []
  const rows = [
    ['G', totals.g],
    ['AB', totals.ab],
    ['H', totals.h],
    ['R', totals.r],
    ['RBI', totals.rbi],
    ['BB', totals.bb],
    ['K', totals.k],
    ['AVG', battingAverage(totals.h, totals.ab)],
    ['OBP', onBaseAverage(totals.h, totals.bb, totals.ab)],
  ]
  const pitched = inningsPitched(totals.outs)
  if (pitched) rows.push(['IP', pitched])
  return rows.map(([label, value]) => ({ label, value: String(value) }))
}

export function careerGrid(totals) {
  const rows = careerRows(totals)
  if (!rows.length) return null
  const node = document.createElement('div')
  node.className = 'career-grid'
  node.style.setProperty('--career-cols', String(rows.length))
  for (const row of rows) {
    const head = document.createElement('span')
    head.className = 'score-h'
    head.textContent = row.label
    node.append(head)
  }
  for (const row of rows) {
    const cell = document.createElement('span')
    cell.className = 'score-n'
    cell.textContent = row.value
    node.append(cell)
  }
  return node
}

export function kidDetailBody({ stats, sex, perk, help, position, played, playedFailed, face }) {
  const body = document.createElement('div')
  body.className = 'kid-detail'
  const word = sexWord(sex)
  const brought = perkDetail(perk, help)
  if (face || word || brought) {
    const intro = document.createElement('div')
    intro.className = 'kid-intro'
    if (face) intro.append(face)
    if (word || brought) {
      const copy = document.createElement('div')
      copy.className = 'kid-intro-copy'
      if (word) {
        const line = document.createElement('p')
        line.textContent = word
        copy.append(line)
      }
      if (brought) {
        const line = document.createElement('p')
        line.textContent = brought
        copy.append(line)
      }
      intro.append(copy)
    }
    body.append(intro)
  }
  if (playedFailed) {
    const line = document.createElement('p')
    line.className = 'alert'
    line.textContent = GAMES_DID_NOT_LOAD
    body.append(line)
  } else if (!played) {
    const line = document.createElement('p')
    line.textContent = NO_GAMES_YET
    body.append(line)
  } else {
    const grid = careerGrid(played)
    if (grid) body.append(grid)
  }
  body.append(kidDetailBars(stats))
  if (position) body.append(position)
  body.append(clipboardShell())
  return body
}

function requestTrade(id) {
  import('./kid-trade.js')
    .then((mod) => mod.armKidTrade(id))
    .catch(() => {})
}

function requestBat(id) {
  if (!id) return
  import('./kid-gear.js')
    .then((mod) => mod.paintBat(id))
    .catch(() => {})
}

function requestClipboard(id) {
  if (!id) {
    const host = document.querySelector('.popup .clipboard')
    if (host) paintClipboard(host, { rows: [] })
    return
  }
  import('./clipboard-load.js')
    .then((mod) => mod.loadKidClipboard(id))
    .catch(() => {
      const popup = document.querySelector('.popup')
      const host = popup?.dataset.kidId === id ? popup.querySelector('.clipboard') : null
      if (host) paintClipboard(host, { failed: true })
    })
}

export function markSeenCard(root, card) {
  if (!card) return
  const scope = root || card.parentElement
  scope?.querySelectorAll('.card.seen').forEach((node) => node.classList.remove('seen'))
  card.classList.add('seen')
}

export function kidNameButton(name, className, onOpen) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = className ? `kid-name ${className}` : 'kid-name'
  button.textContent = name
  button.addEventListener('click', (event) => {
    event.stopPropagation()
    onOpen()
  })
  button.addEventListener('keydown', (event) => {
    event.stopPropagation()
  })
  return button
}

function markKidTitle(homeHelp) {
  const heading = document.querySelector('.popup.card .card-title')
  if (!heading) return
  heading.classList.remove('home-help')
  heading.querySelectorAll('.home-star').forEach((node) => node.remove())
  if (homeHelp) heading.append(homeStar())
}

export function showKidPopup({ id, name, stats, sex, perk, help, homeHelp, position, games, gamesFailed, onClose, portrait, owned, onPick, onRefresh, loadUsed }) {
  const args = { id, name, stats, sex, perk, help, homeHelp, position, games, gamesFailed, onClose, portrait, owned, onPick, onRefresh, loadUsed }
  const title = name || 'KID'
  const helped = Boolean(homeHelp)
  const playedFailed = Boolean(gamesFailed)
  const played = playedFailed ? null : careerFromGames(games, id)
  const body = () => kidDetailBody({ stats, sex, perk, help, position, played, playedFailed, face: detailFace(args) })
  const open = document.querySelector('.popup')
  if (popupKind() === 'kid' && open?.dataset.kidId === id) {
    const heading = open.querySelector('.card-title')
    if (heading) heading.textContent = title
    open.setAttribute('aria-label', title)
    markKidTitle(helped)
    replacePopupBody(body())
    requestClipboard(id)
    requestTrade(id)
    requestBat(id)
    return
  }
  quietClose = true
  try {
    mountPopup(document.body, {
      title,
      kind: 'kid',
      content: body(),
      actions: [{ label: 'CLOSE', onClick() { closePopup() } }],
      onClose() {
        if (quietClose || holdKid) return
        onClose?.()
      },
    })
    const opened = document.querySelector('.popup')
    if (opened && id) opened.dataset.kidId = id
    markKidTitle(helped)
    requestClipboard(id)
    requestTrade(id)
    requestBat(id)
  } finally {
    quietClose = false
  }
}
