/**
 * Turns a confirmation question into a dialog's parts: "Clear everything from the audience screen? The text… go blank." becomes the
 * title "Clear everything from the audience screen?", the detail "The text… go blank.", a button named for the action ("Clear") and
 * whether the action destroys something (shown in red).
 */
export interface ConfirmParts { title: string; detail: string; ok: string; danger: boolean }

const DANGER = /^(delete|remove|clear|discard|stop|permanently|rewrite|move every|reset|end)\b/i

export function confirmParts(message: string): ConfirmParts {
  const text = message.trim()
  // The first question (up to a "?" followed by a space, a line break or the end) is the title; the rest explains it.
  const m = /^([\s\S]{1,160}?\?)(\s+[\s\S]*)?$/.exec(text)
  const title = m ? m[1].trim() : text.length <= 90 ? text : 'Are you sure?'
  const detail = m ? (m[2] ?? '').trim() : text.length <= 90 ? '' : text
  const first = title.replace(/^[“"']/, '')
  let ok = 'Continue'
  if (/^move\b.*\bto deleted\b/i.test(first)) ok = 'Move to Deleted'
  else if (/^permanently delete\b/i.test(first)) ok = 'Delete for good'
  else if (/^make a new\b/i.test(first)) ok = 'Make a new one'
  else if (/^(this|applying|some|slides|the)\b/i.test(first)) ok = 'Continue'
  else {
    const verb = /^([a-z]+)\b/i.exec(first)?.[1]
    if (verb && /^(delete|remove|clear|discard|stop|move|rewrite|give|put|reset|apply|end)$/i.test(verb)) ok = verb[0].toUpperCase() + verb.slice(1).toLowerCase()
  }
  return { title, detail, ok, danger: DANGER.test(first) || /^(Delete|Remove|Clear|Discard|Stop|Delete for good|Move to Deleted)$/.test(ok) }
}
