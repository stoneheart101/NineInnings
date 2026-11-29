function block(className) {
  const node = document.createElement('div')
  node.className = className
  return node
}

export function contentSkeleton() {
  const node = document.createElement('div')
  node.className = 'skeleton'
  node.setAttribute('aria-busy', 'true')
  node.setAttribute('aria-label', 'LOADING')
  node.append(
    block('skeleton-line'),
    block('skeleton-card'),
    block('skeleton-card'),
    block('skeleton-card'),
  )
  return node
}
