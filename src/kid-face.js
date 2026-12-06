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
  const girls = portraits.filter((row) => row.sex === 'F')
  const boys = portraits.filter((row) => row.sex === 'M')
  if (sex === 'M') return [['BOYS', boys], ['GIRLS', girls]]
  return [['GIRLS', girls], ['BOYS', boys]]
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

export function openPortraitLibrary({ sex, current, onChoose, onClose }) {
  const content = document.createElement('div')
  content.className = 'face-library'
  const error = document.createElement('p')
  error.className = 'alert'
  error.hidden = true
  content.append(error)
  let busy = false
  for (const [label, rows] of portraitGroups(sex)) {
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
