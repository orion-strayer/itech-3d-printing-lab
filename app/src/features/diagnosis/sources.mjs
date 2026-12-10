// Sources and quote checks, shared by the page (browser) and the scripts (Node).
//
// Every cause, step and symptom cites sources by id: { source: "W3", quote: "exact words" }.
// A source is one of:
//   log   : an entry in this issue's log           (text included: the lab's own data)
//   issue : an earlier issue, of this or another printer (text included)
//   lab   : a fact about the lab, e.g. the printer list (text included)
//   web   : a web page (manual, knowledge base, forum) (no page text stored: only the quote and
//           the result of check-sources.mjs, which fetches the page and looks for the quote)
// A citation counts as checked when its quote appears in the source, ignoring case, spacing and punctuation.

export const SOURCE_TYPES = { log: 'This issue’s log', issue: 'Earlier issue', lab: 'Lab records', web: 'Web page' }
export const MAX_QUOTE_WORDS = 30

/** Lower case, letters and digits only, single spaces: so quotes survive formatting differences. */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function quoteIn(quote, text) {
  const q = normalize(quote)
  return q.length >= 8 && ` ${normalize(text)} `.includes(` ${q} `)
}

export const wordCount = (s) => normalize(s).split(' ').filter(Boolean).length

/**
 * Status of one citation:
 *  'checked'   : the quote is in the source (text sources: checked now; web: by check-sources.mjs)
 *  'not_found' : the quote is not in the source
 *  'unchecked' : a web page nobody has checked yet, or one that could not be loaded
 */
export function citeStatus(cite, source) {
  if (!source) return 'not_found'
  if (source.text !== undefined) return quoteIn(cite.quote, source.text) ? 'checked' : 'not_found'
  if (cite.check?.status === 'found') return 'checked'
  if (cite.check?.status === 'not_found') return 'not_found'
  return 'unchecked'
}

/** Best status of an item's citations: 'checked' > 'unchecked' > 'not_found' > 'none' (no citations at all). */
export function itemStatus(cites, sources) {
  if (!cites?.length) return 'none'
  const s = cites.map((c) => citeStatus(c, sources.get(c.source)))
  return s.includes('checked') ? 'checked' : s.includes('unchecked') ? 'unchecked' : 'not_found'
}

/** Plain text of an HTML page, for quote checks. */
export function htmlToText(html) {
  return String(html)
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;|&rsquo;|&lsquo;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

/** Every citation in a case graph, with where it sits (for checking and for the review list). */
export function allCites(spec) {
  const out = []
  for (const s of spec.symptoms ?? []) for (const c of s.cites ?? []) out.push({ where: `symptom ${s.id}`, item: s, cite: c })
  for (const h of spec.hypotheses ?? []) for (const c of h.cites ?? []) out.push({ where: `cause ${h.id}`, item: h, cite: c })
  for (const m of spec.mechanisms ?? []) for (const c of m.cites ?? []) out.push({ where: `mechanism ${m.id}`, item: m, cite: c })
  for (const a of spec.actions ?? []) for (const c of a.cites ?? []) out.push({ where: `step ${a.id}`, item: a, cite: c })
  return out
}
