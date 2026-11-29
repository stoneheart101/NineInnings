import { closePopup, mountPopup } from './popup.js'
import { seasonMenuLabel } from './header.js'

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

export function openJoinPopup({ seasons, onJoin, onCancel } = {}) {
  const list = el('div', 'coach-seasons')
  for (const season of seasons || []) {
    if (!season?.id) continue
    const row = el('button', 'coach-season', seasonMenuLabel(season))
    row.type = 'button'
    row.addEventListener('click', () => {
      closePopup()
      onJoin?.(season)
    })
    list.append(row)
  }
  mountPopup(document.body, {
    title: 'JOIN A SEASON',
    kind: 'join',
    actions: [{
      label: 'CANCEL',
      onClick() {
        closePopup()
        onCancel?.()
      },
    }],
    content: list,
  })
}
