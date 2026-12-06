export const TURN_NOTES = [
  'TURN HOURS IS HOW LONG A COACH HAS ON THE CLOCK FOR A DRAFT PICK, A BID, A TRYOUT, OR A LINEUP LOCK.',
  'THE TURN CLOCK COUNTS THOSE HOURS ONLY WHILE THE DAILY WINDOW IS OPEN. OUTSIDE THAT WINDOW THE CLOCK PAUSES, AND A COACH CAN STILL ACT. A WINDOW SHORTER THAN THE TURN CARRIES THE REST TO THE NEXT DAY.',
  'THE DAILY WINDOW IS AT LEAST 2 HOURS. ANY TIME RUNS THE CLOCK ALL DAY, WITH NO PAUSE.',
  'WHEN THE HOURS RUN OUT, A DRAFT PICK IS A RANDOM KID STILL IN THE POOL, A BID OR A TRYOUT IS PASSED, AND A READY LINEUP LOCKS.',
]

export const SEASON_SLIDERS = [
  { name: 'practice', label: 'PRACTICE EVERY', min: 1, max: 14, value: '1' },
  { name: 'weeks', label: 'WEEKS', min: 1, max: 20, value: '8' },
  { name: 'rounds', label: 'DRAFT ROUNDS', min: 9, max: 15, value: '10' },
  { name: 'turn-hours', label: 'TURN HOURS', min: 1, max: 24, value: '4', note: TURN_NOTES.join(' ') },
]

export function seasonSlider(name) {
  return SEASON_SLIDERS.find((row) => row.name === name)
}

export function sliderHeading(name) {
  const spec = seasonSlider(name)
  if (!spec) return ''
  if (!spec.note) return spec.label
  return `${spec.label} - ${spec.note}`
}
