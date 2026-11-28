// Open chores for an active season. A finished chore is left off the list.
// Locking the next game stays on that game's card, so it is not a chore.

export function openChores({
  active = false,
  nineKnown = false,
  nineFull = false,
  orderKnown = false,
  orderFull = false,
} = {}) {
  if (!active) return []
  if (nineKnown && !nineFull) {
    return [{
      id: 'assign',
      title: 'ASSIGN POSITIONS',
      action: 'ROSTER',
      note: 'THE NINE IS SHORT',
    }]
  }
  if (nineKnown && nineFull && orderKnown && !orderFull) {
    return [{
      id: 'order',
      title: 'ASSIGN BATTING ORDER',
      action: 'ROSTER',
      note: 'THE ORDER IS SHORT',
    }]
  }
  return []
}
