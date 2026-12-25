---
name: verify
description: Prove a change to the study pages works before reporting it done. Use after any change to a page, its content or its tests, and before every push.
---

# Verify the study pages

1. **Content and logic** (seconds, always run all four):
   `for t in check b1-check b2-check vocab-check; do node tests/$t.mjs || break; done`
2. **The page you changed, in a real browser at phone width.** Needs Playwright (`export NODE_PATH=$(npm root -g)`):
   - B2 Grammar: `node tests/b2-browser.mjs --shots=/tmp/shots` (about a minute)
   - Vocabulary: `node tests/vocab-browser.mjs --shots=/tmp/shots`
   - B1 practice: `node tests/b1-browser.mjs --only=<section>` while working, the whole file once at the end
   - Anything stored or exported: `node tests/backup-browser.mjs`
3. **Open the screenshots.** Check Arabic next to English, clipped text, and dark and light.
4. **A new question or correction:** answer it yourself without the key, then ask whether a teacher would accept another
   answer. If yes, add it to the accepted answers.
5. **A bug fix starts with a test that fails** without the fix.

## Report
What changed, the last line of each check, screenshots, and what needs a real phone: the device's voices, file download
and import. A passing check does not prove that an answer key is right: list new keys for the owner to review.
