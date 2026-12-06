import { clockLabel12 } from './forecast.js'

export function practiceWaitLabel(when) {
  return `PRACTICE AGAIN ${clockLabel12(when)}`
}

export function practiceRate(days) {
  const count = Number(days)
  if (!Number.isInteger(count) || count < 1) return ''
  return count === 1 ? '1 PER DAY' : `1 PER ${count} DAYS`
}

export function neighborhoodPlayLabel(days, unlimited = false) {
  const name = 'PLAY A GAME VS THE NEIGHBORHOOD RABBLE'
  if (unlimited) return `${name} (UNLIMITED)`
  const rate = practiceRate(days)
  return rate ? `${name} (${rate})` : name
}

function zonedParts(when, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  const parts = {}
  for (const part of fmt.formatToParts(when)) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }
  let hour = Number(parts.hour)
  let day = Number(parts.day)
  let month = Number(parts.month)
  let year = Number(parts.year)
  if (hour === 24) {
    hour = 0
    const next = new Date(Date.UTC(year, month - 1, day + 1))
    year = next.getUTCFullYear()
    month = next.getUTCMonth() + 1
    day = next.getUTCDate()
  }
  return {
    year,
    month,
    day,
    hour,
    minute: Number(parts.minute),
    second: Number(parts.second),
  }
}

function addCalendarDays(year, month, day, days) {
  const next = new Date(Date.UTC(year, month - 1, day + days))
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  }
}

function zoneName(timeZone) {
  const zone = typeof timeZone === 'string' ? timeZone.trim() : ''
  if (!zone) return 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(0)
    return zone
  } catch {
    return 'UTC'
  }
}

export function zonedMidnight(year, month, day, timeZone) {
  const zone = zoneName(timeZone)
  let utc = Date.UTC(year, month - 1, day)
  for (let pass = 0; pass < 4; pass += 1) {
    const parts = zonedParts(new Date(utc), zone)
    const shown = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
    utc += Date.UTC(year, month - 1, day) - shown
  }
  return utc
}

export function practiceReadyAt(lastPractice, everyDays, timeZone) {
  const last = lastPractice instanceof Date ? lastPractice : new Date(lastPractice)
  const days = Number(everyDays)
  if (Number.isNaN(last.getTime()) || !Number.isInteger(days) || days < 1) return null
  const zone = zoneName(timeZone)
  const parts = zonedParts(last, zone)
  const next = addCalendarDays(parts.year, parts.month, parts.day, days)
  return new Date(zonedMidnight(next.year, next.month, next.day, zone))
}

export function practiceGate({ status, everyDays, lastPractice, now, unlimited = false, timeZone = 'UTC' }) {
  if (status !== 'active') {
    return { note: 'PRACTICE STARTS WHEN THE SEASON DOES', open: false }
  }
  if (unlimited) return { note: '', open: true }
  const days = Number(everyDays)
  if (!Number.isInteger(days) || days < 1) {
    return { note: 'PRACTICE STARTS WHEN THE SEASON DOES', open: false }
  }
  if (!lastPractice) return { note: '', open: true }
  const ready = practiceReadyAt(lastPractice, days, timeZone)
  if (!ready) return { note: '', open: true }
  if (ready.getTime() > now) return { note: practiceWaitLabel(ready), open: false }
  return { note: '', open: true }
}
