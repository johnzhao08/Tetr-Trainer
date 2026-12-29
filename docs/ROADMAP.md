# Roadmap: teaching every technique the research endorses

Source: `reports/Competitive Tetris learning progression.md` and the research notes behind it. This file lists what the app still has to teach, the exact specs implementers work from, and the order. Each phase is one PR under 1,000 added lines.

## Gaps (from the 2026-11-25 gap analysis)

Done: Season 2 attack and All-Mini+ spins, incoming garbage with travel time and cap, stacking coach (holes, overhangs, T-slots, spikes, wells), key moments with retry, saved progress and gates, TSD hunt, B2B chain, finesse on a real stack, quads-only and no-hold 40L.

Missing or partial:
- **T-spin vision**: overhangs from all 7 pieces, forecasting, skimming, dead boards, floating T-spins; timed recognition runs.
- **Donations** (done): puzzles in Spin vision, a page on the kinds, and a quiz on good and bad ones. Puzzles that ask for two doubles in a row, Shachiku Train among them, are a tier of their own.
- **Named structures**: STSD, TST (beyond a one-piece puzzle), Triple Double / C-Spin, Fractal, Imperial Cross, Cut Copy (a page and puzzles, no lesson), DT-STSD.
- **Dig rules** (Hard Drop): know the next hole, blocks over holes cost lines, I only on garbage, hold the piece the hole needs, garbage doubles early, own lines vs garbage; multi-hole and clean garbage; combos for digging; efficiency = (sent + dug) / built.
- **Tempo**: opener phase (double cancel for 14 pieces), garbage multiplier ramp after 3:00, an opponent with height and B2B that receives your attack, B2B-gap warning at 8, cancel vs send.
- **Puzzles**: positions harvested from your own sessions, themes, Glicko rating, spaced review of failures.
- **Openers**: spaced repetition per first bag, mirror, fail-fast, continuation bags graded by the coach.
- **Tools**: handling setup wizard (ARR 0, DAS stepped down from 130 ms), stat glossary, opt-in freeplay saving with weekly APP/PPS trends, audio metronome and PPS cap, a greedy sparring bot.
- **Coach**: side well that blocks a T-slot, look-ahead over the next bag, dead-board detection.
- Intentionally left out (traps per the research): ST stacking, 4-wide, 20TSD.

## Sourced structure fixtures

**Rule: every structure or setup shape comes from a researched diagram with its source cited. The engine only verifies a sourced shape (`chainSearch` in `src/core/structures.ts`); it never generates or finds one.** If no diagram exists for something, leave it out. Never keep a shape because a search produced it.

Shapes are copied from the diagrams of the Hard Drop wiki (top-down rows, 10 wide, `X` filled). Diagram numbers count the page's diagrams from 0. Every page used, its licence and what was changed are in [SOURCES.md](SOURCES.md).

| Structure | Hard Drop page and diagram | Chain the engine verifies |
| --- | --- | --- |
| TSD | T-Spin Double Overhang Setups, 1 | full 2 |
| TST | T-Spin Triple Overhang Setups, 1 | full 3 |
| STSD | Super T-Spin Double, 10 | full 2, full 2 |
| Triple Double | Triple Double Attack Setups, 0 | full 3, then full 2 |
| Fractal | Fractal, 0 | full 2, full 2 |
| Imperial Cross | Imperial Cross Setups, 0 | full 2, full 2 |
| Kaidan | Kaidan Setups, 6 (stair, Z, O roof) | full 2; the TSD clears the cover and the well reopens |
| Kaidan over a deep well | Donation, 5 ("Z Donation") | full 2 at T (7,5) rotation 2, then the well is quad-ready |

```
TSD            TST             STSD           Triple Double
XXXX......     XXXX......      ..XXXXXXXX     XXXX..XXXX
XXX...XXXX     XXX.......      ...XXXXXXX     XXX...XXXX
XXXX.XXXXX     XXX.XXXXXX      XX.XXXXXXX     XXX.XXXXXX
               XXX..XXXXX      X..XXXXXXX     XXX..XXXXX
               XXX.XXXXXX      X..XXXXXXX     XXX.XXXXXX
                                              XXXX.XXXXX

Fractal        Imperial Cross  Kaidan         Kaidan over a deep well
...XX.....     ..XX......      .....XX...     .....X....
XXXX...XXX     ...XXXXXXX      .....XX...     .....XX...
XXXXX.XXXX     XX.XXXXXXX      XXXXXX...X     .....XX...
XXXX...XXX     X...XXXXXX      XXXXXXX.XX     XXXXXX...X
XXXXX.XXXX     XX.XXXXXXX      XXXXXXXXX.     XXXXXXX.XX
                               XXXXXXXXX.     XXXXXXXXX.
                                              XXXXXXXXX.
                                              XXXXXXXXX.
                                              XXXXXXXXX.
```

Lesson builds take the pieces of a diagram off again: the L and the J of T-Spin Triple Overhang Setups 8 and 2, the J and the Z of Super T-Spin Double 26, and the J of Triple Double Attack Setups 23. The Kaidan lesson starts from the deep well (spin the double, then quad the reopened well). Fractal, Imperial Cross and the practice of STSD and Triple Double start from the ready board, so only the spins remain.

No lesson fixture, so no lesson: STMB Cave, Shachiku Train, Parapet and SZ prop shapes, Cut Copy and DT-STSD. The pages on donations and on two T-spins show the first three and Cut Copy on boards from the Hard Drop wiki.

Values with B2B active and no combo: TSD 5, TST 7, TSS 3, quad 5, non-T mini double 2.

