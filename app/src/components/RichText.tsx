import { Anchor, List, Text } from '@mantine/core'
import type { ReactNode } from 'react'

/**
 * Entry text with simple lists: lines starting with "- ", "* " or "1. " become list items,
 * and indenting (2 spaces or a tab per level) makes sub-lists. Everything else stays plain text
 * with its line breaks. Web addresses become links. No other markdown, so nothing anyone types can
 * turn into HTML.
 */
export function RichText({ text }: { text: string }) {
  return <>{renderBlocks(parse(text))}</>
}

type Line = { depth: number; ordered: boolean; text: string }
type Block = { kind: 'text'; text: string } | { kind: 'list'; items: Line[] }

const ITEM = /^([ \t]*)([-*•]|\d+[.)])\s+(.*)$/

function indentDepth(indent: string) {
  const width = [...indent].reduce((n, c) => n + (c === '\t' ? 2 : 1), 0)
  return Math.floor(width / 2)
}

function parse(text: string): Block[] {
  const blocks: Block[] = []
  for (const raw of text.split('\n')) {
    const m = ITEM.exec(raw)
    const last = blocks.at(-1)
    if (m) {
      const line = { depth: indentDepth(m[1]), ordered: /\d/.test(m[2]), text: m[3] }
      if (last?.kind === 'list') last.items.push(line)
      else blocks.push({ kind: 'list', items: [line] })
    } else if (last?.kind === 'text') {
      last.text += '\n' + raw
    } else {
      blocks.push({ kind: 'text', text: raw })
    }
  }
  // Drop blank lines around lists, keep blank lines inside text.
  return blocks
    .map((b) => (b.kind === 'text' ? { ...b, text: b.text.replace(/^\n+|\n+$/g, '') } : b))
    .filter((b) => b.kind === 'list' || b.text !== '')
}

function renderBlocks(blocks: Block[]) {
  return blocks.map((block, i) =>
    block.kind === 'text' ? (
      <Text key={i} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {linkify(block.text)}
      </Text>
    ) : (
      <ListLevel key={i} items={block.items} depth={block.items[0]?.depth ?? 0} />
    ),
  )
}

/** Renders items at `depth`; deeper items following an item become its sub-list. */
function ListLevel({ items, depth }: { items: Line[]; depth: number }): ReactNode {
  const groups: { item: Line; children: Line[] }[] = []
  for (const line of items) {
    const current = groups.at(-1)
    if (line.depth > depth && current) current.children.push(line)
    else groups.push({ item: line, children: [] })
  }
  return (
    <List
      type={groups[0]?.item.ordered ? 'ordered' : 'unordered'}
      withPadding={depth > 0}
      spacing={2}
      styles={{ itemWrapper: { minWidth: 0 }, itemLabel: { overflowWrap: 'anywhere' } }}
    >
      {groups.map((g, i) => (
        <List.Item key={i}>
          {linkify(g.item.text)}
          {g.children.length > 0 && <ListLevel items={g.children} depth={Math.min(...g.children.map((c) => c.depth))} />}
        </List.Item>
      ))}
    </List>
  )
}

const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g

/** Turns http(s) addresses in plain text into links that open in a new tab. */
function linkify(text: string): ReactNode[] {
  return text.split(URL_RE).map((part, i) =>
    i % 2 === 1 ? (
      <Anchor key={i} href={part} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}>
        {part}
      </Anchor>
    ) : (
      part
    ),
  )
}
