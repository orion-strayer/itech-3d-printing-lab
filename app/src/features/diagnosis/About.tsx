import { Box, Select, Stack, Text } from '@mantine/core'
import { CAUSE_OPEN, CHANCE, PRIOR, RESOLVES, type Model } from './engine.mjs'
import { pct } from './format'
import { SectionTitle } from './StepsView'
import { useDiagnosisSettings } from './useCase'
import classes from './Troubleshooter.module.css'

/** Planner settings, the review list and how the whole thing works. */
export function About({ model }: { model: Model }) {
  const [settings, setSettings] = useDiagnosisSettings()
  const set = (key: keyof typeof settings) => (v: string | null) => v && setSettings({ ...settings, [key]: Number(v) })
  const options = (list: number[], unit: (n: number) => string) => list.map((n) => ({ value: String(n), label: unit(n) }))
  return (
    <Stack gap="lg">
      <Box>
        <SectionTitle>Planner</SectionTitle>
        <Text size="sm" c="dimmed" mb="sm">
          These change which step is suggested and the expected times, not the odds of the causes: only results do. Saved in this browser.
        </Text>
        <Stack gap="sm">
          <Select label="Look ahead" value={String(settings.depth)} onChange={set('depth')} data={options([1, 2, 3], (d) => `${d} step${d > 1 ? 's' : ''}`)} allowDeselect={false} />
          <Select label="One hour of your time is worth" value={String(settings.euroMinutes)} onChange={set('euroMinutes')} data={options([...new Set([6, 4, 3, 2, settings.euroMinutes])].sort((x, y) => y - x), (d) => `€${Math.round(60 / d)}`)} allowDeselect={false} />
          <Select
            label="Your time for a test print (Benchy)"
            value={String(settings.verifyMinutes)}
            onChange={set('verifyMinutes')}
            data={options([15, 30, 60, 90, 120], (d) => (d >= 60 ? `${d / 60} h` : `${d} min`))}
            allowDeselect={false}
          />
          <Select
            label="Waiting for outside help"
            value={String(settings.outsideWaitHours)}
            onChange={set('outsideWaitHours')}
            data={options([24, 48, 72, 168], (d) => (d === 168 ? '1 week' : `${d} h`))}
            allowDeselect={false}
          />
        </Stack>
        <Text size="sm" c="dimmed" mt="sm">
          Effort of a step = minutes + euros turned into minutes at the rate above (default €15 an hour, so €1 = 4 min) + 15 min for medium risk or 45 min for high risk. When the printer is Down, a fix is first judged directly (is the
          problem gone?), then one Benchy confirms it{model.verify ? ' (this case: the printer is Down)' : ' (not this case: the printer isn’t Down)'}. The Benchy is the same on every path,
          so it is in the total time but doesn’t change which step is suggested. Asking for outside help includes the wait with the printer down, so it comes last.
          Parts on hand cost nothing.
        </Text>
      </Box>

      {model.review.length > 0 && (
        <Box>
          <SectionTitle>Needs a source ({model.review.length})</SectionTitle>
          <Text size="sm" c="dimmed" mb={6}>No checked source yet: confirm them from lab experience or add a help link.</Text>
          {model.review.map((r) => (
            <Text key={`${r.kind}:${r.item.id}`} size="sm">
              {r.item.label ?? r.item.text}{' '}
              <Text span size="xs" c="dimmed">
                · {r.kind === 'cause' ? 'Cause' : r.kind === 'symptom' ? 'Symptom' : r.item.kind === 'test' ? 'Test' : 'Fix'} ·{' '}
                {{ none: 'no source', unchecked: 'quote not checked yet', not_found: 'quote not found in its source' }[r.status] ?? r.status}
              </Text>
            </Text>
          ))}
        </Box>
      )}

      <Box>
        <SectionTitle>How it works</SectionTitle>
        <HowItWorks />
      </Box>
      {model.spec.author && <Text size="xs" c="dimmed">{model.spec.author}</Text>}
    </Stack>
  )
}

const words = (o: Record<string, number>, f: (v: number) => string) =>
  Object.entries(o)
    .map(([k, v]) => `“${k}” = ${f(v)}`)
    .join(', ')
const pc = (v: number) => `${Math.round(v * 100)}%`

