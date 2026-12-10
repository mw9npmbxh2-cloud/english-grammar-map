# english-grammar-map

A personal English study site for one user. Static files, no build step, served by Render from the repo root.

| File | What it is | Browser storage |
|---|---|---|
| `index.html` | Landing page with a link to each app. No scripts. | none |
| `grammar-map.html` | Grammar Map (A2–B1 grammar). Moved from `index.html` unchanged. | `grammar_map_v2` |
| `b2-grammar.html` | B2 Grammar Map: 28 rules for B2 First in 4 groups, on the Grammar Map's engine. | `omar_b2_grammar_v1` |
| `b1-training.html` | B1 practice: an exam-style simulator in the B1 Preliminary format (not an official test). | the `omar_b1_*` keys listed below |
| `vocabulary.html` | Vocabulary: 100 word clusters (B1, some B2), five new a day, typed practice, American audio. | `omar_vocab_v1` |

All files share one origin, so the browser keeps the Grammar Map progress after the move. Never rename the storage keys. Each page reads and writes only its own key.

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

**Progress backup** (home screen): “Export progress” saves a JSON file with the keys above from an explicit allowlist (everything except `omar_b1_backup_v1`). “Import progress” checks the file, shows what it holds and asks before it replaces anything; “Cancel” and invalid files change nothing. The page never reads or writes the Grammar Map's storage key.

The same file also carries the progress of the other study apps, each under its own key and copied unchanged: `omar_b2_grammar_v1` (B2 Grammar) and `omar_vocab_v1` (Vocabulary). They are on the allowlist (`BK_APPS`), are checked for shape before an import, and a damaged value stops the whole import. A backup made before these apps existed is still read; it names neither key, so their progress on the device stays as it is. `grammar_map_v2` is never exported or imported.

## Vocabulary

Everything the learner reads is in one JSON block in `vocabulary.html` (`<script type="application/json" id="vocab-data">`).

- `clusters`: 100 entries, 25 for each topic (`hospital`, `work`, `travel`, `daily`). One entry is a cluster: `w` the word or phrase, `pos`, `lv` (B1 or B2), `fam` the word family as `[word, part of speech]`, `col` one or two collocations, `ar` the Arabic meaning in context, `ex` an example with the headword in `{braces}` exactly as in `w`, `ex_ar` its translation, `gap` two gap sentences as `[sentence with the {answer}, short Arabic reason]`, `task` the Arabic prompt of the box where the learner writes his own sentence. The answer of a gap sentence is the headword or a family word of the same cluster, written exactly as on the card.
- `not` lists look-alike words that must never pass as a spelling slip (`would` for `wound`). `near` lists clusters with almost the same meaning: they are never offered as wrong meanings of each other.
- Ids (`h01`, `w07`, …) are what progress is saved under: do not rename or reuse them. A new cluster gets a new id.
- Levels were checked against the open CEFR-J Wordlist 1.5; the levels used are kept in `tests/cefr-levels.json` and the check compares them. A phrase is not in that list: it carries `"est": true`, the page shows `≈` after its level, and the level is an estimate. All meanings, examples and gap sentences were written for this site.
- `upgrades` is the list for "Upgrade my sentence": `{"simple": his sentence, "better": the same sentence with the stronger word in {braces}, "word": cluster id}`. It is empty until the teacher adds real sentences; while it is empty the page shows the five `upgrade_examples`, labelled as examples.

How it works:

