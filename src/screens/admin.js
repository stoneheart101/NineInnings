import { supabase } from '../supabase.js'
import { contentSkeleton } from '../skeleton.js'
import { barActions, closePopup, mountPopup } from '../popup.js'
import { sameSeasonName } from '../season-name.js'
import { cleanClubName } from '../club-name.js'
import { WHY, deleteReason } from '../why.js'

const NAME_LIMIT = 40

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function fact(label, value) {
  const row = el('div', 'fact')
  row.append(el('span', 'fact-label', label), el('span', '', value))
  return row
}

export function closeAdmin() {
  closePopup()
}

export function renderAdmin(prompt, { openSeasonId = '', onRefuse, onDeleted } = {}) {
  closeAdmin()
  const token = String(Math.random())
  prompt.dataset.paint = token
  const state = {
    loaded: false,
    error: '',
    seasons: [],
    busy: false,
    confirmId: '',
    typed: '',
    deleteError: '',
  }

  function dropped() {
    return prompt.dataset.paint !== token || !prompt.isConnected
  }

  function seasonNow() {
    return state.seasons.find((season) => season.id === state.confirmId) || null
  }

  function paint() {
    if (dropped()) return
    prompt.replaceChildren()
    if (!state.loaded) {
      prompt.append(contentSkeleton())
      return
    }
    const box = el('div', 'choices')
    box.append(el('p', 'section', 'ADMIN'))
    if (state.error) {
      box.append(el('p', 'alert', state.error))
      prompt.append(box)
      return
    }
    const list = el('div', 'season-list')
    if (!state.seasons.length) list.append(el('p', '', 'NO SEASONS YET'))
    for (const season of state.seasons) list.append(seasonCard(season))
    box.append(list)
    prompt.append(box)
    if (seasonNow()) deletePopup(seasonNow())
  }

  function seasonCard(season) {
    const card = el('div', 'card')
    const head = el('div', 'card-head')
    head.append(el('span', 'card-title', season.name))
    const button = el('button', '', 'DELETE')
    button.type = 'button'
    button.disabled = state.busy
    button.addEventListener('click', () => {
      if (button.disabled) return
      state.confirmId = season.id
      state.typed = ''
      state.deleteError = ''
      paint()
    })
    const actions = el('div', 'card-actions')
    actions.append(button)
    head.append(barActions(actions))
    card.append(head)
    const facts = el('div', 'facts')
    facts.append(
      fact('STATUS', String(season.status || '').toUpperCase()),
      fact('COMMISSIONER', season.commissioner || 'COACH'),
    )
    card.append(facts)
    return card
  }

  function deletePopup(season) {
    const form = document.createElement('form')
    form.id = 'admin-delete-season'
    form.className = 'open-season'
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      onDelete(season)
    })
    const name = document.createElement('input')
    name.name = 'season-name'
    name.required = true
    name.maxLength = NAME_LIMIT
    name.autocomplete = 'off'
    name.spellcheck = false
    name.value = state.typed
    const nameLabel = el('label')
    nameLabel.append(el('span', '', 'SEASON NAME'), name)
    form.append(nameLabel)
    if (state.deleteError) form.append(el('p', 'alert', state.deleteError))
    mountPopup(prompt, {
      title: 'DELETE THIS SEASON',
      note: `TYPE ${season.name}. THE TEAMS, GAMES, AND KIDS GO WITH IT.`,
      actions: [
        {
          label: 'DELETE',
          submit: true,
          form: 'admin-delete-season',
          disabled: state.busy || !sameSeasonName(state.typed, season.name),
          reason: deleteReason({
            busy: state.busy,
            named: sameSeasonName(state.typed, season.name),
          }),
        },
        {
          label: 'BACK',
          onClick() {
            state.confirmId = ''
            state.deleteError = ''
            closePopup()
          },
        },
      ],
      content: form,
      onClose() {
        state.confirmId = ''
      },
      focus(box) {
        const input = box.querySelector('input')
        const del = box.querySelector('.card-actions button')
        const sync = () => {
          state.typed = input.value
          const named = sameSeasonName(input.value, season.name)
          if (del) del.disabled = state.busy || !named
          const reason = deleteReason({ busy: state.busy, named })
          const note = box.querySelector('.why')
          if (note) {
            note.hidden = !reason
            note.textContent = reason
          }
        }
        input.addEventListener('input', sync)
        sync()
        input.focus()
      },
    })
    state.confirmId = season.id
  }

  async function onDelete(season) {
    if (state.busy || !sameSeasonName(state.typed, season?.name)) return
    state.busy = true
    state.deleteError = ''
    paint()
    const { error } = await supabase.rpc('delete_season', {
      season_id: season.id,
      season_name: cleanClubName(state.typed),
    })
    if (dropped()) return
    state.busy = false
    if (error) {
      state.deleteError = (error.message || 'THE SEASON WAS NOT DELETED.').toUpperCase()
      state.confirmId = season.id
      paint()
      return
    }
    const open = season.id === openSeasonId
    state.confirmId = ''
    closePopup()
    onDeleted?.(season.id)
    if (open || dropped()) return
    await load()
  }

  async function load() {
    const admin = await supabase.rpc('caller_is_admin')
    if (dropped()) return
    if (admin.error || admin.data !== true) {
      onRefuse?.()
      return
    }
    const seasons = await supabase
      .from('seasons')
      .select('id, name, status, commissioner_id')
      .order('created_at', { ascending: false })
    if (dropped()) return
    if (seasons.error) {
      state.loaded = true
      state.error = 'THE SEASONS DID NOT LOAD'
      paint()
      return
    }
    const rows = seasons.data || []
    const ids = [...new Set(rows.map((row) => row.commissioner_id).filter(Boolean))]
    let names = new Map()
    if (ids.length) {
      const coaches = await supabase.from('profiles').select('id, coach_name').in('id', ids)
      if (dropped()) return
      if (!coaches.error) names = new Map((coaches.data || []).map((coach) => [coach.id, coach.coach_name]))
    }
    state.seasons = rows.map((row) => ({
      id: row.id,
      name: row.name,
      status: row.status,
      commissioner: names.get(row.commissioner_id) || 'COACH',
    }))
    state.loaded = true
    state.error = ''
    if (state.confirmId && !state.seasons.some((season) => season.id === state.confirmId)) state.confirmId = ''
    paint()
  }

  paint()
  load()
}
