import { Anchor, Box, Group, Text } from '@mantine/core'
import type { CiteStatus, Model } from './engine.mjs'
import { SOURCE_TYPES } from './sources.mjs'
import classes from './Troubleshooter.module.css'

const MARK = { checked: ['teal', '✓'], unchecked: ['yellow', '?'], not_found: ['red', '✗'] } as const

function citeNote(c: CiteStatus) {
  if (c.status === 'checked') return c.src?.type === 'web' ? `Quote found on the page${c.check?.at ? ` (checked ${c.check.at})` : ''}` : `Quote found in ${(SOURCE_TYPES[c.src?.type ?? ''] ?? 'the source').toLowerCase()}`
  if (c.status === 'unchecked') return c.src?.check?.status === 'unreachable' ? 'Page did not load when checked' : 'Not checked yet'
  return 'Quote not found in this source'
}

/** What backs a cause or step: each quote, its source (linked if a web page), and whether it was found. */
export function Sources({ model, itemKey }: { model: Model; itemKey: string }) {
  const s = model.support.get(itemKey)
  if (!s || s.status === 'exempt') return null
  return (
    <Box mt="sm">
      <Text size="xs" fw={700} tt="uppercase" c="dimmed">Sources{s.cites.length ? ` (${s.cites.length})` : ''}</Text>
      {!s.cites.length && <Text size="sm" c="dimmed">No source found: based on general knowledge.</Text>}
      {s.cites.map((c, k) => {
        const [color, mark] = MARK[c.status]
        return (
          <Group key={k} gap={8} wrap="nowrap" align="flex-start" mt={6}>
            <Text c={color} fw={700} size="sm" title={citeNote(c)} w={14} style={{ flexShrink: 0 }}>{mark}</Text>
            <Box style={{ minWidth: 0 }}>
              {c.src?.url ? (
                <Anchor href={c.src.url} target="_blank" rel="noopener" size="sm">{c.src.title ?? c.src.url}</Anchor>
              ) : (
                <Text size="sm">{c.src?.title ?? c.source}</Text>
              )}
              <Text size="sm" fs="italic" className={classes.quote}>“{c.quote}”</Text>
              <Text size="xs" c="dimmed">{citeNote(c)}</Text>
            </Box>
          </Group>
        )
      })}
      {s.rejected.length > 0 && (
        <Text size="xs" c="dimmed" mt={4}>
          {s.rejected.length} more quote{s.rejected.length > 1 ? 's' : ''} from the model could not be found in the source and {s.rejected.length > 1 ? 'were' : 'was'} dropped.
        </Text>
      )}
    </Box>
  )
}

export function SourceMark({ model, itemKey }: { model: Model; itemKey: string }) {
  const s = model.support.get(itemKey)
  if (!s || s.status === 'exempt') return null
  const [c, text] = s.status === 'checked' ? ['teal', `✓ ${s.cites.length} source${s.cites.length > 1 ? 's' : ''}`] : s.status === 'none' ? ['yellow', '! no source'] : ['yellow', '? not checked']
  return <Text span size="xs" c={c}>{text}</Text>
}
