# Diagnosis engine prototype

A standalone test of the troubleshooting assistant: **decision-theoretic troubleshooting**
(Heckerman, Breese & Rommelse 1995), with an LLM pipeline that writes the case graph in words and
plain code that does every calculation. Not part of the app yet; no build step, no dependencies.

| File | What it is |
|---|---|
| `engine.mjs` | The maths: words → numbers, Bayes updates, expected cost to a working printer, ranking of next steps (looks 1–3 steps ahead, then tries fixes in order of P(works)/cost). |
| `cases/prusa2-skipping.json` | The real Prusa 2 case (log of 2026-12-09) as a graph, hand-written by Claude in the same format the LLM pipeline produces. |
| `index.html`, `app.mjs` | Phone page: odds per cause, suggested next step with result buttons and "why this step", sources on every cause and step, other steps, plan tree, graph (fits a laptop screen, steps two abreast; on a phone, fits the width when held sideways), what's been done, review list of unsourced items. |
| `map.mjs` | Laptop map (≥ 900 px wide): force layout with a blurred cloud per cause; circles = seen in the lab, hexagons = from the web. Arrows run the way you reason (symptom → cause, test → cause, cause → fix) and meet at a junction before a node; click one for its reasoning. Far out: only cloud names ("PTFE tube", "Prusa 2", "i3 MK3S+"); closer: short node names; close: full names, wrapped onto up to 3 lines. Nodes keep their labels clear of each other. Hover highlights, click opens a side panel, right-click a step to do it; Free/Layered. Own code, no libraries. |
| `sources.mjs` | Source types, quote matching (ignores case, spacing, punctuation), status per citation. |
| `check-sources.mjs` | Fetches each cited web page and checks the quote is on it; writes found / not found / did not load and the date. Page text is never saved. `--show <url> words…` helps pick quotes. |
| `build-graph.mjs` | LLM pipeline: case reader (with photos if a vision model is set) → web search → diagnostician → checks, including every quote. Needs `SAIA_API_KEY` in `.env` here. |
| `simulate.mjs` | Simulates many runs and compares the planner with rules of thumb. |
| `engine.test.mjs` | Tests (`node --test`). |

## Run it (from this folder)

```powershell
node serve.mjs
```
Then open http://localhost:5180 (launch config `diagnosis-prototype`). Answers are kept in that browser only.

```powershell
node --test
```

```powershell
node check-sources.mjs cases/prusa2-skipping.json
```

```powershell
node simulate.mjs cases/prusa2-skipping.json 1000
```

Build a graph for a real issue with SAIA (copy `.env.example` to `.env` and fill in the key first; `--dry` prints the prompts without calling anything):
```powershell
node build-graph.mjs --issue a1e6ba5f-03e9-4dc3-88c8-7ed6639884a6
node build-graph.mjs --recheck cases/<file>.llm.json   # re-check a saved graph's quotes, no SAIA
```

## The model in short

- **One cause at a time** (single fault), always including "Unknown cause". That one predicts no
  particular test result, so it gains when the listed causes explain the observations badly; that
  is the signal to search again and add causes.
- **Context vs evidence.** How common a cause is for this symptom on this model, adjusted by this
  printer's history and lab-wide facts, sets the starting odds. What was seen or tried in this case
  is evidence and moves the odds by Bayes' rule. The engine refuses a case observation used as a
  starting-odds factor.
- **Tests** have 2–4 outcomes with "how often would we see this if cause X" in words
  (`almost always` … `almost never`). Cheap questions are tests too.
- **Fixes** say how likely they solve each cause (`almost surely` … `unlikely`). A failed fix is
  evidence. Fixes may overlap (one fix solves several causes).
- **Effort** = minutes + euros × 5 + 15 min for medium risk, 45 min for high risk.
  "Ask for outside help" (the maker's support or a forum) always ends the case, so expected costs stay finite.
- **Next step** = lowest expected effort until the printer works, if done next.
- **Unsure** changes nothing; **Can't do this** removes the step.

## Sources and explanations

- Every symptom, cause and step cites sources by id with a short exact quote (at most 30 words):
  the issue (`I0`), log entries (`L1`…), earlier issues of this printer (`H1`…) and of same-model
  printers (`F1`…), the lab's printer list (`LAB1`), help links the lab saved (`K1`…) and web
  results (`W1`…). The pipeline builds this list in code; the LLM can only point into it.
- Code checks each quote: log and lab quotes against their text, web quotes against the live page
  (or the search engine's copy). Quotes it can't find are dropped and counted. Shown as ✓ (found),
  ? (page didn't load or not checked yet), or "No source found: general knowledge".
- Items without a checked source go on the "Needs a source" list in Settings. In the Prusa 2 graph
  that is the motor cause, its fix, and the push-by-hand test; all 43 web quotes were found.
- "Why this step" is made from the numbers, not by the LLM: what it targets, how its effort is
  made up, and how it compares with the next best step.
- Cost: no extra SAIA requests (quotes come in the same answer). Checking pages is plain HTTP, and
  Tavily searches are unchanged.

## What the simulation says (1000 runs, the Prusa 2 graph)

From scratch the planner averaged about 132 min of effort, against 141 min for "fixes by P(works)/cost",
179 min for "most likely cause first" and 299 min for "cheapest step first". From the current log the
planner and the fixes-only order are equal (the log already did most of the narrowing). So on this
graph, looking ahead mostly beats bad rules of thumb; the gain over the classic fixes-only order is small. The simulation assumes the graph is
right, so it tests the planner, not the graph. Checking the graph means replaying real resolved
cases once there are some.

## Stopgaps and underlying causes

- A cause can act through an immediate cause (`mechanisms`, `via`): PTFE gap, heat creep and one-off debris all end in a clog.
- A fix says per cause whether it removes it (`resolves`) or only gets the printer going for now (`for_now`).
- Stage 1: get it printing (stopgaps welcome). If a stopgap worked and the cause may still be there (≥ 15 %), stage 2 looks for the underlying cause with the tests that still make sense once it prints (`after_stopgap`) and the cures, or stops with "Keep printing and watch" (cost: `recurMinutes` × chance the cause is still there).

## Engine location

`engine.mjs` and `sources.mjs` here only re-export the real files in `app/src/features/diagnosis/`, which the web app uses too. `serve.mjs` serves that folder. In the app, `/dev/troubleshooter` (dev server only) loads this folder's cases from `serve.mjs` on port 5180.

