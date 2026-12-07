const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/

export function splitEmails(value) {
  const seen = new Set()
  const emails = []
  for (const part of String(value || '').split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase()
    if (!email || seen.has(email)) continue
    seen.add(email)
    emails.push(email)
  }
  return emails
}

export function emailOk(value) {
  return EMAIL.test(String(value || '').trim().toLowerCase())
}

export function inviteShareText(seasonName) {
  const name = String(seasonName || '').trim() || 'A SEASON'
  return `JOIN ${name} ON NINE INNINGS. OPEN THIS WITH THE GOOGLE ACCOUNT YOU WERE INVITED ON.`
}

export function inviteUrl(token, origin, base) {
  const root = new URL(base || '/', origin || 'https://stoneheart101.github.io')
  root.hash = `/invite/${String(token || '').trim()}`
  return root.href
}

export function inviteCoachLine(coachName) {
  const name = String(coachName || '').trim()
  return name || 'NO COACH YET'
}

export const INVITE_KEY = 'nine-invite'

export function rememberInvite(token, storage) {
  const cleaned = String(token || '').trim().toLowerCase()
  if (!cleaned || !storage) return ''
  storage.setItem(INVITE_KEY, cleaned)
  return cleaned
}

export function peekInvite(storage) {
  if (!storage) return ''
  return String(storage.getItem(INVITE_KEY) || '').trim().toLowerCase()
}

export function takeInvite(storage) {
  const token = peekInvite(storage)
  if (token) storage.removeItem(INVITE_KEY)
  return token
}

export function invitePack(tokenRow, emailRows, nameRows, error) {
  if (error) return { token: '', emails: [], names: {}, error: String(error) }
  const emails = []
  for (const row of emailRows || []) {
    const email = String(row?.email || '').trim().toLowerCase()
    if (email) emails.push(email)
  }
  const names = {}
  for (const row of nameRows || []) {
    const email = String(row?.email || '').trim().toLowerCase()
    if (email) names[email] = String(row?.coach_name || '').trim()
  }
  return {
    token: String(tokenRow?.token || '').trim().toLowerCase(),
    emails,
    names,
    error: '',
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

export function renderInviteCard({
  seasonName = '',
  token = '',
  emails = [],
  names = {},
  draft = '',
  error = '',
  notice = '',
  busy = false,
  confirming = false,
  canShare = false,
  origin = '',
  base = '/',
  onDraft,
  onAdd,
  onRemove,
  onCopy,
  onShare,
  onAskRevoke,
  onRevoke,
  onCancelRevoke,
} = {}) {
  const card = el('div', 'card')
  const head = el('div', 'card-head')
  head.append(el('span', 'card-title', 'INVITE'))
  const actions = el('div', 'card-actions')
  if (token) {
    if (canShare) {
      const share = el('button', '', 'SHARE')
      share.type = 'button'
      share.disabled = busy
      share.addEventListener('click', () => onShare?.())
      actions.append(share)
    }
    const copy = el('button', '', 'COPY LINK')
    copy.type = 'button'
    copy.disabled = busy
    copy.addEventListener('click', () => onCopy?.())
    actions.append(copy)
  }
  if (actions.childNodes.length) head.append(actions)
  card.append(head)
  card.append(el('p', '', 'AN INVITE WORKS ONLY FOR THE GOOGLE ACCOUNTS YOU ADD. SEND THE LINK YOURSELF.'))
  if (token) {
    card.append(el('p', 'invite-url', inviteUrl(token, origin, base)))
  }

  const form = document.createElement('form')
  form.className = 'invite-add'
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (busy) return
    onAdd?.(input.value)
  })
  const input = document.createElement('input')
  input.name = 'google-accounts'
  input.autocomplete = 'off'
  input.spellcheck = false
  input.value = draft
  input.disabled = busy
  input.addEventListener('input', () => onDraft?.(input.value))
  const label = el('label')
  label.append(el('span', '', 'GOOGLE ACCOUNTS'), input)
  const add = el('button', '', 'ADD')
  add.type = 'submit'
  add.disabled = busy
  form.append(label, add)
  card.append(form)

  const list = el('div', 'invite-list')
  for (const email of emails) {
    const row = el('div', 'invite-row')
    row.append(el('span', 'invite-email', email), el('span', 'invite-coach', inviteCoachLine(names[email])))
    const remove = el('button', 'edge', 'REMOVE')
    remove.type = 'button'
    remove.disabled = busy
    remove.addEventListener('click', () => onRemove?.(email))
    row.append(remove)
    list.append(row)
  }
  if (list.childNodes.length) card.append(list)
  if (notice) card.append(el('p', '', notice))
  if (error) card.append(el('p', 'alert', error))
  if (busy) card.append(el('p', 'why', 'THE INVITE IS IN PROGRESS'))

  if (token) {
    const revoke = el('div', 'play-link')
    if (confirming) {
      revoke.append(el('p', '', 'THE OLD LINK STOPS WORKING.'))
      const yes = el('button', 'edge', 'REVOKE')
      yes.type = 'button'
      yes.disabled = busy
      yes.addEventListener('click', () => onRevoke?.())
      const back = el('button', 'edge', 'BACK')
      back.type = 'button'
      back.disabled = busy
      back.addEventListener('click', () => onCancelRevoke?.())
      revoke.append(yes, back)
    } else {
      const link = el('button', 'edge', 'REVOKE LINK')
      link.type = 'button'
      link.disabled = busy
      link.addEventListener('click', () => onAskRevoke?.())
      revoke.append(link)
    }
    card.append(revoke)
  }
  return card
}
