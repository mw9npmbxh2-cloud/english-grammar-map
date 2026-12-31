# english-grammar-map

A personal English study site for one user. Static files, no build step, served by Render from the repo root.

| File | What it is | Browser storage |
|---|---|---|
| `index.html` | Landing page with a link to each app. No scripts. | none |
| `grammar-map.html` | Grammar Map (A2–B1 grammar). Moved from `index.html` unchanged. | `grammar_map_v2` |
| `b2-grammar.html` | B2 Grammar Map: 28 rules for B2 First in 4 groups, on the Grammar Map's engine. | `omar_b2_grammar_v1` |
| `b1-training.html` | B1 practice: an exam-style simulator in the B1 Preliminary format (not an official test). | the `omar_b1_*` keys listed below |
| `vocabulary.html` | Vocabulary: 100 word clusters (B1, some B2), five new a day, typed practice, American audio. | `omar_vocab_v1` |

All files share one origin, so the browser keeps the Grammar Map progress after the move. Never rename the storage keys. Each page reads and writes only its own key; the one exception is the backup on the B1 page, which copies the keys of the other apps out and back in.

**The phone's Back button** (`grammar-map.html`, `b2-grammar.html`, `vocabulary.html`): Back closes the open window (sheet, settings or drill) exactly like its ✕, so a given answer is kept; with nothing open it leaves the page. The page keeps one history step while a window is open and takes it back when the window is closed in any other way. `b1-training.html` handles Back with its own links.

**Restore from text** (Settings of the Grammar Map and B2 Grammar): the text is checked first, then the page asks, with the number of cards in the text and on the device. Nothing is replaced before “استبدل”, and if the browser cannot save, the old progress stays. A text with a card id that the page never had belongs to another page and is refused. The two pages share 255 card ids (rules 1–28) and the same format, so a text that holds only shared ids cannot be told apart. If the browser stops saving, the line at the bottom of the page says so.

## B2 Grammar Map

`b2-grammar.html` is the Grammar Map's engine and look with its own content and its own storage key. It was derived from `grammar-map.html` once; from now on the two files are edited separately, and `grammar-map.html` is not changed by it.

