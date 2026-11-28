// Commissioner actions. A finished setup step stays off the list.
// Delete stays, because that is still this coach's to do.

export function commissionerActions({
  commissioner = false,
  status = '',
  teamCount = 0,
  draftReady = false,
  startError = '',
} = {}) {
  if (!commissioner) return []
  const forming = status === 'forming'
  const drafting = status === 'drafting'
  const started = status === 'active' || status === 'completed'
  const rows = []

  if (forming) {
    const ready = teamCount >= 2
    rows.push({
      id: 'start',
      title: 'START THE DRAFT',
      action: ready ? 'START THE DRAFT' : '',
      note: ready ? '' : 'NEED AT LEAST TWO TEAMS',
    })
  }

  if (!started) {
    const error = String(startError || '').trim()
    let action = ''
    let note = 'WAITING ON THE DRAFT'
    if (drafting && draftReady && error) {
      action = 'PLAY BALL'
      note = error
    } else if (drafting && draftReady) {
      note = 'STARTING THE SEASON'
    }
    rows.push({
      id: 'play',
      title: 'PLAY BALL',
      action,
      note,
    })
  }

  rows.push({
    id: 'delete',
    title: 'DELETE SEASON',
    action: 'DELETE SEASON',
    note: '',
  })
  return rows
}
