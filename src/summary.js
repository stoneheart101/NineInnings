import { boxCsv, boxScore, csvFileName, usedGroups } from './box.js'
import { LINEUP_HEAD } from './lineup-card.js'
import { recapMarks, recapParts, recapPieces } from './recap.js'

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function cell(className, text) {
  return el('span', className, text)
}

export function scoreTone(teamId, myTeamId, awayId, homeId) {
  if (!myTeamId || (myTeamId !== awayId && myTeamId !== homeId)) return ''
  if (teamId && teamId === myTeamId) return 'recap-mine'
  if (teamId && (teamId === awayId || teamId === homeId)) return 'recap-foe'
  return ''
}

export function scoreNumberClass(value) {
  return String(value) === '0' ? 'score-n score-zero' : 'score-n'
}

function nameClass(teamId, myTeamId, awayId, homeId) {
  const tone = scoreTone(teamId, myTeamId, awayId, homeId)
  return tone ? `score-name ${tone}` : 'score-name'
}

const BATTING = [
  ['g', 'G'],
  ['ab', 'AB'],
  ['h', 'H'],
  ['r', 'R'],
  ['rbi', 'RBI'],
  ['bb', 'BB'],
  ['k', 'K'],
  ['avg', 'AVG'],
  ['obp', 'OBP'],
]
const PITCHING = [
  ['ip', 'IP'],
  ['h', 'H'],
  ['r', 'R'],
  ['er', 'ER'],
  ['bb', 'BB'],
  ['k', 'K'],
  ['era', 'ERA'],
]
const DEFENSE = [
  ['po', 'PO'],
  ['a', 'A'],
  ['e', 'E'],
  ['dp', 'DP'],
]

function shown(value) {
  return value == null || value === '' ? '-' : String(value)
}

function reviewPair(wide, narrow) {
  const wrap = el('div', 'review-pair')
  wide.classList.add('review-wide')
  wrap.append(wide, narrow)
  return wrap
}

function numberGrid(className, variable, headers, values) {
  const node = el('div', className)
  node.style.setProperty(variable, String(headers.length))
  for (const label of headers) node.append(cell('score-h', label))
  for (const value of values) node.append(cell(scoreNumberClass(value), String(value)))
  return node
}

function lineHeaders(box, lobbed) {
  const headers = box.innings.map((inning) => String(inning))
  headers.push('R', 'H', 'E')
  if (lobbed) headers.push('LOB')
  return headers
}

function lineValues(side, lobbed) {
  const values = side.marks.map((mark) => String(mark))
  values.push(String(side.runs), String(side.hits), String(side.errors))
  if (lobbed) values.push(shown(side.lob))
  return values
}

function lineGrid(box, myTeamId, awayId, homeId) {
  const lobbed = box.sides.some((side) => Number.isInteger(side.lob))
  const headers = lineHeaders(box, lobbed)
  const wide = el('div', 'score-grid')
  wide.style.setProperty('--score-cols', String(headers.length))
  wide.append(cell('score-h', ''))
  for (const label of headers) wide.append(cell('score-h', label))
  for (const side of box.sides) {
    wide.append(cell(nameClass(side.team_id, myTeamId, awayId, homeId), side.name))
    for (const value of lineValues(side, lobbed)) wide.append(cell(scoreNumberClass(value), value))
  }
  const narrow = el('div', 'review-narrow')
  for (const side of box.sides) {
    const block = el('div', 'review-block')
    block.append(cell(nameClass(side.team_id, myTeamId, awayId, homeId), side.name))
    block.append(numberGrid('score-grid', '--score-cols', headers, lineValues(side, lobbed)))
    narrow.append(block)
  }
  return reviewPair(wide, narrow)
}

function opensKid(onKid, playerId, canOpen) {
  if (!onKid || !playerId) return false
  if (typeof canOpen === 'function' && !canOpen(playerId)) return false
  return true
}

