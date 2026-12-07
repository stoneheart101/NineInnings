export const INVITE_NOTE = 'ANYONE WITH THIS LINK CAN JOIN.'

export function inviteShareText(seasonName) {
  const name = String(seasonName || '').trim() || 'A SEASON'
  return `JOIN ${name} ON NINE INNINGS.`
}

export function inviteUrl(token, origin, base) {
  const root = new URL(base || '/', origin || 'https://stoneheart101.github.io')
  root.hash = `/invite/${String(token || '').trim()}`
  return root.href
}

export function inviteCopyText(seasonName, url) {
  return `${inviteShareText(seasonName)} ${String(url || '').trim()}`.trim()
}

export function canShareInvite(nav) {
  const box = nav || (typeof navigator === 'undefined' ? null : navigator)
  if (!box || typeof box.share !== 'function') return false
  if (typeof box.canShare !== 'function') return true
  try {
    return box.canShare({ title: 'NINE INNINGS', text: inviteShareText(''), url: 'https://stoneheart101.github.io/' }) !== false
  } catch {
    return true
  }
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

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

export function renderInviteCard({
  token = '',
  error = '',
  notice = '',
  busy = false,
  confirming = false,
  canShare = false,
  origin = '',
  base = '/',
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
  card.append(el('p', '', INVITE_NOTE))
  if (token) card.append(el('p', 'invite-url', inviteUrl(token, origin, base)))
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
