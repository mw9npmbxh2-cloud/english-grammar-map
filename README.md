# english-grammar-map

A personal English study site for one user. Static files, no build step, served by Render from the repo root.

| File | What it is | Browser storage |
|---|---|---|
| `index.html` | Landing page with two links. No scripts. | none |
| `grammar-map.html` | Grammar Map (A2–B1 grammar). Moved from `index.html` unchanged. | `grammar_map_v2` |
| `b1-training.html` | B1 practice: an exam-style simulator in the B1 Preliminary format (not an official test). | `omar_b1_trainer_v1`, `omar_b1_w1`, `omar_b1_w2` |

All three files share one origin, so the browser keeps the Grammar Map progress after the move. Never rename the storage keys.

## B1 practice content

Everything the learner reads or hears is in one JSON block in `b1-training.html` (`<script type="application/json" id="b1-content">`). The code holds the exam format only.

- One array of sets per part, named `<paper>_part<number>`: `reading_part4`, `listening_part2`, `writing_part1`, `speaking_part2`, and so on. A part appears on the page only when it has sets.
- To add a set, append it to the part's array with a new `id` (for example `r4-d`). Set ids are what the record is saved under: do not rename or reuse them.
- Gaps are written `{question number}`. `key` is the correct option (index from 0, or the sentence letter in Reading Part 4). `accept` lists every answer accepted for a typed gap. `why_ar` is the Arabic explanation shown after checking. Where `accept` holds two different words, `why_ar` must name each of them (the check fails otherwise).
- Listening Part 3: an answer that repeats a word printed beside the gap ("90 minutes" for "about {14} minutes") is marked correct and gets the note in `repeat_note_ar`. Reading Part 6 stays strict: one word.
- Ready for content with no new code: Reading Parts 1 and 3 and Listening Part 1 (same shape as Listening Parts 2 and 4). Reading Part 2 and Speaking Parts 1, 3 and 4 need a small display function first.

## Checks

Run both before pushing:

```
node tests/check.mjs      # Grammar Map content and answer checker
node tests/b1-check.mjs   # B1 practice content block and Listening Part 3 marking
```

Render auto-deploys every commit on `main`: merging a pull request publishes it.
