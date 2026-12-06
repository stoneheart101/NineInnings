import { paintClipboard, paintHiddenDots } from './clipboard.js'
import { supabase } from './supabase.js'

export async function loadKidClipboard(playerId) {
  const id = String(playerId || '').trim()
  if (!id) return
  const popup = document.querySelector('.popup')
  const host = popup?.dataset.kidId === id ? popup.querySelector('.clipboard') : null
  if (!host) return
  const token = `${Date.now()}:${Math.random()}`
  host.dataset.load = token
  const { data, error } = await supabase
    .from('coach_clipboard')
    .select('stat_key, stat_value, kind')
    .eq('player_id', id)
  const still = document.querySelector('.popup')
  const box = still?.dataset.kidId === id ? still.querySelector('.clipboard') : null
  if (!box || box.dataset.load !== token) return
  const rows = error ? [] : data
  paintClipboard(box, { rows, failed: Boolean(error) })
  paintHiddenDots(still, rows)
}