function statName(row, myTeamId, awayId, homeId, onKid, canOpen) {
  const tone = scoreTone(row.team_id, myTeamId, awayId, homeId)
  const name = el('span', nameClass(row.team_id, myTeamId, awayId, homeId))
  if (opensKid(onKid, row.player_id, canOpen)) name.append(kidNameButton(row.name, tone, () => onKid(row.player_id, row.name)))
  else name.textContent = row.name
  return name
}

function statGrid(rows, columns, myTeamId, awayId, homeId, onKid, canOpen) {
  const headers = columns.map(([, label]) => label)
  const wide = el('div', 'stat-grid')
  wide.style.setProperty('--stat-cols', String(columns.length))
  wide.append(cell('score-h', ''))
  for (const label of headers) wide.append(cell('score-h', label))
  const narrow = el('div', 'review-narrow')
  for (const row of rows) {
    const values = columns.map(([key]) => shown(row[key]))
    wide.append(statName(row, myTeamId, awayId, homeId, onKid, canOpen))
    for (const value of values) wide.append(cell(scoreNumberClass(value), value))
    const block = el('div', 'review-block')
    block.append(statName(row, myTeamId, awayId, homeId, onKid, canOpen))
    block.append(numberGrid('stat-grid', '--stat-cols', headers, values))
    narrow.append(block)
  }
  return reviewPair(wide, narrow)
}

export function headed(className, title, nodes, action) {
  const card = el('div', `card ${className}`)
  const titled = typeof title === 'string' ? title.trim() : title
  if (titled || action) {
    const head = el('div', 'card-head')
    if (typeof title === 'string') head.append(el('span', 'card-title', title))
    else if (title) {
      const titleNode = el('span', 'card-title')
      titleNode.append(title)
      head.append(titleNode)
    }
    if (action) {
      const actions = el('div', 'card-actions')
      actions.append(action)
      head.append(actions)
    }
    card.append(head)
  }
  for (const node of nodes) if (node) card.append(node)
  return card
}

function dayCopy(text) {
  if (typeof text !== 'string' || !text.trim()) return null
  const parts = text.split(/\n\n+/).map((part) => part.trim()).filter(Boolean)
  if (!parts.length) return null
  const block = el('div', 'day-copy')
  for (const part of parts) block.append(el('p', '', part))
  return block
}

function painted(text, marks, onKid, canOpen) {
  const node = el('p', '')
  for (const piece of recapPieces(text, marks)) {
    const tone = piece.tone === 'mine' ? 'recap-mine' : piece.tone === 'foe' ? 'recap-foe' : ''
    if (piece.kind === 'kid' && opensKid(onKid, piece.playerId, canOpen)) {
      node.append(kidNameButton(piece.text, tone, () => onKid(piece.playerId, piece.text)))
    } else if (!piece.tone) node.append(document.createTextNode(piece.text))
    else node.append(el('span', tone, piece.text))
  }
  return node
}

export function sidedTitle(first, second, myTeamId) {
  const title = el('span', 'game-match')
  const playing = myTeamId && (myTeamId === first?.id || myTeamId === second?.id)
  const name = (side) => {
    if (!playing) return document.createTextNode(side?.name || 'TEAM')
    return el('span', side?.id === myTeamId ? 'recap-mine' : 'recap-foe', side?.name || 'TEAM')
  }
  title.append(name(first), document.createTextNode(' VS '), name(second))
  return title
}

export function reviewNotes(game, extras) {
  const parts = recapParts(game, extras)
  if (parts.length) {
    const marks = recapMarks(game, extras?.myTeamId)
    const block = el('div', 'day-copy')
    for (const part of parts) block.append(painted(part, marks, extras?.onKid, extras?.canOpen))
    return [block]
  }
  const day = dayCopy(game?.narrative)
  if (day) return [day]
  return [el('p', 'alert', 'THE WRITEUP DID NOT LOAD')]
}

function kidNameButton(name, className, onOpen) {
  const button = el('button', className ? `kid-name ${className}` : 'kid-name', name)
  button.type = 'button'
  button.addEventListener('click', (event) => {
    event.stopPropagation()
    onOpen()
  })
  return button
}