- **Content** (in the page, `BRANCHES`, `TOPICS`, `WHY`): 28 rules in 4 groups: Exam Gaps (7), Core B2 Grammar (11), Accuracy (6), Score Boosters 165+ (4). For every rule the titles, the formula lines with their labels (`f`, `fl`), the key tip (`key`), the first wrong/right example (`fx[0]`) and its Arabic "why" (`WHY[id][0]`) are the owner's draft, word for word; `tests/b2-draft.json` holds that draft and the check compares it. The Arabic explanation (`ex`), six more correction sentences and two quiz questions per rule were written for this site.
- Rule ids (1–28) and the position of a sentence inside `fx` / `qz` are what progress is saved under (`t<id>k`, `t<id>f<i>`, `t<id>q<i>`): add new sentences at the end, do not reorder or reuse.
- **An acceptable sentence is not a mistake** (the teacher's rule). The "wrong" side of a correction must be clearly wrong, not a form that is fine in everyday English ("Neither of the answers are…", "as if she is…"). Where the page teaches the formal form, the everyday form is listed as an accepted answer. `tests/b2-check.mjs` keeps a list of sentences that must never be shown as mistakes.
- A correction sentence can list several accepted answers (`[wrong, [answer shown first, other accepted answers…]]`). A quiz question has three options, the first is the right one.
- **Mastery:** a card counts after it was answered right on 3 different days (`MASTER_B=3`; the days are day 1, the next day, then 3 days later), without help: "show me" counts as a wrong answer. A rule is mastered when 85% of its cards are there and none was wrong in its last review. There is no button that marks a rule as mastered.
- **"أعرفها، اختبرني"** (5 questions, all right at the first try): a pass counts as day 1 of the 3 only. Every card of the rule goes to step 1 and comes back the next day and again 3 days later; only then is the rule mastered. The test is offered while the rule still has cards that were never answered.
- Differences from the Grammar Map besides the content: no A2 / B1 filter, formula lines carry the draft's labels, the voice starts as American (it can be changed in Settings), and there is no cloud copy: progress is on the device, with the page's own backup text in Settings and the site's Export / Import file.

Stored under `omar_b2_grammar_v1`: `{items:{<cardId>:{b,d,r,w[,x]}}, sound, updatedAt, log, theme, voice}`, the same shape as the Grammar Map's record.

## B1 practice content

Everything the learner reads or hears is in one JSON block in `b1-training.html` (`<script type="application/json" id="b1-content">`). The code holds the exam format only.

- One array of sets per part, named `<paper>_part<number>`: `reading_part4`, `listening_part2`, `writing_part1`, `speaking_part2`, and so on. A part appears on the page only when it has sets.
- To add a set, append it to the part's array with a new `id` (for example `r4-d`). Set ids are what the record is saved under: do not rename or reuse them.
- Gaps are written `{question number}`. `key` is the correct option (index from 0, or the sentence letter in Reading Part 4, or the text letter in Reading Part 2). `accept` lists every answer accepted for a typed gap. `why_ar` is the Arabic explanation shown after checking. Where `accept` holds two different words, `why_ar` must name each of them (the check fails otherwise).
- Every scored question written after the first three sets also carries the answer-key audit: `evidence` (the exact phrase in the text or script that gives the answer; the check compares it word for word) and `wrong_ar` (why each other option is wrong). Both are shown after checking.
- Listening Part 3: an answer that repeats a word printed beside the gap ("90 minutes" for "about {14} minutes") is marked correct and gets the note in `repeat_note_ar`. Reading Part 6 stays strict: one word.
- Listening Part 1 options are pictures, drawn by the page as inline SVG: `{"pic":"clock","time":"7:45"}`, `{"pic":"calendar","top":"MAY","big":"12"}`, `{"pic":"tag","big":"45","sub":"riyals"}`, `{"pic":"sign","big":"B2"}`, or `{"pic":"icon","name":"bus"}` with the drawing stored once in `pictures`. Every picture needs `alt`. No image files.
- Writing and Speaking are not scored. Each task has a timer, a `model` answer (shown only when asked for) and a short checklist. A story task has `kind: "story"` and its first `sentence`. Speaking Part 3 prompts are pictures from the same library.
- `tips_ar` holds the short practice tips per part. They are never shown in a full test.

### Sets rule

Every scored part (Reading 1–6, Listening 1–4) has at least three practice sets and exactly one reserved set marked `"full_test": true` (ids `r1-t` … `l4-t`). Reserved sets are used only by the full test: practice navigation, progress, recommendations and practice scores never see them. `tests/b1-check.mjs` fails if a part falls below this.

### Full test

- One Reading paper (32 questions: 5 + 5 + 5 + 5 + 6 + 6, 45 minutes) and one Listening paper (25 questions: 7 + 6 + 6 + 6), built from the reserved sets. No question is used twice.
- A started test stores a snapshot of its set ids, every answer, the position and, for Reading, the **deadline** (not a running timer). It is saved after every answer and every move, and it is resumed after a reload, a closed tab or a browser restart. It is never restarted automatically. At the deadline the test is submitted and locked.
- Listening: the whole paper plays in order, each recording twice, with no pause or replay. If the page is hidden (another app, another tab, screen off) or closed, the audio stops and the test waits; nothing plays on return. After “Continue” the interrupted recording starts again from its beginning as the same play (first or second), so no recording gets a third play, and finished recordings are not repeated. A play counts as finished when its last sentence has been spoken. The answers are kept. There is still no pause, replay or skip button. After the last recording there are two minutes to check, then the test is submitted.
- No feedback of any kind until the end. A full test never writes the practice record.
- Result: the raw score first, then an estimate, always with the label “Approximate practice estimate - not an official Cambridge score.”

Estimate formula (only these anchors are used; between two anchors the estimate moves in a straight line and is rounded to a whole number):

| Paper | Anchors (raw = estimate) | Between the anchors |
|---|---|---|
| Reading /32 | 13 = 120, 23 = 140, 29 = 160 | 13–23: `120 + (raw − 13) × 2` · 23–29: `140 + (raw − 23) × 20 ÷ 6` |
| Listening /25 | 11 = 120, 18 = 140, 23 = 160 | 11–18: `120 + (raw − 11) × 20 ÷ 7` · 18–23: `140 + (raw − 18) × 4` |

Below the first anchor the page says only “below 120”; above the last anchor only “above 160”.

### Listening audio

The page reads the scripts aloud with the browser's own speech engine (no audio files), one sentence at a time.

- **Voice and speed** (home screen, and under the player in practice): a voice for women's lines, a voice for men's lines and a speed. Only English voices are listed, British English first, Google voices first, then other "natural" voices. "Automatic" picks from the same order. A stored voice that the device does not have is kept in the setting and automatic is used.
- **Practice:** Play, Pause, Replay and Skip for every recording, with no limit. Each recording still plays twice by default, as in the exam. Pause stops at the sentence; Continue goes on from that sentence. Replay starts the current recording again; Skip goes to the next recording. When the page is hidden (another app, another tab, screen off) the audio stops and "Continue" is shown on return; the answers stay. Listening again never changes a score: only checking does, and only the first attempt counts.
- **Full test:** every recording twice, no pause, no replay, no skip, always at normal speed. It uses the chosen voices. A hidden page stops the audio and shows “Continue” on return (see “Full test” above).
- The screen is kept awake while audio plays (Screen Wake Lock, where the browser has it).

### Browser storage (never rename, reset or migrate these)

| Key | Holds |
|---|---|
| `omar_b1_trainer_v1` | Practice record: `{v:2, sets:{<setId>:{first:{score,max,at}, reps:[…up to 20], done}}}`. Only the first attempt at a set counts. |
| `omar_b1_w1`, `omar_b1_w2` | Writing drafts of the first email (`w1-a`) and the first article (`w2-a`). |
| `omar_b1_w_<setId>` | Writing drafts of the other tasks. |
| `omar_b1_s_<setId>` | Speaking notes. |
| `omar_b1_fulltest_v1` | Full tests: `{v:1, active:{reading, listening}, attempts:[{paper, startedAt, endedAt, reason, ids, ans, score, max, parts}]}`. Separate from practice. |
| `omar_b1_backup_v1` | Dates of the last export and import on this device. Never exported. |
| `omar_b1_voice` | Listening voice and speed chosen on this device: `{v:1, f, m, rate}` (`f`, `m` = voice names, `''` = automatic). Written only when a choice is made. Never exported. |

**Progress backup** (home screen): “Export progress” saves a JSON file with the keys above from an explicit allowlist (everything except `omar_b1_backup_v1`). “Import progress” checks the file, shows what it holds and asks before it replaces anything; “Cancel” and invalid files change nothing. No other key in the browser is exported or imported.

The same file also carries the progress of the other study apps, each under its own key and copied unchanged: `grammar_map_v2` (Grammar Map), `omar_b2_grammar_v1` (B2 Grammar) and `omar_vocab_v1` (Vocabulary). They are on the allowlist (`BK_APPS`), are checked for shape before an import, and a damaged value stops the whole import. A Grammar Map value is refused only when its page could not use it (`cardOk` in `grammar-map.html`), so cards saved by its older versions pass. An older backup is still read; the progress of an app that it does not name stays as it is on the device.

## Vocabulary

Everything the learner reads is in one JSON block in `vocabulary.html` (`<script type="application/json" id="vocab-data">`).

- `clusters`: 100 entries, 25 for each topic (`hospital`, `work`, `travel`, `daily`). One entry is a cluster: `w` the word or phrase, `pos`, `lv` (B1 or B2), `fam` the word family as `[word, part of speech]`, `col` one or two collocations, `ar` the Arabic meaning in context, `ex` an example with the headword in `{braces}` exactly as in `w`, `ex_ar` its translation, `task` a short task to use the word.
- `not` lists look-alike words that must never pass as a spelling slip (`would` for `wound`). `near` lists clusters with almost the same meaning: they are never offered as wrong meanings of each other.
- Ids (`h01`, `w07`, …) are what progress is saved under: do not rename or reuse them. A new cluster gets a new id.
- Levels were checked against the open CEFR-J Wordlist 1.5; the levels used are kept in `tests/cefr-levels.json` and the check compares them. A phrase is not in that list: it carries `"est": true`, the page shows `≈` after its level, and the level is an estimate. All meanings, examples and tasks were written for this site.
- `upgrades` is the list for "Upgrade my sentence": `{"simple": his sentence, "better": the same sentence with the stronger word in {braces}, "word": cluster id}`. It is empty until the teacher adds real sentences; while it is empty the page shows the five `upgrade_examples`, labelled as examples.

How it works:

- **Five new clusters a day**, never more. The lesson: read and hear each cluster, then a meaning question for each, then type each word. Words whose meaning question was missed stay in the next day's lesson and do not count as new again. The order is one word from each topic in turn, or one topic first (Settings).
- **States:** New → Learning (meaning question right) → Using (typed right at the first try of a day, with the page's help: the gapped example or the meaning, the first letter and the number of letters) → Acquired (the teacher presses "confirm" on three different days after free use; until then the page shows Using with 1/3, 2/3). A confirmation can be taken back on the same day.
- **My own sentence** (the box "جرّبها" on the word card, not in the lesson): a sentence of five words or more with the word, a family word of the card or a form of one (`denied`, `ran out of`). The page does not correct it; "انسخ الكل لمعلّمي" copies all sentences as `word | sentence | date` for the teacher. It can be written for any word. A valid sentence makes a New or Learning word Using, never Acquired. A word that no lesson has shown yet comes in marked `e:1`: it is not one of the day's five new words, a lesson never gives it as new, and its typed review is due the same day.
- **Typed answers:** the word itself, or one letter added, missing, changed or swapped in a word of five letters or more with the right first letter. The right spelling is always shown. A family word (`recovery` for `recover`), another word of the list or a listed look-alike is wrong.
- **Review:** a typed word comes back after 1, 3, 7 and 21 days. A wrong answer moves it one step down and brings it back the same day; typing it right only after the answer was shown does not count as a step.
- **Audio:** the device's own voices (no audio files). Only English voices are listed, in this order: en-US, then en-GB, then other English, and en-NG last of all (it speaks only when it is the only English voice); inside each, Google voices first. "Automatic" takes the first. If the device has no American voice the nearest English voice is used and Settings says so.
- **A voice that stays silent:** the page checks that the voice really started, as the listening audio of `b1-training.html` does. If nothing starts in 3 seconds (6 when the engine says it is busy), or the engine reports an error, the next one is tried: the chosen voice, the best en-US voice, the engine's own en-US voice (no voice object), the best en-GB voice, the best other English voice, en-NG. A voice that stayed silent is skipped for the rest of the visit, so the wait happens once; choosing a voice by hand gives it a new chance. "Test" in Settings says which voice spoke, and when it was not the chosen one. If nothing speaks, Settings says so and the word's speaker button turns red. A stop is sent only when something is playing, and a sentence never goes out less than 150 ms after a stop.

Stored under `omar_vocab_v1`: `{v:1, items:{<id>:{s,n,b,d,r,w,c[,x][,e]}}, voice:{name,rate}, topic, log[, sentences:{<id>:[{t,s}]}], updatedAt}` (`s` state 0–3, `n` day first shown, `b` review step, `d` next review day, `r`/`w` right and wrong typed answers, `c` the days the teacher confirmed, `e:1` the word came in by the learner's own sentence and not by a lesson; `sentences` the learner's own sentences with their day, the last 50 of a word).

## Checks

Run before pushing:

```
node tests/check.mjs        # Grammar Map content and answer checker
node tests/b2-check.mjs     # B2 Grammar: 28 rules against the owner's draft, answer lists, 3-day mastery, test-out = day 1, storage key
node tests/b1-check.mjs     # B1 practice: every key, evidence phrase, sets rule, full-test blueprint and estimate, marking, backup format
node tests/b1-browser.mjs   # B1 practice in headless Chromium (needs Playwright; a test tool, not a dependency of the site)
node tests/vocab-check.mjs  # Vocabulary: every cluster, levels against the CEFR-J snapshot, typed-answer rules, states, storage key
node tests/vocab-browser.mjs # Vocabulary in headless Chromium at phone width (needs Playwright)
node tests/b2-browser.mjs   # B2 Grammar in headless Chromium at phone width (needs Playwright)
node tests/backup-browser.mjs # Export on one device, Import on another: the progress of all four apps travels in the file
node tests/pages-browser.mjs # Back button, restore from text, "not saved" line, way home and landing page, at 360, 390 and 673 px, light and dark
```

`tests/b1-browser.mjs` answers and checks every practice set at several screen sizes, tests stored progress against a fixture, the audio sequence with a simulated speech engine, the backup and both full tests. `--only=fixture,sets,rules,audio,voice,robust,backup,fulltest` runs some sections; `--shots=DIR` saves screenshots.

The same checks run in GitHub Actions on every pull request and on `main` (`.github/workflows/checks.yml`). The workflow only tests; it deploys nothing.

Passing checks do not prove that an answer key is right, and a headless browser is not a phone: the teacher reviews the keys, and real voices, file download and import are checked by hand on the device.

Nothing is published by a merge alone: the owner deploys by hand.