/** How the whole system works, for a student who has seen basic probability. */
function HowItWorks() {
  return (
    <Box className={classes.howItWorks}>
      <Text size="sm" mb="sm">
        The tool treats troubleshooting as a decision problem: the printer has one cause behind the problem, we don’t know which, and every step costs time. It keeps odds
        over the possible causes, updates them after each result, and suggests the step that gets the printer working soonest <i>on average</i>.
      </Text>
      <details>
        <summary>1. The case graph: causes, tests, fixes</summary>
        <p>
          Each case is a small graph. <b>Causes</b> (e.g. a loose PTFE tube) start with odds from how common they are for this symptom on this model, nudged by background
          facts (“Prusa says…”). <b>Tests</b> have results, and each cause makes each result more or less likely. <b>Fixes</b> say how likely they are to work under each
          cause. Observations from this case are evidence, never starting odds.
        </p>
      </details>
      <details>
        <summary>2. Bayes’ rule (a simple Bayesian network)</summary>
        <p>
          Under the hood this is the simplest Bayesian network: one hidden node (“which cause?”) with every test result and fix outcome hanging off it, each depending only
          on the cause. When you report a result, the odds of each cause are multiplied by how likely that result was under it, then rescaled to add up to 100% (Bayes’
          rule). A fix that fails is evidence too: it lowers the causes it should have solved. “Unknown cause” predicts nothing in particular, so it gains when the listed
          causes explain the results badly.
        </p>
      </details>
      <details>
        <summary>3. Choosing the next step: expected cost of repair</summary>
        <p>
          This is <b>decision-theoretic troubleshooting</b> (Heckerman, Breese &amp; Rommelse, 1995). For every step left, the planner imagines doing it: each possible
          result, how the odds would change, and what it would do next, a few steps deep (Look ahead, above). After that it tries fixes in order of <i>chance it works ÷
          effort</i>, a classic rule that is optimal when only fixes are left. The step with the lowest <b>expected time until the printer works</b> is suggested. A test is
          worth doing when what it tells you saves more time later than it costs now; “bits” in the step list measure how much it narrows things down (information gain).
          When the printer is Down, a fix counts only once a Benchy prints fine, so cheap tests that rule fixes out become more attractive.
        </p>
      </details>
      <details>
        <summary>4. Words in, numbers out</summary>
        <p>
          Language models are poor at inventing probabilities but good at judging “usually” vs “rarely”. So the model writes only words from fixed lists, and the code turns
          them into numbers. How common (relative weights): {words(PRIOR, (v) => `${v}×`)}. How often a result happens: {words(CHANCE, pc)}. How likely a fix works:{' '}
          {words(RESOLVES, pc)}. Every number on screen comes from these and Bayes’ rule, so the same graph always gives the same advice.
        </p>
      </details>
      <details>
        <summary>5. Sources you can check</summary>
        <p>
          Every symptom, cause and step should quote a source: the lab log, the printer’s history, or a web page found by search (Prusa’s Knowledge Base, forums). The
          pipeline checks each quote is really in its source and throws away the ones that aren’t; items without a checked source are listed under “Needs a source”. This is{' '}
          <b>retrieval-augmented generation</b> with a citation check, to catch made-up facts. Facts that only say something is <i>missing</i> from our young log (“no one
          else logged this”) are dropped: absence of evidence isn’t evidence of absence.
        </p>
      </details>
      <details>
        <summary>6. Stopgaps and underlying causes</summary>
        <p>
          Some fixes get the printer going while the cause stays (a cold pull clears a clog that a loose PTFE tube will cause again). Each fix says, per cause, whether it
          removes it or only works for now. If a stopgap worked and there’s at least a {pct(CAUSE_OPEN)} chance the cause is still there, the case moves to a second stage:
          find the underlying cause, or decide to keep printing and watch, which costs the time lost if it comes back times the chance it’s still there. The same split
          appears in industry as <b>containment vs permanent corrective action</b> (8D problem solving) and <b>incident vs problem management</b> (ITIL), and in reliability
          maths as <b>minimal vs perfect repair</b> (Brown &amp; Proschan, 1983), which could later turn “it came back after 20 prints” into evidence.
        </p>
      </details>
      <details>
        <summary>7. Limits</summary>
        <p>
          It assumes one cause at a time and that test results depend only on the cause. Its numbers are only as good as the word judgements and sources behind them, and
          delivery times for parts aren’t in the expected times (see “Order ahead”). Treat it as a careful second opinion, not an oracle: your own observations always win.
        </p>
      </details>
    </Box>
  )
}
