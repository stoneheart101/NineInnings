import { clockLabel12 } from './forecast.js'

export function localZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export function readWindow(season = {}) {
  const start = Number(season.windowStart ?? season.window_start_minute)
  const end = Number(season.windowEnd ?? season.window_end_minute)
  const turnHours = Number(season.turnHours ?? season.turn_hours)
  return {
    anyTime: Boolean(season.anyTime ?? season.interaction_any_time),
    start,
    end,
    zone: season.zone || season.interaction_timezone || 'UTC',
    turnHours,
  }
}

export function windowMinutes(start, end) {
  const open = Number(start)
  const close = Number(end)
  if (!Number.isInteger(open) || !Number.isInteger(close)) return null
  if (open < 0 || close < 0 || open > 1439 || close > 1439) return null
  if (close > open) return close - open
  if (close < open) return close + 1440 - open
  return 0
}

export function clockToMinute(hour, minute, suffix) {
  const h = Number(hour)
  const m = Number(minute)
  const mark = String(suffix || '').toUpperCase()
  if (!Number.isInteger(h) || h < 1 || h > 12) return null
  if (!Number.isInteger(m) || m < 0 || m > 59) return null
  if (mark !== 'AM' && mark !== 'PM') return null
  let day = h % 12
  if (mark === 'PM') day += 12
  return day * 60 + m
}

export function minuteInWindow(minute, start, end) {
  if (end > start) return minute >= start && minute < end
  return minute >= start || minute < end
}

export function zoneParts(date, timeZone) {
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
  const bag = {}
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== 'literal') bag[part.type] = part.value
  }
  let hour = Number(bag.hour)
  if (hour === 24) hour = 0
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour,
    minute: Number(bag.minute),
    second: Number(bag.second),
  }
}

export function zoneMinute(date, timeZone) {
  const parts = zoneParts(date, timeZone)
  return parts.hour * 60 + parts.minute
}

export function zonedDate(year, month, day, hour, minute, timeZone) {
  let utc = Date.UTC(year, month - 1, day, hour, minute, 0)
  for (let pass = 0; pass < 4; pass += 1) {
    const parts = zoneParts(new Date(utc), timeZone)
    const asUTC = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
    const want = Date.UTC(year, month - 1, day, hour, minute, 0)
    const delta = want - asUTC
    utc += delta
    if (delta === 0) break
  }
  return new Date(utc)
}

export function atZoneMinute(moment, timeZone, minuteOfDay, dayOffset) {
  const parts = zoneParts(moment, timeZone)
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + dayOffset))
  return zonedDate(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
    Math.floor(minuteOfDay / 60),
    minuteOfDay % 60,
    timeZone,
  )
}

function nextBoundary(moment, minuteOfDay, dayOffset, timeZone) {
  let boundary = atZoneMinute(moment, timeZone, minuteOfDay, dayOffset)
  if (boundary.getTime() <= moment.getTime()) {
    boundary = atZoneMinute(moment, timeZone, minuteOfDay, dayOffset + 1)
  }
  return boundary
}

export function nextWindowEnd(moment, season) {
  const window = readWindow(season)
  const minute = zoneMinute(moment, window.zone)
  const offset = window.end < window.start && minute >= window.start ? 1 : 0
  return nextBoundary(moment, window.end, offset, window.zone)
}

export function nextWindowStart(moment, season) {
  const window = readWindow(season)
  if (window.anyTime) return moment
  const minute = zoneMinute(moment, window.zone)
  const offset = window.end > window.start && minute >= window.end ? 1 : 0
  return nextBoundary(moment, window.start, offset, window.zone)
}

export function inWindow(moment, season) {
  const window = readWindow(season)
  if (window.anyTime) return true
  if (!Number.isInteger(window.start) || !Number.isInteger(window.end)) return false
  return minuteInWindow(zoneMinute(moment, window.zone), window.start, window.end)
}

export function turnDue(started, season) {
  const window = readWindow(season)
  const need = window.turnHours * 60 * 60 * 1000
  if (!Number.isFinite(need) || need <= 0) return null
  if (window.anyTime) return new Date(started.getTime() + need)
  let left = need
  let cursor = new Date(started.getTime())
  for (let guard = 0; guard < 400; guard += 1) {
    if (minuteInWindow(zoneMinute(cursor, window.zone), window.start, window.end)) {
      const close = nextWindowEnd(cursor, season)
      const chunk = close.getTime() - cursor.getTime()
      if (chunk <= 0) return null
      if (chunk >= left) return new Date(cursor.getTime() + left)
      left -= chunk
      cursor = close
    } else {
      const open = nextWindowStart(cursor, season)
      if (!open || open.getTime() <= cursor.getTime()) return null
      cursor = open
    }
  }
  return null
}

