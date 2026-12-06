import { supabase } from './supabase.js'
import { USING_BAT, kidHasBat } from './gear.js'

export async function paintBat(playerId) {
  const id = String(playerId || '').trim()
  if (!id) return
  const lined = await supabase
    .from('lineups')
    .select('slot, team_id, player_id')
    .eq('player_id', id)
    .maybeSingle()
  if (lined.error || !lined.data?.team_id) return
  const packed = await supabase
    .from('team_items')
    .select('item_id, effect')
    .eq('team_id', lined.data.team_id)
  if (packed.error) return
  const slot = Number(lined.data.slot)
  if (!kidHasBat(packed.data, id, { [slot]: id })) return
  const popup = document.querySelector('.popup')
  if (!popup || popup.dataset.kidId !== id) return
  const body = popup.querySelector('.kid-detail')
  if (!body || body.querySelector('.using-bat')) return
  const line = document.createElement('p')
  line.className = 'using-bat'
  line.textContent = USING_BAT
  const bars = body.querySelector('.stat-bars')
  if (bars) body.insertBefore(line, bars)
  else body.append(line)
}
