# Troubleshooter: theory, design and state

Written 2026-12-10 after the session of 2026-12-09/10 (see `log.md`). Read this before touching `app/src/features/diagnosis/` or `prototypes/diagnosis-engine/`.

## 1. The problem it solves

A printer is down or degraded. Many causes are possible, each step (a test or a fix) costs the owner time and sometimes money, and the owner has about 4 hours a week. The tool answers one question: **which step next, to get the printer working soonest on average?** Everything else (the map, the plan, the sources) explains that answer.

## 2. Theoretical framework

### 2.1 Decision-theoretic troubleshooting
The core is the framework of Heckerman, Breese & Rommelse (1995, "Decision-theoretic troubleshooting", CACM), later refined by Langseth & Jensen (2003, "Decision theoretic troubleshooting of coherent systems") and in the SACSO project (HP printers). The device has a hidden fault; actions are **observations** (tests: cost, no repair) and **repairs** (fixes: cost, may remove the fault). The objective is to minimise the **expected cost of repair (ECR)**: the expected total cost of the sequence of steps until the device works.

Key results used:
- **Single-fault, fixes only:** doing the fixes in decreasing order of `p_i / c_i` (chance the fix works ÷ its cost) is optimal (Kalagnanam & Henrion 1990). The engine uses this as the "fix-only plan" (`fixPlanCost`, `fixPlanSteps`), and a brute-force test checks it.
- **With tests:** no simple optimal rule exists (the general problem is NP-hard). The engine does a **myopic lookahead**: for each candidate step, imagine each outcome, update the odds, and assume the best continuation `depth` steps deep (setting "Look ahead", default 2), then the fix-only plan. The step with the lowest expected cost to a working printer is suggested (`rank`, `actionCost`, `planCost`, `planTree`).
- **Value of information:** a test is worth doing when it saves more expected cost later than it costs now. "Bits" in the list are the expected entropy reduction (information gain), shown for intuition only; the choice is by cost.

### 2.2 The probability model (simplest Bayesian network)
- One hidden variable: **which cause** (single-fault assumption), with an explicit **"Unknown cause"** (`other`) that predicts nothing in particular, so it gains when the listed causes explain the results badly.
- Every test outcome and fix outcome depends only on the cause (naive-Bayes structure, "conditional independence given the fault").
- Starting odds (**priors**): how common the cause is for this symptom on this model, multiplied by **factors** from background facts (printer history, model knowledge, lab facts). Observations from this case are **evidence**, never priors.
- Update: Bayes' rule. Odds × likelihood of the reported outcome under each cause, renormalised (`update`, `replay`). A failed fix is evidence too: it lowers the causes it should have cured.
- "Unsure" and "Can't do this" change nothing.

### 2.3 Words in, numbers out (elicitation)
Language models are poor at producing calibrated numbers but reasonable at verbal judgements. The model writes words from fixed lists and `engine.mjs` turns them into numbers:

| List | Words → numbers |
|---|---|
| `PRIOR` (relative weight) | very common 8, common 4, occasional 2, rare 1, very rare 0.3 |
| `FACTOR` (multiplier) | strongly raises 3, raises 1.7, lowers 0.6, strongly lowers 0.3 |
| `CHANCE` (P(outcome \| cause)) | almost always .95, usually .75, about half .5, sometimes .3, rarely .1, almost never .03 |
| `RESOLVES` (P(fix works \| cause)) | almost surely .95, likely .7, maybe .4, unlikely .15, no 0 |
| `RISK_MINUTES` (added to cost) | low 0, medium 15, high 45 |

