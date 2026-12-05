export function mailWaiting(messages, trades, coachId) {
  if (!coachId) return false
  const unheard = (messages || []).some((row) => row?.to_coach === coachId && !row.heard_at)
  const offer = (trades || []).some((row) => row?.to_coach === coachId && row.status === 'open')
  return unheard || offer
}

export function expiryLine(label) {
  const text = String(label || '').trim()
  if (!text || text === 'TIME IS UP') return 'THIS MESSAGE HAS EXPIRED'
  if (text.startsWith('PAUSED')) return `EXPIRES · ${text}`
  return `EXPIRES IN ${text}`
}

export function tradeMoneyLine(trade, viewerId) {
  const amount = Number(trade?.bottlecaps)
  if (!Number.isFinite(amount) || amount <= 0 || trade?.pay_side === 'none') return 'NO BOTTLECAPS ON THE LINE'
  const mine = trade?.from_coach === viewerId
  if (trade?.pay_side === 'from') return mine ? `YOU ARE SENDING ${amount} BC` : `THEY ARE SENDING ${amount} BC`
  if (trade?.pay_side === 'to') return mine ? `YOU WANT ${amount} BC` : `THEY WANT ${amount} BC`
  return 'NO BOTTLECAPS ON THE LINE'
}

export function tradeKidLine(trade, viewerId, nameOf) {
  const sending = trade?.from_coach === viewerId
  const mineId = sending ? trade?.from_player_id : trade?.to_player_id
  const theirId = sending ? trade?.to_player_id : trade?.from_player_id
  const mine = String(nameOf?.(mineId) || 'KID').toUpperCase()
  const theirs = String(nameOf?.(theirId) || 'KID').toUpperCase()
  return `YOUR ${mine} FOR THEIR ${theirs}`
}

export function kidInTrade(trades, playerId) {
  if (!playerId) return false
  return (trades || []).some((trade) => (
    (trade?.status === 'open' || trade?.status === 'accepted')
    && (trade.from_player_id === playerId || trade.to_player_id === playerId)
  ))
}

export function tapeOrder(coaches, messages, trades, coachId) {
  const rank = (coach) => {
    const waiting = (messages || []).some((row) => row?.to_coach === coachId && row.from_coach === coach.id && !row.heard_at)
      || (trades || []).some((row) => row?.to_coach === coachId && row.from_coach === coach.id && row.status === 'open')
    return waiting ? 0 : 1
  }
  return (coaches || []).slice().sort((left, right) => (
    rank(left) - rank(right) || String(left.name || '').localeCompare(String(right.name || ''))
  ))
}