function orderNode(row, tone, onKid, canOpen) {
  const node = el('p', tone ? `card-line ${tone}` : 'card-line')
  if (!opensKid(onKid, row?.playerId, canOpen)) {
    node.textContent = row?.line || ''
    return node
  }
  node.append(
    document.createTextNode(`${row.spot} — ${row.place} — `),
    kidNameButton(row.name, tone, () => onKid(row.playerId, row.name)),
  )
  return node
}

export function lineupNodes(blocks, myTeamId, awayId, homeId, onKid, canOpen) {
  const nodes = []
  for (const block of blocks || []) {
    const tone = scoreTone(block.teamId, myTeamId, awayId, homeId)
    nodes.push(el('p', tone ? `section ${tone}` : 'section', block.name))
    if (block.error) {
      nodes.push(el('p', 'alert', block.error))
      continue
    }
    if (block.order.length) {
      nodes.push(el('p', 'section', LINEUP_HEAD))
      for (const row of block.order) nodes.push(orderNode(row, tone, onKid, canOpen))
    }
  }
  return nodes
}

function leadSort(rows, leadIds, idOf) {
  if (!Array.isArray(leadIds) || !leadIds.length) return rows
  const rank = (row) => {
    const at = leadIds.indexOf(idOf(row))
    return at < 0 ? leadIds.length + 1 : at
  }
  return rows.slice().sort((left, right) => rank(left) - rank(right))
}

export function scoreNodes(result, myTeamId = '', onKid, leadIds, canOpen) {
  const box = boxScore(result)
  if (!box) return [el('p', 'alert', 'THE LINE DID NOT LOAD')]
  const awayId = result?.away?.team_id || ''
  const homeId = result?.home?.team_id || ''
  const lined = { ...box, sides: leadSort(box.sides, leadIds, (side) => side.team_id) }
  const nodes = [lineGrid(lined, myTeamId, awayId, homeId)]
  for (const group of leadSort(box.groups, leadIds, (group) => group.team_id)) {
    const tone = scoreTone(group.team_id, myTeamId, awayId, homeId)
    const head = tone ? `section ${tone}` : 'section'
    nodes.push(el('p', head, group.name))
    nodes.push(el('p', 'section', 'BATTING'))
    const battingRows = group.battingTotal ? [...group.batting, group.battingTotal] : group.batting
    nodes.push(statGrid(battingRows, BATTING, myTeamId, awayId, homeId, onKid, canOpen))
    if (group.pitching.length) {
      nodes.push(el('p', 'section', 'PITCHING'))
      nodes.push(statGrid(group.pitching, PITCHING, myTeamId, awayId, homeId, onKid, canOpen))
    }
    if (group.defense) {
      nodes.push(el('p', 'section', 'DEFENSE'))
      const total = {
        team_id: group.team_id,
        player_id: '',
        name: 'TOTAL',
        ...group.defenseTotal,
      }
      nodes.push(statGrid([...group.defense, total], DEFENSE, myTeamId, awayId, homeId, onKid, canOpen))
    }
  }
  nodes.push(exportRow(result))
  return nodes
}

function saveCsv(text, name) {
  const file = new Blob([text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(file)
  const link = el('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function exportRow(result) {
  const row = el('div', 'box-export')
  const button = el('button', '', 'EXPORT')
  button.type = 'button'
  button.addEventListener('click', () => saveCsv(boxCsv(result), csvFileName(result)))
  row.append(button)
  return row
}

function usedLabel(item) {
  if (typeof item === 'string') return item
  const name = typeof item?.name === 'string' && item.name.trim() ? item.name.trim() : 'ITEM'
  const kid = typeof item?.kid === 'string' ? item.kid.trim() : ''
  return kid ? `${name} FOR ${kid}` : name
}

export function usedNodes(items, result, leadIds) {
  const groups = usedGroups(items, result, leadIds)
  const nodes = []
  for (const group of groups) {
    nodes.push(el('p', 'section', group.name))
    for (const item of group.items) nodes.push(el('p', '', usedLabel(item)))
  }
  return nodes
}
