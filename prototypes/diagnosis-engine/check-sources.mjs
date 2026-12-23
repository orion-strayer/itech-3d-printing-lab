// Check every web citation in a case graph: fetch the page, look for the quote, write the result back.
//
//   node check-sources.mjs cases/<file>.json          check and save
//   node check-sources.mjs --show <url> [word ...]    print a page's text (or the lines with these words), to pick quotes
//
// Page text is never saved: only "found / not found / page did not load" and the date.
import { readFileSync, writeFileSync } from 'node:fs'
import { htmlToText } from './sources.mjs'
import { checkSpec as checkWith } from '../../app/src/features/diagnosis/pipeline.mjs'

const UA = 'Mozilla/5.0 (compatible; lab-diagnosis-prototype/0.1)'

export async function pageText(url) {
  const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html,*/*' }, signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return htmlToText(await res.text())
}

/** Checks all web citations of a spec in place, fetching pages from here. Returns counts. */
export const checkSpec = (spec, log = () => {}) => checkWith(spec, { pageText }, log)

if (process.argv[1]?.replace(/\\/g, '/').endsWith('check-sources.mjs')) {
  const args = process.argv.slice(2)
  if (args[0] === '--show') {
    const text = await pageText(args[1])
    const words = args.slice(2).map((w) => w.toLowerCase())
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
    for (const l of words.length ? lines.filter((l) => words.some((w) => l.toLowerCase().includes(w))) : lines) console.log(l)
  } else {
    const file = args[0]
    const spec = JSON.parse(readFileSync(file, 'utf8'))
    const counts = await checkSpec(spec, console.log)
    writeFileSync(file, `${JSON.stringify(spec, null, 2)}\n`)
    console.log(`Quotes found on their pages: ${counts.found}, not found: ${counts.not_found}, page did not load: ${counts.unreachable}`)
  }
}
