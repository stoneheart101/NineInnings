export const GAME_DAY_NOTE = 'OFFICIAL GAMES ARE PLAYED ON THE DAYS YOU CHECK. EACH WEEK OF THE SEASON HAS ONE GAME ON EACH OF THOSE DAYS.'

export const PRACTICE_NOTE = 'A NEIGHBORHOOD GAME OPENS AT LOCAL MIDNIGHT AFTER THIS MANY CALENDAR DAYS, IN THE SEASON TIMEZONE. 1 OPENS A GAME EVERY DAY. IT DOES NOT WAIT A FULL 24 HOURS.'

export const WEEKS_NOTE = 'HOW MANY WEEKS THE SEASON RUNS. THE SCHEDULE IS THIS MANY WEEKS OF THE DAYS YOU CHECKED.'

export const ROUNDS_NOTE = 'EACH CLUB DRAFTS THIS MANY KIDS. ROUNDS START AT 9 SO A CLUB CAN LEAVE WITH A FULL NINE.'

export const TURN_NOTES = [
  'TURN HOURS IS HOW LONG A COACH HAS ON THE CLOCK FOR A DRAFT PICK, A BID, A TRYOUT, OR A LINEUP LOCK.',
  'WHEN THE HOURS RUN OUT, A DRAFT PICK IS A RANDOM KID STILL IN THE POOL, A BID OR A TRYOUT IS PASSED, AND THE LINEUP LOCKS. AN OPEN POSITION OR BATTING SPOT IS FILLED AT RANDOM FIRST.',
]

export const WINDOW_NOTE = 'THE TURN CLOCK COUNTS THOSE HOURS ONLY WHILE THIS WINDOW IS OPEN. OUTSIDE IT THE CLOCK PAUSES, AND A COACH CAN STILL ACT. THE WINDOW IS AT LEAST 2 HOURS. A WINDOW SHORTER THAN THE TURN CARRIES THE REST TO THE NEXT DAY.'

export const ANY_TIME_NOTE = 'ANY TIME RUNS THE CLOCK ALL DAY, WITH NO PAUSE.'

export const SEASON_SLIDERS = [
  { name: 'practice', label: 'PRACTICE EVERY', min: 1, max: 14, value: '1', note: PRACTICE_NOTE },
  { name: 'weeks', label: 'WEEKS', min: 1, max: 20, value: '8', note: WEEKS_NOTE },
  { name: 'rounds', label: 'DRAFT ROUNDS', min: 9, max: 15, value: '10', note: ROUNDS_NOTE },
  { name: 'turn-hours', label: 'TURN HOURS', min: 1, max: 24, value: '4', note: TURN_NOTES.join(' ') },
]

export function seasonSlider(name) {
  return SEASON_SLIDERS.find((row) => row.name === name)
}

export function controlHeading(label, note) {
  const name = String(label || '')
  const extra = String(note || '').trim()
  if (!name) return ''
  if (!extra) return name
  return `${name} - ${extra}`
}

export function sliderHeading(name) {
  const spec = seasonSlider(name)
  if (!spec) return ''
  return controlHeading(spec.label, spec.note)
}
