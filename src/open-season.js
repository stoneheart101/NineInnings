import { supabase } from './supabase.js'
import { closePopup, mountPopup } from './popup.js'
import { WHY } from './why.js'
import { CLUB_NAME_ERROR, CLUB_NAME_LIMIT, cleanClubName, clubNameOk } from './club-name.js'
import { clockToMinute, localZone, windowMinutes } from './turn-clock.js'
import { ANY_TIME_NOTE, GAME_DAY_NOTE, WINDOW_NOTE, controlHeading, seasonSlider, sliderHeading } from './season-form.js'

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const FORM_ID = 'open-season-form'

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function whole(value, min, max) {
  if (!/^\d+$/.test(value)) return null
  const number = Number(value)
  if (number < min || number > max) return null
  return number
}

export function openSeasonPopup({ onOpened, onBack } = {}) {
  const state = {
    busy: false,
    error: '',
    name: '',
    days: [],
    practice: seasonSlider('practice').value,
    weeks: seasonSlider('weeks').value,
    rounds: seasonSlider('rounds').value,
    anyTime: false,
    startHour: '6',
    startMinute: '00',
    startSuffix: 'PM',
    endHour: '8',
    endMinute: '00',
    endSuffix: 'PM',
    turnHours: seasonSlider('turn-hours').value,
    advanced: false,
  }

  function show() {
    mountPopup(document.body, {
      title: 'OPEN A SEASON',
      kind: 'season',
      actions: [
        { label: 'OPEN', submit: true, form: FORM_ID, disabled: state.busy, reason: state.busy ? WHY.seasonOpening : '' },
        { label: 'BACK', disabled: state.busy, reason: state.busy ? WHY.seasonOpening : '', onClick() { closePopup(); onBack?.() } },
      ],
      content: formNode(),
      focus(box) {
        box.querySelector('[name="season-name"]')?.focus({ preventScroll: true })
      },
    })
  }

  function formNode() {
    const node = document.createElement('form')
    node.id = FORM_ID
    node.className = 'open-season'
    const name = document.createElement('input')
    name.name = 'season-name'
    name.required = true
    name.maxLength = CLUB_NAME_LIMIT
    name.autocomplete = 'off'
    name.spellcheck = false
    name.value = state.name
    const nameLabel = el('label')
    nameLabel.append(el('span', '', 'NAME'), name)

    const days = el('div', 'days')
    DAYS.forEach((label, index) => {
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.name = 'day'
      input.value = String(index)
      input.checked = state.days.includes(index)
      const dayLabel = el('label')
      dayLabel.append(input, el('span', '', label))
      days.append(dayLabel)
    })

    node.append(
      nameLabel,
      el('p', '', controlHeading('OFFICIAL GAME DAYS', GAME_DAY_NOTE)),
      days,
      advancedToggle(),
    )
    if (state.advanced) {
      node.append(
        sliderField('practice', state.practice),
        sliderField('weeks', state.weeks),
        sliderField('rounds', state.rounds),
        sliderField('turn-hours', state.turnHours),
        anyTimeField(),
      )
      if (!state.anyTime) {
        node.append(
          el('p', '', controlHeading('DAILY WINDOW', WINDOW_NOTE)),
          clockField('start', state.startHour, state.startMinute, state.startSuffix),
          clockField('end', state.endHour, state.endMinute, state.endSuffix),
        )
      }
    }
    if (state.error) node.append(el('p', 'alert', state.error))
    node.addEventListener('submit', onSubmit)
    return node
  }

  function advancedToggle() {
    const button = el('button', 'advanced', 'ADVANCED...')
    button.type = 'button'
    button.addEventListener('click', () => {
      keepForm()
      state.advanced = !state.advanced
      show()
    })
    return button
  }

  function anyTimeField() {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.name = 'any-time'
    input.checked = state.anyTime
    input.addEventListener('change', () => {
      state.anyTime = input.checked
      keepForm()
      show()
    })
    const wrap = el('label', 'tick')
    wrap.append(el('span', '', controlHeading('ANY TIME', ANY_TIME_NOTE)), input)
    return wrap
  }

  function clockField(name, hour, minute, suffix) {
    const wrap = el('label', 'window-clock')
    wrap.append(el('span', '', name === 'start' ? 'FROM' : 'UNTIL'), hourSelect(name, hour), minuteSelect(name, minute), suffixSelect(name, suffix))
    return wrap
  }

  function hourSelect(name, value) {
    const select = document.createElement('select')
    select.name = `${name}-hour`
    for (let hour = 1; hour <= 12; hour += 1) {
      const option = document.createElement('option')
      option.value = String(hour)
      option.textContent = String(hour)
      option.selected = String(hour) === String(value)
      select.append(option)
    }
    return select
  }

  function minuteSelect(name, value) {
    const select = document.createElement('select')
    select.name = `${name}-minute`
    for (const minute of ['00', '15', '30', '45']) {
      const option = document.createElement('option')
      option.value = minute
      option.textContent = minute
      option.selected = minute === String(value).padStart(2, '0')
      select.append(option)
    }
    return select
  }

  function suffixSelect(name, value) {
    const select = document.createElement('select')
    select.name = `${name}-suffix`
    for (const suffix of ['AM', 'PM']) {
      const option = document.createElement('option')
      option.value = suffix
      option.textContent = suffix
      option.selected = suffix === value
      select.append(option)
    }
    return select
  }

  function keepForm() {
    const form = document.getElementById(FORM_ID)
    if (!form) return
    const data = new FormData(form)
    state.name = String(data.get('season-name') || '')
    state.days = data.getAll('day').map(Number)
    if (!data.has('practice')) return
    state.practice = String(data.get('practice') || '')
    state.weeks = String(data.get('weeks') || '')
    state.rounds = String(data.get('rounds') || '')
    state.turnHours = String(data.get('turn-hours') || '')
    state.anyTime = data.get('any-time') === 'on'
    if (state.anyTime) return
    state.startHour = String(data.get('start-hour') || state.startHour)
    state.startMinute = String(data.get('start-minute') || state.startMinute)
    state.startSuffix = String(data.get('start-suffix') || state.startSuffix)
    state.endHour = String(data.get('end-hour') || state.endHour)
    state.endMinute = String(data.get('end-minute') || state.endMinute)
    state.endSuffix = String(data.get('end-suffix') || state.endSuffix)
  }

  function sliderField(name, value) {
    const spec = seasonSlider(name)
    const current = whole(String(value), spec.min, spec.max) ?? spec.min
    const wrap = el('div', 'slider')
    const head = el('div', 'slider-head')
    const title = el('label', 'slider-name', sliderHeading(name))
    title.htmlFor = `season-${name}`
    const shown = el('span', 'slider-value', String(current))
    shown.setAttribute('aria-hidden', 'true')
    const input = document.createElement('input')
    input.type = 'range'
    input.className = 'slider-range'
    input.id = `season-${name}`
    input.name = name
    input.min = String(spec.min)
    input.max = String(spec.max)
    input.step = '1'
    input.value = String(current)
    input.addEventListener('input', () => {
      shown.textContent = input.value
    })
    head.append(title, shown)
    wrap.append(head, input)
    return wrap
  }

  async function onSubmit(event) {
    event.preventDefault()
    if (state.busy) return
    const data = new FormData(event.currentTarget)
    const seasonName = cleanClubName(String(data.get('season-name') || ''))
    const officialWeekdays = data.getAll('day').map(Number)
    const practiceSpec = seasonSlider('practice')
    const weeksSpec = seasonSlider('weeks')
    const roundsSpec = seasonSlider('rounds')
    const turnSpec = seasonSlider('turn-hours')
    const advanced = data.has('practice')
    const practiceRaw = advanced ? String(data.get('practice') || '') : state.practice
    const weeksRaw = advanced ? String(data.get('weeks') || '') : state.weeks
    const roundsRaw = advanced ? String(data.get('rounds') || '') : state.rounds
    const turnRaw = advanced ? String(data.get('turn-hours') || '') : state.turnHours
    const practice = whole(practiceRaw, practiceSpec.min, practiceSpec.max)
    const weeks = whole(weeksRaw, weeksSpec.min, weeksSpec.max)
    const rounds = whole(roundsRaw, roundsSpec.min, roundsSpec.max)
    const anyTime = advanced ? data.get('any-time') === 'on' : state.anyTime
    const turnHours = whole(turnRaw, turnSpec.min, turnSpec.max)
    const startMinute = clockToMinute(
      advanced && !anyTime ? data.get('start-hour') : state.startHour,
      advanced && !anyTime ? data.get('start-minute') : state.startMinute,
      advanced && !anyTime ? data.get('start-suffix') : state.startSuffix,
    )
    const endMinute = clockToMinute(
      advanced && !anyTime ? data.get('end-hour') : state.endHour,
      advanced && !anyTime ? data.get('end-minute') : state.endMinute,
      advanced && !anyTime ? data.get('end-suffix') : state.endSuffix,
    )
    state.name = seasonName
    state.days = officialWeekdays
    state.practice = practiceRaw
    state.weeks = weeksRaw
    state.rounds = roundsRaw
    state.anyTime = anyTime
    state.turnHours = turnRaw
    if (advanced && !anyTime) {
      state.startHour = String(data.get('start-hour') || state.startHour)
      state.startMinute = String(data.get('start-minute') || state.startMinute)
      state.startSuffix = String(data.get('start-suffix') || state.startSuffix)
      state.endHour = String(data.get('end-hour') || state.endHour)
      state.endMinute = String(data.get('end-minute') || state.endMinute)
      state.endSuffix = String(data.get('end-suffix') || state.endSuffix)
    }
    if (!clubNameOk(seasonName)) {
      state.error = CLUB_NAME_ERROR
      show()
      return
    }
    if (!officialWeekdays.length) {
      state.error = 'PICK AT LEAST ONE DAY'
      show()
      return
    }
    if (practice == null || weeks == null) {
      state.error = 'CHECK THE PRACTICE DAYS AND WEEKS'
      show()
      return
    }
    if (rounds == null) {
      state.error = 'DRAFT ROUNDS START AT 9'
      show()
      return
    }
    if (turnHours == null) {
      state.error = 'TURN IS FROM 1 TO 24 HOURS'
      show()
      return
    }
    if (!anyTime && (startMinute == null || endMinute == null || windowMinutes(startMinute, endMinute) < 120)) {
      state.error = 'WINDOW IS AT LEAST 2 HOURS'
      show()
      return
    }

    state.busy = true
    state.error = ''
    show()
    const { data: seasonId, error } = await supabase.rpc('create_season', {
      season_name: seasonName,
      official_weekdays: officialWeekdays,
      practice_every_days: practice,
      weeks,
      draft_rounds: rounds,
      dev_mode: false,
      interaction_any_time: anyTime,
      window_start_minute: anyTime ? null : startMinute,
      window_end_minute: anyTime ? null : endMinute,
      interaction_timezone: localZone(),
      turn_hours: turnHours,
    })
    state.busy = false
    if (error) {
      state.error = (error.message || 'THAT SEASON WAS NOT OPENED.').toUpperCase()
      show()
      return
    }
    closePopup()
    onOpened?.(seasonId)
  }

  show()
}
