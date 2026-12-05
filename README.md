# english-grammar-map

A personal English study site for one user. Static files, no build step, served by Render from the repo root.

| File | What it is | Browser storage |
|---|---|---|
| `index.html` | Landing page with two links. No scripts. | none |
| `grammar-map.html` | Grammar Map (A2–B1 grammar). Moved from `index.html` unchanged. | `grammar_map_v2` |
| `b1-training.html` | B1 Training (reading, listening, speaking, writing practice). | `omar_b1_trainer_v1`, `omar_b1_w1`, `omar_b1_w2` |

All three files share one origin, so the browser keeps the Grammar Map progress after the move. Never rename the storage keys.

Before pushing a change to the Grammar Map, run the content and answer-checker checks:

```
node tests/check.mjs
```

Render auto-deploys every commit on `main`: merging a pull request publishes it.