This follows verbal-probability scales from the elicitation literature (e.g. Renooij & Witteman's probability scale for Bayesian networks). The same graph always gives the same advice; **the uncertainty lives in the graph, not in the arithmetic** (see section 5).

### 2.4 Costs
Step cost = owner minutes + risk minutes + euros × `euroMinutes` (default 4 min per euro: one hour of the owner's time = €15, owner 2026-12-11; was 5). Parts on hand (`in_stock` / `days: 0`) cost no euros and skip "Order ahead". Delivery days are shown (Order ahead) but not added to the expected time.

**Outside help** (the hand-over step) costs 60 min of writing up plus `outsideWaitHours` (default 48 h, a setting) with the printer down while waiting for an answer. This makes it the last resort: it wins only when nothing left is likely to fix it or tell us much (owner, 2026-12-10, after it was suggested before replacing the thermistor). Side effect: expected times now include that wait weighted by the chance of ending there, so they are larger (Prusa 1 at the start: about 11 h instead of 4 h).

### 2.5 Stopgaps vs cures (two stages)
A fix can cure a cause (`resolves`) or only get the printer working for now (`for_now`), e.g. a cold pull clears a clog that a loose PTFE tube will cause again. If a stopgap works and the chance the underlying cause is still there is ≥ `CAUSE_OPEN` (15 %), the case moves to **stage 2**: find the underlying cause, or "keep printing and watch", which costs `recurMinutes` (180) × P(cause still there). Tests marked `after_stopgap` stay available in stage 2. Parallels: containment vs permanent corrective action (8D), incident vs problem management (ITIL), minimal vs perfect repair (Brown & Proschan 1983). Causes acting through the same immediate cause are grouped as **mechanisms** (`via`).

### 2.6 Verification (the Benchy)
When the printer is **Down**, a fix only counts once a test print works. Changed 2026-12-10 after the owner used the prototype (a fix asked about a Benchy while MINTEMP BED still blocked the menu):
- A fix is answered from a **direct check**: "Problem gone" / "Still there".
- "Problem gone" (stage 1) doesn't close the case: `replay` holds it (`state.verifying`) and `rank` offers one step, **Print a Benchy** (`VERIFY_ID = 'test_print'`, `verifyMinutes`, default 60). "Printed fine" (or "Can't do this") closes the case, or starts stage 2 after a stopgap; "Failed" sets the odds as if the fix had failed and the search goes on.
- The Benchy is the same on every path, so it is **added to the total** (`rank` adds it to every expected time in stage 1) and **not to step costs**: it no longer changes which step is suggested. Consequence: cheap fixes are relatively cheaper than before (Prusa 1 now suggests re-taping the cable first).
- Log entries: "Problem gone" is logged as *tried* "(test print next)"; the fix is logged when the Benchy prints fine.
The app uses the printer's live status, not the one stored in the graph.

### 2.7 Sources (retrieval-augmented generation with a citation check)
Every symptom, cause and step should cite a source by id with an exact quote of at most 30 words: the issue (`I0`), log entries (`L…`), this printer's history (`H…`), same-model printers (`F…`), lab records (`LAB1`), saved help links (`K…`), web search results (`W…`). Code builds the source list, so ids and texts can be trusted. Quotes are checked against the log text, the search snippet or the live page; failures go to `rejected_cites`. Items with no checked source are listed under "Needs a source". Facts that only state an absence in our young log, or a printer's status, are dropped (absence of evidence is not evidence of absence).

### 2.8 Known limits of the model
- Single fault. Two problems at once (Prusa 1: MINTEMP bed error **and** stuck TPU) do not fit; see 4.2.
- Conditional independence of results given the cause.
- Numbers are only as good as the word judgements and the graph structure.

## 3. Components

| Piece | Where |
|---|---|
| Engine (plain JS, `.d.mts` types) | `app/src/features/diagnosis/engine.mjs`; tests in `prototypes/diagnosis-engine/engine.test.mjs` (24) |
| Sources, quote checks | `app/src/features/diagnosis/sources.mjs` |
| Build pipeline (prompts, checks; `loadCase`, `buildGraph(kase, io)`) | `app/src/features/diagnosis/pipeline.mjs` |
| Command-line build (Node I/O) | `prototypes/diagnosis-engine/build-graph.mjs --issue <uuid>` (keys in `prototypes/diagnosis-engine/.env`) |
| Prototype page (laptop, force-directed map `map.mjs` with Free/Layered) | `prototypes/diagnosis-engine/` served by `serve.mjs` on port 5180 |
| App UI | `Troubleshooter.tsx`, `StepsView.tsx`, `PlanTree.tsx`, `About.tsx`, `CaseMap.tsx` (new layered map), `DiagnosisPanel.tsx` |
| Build from the app | `regenerate.ts` + `useBuildGraph.ts` + `BuildGraph.tsx`; server calls through the `graph-step` Edge Function |
| Storage | `diagnoses` table (graph jsonb, answers jsonb), one row per issue |

Pipeline steps: (1) case reader: log → symptoms by scope, what was tried, search queries; (2) Tavily search; (3) diagnostician: everything → graph in words; (4) checks: quotes, `compile()`, one repair round on errors, links must come from the search and load.

## 3a. Budget: design for it

Owner, 2026-12-10. The troubleshooter is for the **manager**: one person, about **5 hours a week in the lab**. The app's limits match SAIA's own for our key: **1 request a second, 400 an hour, 800 a day** (`assistant_take_quota`; it waits out the second rather than failing). User limits come later, if users ever get model calls.

What that budget allows, and how to design:
- A build is 2–3 model calls; a step answer costs none (the maths runs in the browser). Even 20 builds in an hour use 60 of 400.
- So **model calls are not scarce**: spend them on quality. Building the same issue 3–5 times and merging, splitting one big call into several focused ones, a self-check or review call, or comparing models are all affordable.
- The binding limits are **time** (Edge Function 150 s per call; the manager's patience, a build should take minutes, not tens of minutes) and **SAIA's 1 a second**, which only matters when calls run in parallel.
- If we often hit the limits, revisit then; the owner expects we won't.

## 4. What we learned on 2026-12-09/10

### 4.1 The prototype worked better than the website
The owner found the troubleshooter much more useful in the prototype. Facts:
- **Prusa 2** (prototype and website): the **hand-written graph by Claude**, curated over several rounds (mechanism, stopgaps). It is the only graph that has been good.
- **Prusa 1, prototype:** `build-graph.mjs` at 21:49 with the local key (`SAIA_MODEL` in `.env` lists `deepseek-v4.1-flash-1017` first; author line names qwen3.5-397b and deepseek). 8 causes, 23 steps, 9 evidence lines.
- **Prusa 1, website:** "Build troubleshooting graph" at 23:04, all steps by **qwen3.5-397b-a17b** (the Edge Function's list doesn't include deepseek, which took 86–230 s per call locally: too slow for the 150 s limit). 9 causes, 14 steps, 3 evidence lines.

So the website did not use a *smaller* model (qwen3.5-397b is the largest available), but the time limit did rule out deepseek, which the prototype used. The bigger factor is likely **hand-written vs generated**: the graph the owner liked was written by Claude, not SAIA.

### 4.2 Why Prusa 1 showed as resolved
The website graph turned the log line about cutting the stuck TPU at the spool into a fix `a_cut_filament` with outcome **`fixed`**. In `replay`, any fix with outcome `fixed` closes the case. But cutting the filament dealt with the *second* problem (stuck TPU), not the MINTEMP bed error, so the case closed on a side problem. Two weaknesses:
- **Pipeline:** the model may map a partial success to `fixed`; nothing checks that the presenting symptom is gone.
- **Engine:** a fix that resolves none of the hypotheses (or the issue still being open) can still close the case.
Also: the model named the unknown cause `h_other` instead of `other`.

### 4.3 Sensitivity
The two Prusa 1 graphs differ a lot: different causes (e.g. `bed_heater_fault` appears only on the website, `low_ambient_cold` is "occasional" in one and "rare" in the other), different structure (mechanisms only on the website, some of them odd: "bed heater fault via connector fault"), 23 vs 14 steps, 9 vs 3 evidence lines. Different models and temperature 0.2 explain some of it, but a tool whose advice changes this much between runs is **not reliable**. This is a known weakness of LLM-elicited Bayesian networks: structure and parameter judgements vary between runs and prompts.

## 5. Open questions (for the plan)
1. How stable is a build? Run the same issue several times with the same model and measure: overlap of causes, rank correlation of priors, and above all whether the **recommended first step and the top-3 causes** stay the same.
2. Is the model or the method the problem? Compare: SAIA qwen vs deepseek vs a Claude-written graph for the same issue, judged by the owner.
3. Ways to reduce sensitivity: per-failure-family templates written once and reviewed (the LLM only adapts them to the case); several builds merged (keep causes that appear in most runs, take the median word); the owner reviews and edits the graph before using it; stricter evidence mapping (a fix is `fixed` only if the presenting symptom is gone).

## 6. Using it today
The local prototype works without the website. Start it with the "diagnosis-prototype" launch config (port 5180) or `node prototypes/diagnosis-engine/serve.mjs`, pick the case, answer steps there; answers stay in the browser (localStorage), nothing goes into the log. Record what you did in the issue's log yourself.