- **Everything that counts is checked by the page itself:** the three exercises below. The page cannot correct a free sentence, so a free sentence never gives a right day.
- **My own sentence** (the box "جرّبها" on the word card, not in the lesson): the learner writes a sentence with the word; the page only checks that it has five words or more and the word, a family word of the card or a form of one (`denied`, `ran out of`). It is saved with its day under `sentences` and listed on the card. "انسخ الكل لمعلّمي" in the list copies all sentences as `word | sentence | date` for the teacher, who corrects them. A saved sentence moves a Learning word to Using; it never gives a right day and never makes a word Acquired.
- **Three exercises for every cluster:** (0) the Arabic meaning, type the word; (1) and (2) a gap sentence, type the missing word. A gap sentence asks for the headword or a family word in one of its collocations (`She made a full ___ after the operation.` → `recovery`). The learner sees the sentence, the first letter and the number of letters; no Arabic. After the answer the sentence is shown with the word marked and can be heard; after a wrong answer, or "show me", the short Arabic reason is shown too.
- **Five new clusters a day**, never more. The lesson: read and hear each cluster, a meaning question for each, then the three exercises of each (all meanings first, then the first gap sentences, then the second ones). Words whose meaning question was missed stay in the next day's lesson and do not count as new again. The order is one word from each topic in turn, or one topic first (Settings).
- **A right day:** the three exercises of a cluster answered right at the first try on the same day. The round can be left and continued on the same day; the answers are remembered. A right day moves the cluster one review step up.
- **States:** New → Learning (meaning question right) → Using (one right day, or a saved own sentence) → Acquired (right days on three different days; until then the page shows Using with 1/3, 2/3). There is no teacher's confirm button any more. Days that the teacher confirmed in the first version of the page are kept and count.
- **A wrong first answer:** the exercise comes back once in the same session; the day does not count; the cluster goes one review step down (once a day) and comes back the next day. An Acquired cluster answered wrong goes back to Using and loses its last day, so one more right day makes it Acquired again.
- **Typed answers:** the word itself, or one letter added, missing, changed or swapped in a word of five letters or more with the right first letter. The right spelling is always shown. Another word of the same cluster (`recovery` for `recover`), another word of the list or a listed look-alike is wrong. In a gap sentence the form of the word is part of the question, so a missing or extra final `s`, `d` or `e` is wrong too (`attends` for `attend`).
- **Review:** a cluster comes back 1, 3, 7 and 21 days after a right day, also when it is Acquired. One review holds up to ten clusters (thirty questions); the rest stay on the button.
- **Audio:** the device's own voices (no audio files). Only English voices are listed, in this order: en-US, then en-GB, then other English, and en-NG last of all (it speaks only when it is the only English voice); inside each, Google voices first. "Automatic" takes the first. If the device has no American voice the nearest English voice is used and Settings says so.
- **A voice that stays silent:** the page checks that the voice really started, as the listening audio of `b1-training.html` does. If nothing starts in 3 seconds (6 when the engine says it is busy), or the engine reports an error, the next one is tried: the chosen voice, the best en-US voice, the engine's own en-US voice (no voice object), the best en-GB voice, the best other English voice, en-NG. A voice that stayed silent is skipped for the rest of the visit, so the wait happens once; choosing a voice by hand gives it a new chance. "Test" in Settings says which voice spoke, and when it was not the chosen one. If nothing speaks, Settings says so and the word's speaker button turns red. A stop is sent only when something is playing, and a sentence never goes out less than 150 ms after a stop.

Stored under `omar_vocab_v1`: `{v:1, items:{<id>:{s,n,b,d,r,w,c[,p][,x]}}, voice:{name,rate}, topic, log[, sentences:{<id>:[{t,s}]}], updatedAt}` (`sentences` the learner's own sentences with their day, the last 50 of a word; `s` state 0–3, `n` day first shown, `b` review step, `d` next review day, `r`/`w` right and wrong typed answers, `c` the right days that count for Acquired, `p` the round of a day as `[day, exercises answered right, exercises whose first answer was wrong]`, two bit masks). The key and the shape are those of the first version with one field added (`p`); a save without it is read as it is. `x` was written by the first version only: it is still read, and dropped when a round is finished.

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
node tests/backup-browser.mjs # Export on one device, Import on another: B2 Grammar and Vocabulary progress travel in the file
```

`tests/b1-browser.mjs` answers and checks every practice set at several screen sizes, tests stored progress against a fixture, the audio sequence with a simulated speech engine, the backup and both full tests. `--only=fixture,sets,rules,audio,voice,robust,backup,fulltest` runs some sections; `--shots=DIR` saves screenshots.

The same checks run in GitHub Actions on every pull request and on `main` (`.github/workflows/checks.yml`). The workflow only tests; it deploys nothing.

Passing checks do not prove that an answer key is right, and a headless browser is not a phone: the teacher reviews the keys, and real voices, file download and import are checked by hand on the device.

Nothing is published by a merge alone: the owner deploys by hand.
