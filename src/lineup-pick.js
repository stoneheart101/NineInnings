// Native phone pickers ignore option colors, so a taken spot has to say so in the label.
export function choiceLabel(label, taken) {
  const name = String(label ?? '')
  return taken ? `${name} — PICKED` : name
}
