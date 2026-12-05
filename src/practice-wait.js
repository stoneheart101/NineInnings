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

export function practiceGate({ status, everyDays, lastPractice, now, unlimited = false }) {
  if (status !== 'active') {
    return { note: 'PRACTICE STARTS WHEN THE SEASON DOES', open: false }
  }
  if (unlimited) return { note: '', open: true }
  const days = Number(everyDays)
  if (!Number.isInteger(days) || days < 1) {
    return { note: 'PRACTICE STARTS WHEN THE SEASON DOES', open: false }
  }
  if (!lastPractice) return { note: '', open: true }
  const last = new Date(lastPractice)
  if (Number.isNaN(last.getTime())) return { note: '', open: true }
  const ready = new Date(last.getTime() + days * 24 * 60 * 60 * 1000)
  if (ready.getTime() > now) return { note: practiceWaitLabel(ready), open: false }
  return { note: '', open: true }
}
