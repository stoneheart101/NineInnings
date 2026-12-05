export function heldPurse(bids, teamId) {
  const held = { bottlecaps: 0, reputation: 0, trades: 0 }
  if (!teamId) return held
  for (const bid of bids || []) {
    if (bid?.status !== 'open' || bid.high_team_id !== teamId) continue
    const caps = Number(bid.bottlecap_bid)
    const rep = Number(bid.reputation_bid)
    if (Number.isFinite(caps)) held.bottlecaps += caps
    if (Number.isFinite(rep)) held.reputation += rep
  }
  return held
}

export function tradeHold(trades, teamId) {
  if (!teamId) return 0
  let caps = 0
  for (const trade of trades || []) {
    const status = trade?.status
    if (status !== 'open' && status !== 'accepted') continue
    const amount = Number(trade.bottlecaps)
    if (!Number.isFinite(amount) || amount <= 0) continue
    if (trade.pay_side === 'from' && trade.from_team_id === teamId) caps += amount
    if (trade.pay_side === 'to' && status === 'accepted' && trade.to_team_id === teamId) caps += amount
  }
  return caps
}

export async function fetchHeld(client, teamId) {
  const empty = { bottlecaps: 0, reputation: 0, trades: 0 }
  if (!teamId || !client) return empty
  const [bids, trades] = await Promise.all([
    client
      .from('recruit_bids')
      .select('reputation_bid, bottlecap_bid, high_team_id, status')
      .eq('high_team_id', teamId)
      .eq('status', 'open'),
    client
      .from('trades')
      .select('bottlecaps, pay_side, status, from_team_id, to_team_id')
      .or(`from_team_id.eq.${teamId},to_team_id.eq.${teamId}`)
      .in('status', ['open', 'accepted']),
  ])
  const held = bids.error
    ? { bottlecaps: 0, reputation: 0, trades: 0 }
    : heldPurse(bids.data, teamId)
  held.trades = trades.error ? 0 : tradeHold(trades.data, teamId)
  return held
}