export function windowMillis(from, to, season) {
  const window = readWindow(season)
  const end = to.getTime()
  if (end <= from.getTime()) return 0
  if (window.anyTime) return end - from.getTime()
  let total = 0
  let cursor = new Date(from.getTime())
  for (let guard = 0; guard < 400 && cursor.getTime() < end; guard += 1) {
    if (minuteInWindow(zoneMinute(cursor, window.zone), window.start, window.end)) {
      const close = nextWindowEnd(cursor, season)
      const stop = Math.min(close.getTime(), end)
      if (stop <= cursor.getTime()) return total
      total += stop - cursor.getTime()
      if (stop === end) return total
      const resume = nextWindowStart(close, season)
      if (!resume || resume.getTime() <= close.getTime()) return total
      cursor = resume
    } else {
      const open = nextWindowStart(cursor, season)
      if (!open || open.getTime() <= cursor.getTime()) return total
      cursor = open.getTime() > end ? new Date(end) : open
    }
  }
  return total
}

export function turnLeftLabel(ms) {
  const min = Math.ceil(Math.max(0, Number(ms) || 0) / 60000)
  if (min <= 0) return '0 MIN'
  const hours = Math.floor(min / 60)
  const rest = min % 60
  if (hours <= 0) return min === 1 ? '1 MIN' : `${min} MIN`
  const hourLabel = hours === 1 ? '1 HR' : `${hours} HR`
  if (rest === 0) return hourLabel
  return `${hourLabel} ${rest === 1 ? '1 MIN' : `${rest} MIN`}`
}

function faceClock(date) {
  const raw = date.getHours()
  const suffix = raw < 12 ? 'AM' : 'PM'
  const hour = raw % 12 || 12
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hour}:${minutes} ${suffix}`
}

export function windowFace(season, now = new Date()) {
  const window = readWindow(season)
  if (window.anyTime) return 'ANY TIME'
  if (!Number.isInteger(window.start) || !Number.isInteger(window.end)) return ''
  const open = atZoneMinute(now, window.zone, window.start, 0)
  const close = atZoneMinute(now, window.zone, window.end, window.end <= window.start ? 1 : 0)
  return `${faceClock(open)} – ${faceClock(close)}`
}

export function turnHoursLabel(hours) {
  const count = Number(hours)
  if (!Number.isInteger(count) || count < 1) return ''
  return count === 1 ? '1 HOUR' : `${count} HOURS`
}

export function stampTurn(node, season, dueAt) {
  const due = dueAt instanceof Date ? dueAt : new Date(dueAt)
  node.dataset.turnDue = Number.isNaN(due.getTime()) ? '' : due.toISOString()
  node.dataset.turnAny = season?.interaction_any_time ? '1' : '0'
  node.dataset.turnStart = season?.window_start_minute == null ? '' : String(season.window_start_minute)
  node.dataset.turnEnd = season?.window_end_minute == null ? '' : String(season.window_end_minute)
  node.dataset.turnZone = season?.interaction_timezone || 'UTC'
  node.dataset.turnHours = season?.turn_hours == null ? '' : String(season.turn_hours)
  node.textContent = node.dataset.turnDue ? countdownText(season, due) : ''
}

export function countdownFromStamp(node, now = new Date()) {
  if (!node?.dataset?.turnDue) return ''
  return countdownText({
    interaction_any_time: node.dataset.turnAny === '1',
    window_start_minute: node.dataset.turnStart === '' ? null : Number(node.dataset.turnStart),
    window_end_minute: node.dataset.turnEnd === '' ? null : Number(node.dataset.turnEnd),
    interaction_timezone: node.dataset.turnZone,
    turn_hours: node.dataset.turnHours === '' ? null : Number(node.dataset.turnHours),
  }, node.dataset.turnDue, now)
}

export function countdownText(season, dueAt, now = new Date()) {
  const due = dueAt instanceof Date ? dueAt : new Date(dueAt)
  if (Number.isNaN(due.getTime())) return ''
  const left = windowMillis(now, due, season)
  if (now.getTime() >= due.getTime() || left <= 0) return 'TIME IS UP'
  const leftLabel = turnLeftLabel(left)
  if (!inWindow(now, season)) {
    const resume = nextWindowStart(now, season)
    return resume ? `PAUSED UNTIL ${clockLabel12(resume)} · ${leftLabel}` : `PAUSED · ${leftLabel}`
  }
  return `${leftLabel} · DUE ${clockLabel12(due)}`
}
