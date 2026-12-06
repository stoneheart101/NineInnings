const FILES = {
  extra_baseballs: 'extra-baseballs.png',
  ice_pops: 'ice-pops.png',
  borrowed_gloves: 'borrowed-gloves.png',
  tarp_and_chalk: 'tarp-and-chalk.png',
  metal_bat: 'metal-bat.png',
  short_fence: 'short-fence.png',
  fast_grass: 'fast-grass.png',
  loud_block: 'loud-block.png',
  high_sun: 'high-sun.png',
  familiar_mound: 'familiar-mound.png',
  moms_muffins: 'moms-muffins.png',
  brothers_van: 'brothers-van.png',
  sisters_sewing: 'sisters-sewing.png',
  careful_raking: 'careful-raking.png',
  mowed_grass: 'mowed-grass.png',
}

export function itemArtUrl(id, base) {
  const file = FILES[id]
  if (!file) return ''
  const root = base == null ? (import.meta.env?.BASE_URL || '/') : String(base)
  const prefix = root.endsWith('/') ? root : `${root}/`
  return `${prefix}items/${file}`
}

function artImage(id) {
  const src = itemArtUrl(id)
  if (!src) return null
  const img = document.createElement('img')
  img.className = 'item-art'
  img.src = src
  img.width = 64
  img.height = 64
  img.alt = ''
  img.draggable = false
  return img
}

export function itemLead(id, text) {
  const picture = artImage(id)
  const words = typeof text === 'string' ? text : ''
  if (!picture && !words) return null
  const row = document.createElement('div')
  row.className = 'item-lead'
  if (picture) row.append(picture)
  if (words) {
    const line = document.createElement('span')
    line.textContent = words
    row.append(line)
  }
  return row
}