- **TSD**: the default attack.
- **STSD**: two TSDs from one small space, often in mid-game. Needs T pieces soon or it leaves a hole; garbage with its hole in the wrong column breaks it.
- **TST**: a roof over a notch. The roof stays behind and has to be cleared, with a T-spin single for example; sometimes a TSD is better.
- **Triple Double**: a TST first, then a TSD (7 and 5 with B2B and no combo); built over a notch; also called C-Spin, after the C that a J and an L form.
- **Fractal**: one TSD on top of another, among the most common T-spin setups in multiplayer; a risk when the Ts do not come in time.
- **Imperial Cross**: a TST with an extra gap: the first T takes the triple's kick and turns twice more, then a normal TSD. Slow.
- **Donations** (rules from the notes; shapes must come from a cited diagram, then be verified by the two-spin search before shipping): a TSD whose cleared rows include cells placed over a well or hole, leaving the rows underneath untouched so the well reopens. Kaidan: a TSD over the open column beside a stair. STMB Cave: S/Z hung over a 3-wide gap between two equal columns, then an air T-spin under it. Shachiku Train: TSD into TSD, with an S on the ground beside the open column and an L over it. A donation can leave a worse stack than plain stacking.

## Recognition cues (board predicates)

1. TSD slot: `findTsdSlots`.
2. STSD: a 3x3 empty space with a roof on one side and a 1-wide shaft offset one column going 2 rows deeper.
3. TST / TD: a notch (a 3-deep shaft whose middle row is 2 wide, roof two rows above); TD is that with a TSD slot on top.
4. Kaidan: a two-step stair next to a well.
5. STMB: two equal-height columns with an empty 3-wide gap.
6. Dead board: no reachable T-spin, no quad path, none creatable within 2 placements.
7. Overhang from each piece: placements of a type that create cells a T can spin into (`reach().spin`).
8. Forecasting: a slot exists by the time the previewed T arrives.
9. Floating T-spin: a slot whose clear leaves non-full rows beneath it.

## Dig rules as per-placement checks

G = rows containing garbage; h = the hole column of the topmost garbage row.
- `next-hole-blocked`: the lock adds cells in column h above that row without clearing it.
- `cost-lines`: covered cells over garbage holes increase (+n lines to dig).
- `wasted-i`: an I locks, clears no garbage, and garbage exists.
- `hold-fit`: the held or next piece has a placement that clears a garbage row, and this lock covers h instead.
- `own-line`: the lock clears lines, none of them garbage, while garbage exists.
- Metrics: early garbage doubles (locks clearing 2+ garbage rows in the first 20 pieces); efficiency = (sent + dug) / (pieces x 0.4).

## Phases

| # | Phase | Key pieces |
|---|---|---|
| 1 | Position and puzzle core | `core/position.ts`, `core/puzzle.ts`, goals (tspin, spinClear, dig, keepB2b, noFlag, buildSlot), `PuzzleScreen` |
| 2 | Spin finder and structure library | `core/spins.ts` (all reachable T and mini spins), `core/structures.ts` with fixtures, cues and notes |
| 3 | T-spin vision core | `core/placements.ts`, seeded realistic stack generator, question types (findSlot, whichPiece, isDead, forecast) |
| 4 | T-spin vision UI | `VisionScreen` with streak and 3-minute timed runs, saved and gated |
| 5 (done) | Donations | coach exemption for covered cells a reachable spin clears, lesson framework (guided build, recognition, drill), Kaidan/STMB/Shachiku |
| 6 | Structure lessons | STSD, TST, TD/C-Spin, Fractal, Imperial Cross lessons as reference, each pointing to Spin vision. Their random-bag runs were removed: they scored a count nobody plays for |
| 7 | Dig coach | dig flags and metrics above, multi-hole and clean garbage |
| 8 (done) | Season 2 tempo | opener phase, garbage multiplier ramp, reactive opponent, B2B-gap warning |
| 9 (done) | Surge and all-mini drills | `core/decision.ts` break-or-keep scenario pairs scored by realized outcomes under several play styles, mini-spin puzzles, `mini-keeper` drill |
| 10 | Saved logs and harvested puzzles | progress v2 with replayable placement logs, puzzles from your mistakes |
| 11 | Rating and spaced repetition | Glicko per theme, Leitner review queue |
| 12 | Opener side track | mirror, fail-fast, continuation bags, spaced repetition |
| 13 | Handling, glossary, trends | handling wizard, stat explanations, opt-in freeplay saving, weekly trend chart |
| 14 (bot done) | Pacing and sparring | audio metronome, PPS cap (pending); calibrated greedy sparring bot (`core/bot.ts`, `core/calibrate.ts`, `spar` drill, freeplay option) done |

## Coach rebuild

Done:
- Trained search engine
- Coach verdicts
- Results summary
- Best move key
- Spin vision
- Match board drills
- Rank goals and skills home
- Rank bot

## Risks

- Deeper searches (dig optimizer, Surge evaluation) need pruning and short puzzles (6 pieces or fewer).
- The break-or-keep positions are simulated, not sourced: seed-searched boards scored against a scripted opponent, labelled as such everywhere they appear.
- No sourced Surge-release theory: score outcomes against a scripted opponent instead of prescribing rules.
- SRS+ 180 kicks may not mirror; test before shipping mirrored openers.
- Placement logs: about 0.7 MB for 600 sessions of 150 pieces, fits in localStorage.
- Puzzles and spaced repetition are not proven to transfer; the weekly trends in phase 13 measure it.
