import { PORTRAITS } from './portraits.js'
import { closePopup, mountPopup } from './popup.js'

const BY_ID = new Map(PORTRAITS.map((row) => [row.id, row.sex]))

export function portraitMix(id) {
  const text = String(id || '')
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function portraitId(kid, portraits = PORTRAITS) {
  const stored = typeof kid?.portrait === 'function' ? String(kid.portrait() || '') : String(kid?.portrait || '')
  const known = portraits === PORTRAITS ? BY_ID.has(stored) : portraits.some((row) => row.id === stored)
  if (known) return stored
  const sex = kid?.sex === 'M' || kid?.sex === 'F' ? kid.sex : ''
  const list = portraits.filter((row) => row.sex === sex)
  if (!list.length) return ''
  return list[portraitMix(kid?.id) % list.length].id
}

export function portraitUrl(id, base) {
  if (!BY_ID.has(id)) return ''
  const root = base == null ? (import.meta.env?.BASE_URL || '/') : String(base)
  const prefix = root.endsWith('/') ? root : `${root}/`
  return `${prefix}portraits/${id}.png`
}

export function portraitGroups(sex, portraits = PORTRAITS) {
  if (sex === 'M') return [['BOYS', portraits.filter((row) => row.sex === 'M')]]
  if (sex === 'F') return [['GIRLS', portraits.filter((row) => row.sex === 'F')]]
  return []
}

export function pickerPortraits(sex, used, current, portraits = PORTRAITS) {
  const pool = sex === 'M' || sex === 'F' ? portraits.filter((row) => row.sex === sex) : []
  return visiblePortraits(used, current, pool)
}

// Used ids are other kids in this season. This kid's own picture stays available.
// A duplicate stays hidden while any picture is still free. An exhausted library shows every picture.
export function visiblePortraits(used, current, portraits = PORTRAITS) {
  const taken = new Map()
  for (const id of used || []) {
    if (typeof id !== 'string' || !id) continue
    taken.set(id, (taken.get(id) || 0) + 1)
  }
  if (typeof current === 'string' && current && taken.has(current)) {
    const left = taken.get(current) - 1
    if (left > 0) taken.set(current, left)
    else taken.delete(current)
  }
  const open = portraits.filter((row) => !taken.has(row.id))
  return open.length ? open : portraits.slice()
}

export async function seasonPortraits(client, seasonId) {
  if (!client || !seasonId) return []
  const { data, error } = await client.from('players').select('portrait').eq('season_id', seasonId).not('portrait', 'is', null)
  if (error || !Array.isArray(data)) return []
  return data.map((row) => row.portrait).filter((id) => typeof id === 'string' && id)
}

function faceImage(id) {
  const img = document.createElement('img')
  img.src = portraitUrl(id)
  img.width = 64
  img.height = 64
  img.alt = ''
  img.draggable = false
  return img
}

export function kidFace(kid, { onPick } = {}) {
  const id = portraitId(kid)
  if (!portraitUrl(id)) return null
  const img = faceImage(id)
  if (!onPick) {
    img.className = 'kid-face'
    return img
  }
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'kid-face'
  button.append(img)
  button.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    onPick()
  })
  return button
}

export function kidBlurb(kid, options) {
  const face = kidFace(kid, options)
  const flavor = typeof kid?.flavor === 'string' ? kid.flavor : ''
  if (!face && !flavor) return null
  const row = document.createElement('div')
  row.className = 'kid-blurb'
  if (face) row.append(face)
  if (flavor) {
    const text = document.createElement('span')
    text.textContent = flavor
    row.append(text)
  }
  return row
}

export function openPortraitLibrary({ sex, current, used, onChoose, onClose }) {
  const content = document.createElement('div')
  content.className = 'face-library'
  const error = document.createElement('p')
  error.className = 'alert'
  error.hidden = true
  content.append(error)
  let busy = false
  const visible = pickerPortraits(sex, used, current)
  for (const [label, rows] of portraitGroups(sex, visible)) {
    if (!rows.length) continue
    const heading = document.createElement('p')
    heading.className = 'section'
    heading.textContent = label
    const grid = document.createElement('div')
    grid.className = 'face-grid'
    for (const row of rows) {
      const button = document.createElement('button')
      button.type = 'button'
      if (row.id === current) button.className = 'on'
      button.append(faceImage(row.id))
      button.addEventListener('click', async () => {
        if (busy) return
        if (row.id === current) {
          closePopup()
          return
        }
        busy = true
        error.hidden = true
        try {
          await onChoose(row.id)
          closePopup()
        } catch (err) {
          busy = false
          error.hidden = false
          error.textContent = String(err?.message || 'THAT PICTURE DID NOT SAVE').toUpperCase()
        }
      })
      grid.append(button)
    }
    content.append(heading, grid)
  }
  mountPopup(document.body, {
    title: 'PICK A PICTURE',
    kind: 'portrait',
    content,
    actions: [{ label: 'BACK', onClick() { closePopup() } }],
    onClose,
  })
}

export async function saveKidPortrait(client, playerId, picture) {
  const { error } = await client.rpc('set_kid_portrait', {
    player_id: playerId,
    portrait_id: picture,
  })
  if (error) throw new Error(String(error.message || 'THAT PICTURE DID NOT SAVE').toUpperCase())
}
