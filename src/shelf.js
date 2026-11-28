export const AVAILABLE_NOTE = 'BOUGHT FOR AND USED IN THE NEXT GAME ONLY (OFFICIAL OR PRACTICE)'

const SHELF_COPY = {
  extra_baseballs: 'A SPARE BALL CUTS DOWN ON FIELDING ERRORS.',
  metal_bat: 'ONE KID GETS A LITTLE MORE POP.',
}

export function shelfBlurb(item) {
  if (SHELF_COPY[item?.id]) return SHELF_COPY[item.id]
  const blurb = typeof item?.blurb === 'string' ? item.blurb.trim() : ''
  if (blurb.includes('SERIES')) return SHELF_COPY.metal_bat
  return blurb
}

export function alreadyPacked(packed, itemId) {
  return (packed || []).some((row) => row.item_id === itemId)
}

export function itemCost(item) {
  const parts = []
  const caps = Number(item?.bottlecap_cost)
  const rep = Number(item?.reputation_cost)
  if (Number.isFinite(caps) && caps > 0) parts.push(`${caps} BC`)
  if (Number.isFinite(rep) && rep > 0) parts.push(`${rep} REP`)
  return parts.join(' AND ')
}
