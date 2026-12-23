const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const dateTime = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** "Today 14:32", "Yesterday 09:10" or "3 Dec 2026". */
export function formatWhen(iso: string) {
  const d = new Date(iso)
  const days = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86_400_000)
  if (days === 0) return `Today ${time.format(d)}`
  if (days === 1) return `Yesterday ${time.format(d)}`
  return date.format(d)
}

/** Full date and time, for tooltips and titles. */
export function formatDateTime(iso: string) {
  return dateTime.format(new Date(iso))
}

export function formatDate(iso: string) {
  return date.format(new Date(iso))
}

const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

/** "Today", "Yesterday" or "Tue, 9 Dec 2026": day headings in the issue timeline. */
export function formatDay(iso: string) {
  const d = new Date(iso)
  const days = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86_400_000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return weekday.format(d)
}

export function formatTime(iso: string) {
  return time.format(new Date(iso))
}

/** ISO time → value for <input type="datetime-local"> in the local time zone. */
export function toLocalInput(iso: string) {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** <input type="datetime-local"> value → ISO time, or null if empty/invalid. */
export function fromLocalInput(value: string) {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** A short title from free text: the first sentence, or the first words that fit, never cut mid-word. */
export function suggestTitle(text: string, max = 80) {
  const line = text.trim().split('\n')[0].trim()
  const sentence = line.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? line
  if (sentence.length <= max) return sentence.replace(/[.]$/, '')
  const cut = sentence.slice(0, max)
  const words = cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : max)
  return `${words.replace(/[\s,;:.-]+$/, '')}…`
}

const NOT_ERRORS = new Set(['ERR', 'ERROR', 'PLA', 'PETG', 'TPU', 'ABS', 'ASA', 'USB', 'LCD', 'OK'])

/** A title from the most problematic symptoms: the error messages quoted in the text, codes first
 *  ("MINTEMP BED and Z-leveling enforced"). Without quoted errors, the first sentence. */
export function symptomTitle(text: string, max = 80) {
  // Double quotes only: single quotes clash with apostrophes ("didn't").
  const quoted = [...text.matchAll(/["“„«]([^"”“»]{3,120})["”“»]/g)]
    .map((m) => m[1].trim().replace(/[.!]+$/, ''))
    .filter((q) => !NOT_ERRORS.has(q.toUpperCase()))
  const codes: string[] = []
  const messages: string[] = []
  for (const q of quoted) {
    const code = q.match(/\b[A-Z][A-Z0-9]{2,}(?:[ _-][A-Z0-9]{2,})*\b/g)?.filter((c) => !NOT_ERRORS.has(c)).join(' ')
    if (code) codes.push(code.replace(/^ERR\s+/, ''))
    else messages.push(q.split(/,\s*/).pop() ?? q) // "Some problem encountered, Z-leveling enforced" → the specific part
  }
  const parts = [...new Set([...codes, ...messages])].slice(0, 3)
  if (!parts.length) return suggestTitle(text, max)
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  return joined.length <= max ? joined : suggestTitle(joined, max)
}
