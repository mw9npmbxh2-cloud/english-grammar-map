// Browser checks for vocabulary.html (the Vocabulary page) at phone width.
// Needs Playwright with Chromium; it is a test tool, not a dependency of the site.
// Run: node tests/vocab-browser.mjs              (exits 1 on any failure)
//      node tests/vocab-browser.mjs --shots=DIR  also saves screenshots into DIR
// Headless Chromium with a simulated speech engine is not a phone: real voices and the real
// keyboard still need a check by hand on the device.
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHOTS = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
if (SHOTS && !existsSync(SHOTS)) mkdirSync(SHOTS, { recursive: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json' };
const server = createServer((req, res) => {
  let path = decodeURIComponent(req.url.split('?')[0]);
  if (path === '/') path = '/index.html';
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const U = BASE + 'vocabulary.html';

let fails = 0, passed = 0;
const ok = (cond, msg) => { if (cond) passed++; else { fails++; console.log('FAIL  ' + msg); } };
const eq = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${msg}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const html = readFileSync(join(ROOT, 'vocabulary.html'), 'utf8');
const DATA = JSON.parse(html.match(/<script type="application\/json" id="vocab-data">([\s\S]*?)<\/script>/)[1]);
const byId = Object.fromEntries(DATA.clusters.map(c => [c.id, c]));
const KEY = 'omar_vocab_v1';

// A speech engine that records what it is asked to say, and a clock that can be moved by whole days.
// Like a real engine it reports start and end a moment later, and "speaking" while it talks. A voice can be made
// silent (nothing happens), stuck (it says it is speaking but never starts) or failing (it reports an error);
// the key 'engine' stands for a sentence sent without a voice object.
const setup = ({ days, voices, silent = [], stuck = [], failing = [] }) => {
  const shift = days * 864e5, now = Date.now.bind(Date);
  Date.now = () => now() + shift;
  window.__spoken = [];
  const list = voices.map(v => ({ name: v[0], lang: v[1], localService: true, default: false, voiceURI: v[0] }));
  window.__log = [];
  class U { constructor(t) { this.text = t; this.lang = ''; this.rate = 1; this.voice = null; this.onstart = this.onend = this.onerror = null; } }
  let cur = null, timer = 0;
  const synth = { speaking: false, pending: false, getVoices: () => list, addEventListener() {}, removeEventListener() {},
    cancel() {
      window.__log.push(['cancel', Math.round(performance.now())]);
      clearTimeout(timer); const u = cur; cur = null; synth.speaking = false;
      if (u) setTimeout(() => { if (u.onerror) u.onerror({ error: 'interrupted' }); }, 0);   // a real engine reports the interruption to the sentence it dropped
    },
    speak(u) {
      const name = u.voice ? u.voice.name : '', key = name || 'engine';
      window.__log.push(['speak', Math.round(performance.now())]);
      window.__spoken.push({ t: u.text, lang: u.lang, voice: name, rate: u.rate });
      if (silent.includes(key)) return;
      if (stuck.includes(key)) { synth.speaking = true; return; }
      if (failing.includes(key)) { setTimeout(() => { if (u.onerror) u.onerror({ error: 'synthesis-failed' }); }, 0); return; }
      cur = u; synth.speaking = true;
      timer = setTimeout(() => { if (u.onstart) u.onstart({}); timer = setTimeout(() => { if (cur === u) { cur = null; synth.speaking = false; } if (u.onend) u.onend({}); }, 60); }, 20);
    } };
  try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth }); } catch (e) {}
  window.SpeechSynthesisUtterance = U;
};
const VOICES = [['Daniel', 'en-GB'], ['Majed', 'ar-SA'], ['Samantha', 'en-US'], ['Google US English', 'en-US']];

const browser = await chromium.launch();
const errors = [];
async function open({ width = 390, height = 844, days = 0, voices = VOICES, storage = null, silent = [], stuck = [], failing = [] } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: 'ar-SA' });
  await ctx.addInitScript(setup, { days, voices, silent, stuck, failing });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::ERR/.test(m.text())) errors.push(m.text()); });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  if (storage) { await page.goto(BASE + 'tests/cefr-levels.json'); await page.evaluate(s => { for (const k in s) localStorage.setItem(k, s[k]); }, storage); }
  await page.goto(U);
  return { ctx, page };
}
const state = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
const keys = page => page.evaluate(() => Object.keys(localStorage).sort());
const noOverflow = async (page, where) => {
  const r = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, v: window.innerWidth }));
  ok(r.w <= r.v, `${where}: the page is wider than the screen (${r.w} > ${r.v})`);
  const panel = await page.evaluate(() => { const p = [...document.querySelectorAll('.overlay:not([hidden]) .panel')].pop(); return p ? { w: p.scrollWidth, v: p.clientWidth } : null; });
  if (panel) ok(panel.w <= panel.v + 1, `${where}: the open panel scrolls sideways (${panel.w} > ${panel.v})`);
};
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: join(SHOTS, name + '.png') }); } };   // after the panel's fade-in
const tap = (page, sel) => page.locator(sel).first().click();
const visible = sel => `${sel}:visible`;
// what the engine was asked to say, read after a stop-and-wait (150 ms) can have passed
const spoken = async (page, wait = 300) => { if (wait) await page.waitForTimeout(wait); return page.evaluate(() => window.__spoken); };
const lastSpoken = async page => (await spoken(page)).pop();
const curWord = page => page.evaluate(() => document.querySelector('#drill-panel .wc-word')?.textContent || '');

// the answer of exercise k of a cluster: 0 = the headword (from its Arabic meaning), 1 and 2 = the word of a gap sentence
const ansOf = (c, k) => k ? c.gap[k - 1][0].match(/\{([^}]*)\}/)[1] : c.w;
const gapQ = (c, k) => c.gap[k - 1][0].replace(/\{[^}]*\}/, '');
const seen2 = { w05: 0 };
// Works through a session: reads every study card, answers meanings and typed questions with `typed(cluster, n, k)`
// (n = how often this exercise was asked before; null = "show me"). onFb(c, k, n, text) gets the feedback of every typed answer.
async function runSession(page, { meaning = () => true, typed = (c, n, k) => ansOf(c, k), onFb = null } = {}) {
  const seen = { study: [], mean: [], type: [], ex: [] };
  for (let guard = 0; guard < 300; guard++) {
    if (await page.locator('#drill-panel .sum-score').count()) break;
    if (await page.locator('#drill-panel [data-act="opt"]').count()) {
      const w = await curWord(page), c = DATA.clusters.find(x => x.w === w);
      const opts = await page.locator('#drill-panel [data-act="opt"]').evaluateAll(b => b.map(x => x.dataset.o));
      eq([opts.length, new Set(opts).size, opts.includes(c.id)], [4, 4, true], `meaning question for ${c.w}: four different options with the right one`);
      const right = meaning(c, seen.mean.filter(x => x === c.id).length);
      seen.mean.push(c.id);
      await tap(page, `#drill-panel [data-act="opt"][data-o="${right ? c.id : opts.find(o => o !== c.id)}"]`);
      ok(await page.locator(`#drill-panel .fb.${right ? 'good' : 'bad'}`).count() === 1, `meaning feedback for ${c.w}`);
      await tap(page, '#drill-panel [data-act="next"]');
    } else if (await page.locator('#ans').count()) {
      // which word is asked: the Arabic meaning (exercise 0) or a gap sentence (exercise 1 or 2) identifies it
      const info = await page.evaluate(() => ({ q: document.querySelector('#drill-panel .q')?.textContent || '', ar: document.querySelector('#drill-panel .q-ar')?.textContent || '', pat: document.querySelector('#drill-panel .pattern').childNodes[0].textContent, all: document.querySelector('#drill-panel').innerText }));
      let c = null, k = 0;
      if (info.ar) c = DATA.clusters.find(x => x.ar === info.ar);
      else for (const x of DATA.clusters) for (const j of [1, 2]) if (gapQ(x, j) === info.q) { c = x; k = j; }
      ok(!!c, `typed question could be matched to a cluster (${JSON.stringify(info.q || info.ar)})`);
      const ans = ansOf(c, k);
      ok(!new RegExp(`\\b${ans}\\b`, 'i').test(info.q + ' ' + info.ar), `typed question for ${ans} does not show the answer`);
      ok(k === 0 || !info.all.includes(c.ar), `gap question for ${ans} does not show the Arabic meaning`);
      eq([info.pat[0], info.pat.replace(/ /g, '').length], [ans[0], ans.replace(/ /g, '').length], `letters hint of ${ans}: first letter and number of letters`);
      const n = seen.ex.filter(x => x === c.id + ':' + k).length; seen.type.push(c.id); seen.ex.push(c.id + ':' + k);
      const kind = k ? 'gap' : 'meaning';
      if (!seen['shot-' + kind]) { seen['shot-' + kind] = 1; await noOverflow(page, 'typed question (' + kind + ')'); await shot(page, 'vocab-typed-' + kind); }
      const val = typed(c, n, k);
      if (val === null) await tap(page, '#drill-panel [data-act="reveal"]');
      else { await page.fill('#ans', val); await page.keyboard.press('Enter'); }
      await page.waitForSelector('#drill-panel .fb');
      const bad = await page.locator('#drill-panel .fb.bad').count();
      if (k && bad && !seen['shot-why']) { seen['shot-why'] = 1; await shot(page, 'vocab-gap-why'); }
      if (!bad && !seen['shot-fb']) { seen['shot-fb'] = 1; await shot(page, 'vocab-feedback'); }
      if (onFb) onFb(c, k, n, await page.locator('#fb').innerText());
      // a gap sentence: the answer is shown in its sentence; the Arabic reason only after a wrong answer
      if (k) {
        eq(await page.locator('#fb .sent.now mark').allInnerTexts(), [ans], `gap feedback of ${ans} marks the answer in its sentence`);
        eq(await page.locator('#fb .why').count(), bad ? 1 : 0, `gap feedback of ${ans}: the reason is shown only when the answer was wrong`);
        if (bad) ok((await page.locator('#fb .why').innerText()).replace(/\s+/g, ' ').trim() === c.gap[k - 1][1].replace(/\s+/g, ' ').trim() && await page.locator('#fb .why bdi[dir="ltr"]').count() > 0, `gap feedback of ${ans}: the Arabic reason, with its English words kept left-to-right`);
      }
      await noOverflow(page, `typed feedback ${ans}`);
      await tap(page, '#drill-panel [data-act="next"]');
    } else {
      const w = await curWord(page), c = DATA.clusters.find(x => x.w === w);
      seen.study.push(c.id);
      const txt = await page.locator('#drill-panel').innerText();
      for (const part of [c.ar, c.ex_ar, c.col[0], ...c.fam.map(f => f[0])]) ok(txt.includes(part), `study card of ${c.w} shows "${part}"`);
      ok(!(await page.locator('#drill-panel .mysent').count()) && !c.gap.some(g => txt.includes(g[0].replace(/[{}]/g, ''))), `study card of ${c.w}: no writing box in the lesson, and the gap sentences are not shown before they are asked`);
      if (seen.study.length === 1) { await noOverflow(page, 'study card'); await shot(page, 'vocab-study'); }
      await tap(page, '#drill-panel [data-act="next"]');
    }
  }
  return seen;
}

// ---------- 1. first visit: layout, list, storage untouched ----------
{
  const other = { grammar_map_v2: '{"items":{"t1k":{"b":2,"d":20000,"r":2,"w":0}},"sound":true}', omar_b1_trainer_v1: '{"v":2,"sets":{}}', omar_b2_grammar_v1: '{"items":{}}', omar_b1_voice: '{"v":1,"f":"","m":"","rate":1}' };
  const { ctx, page } = await open({ storage: other });
  await noOverflow(page, 'first screen (390)');
  eq(await keys(page), Object.keys(other).sort(), 'opening the page writes nothing');
  eq(await page.locator('.w-row').count(), 100, 'the list shows 100 words');
  eq(await page.locator('.group').count(), 4, 'four topics');
  eq(await page.locator('#stats .stat b').allInnerTexts(), ['0 / 100', '0', '0', '100'], 'all words start as New');
  ok(/0 \/ 5/.test(await page.locator('#today').innerText()), 'today counter starts at 0 / 5');
  eq(await page.locator(visible('[data-act="lesson"]')).count(), 1, 'one visible "today\'s words" button on a phone');
  eq(await page.locator(visible('[data-act="review"]')).count(), 0, 'no review before any word is learned');
  await shot(page, 'vocab-home');

  // a cluster card: every part of the cluster, American audio
  await tap(page, '.w-row[data-id="h01"]');
  const c = byId.h01, txt = await page.locator('#sheet-panel').innerText();
  for (const part of [c.w, c.pos, c.lv, c.ar, 'recovery', ...c.col, c.ex.replace(/[{}]/g, ''), c.ex_ar]) ok(txt.includes(part), `word card shows "${part}"`);
  // the writing box of the card: a sentence is not saved before the meaning is known
  ok(txt.includes(c.task) && await page.locator('#sheet-panel .mysent textarea').count() === 1, 'word card has the writing box with its prompt');
  await page.fill('#sheet-panel .ms-in', 'He recovered quickly after the operation.');
  await tap(page, '#sheet-panel [data-act="ms-save"]');
  ok(/تعلّم معناها أولاً/.test(await page.locator('#sheet-panel .ms-res').innerText()) && await page.evaluate(k => localStorage.getItem(k), KEY) === null, 'a sentence for a word that is not learned yet is not saved, and the page says why');
  eq(await page.locator('[data-act="confirm"], [data-act="unconfirm"]').count(), 0, 'no teacher button');
  await noOverflow(page, 'word card');
  await shot(page, 'vocab-card');
  await tap(page, '#sheet-panel .wc-head [data-act="speak"]');
  await tap(page, '#sheet-panel .ex-line [data-act="speak"]');
  eq(await spoken(page), [{ t: 'recover', lang: 'en-US', voice: 'Google US English', rate: 0.95 }, { t: c.ex.replace(/[{}]/g, ''), lang: 'en-US', voice: 'Google US English', rate: 0.95 }], 'word and example are spoken with the American voice');
  {  // the second press came while the first was speaking: stop, then a short wait, then the new sentence (as b1-training.html does)
    const log = await page.evaluate(() => window.__log), sp = log.filter(x => x[0] === 'speak'), stop = log.filter(x => x[0] === 'cancel').pop();
    ok(sp.length === 2 && sp[1][1] - stop[1] >= 140, 'a sentence sent while another is speaking waits after the stop ' + JSON.stringify(log));
  }
  await page.keyboard.press('Escape');
  ok(await page.locator('#sheet').isHidden(), 'Escape closes the card');
  eq(await keys(page), Object.keys(other).sort(), 'looking at a card writes nothing');

  // ---------- 2. today's lesson: 5 words, study -> meaning -> typed meaning -> two gap sentences each ----------
  await tap(page, visible('[data-act="lesson"]'));
  const seen = await runSession(page);
  const five = ['h01', 'w01', 't01', 'd01', 'h02'];
  eq(seen.study, five, 'the lesson studies the first five, one from each topic in turn');
  eq([...seen.mean].sort(), [...five].sort(), 'each word gets one meaning question');
  eq([...seen.ex].sort(), five.flatMap(id => [0, 1, 2].map(k => id + ':' + k)).sort(), 'each word gets its three typed exercises: the meaning and two gap sentences');
  eq(seen.ex.map(x => x.split(':')[1]).join(''), '000001111122222', 'the meanings first, then the first gap sentences, then the second ones');
  eq(await page.locator('#drill-panel .sum-score').innerText(), '15 / 15', 'summary: fifteen typed right at the first try');
  ok(/انحسب لها اليوم يوم صحيح/.test(await page.locator('#sum-counted').innerText()) && await page.locator('#sum-write').count() === 1, 'summary: the day counts for the five words; the own sentence is the next step');
  await noOverflow(page, 'summary');
  await shot(page, 'vocab-summary');
  await tap(page, '#drill-panel [data-act="close-drill"]');
  const T0 = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
  let S = await state(page);
  eq(Object.keys(S.items).sort(), [...five].sort(), 'five words are stored');
  ok(Object.values(S.items).every(r => r.s === 2 && r.b === 1 && r.r === 3 && r.w === 0 && JSON.stringify(r.c) === JSON.stringify([T0]) && JSON.stringify(r.p) === JSON.stringify([T0, 7, 0]) && r.d === T0 + 1), 'all five are Using with one right day, and come back tomorrow ' + JSON.stringify(S.items.h01));
  eq(await page.locator('#stats .stat b').allInnerTexts(), ['0 / 100', '5', '0', '95'], 'header counts after the lesson');
  ok(/5 \/ 5/.test(await page.locator('#today').innerText()), 'today counter is 5 / 5');
  eq(await page.locator('[data-act="lesson"]').count(), 0, 'no sixth new word today');
  eq(await page.locator('[data-act="review"]').count(), 0, 'nothing to review today');
  eq(await keys(page), [...Object.keys(other), KEY].sort(), 'only the vocabulary key was added');
  const after = await page.evaluate(ks => Object.fromEntries(ks.map(k => [k, localStorage.getItem(k)])), Object.keys(other));
  eq(after, other, 'the other apps\' saved data is unchanged');

  // ---------- 3. the word card counts the right days; no teacher button ----------
  await tap(page, '.w-row[data-id="h01"]');
  const box = (await page.locator('#sheet-panel .state-box').innerText()).replace(/\s+/g, ' ');
  ok(/أيام صحيحة: 1 \/ 3/.test(box) && /بعد يوم/.test(box), 'the card shows 1 / 3 right days and when the word comes back: ' + box);
  eq(await page.locator('#sheet-panel .dots i.on').count(), 1, 'one day is marked');
  eq(await page.locator('#sheet-panel [data-act="confirm"], #sheet-panel [data-act="unconfirm"]').count(), 0, 'no teacher button on a Using word');
  ok((await page.locator('.w-row[data-id="h01"] .st-chip').innerText()).includes('1/3'), 'the list shows 1/3');
  await noOverflow(page, 'word card with days');
  await shot(page, 'vocab-days');

  // ---------- 3b. my own sentence: saved with its day, copied for the teacher, never a right day ----------
  const msSave = async t => { await page.fill('#sheet-panel .ms-in', t); await tap(page, '#sheet-panel [data-act="ms-save"]'); };
  await msSave('I recovered fast.');
  ok(/5 كلمات/.test(await page.locator('#sheet-panel .ms-res').innerText()), 'a sentence under five words is refused with the reason');
  await msSave('I like to eat rice every day.');
  ok(/تحتوي الكلمة/.test(await page.locator('#sheet-panel .ms-res').innerText()) && !(await state(page)).sentences, 'a sentence without the word is refused and not saved');
  await msSave('My father made a full recovery after his operation.');
  eq(await page.locator('#sheet-panel .ms-list li').count(), 1, 'a valid sentence (with a family word) is saved and listed on the card');
  ok((await page.locator('#sheet-panel .ms-list li').innerText()).includes('My father made a full recovery after his operation.'), 'the card shows the saved sentence');
  S = await state(page);
  eq([S.sentences, S.items.h01.s, S.items.h01.c, S.items.h01.p], [{ h01: [{ t: T0, s: 'My father made a full recovery after his operation.' }] }, 2, [T0], [T0, 7, 0]], 'the sentence is stored with its day; the right days are not touched');
  await noOverflow(page, 'word card with a sentence');
  await shot(page, 'vocab-my-sentence');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => { window.__copied = t; return Promise.resolve(); } } }); });
  await tap(page, '[data-act="copy-sent"]');
  await page.waitForFunction(() => window.__copied !== null);
  eq(await page.evaluate(() => window.__copied), 'recover | My father made a full recovery after his operation. | ' + new Date(T0 * 864e5).toISOString().slice(0, 10), 'copy all: word | sentence | date');
  ok(/اننسخت/.test(await page.locator('#copy-msg').innerText()), 'the page says the sentences were copied');
  await page.reload(); await page.waitForSelector('.w-row');
  eq((await state(page)).sentences.h01.length, 1, 'the sentence is still there after a reload');
  ok(/1 جملة/.test(await page.locator('#view-list').innerText()), 'the list counts my sentences');

  // ---------- 4. upgrade my sentence ----------
  await tap(page, '[data-act="view"][data-v="up"]');
  eq(await page.locator('#view-up .up-pair').count(), 5, 'five layout examples');
  eq(await page.locator('#up-demo').count(), 1, 'the examples are labelled as examples');
  eq(await page.locator('#view-up .up-pair .sent.now mark').allInnerTexts(), ['recovered', 'postpone', 'reasonable', 'apology', 'severe'], 'the stronger word is marked');
  ok(await page.locator('#chips').isHidden(), 'filters are hidden in this view');
  await noOverflow(page, 'upgrade view');
  await shot(page, 'vocab-upgrade');
  await tap(page, '#view-up .up-pair [data-act="speak"]');
  eq((await lastSpoken(page)).t, 'I recovered quickly after the operation.', 'the upgraded sentence is spoken without braces');
  await tap(page, '#view-up .up-word button');
  ok((await page.locator('#sheet-panel .wc-word').innerText()) === 'recover', 'the word link opens its card');
  await page.keyboard.press('Escape');
  await tap(page, '[data-act="view"][data-v="list"]');

  // ---------- 5. filters ----------
  await tap(page, '[data-act="filter"][data-k="t"][data-f="travel"]');
  eq(await page.locator('.w-row').count(), 25, 'topic filter: 25 travel words');
  await tap(page, '[data-act="filter"][data-k="s"][data-f="2"]');
  eq(await page.locator('.w-row').evaluateAll(r => r.map(x => x.dataset.id)), ['t01'], 'state filter: the travel word in Using');
  await ctx.close();
}

// ---------- 6. the next days: wrong answers, slips, family words, review, Acquired on the third right day ----------
{
  const T = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
  // a save of the first version of the page: no round, and two days that the teacher confirmed for h01
  const start = { v: 1, items: {
    h01: { s: 2, n: T, b: 1, d: T + 1, r: 1, w: 0, c: [T, T + 1] }, w01: { s: 2, n: T, b: 1, d: T + 1, r: 1, w: 0, c: [] }, t01: { s: 2, n: T, b: 1, d: T + 1, r: 1, w: 0, c: [] },
    d01: { s: 1, n: T, b: 0, d: T, r: 0, w: 0, c: [], x: 1 }, h02: { s: 0, n: T, b: 0, d: T, r: 0, w: 0, c: [] } }, voice: { name: '', rate: 1 }, topic: 'mix', log: {}, updatedAt: 1 };
  const { ctx, page } = await open({ width: 360, height: 740, days: 2, storage: { [KEY]: JSON.stringify(start) } });
  await noOverflow(page, 'first screen (360)');
  eq(await page.locator('#stats .stat b').allInnerTexts(), ['0 / 100', '3', '1', '96'], 'stored progress of the first version is shown');
  eq(await state(page), start, 'and opening the page does not rewrite it');
  ok(/\(6\)/.test(await page.locator(visible('[data-act="lesson"]')).innerText()), 'lesson: the open word and five new');
  ok(/\(4\)/.test(await page.locator(visible('[data-act="review"]')).innerText()), 'review: four words due');
  await tap(page, '.w-row[data-id="h01"]');
  ok(/أيام صحيحة: 2 \/ 3/.test((await page.locator('#sheet-panel .state-box').innerText()).replace(/\s+/g, ' ')) && /ثلاثة تمارين/.test(await page.locator('#st-next').innerText()), 'the older days still count: 2 / 3, three exercises due today');
  await page.keyboard.press('Escape');

  // review: h01 all right (with a spelling slip), w01 a family word, t01 "show me", d01 a wrong word
  await tap(page, visible('[data-act="review"]'));
  const typed = (c, n, k) => n > 0 ? ansOf(c, k)
    : c.id === 'h01' && k === 0 ? 'recovr'
    : c.id === 'w01' && k === 0 ? 'promotion'
    : c.id === 't01' && k === 1 ? null
    : c.id === 'd01' && k === 2 ? 'sorry' : ansOf(c, k);
  const fb = {};
  const seen = await runSession(page, { typed, onFb: (c, k, n, text) => { fb[c.id + ':' + k + ':' + n] = text; } });
  eq(seen.type.length, 15, 'four words, three exercises each, and the three missed ones come back once');
  ok(!seen.ex.some((x, i) => i && seen.ex[i - 1].split(':')[0] === x.split(':')[0] && i < 12), 'the same word is not asked twice in a row');
  ok(/recovr/.test(fb['h01:0:0']) && /recover/.test(fb['h01:0:0']) && /انتبه للإملاء/.test(fb['h01:0:0']), 'a slip shows what was typed and the right spelling');
  ok(/promotion/.test(fb['w01:0:0']) && /noun/.test(fb['w01:0:0']) && /مو صحيح/.test(fb['w01:0:0']), 'a family word is named as family');
  ok(/هذا الجواب/.test(fb['t01:1:0']) && fb['t01:1:0'].includes('luggage') && /ليش؟/.test(fb['t01:1:0']), '"show me" on a gap sentence shows the answer and the reason');
  ok(/مو صحيح/.test(fb['d01:2:0']) && /sorry/.test(fb['d01:2:0']) && fb['d01:2:0'].includes('apology') && /ليش؟/.test(fb['d01:2:0']), 'a wrong word: what was typed, the right answer and the reason');
  ok(/^صحيح/.test(fb['d01:2:1'].trim()) && !/ليش؟/.test(fb['d01:2:1']), 'typed right at the second try: no reason shown');
  eq(await page.locator('#drill-panel .sum-score').innerText(), '9 / 12', 'summary counts first tries only');
  const sum = (await page.locator('#drill-panel').innerText()).replace(/\s+/g, ' ');
  ok(/كلمة واحدة: انحسب لها اليوم يوم صحيح/.test(sum) && /كلمة واحدة صارت «مكتسبة»/.test(sum) && /فيها غلطة، فترجع لك بكرة/.test(sum), 'summary: one word counted and acquired, three come back tomorrow: ' + sum);
  await noOverflow(page, 'review summary (360)');
  await shot(page, 'vocab-review-summary');
  await tap(page, '#drill-panel [data-act="close-drill"]');
  let S = await state(page);
  eq([S.items.h01.s, S.items.h01.c, S.items.h01.b, S.items.h01.d], [3, [T, T + 1, T + 2], 2, T + 5], 'h01: the third right day makes it Acquired; the slip counts as right');
  eq(await page.locator('#stats .stat b').first().innerText(), '1 / 100', 'header shows one acquired word');
  eq([S.items.w01.b, S.items.w01.d, S.items.w01.s, S.items.w01.c, S.items.w01.p], [0, T + 3, 2, [], [T + 2, 7, 1]], 'family word: wrong, the day does not count, back tomorrow');
  eq([S.items.t01.w, S.items.t01.c, S.items.t01.p], [1, [], [T + 2, 7, 2]], '"show me" counts as wrong');
  eq([S.items.d01.s, S.items.d01.d, S.items.d01.p, 'x' in S.items.d01], [1, T + 3, [T + 2, 7, 4], false], 'a Learning word with a wrong first answer stays Learning; the old mark is gone');
  eq(S.log[T + 2], [15, 12], 'the day log counts typed answers');
  eq(await page.locator('[data-act="review"]').count(), 0, 'nothing more to review today');
  await tap(page, '.w-row[data-id="h01"]');
  ok(/جاوبت تمارينها صح في 3 أيام مختلفة/.test((await page.locator('#sheet-panel .state-box').innerText()).replace(/\s+/g, ' ')), 'the card of an acquired word says why');
  await shot(page, 'vocab-acquired');
  await page.keyboard.press('Escape');

  // lesson with a wrong meaning: the word stays New and comes back tomorrow
  await tap(page, visible('[data-act="lesson"]'));
  const les = await runSession(page, { meaning: c => c.id !== 'h02' });
  eq(les.study, ['h02', 'w02', 't02', 'd02', 'h03', 'w03'], 'the open word first, then five new');
  eq(les.mean.filter(x => x === 'h02').length, 2, 'a wrong meaning is asked once more');
  ok(!les.type.includes('h02') && les.type.length === 15, 'no typed question before the meaning is known');
  await tap(page, '#drill-panel [data-act="close-drill"]');
  S = await state(page);
  eq([S.items.h02.s, S.items.w02.s, S.items.w02.c], [0, 2, [T + 2]], 'h02 is still New, the others are Using with one right day');
  ok(/\(1\)/.test(await page.locator(visible('[data-act="lesson"]')).innerText()), 'the open word is the only lesson left today');
  await ctx.close();
}

// ---------- 6b. a round that is left half done goes on from where it stopped, on the same day ----------
{
  const T = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
  const start = { v: 1, items: { d01: { s: 1, n: T, b: 0, d: T, r: 0, w: 0, c: [] }, w05: { s: 3, n: T - 30, b: 3, d: T, r: 9, w: 0, c: [T - 30, T - 29, T - 26] } }, voice: { name: '', rate: 1 }, topic: 'mix', log: {}, updatedAt: 1 };
  const { ctx, page } = await open({ storage: { [KEY]: JSON.stringify(start) } });
  eq(await page.locator('#stats .stat b').allInnerTexts(), ['1 / 100', '0', '1', '98'], 'one acquired word, one Learning');
  await tap(page, visible('[data-act="review"]'));
  ok(/1 \/ 6/.test(await page.locator('#drill-panel .d-count').innerText()), 'two words due: six questions');
  // answer two questions right, then leave
  for (let i = 0; i < 2; i++) {
    const info = await page.evaluate(() => ({ q: document.querySelector('#drill-panel .q')?.textContent || '', ar: document.querySelector('#drill-panel .q-ar')?.textContent || '' }));
    let ans = '';
    for (const x of DATA.clusters) { if (info.ar && x.ar === info.ar) ans = x.w; for (const j of [1, 2]) if (!info.ar && gapQ(x, j) === info.q) ans = ansOf(x, j); }
    await page.fill('#ans', ans); await page.keyboard.press('Enter'); await tap(page, '#drill-panel [data-act="next"]');
  }
  await tap(page, '#drill-panel [data-act="close-drill"]');
  let S = await state(page);
  const bits = n => [0, 1, 2].filter(k => n & (1 << k)).length;
  eq([bits((S.items.d01.p || [0, 0])[1]) + bits((S.items.w05.p || [0, 0])[1]), S.items.d01.c, S.items.w05.c.length], [2, [], 3], 'two answers are remembered; no day is counted yet');
  ok(/\(2\)/.test(await page.locator(visible('[data-act="review"]')).innerText()), 'both words are still in today\'s review');
  await tap(page, visible('[data-act="review"]'));
  ok(/1 \/ 4/.test(await page.locator('#drill-panel .d-count').innerText()), 'the review goes on with the four questions that are left');
  // an acquired word answered wrong: back to Using
  const seen = await runSession(page, { typed: (c, n, k) => c.id === 'w05' && n === 0 && seen2.w05++ === 0 ? 'xxxx' : ansOf(c, k) });
  await tap(page, '#drill-panel [data-act="close-drill"]');
  S = await state(page);
  eq([S.items.d01.s, S.items.d01.c, S.items.d01.d], [2, [T], T + 1], 'd01: the three answers of the day were right: Using, the day counts');
  eq([S.items.w05.s, S.items.w05.c, S.items.w05.b, S.items.w05.d], [2, [T - 30, T - 29], 2, T + 1], 'w05: acquired, then a wrong answer: Using again, one day taken away, back tomorrow');
  eq(await page.locator('#stats .stat b').allInnerTexts(), ['0 / 100', '2', '0', '98'], 'the header follows');
  await ctx.close();
}

// ---------- 7. voice picker, speed, order of new words ----------
{
  const { ctx, page } = await open({ storage: { [KEY]: JSON.stringify({ v: 1, items: {}, voice: { name: 'Gone Voice', rate: 0.85 }, topic: 'mix', log: {}, updatedAt: 1 }) } });
  await tap(page, '[data-act="menu"]');
  await noOverflow(page, 'settings');
  await shot(page, 'vocab-settings');
  eq(await page.locator('#vs-voice option').allInnerTexts(), ['تلقائي (Google US English)', 'Google US English · en-US', 'Samantha · en-US', 'Daniel · en-GB', 'Gone Voice (مو موجود على هذا الجهاز، فالتلقائي يشتغل)'], 'voices: American first, the missing stored voice is kept');
  await tap(page, '[data-act="voice-test"]');
  { const s = await lastSpoken(page); eq([s.voice, s.lang, Math.round(s.rate * 1000)], ['Google US English', 'en-US', 808], 'a missing voice falls back to automatic; speed is used'); }
  eq(await page.textContent('#vs-msg'), 'اشتغل الصوت: Google US English · en-US', 'the test says which voice spoke');
  await page.selectOption('#vs-voice', 'Samantha');
  await page.selectOption('#vs-rate', '1');
  await page.selectOption('#vs-topic', 'travel');
  eq(await page.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); return [s.voice, s.topic]; }, KEY), [{ name: 'Samantha', rate: 1 }, 'travel'], 'voice, speed and topic are stored in the page\'s own key');
  await tap(page, '[data-act="voice-test"]');
  eq((await lastSpoken(page)).voice, 'Samantha', 'the chosen voice speaks');
  eq(await page.textContent('#vs-msg'), 'اشتغل الصوت: Samantha · en-US', 'and the test names it');
  await page.keyboard.press('Escape');
  await tap(page, visible('[data-act="lesson"]'));
  eq(await curWord(page), 'luggage', 'new words start from the chosen topic');
  await ctx.close();
}

// ---------- 8. no American voice, no speech at all, damaged storage ----------
{
  const a = await open({ voices: [['Daniel', 'en-GB']] });
  await tap(a.page, '.w-row[data-id="t01"]'); await tap(a.page, '#sheet-panel .wc-head [data-act="speak"]');
  eq(await lastSpoken(a.page), { t: 'luggage', lang: 'en-GB', voice: 'Daniel', rate: 0.95 }, 'no American voice: the nearest English voice');
  await a.ctx.close();
  const b = await open({ voices: [] });
  await tap(b.page, '.w-row[data-id="t01"]'); await tap(b.page, '#sheet-panel .wc-head [data-act="speak"]');
  eq(await lastSpoken(b.page), { t: 'luggage', lang: 'en-US', voice: '', rate: 0.95 }, 'no voice list yet: asks the engine for en-US');
  await b.ctx.close();
  const c = await open({ storage: { [KEY]: '{not json' } });
  eq(await c.page.locator('#stats .stat b').allInnerTexts(), ['0 / 100', '0', '0', '100'], 'damaged storage: the page starts clean');
  eq(await c.page.evaluate(k => localStorage.getItem(k), KEY), '{not json', 'and does not overwrite it until something is learned');
  await c.ctx.close();
}

// ---------- 8b. a voice that stays silent on the phone: the next voice speaks, and the page says so ----------
{
  const PHONE = [['English Australia', 'en_AU'], ['English Nigeria', 'en_NG'], ['English United Kingdom', 'en_GB'], ['English India', 'en_IN'], ['English United States', 'en_US'], ['Arabic', 'ar_SA']];
  const voicesOf = async (page, wait) => (await spoken(page, wait)).map(x => (x.voice || '(engine)') + ' ' + x.lang);
  const msg = (page, re) => page.waitForFunction(r => new RegExp(r).test((document.querySelector('#vs-msg') || {}).textContent || ''), re, { timeout: 20000 }).then(() => page.textContent('#vs-msg'), () => page.textContent('#vs-msg'));

  // the order of the list on a phone: en-US, en-GB, other English, en-NG last
  const a = await open({ voices: PHONE, silent: ['English United States'] });
  await tap(a.page, '[data-act="menu"]');
  eq(await a.page.locator('#vs-voice option').allInnerTexts(), ['تلقائي (English United States)', 'English United States · en-US', 'English United Kingdom · en-GB', 'English Australia · en-AU', 'English India · en-IN', 'English Nigeria · en-NG'], 'phone voices: en-US, en-GB, other English, en-NG last');
  await noOverflow(a.page, 'settings with phone voices');
  // the American voice object never starts (real timing: 3 seconds), so the engine is asked for en-US without it
  const t0 = Date.now();
  await tap(a.page, '[data-act="voice-test"]');
  eq(await a.page.textContent('#vs-msg'), 'نجرّب الصوت…', 'test: says it is trying');
  eq(await msg(a.page, 'اشتغل'), 'الصوت «English United States» ما اشتغل على هذا الجهاز. اشتغل بداله: صوت الجهاز · en-US', 'a silent voice: the next one speaks and the page says which');
  const took = Date.now() - t0;
  ok(took >= 2900 && took < 6000, 'the silent voice is left after about 3 seconds (' + took + ' ms)');
  eq(await voicesOf(a.page), ['English United States en_US', '(engine) en-US'], 'tried in order: the en-US voice, then the engine\'s own en-US');
  await shot(a.page, 'vocab-voice-fallback');
  // the next press does not wait for the silent voice again
  await a.page.evaluate(() => { window.__spoken.length = 0; });
  await a.page.keyboard.press('Escape');
  await tap(a.page, '.w-row[data-id="t01"]'); await tap(a.page, '#sheet-panel .wc-head [data-act="speak"]');
  eq(await voicesOf(a.page), ['(engine) en-US'], 'the next word goes straight to the voice that works');
  ok(!(await a.page.locator('#sheet-panel .wc-head .spk.mute').count()), 'and its button is not marked silent');
  // choosing a voice by hand gives it a new chance
  await a.page.keyboard.press('Escape');
  await tap(a.page, '[data-act="menu"]');
  await a.page.selectOption('#vs-voice', 'English United Kingdom');
  await a.page.evaluate(() => { window.__spoken.length = 0; });
  await tap(a.page, '[data-act="voice-test"]');
  eq(await msg(a.page, 'اشتغل'), 'اشتغل الصوت: English United Kingdom · en-GB', 'a voice chosen by hand is tried first');
  eq(await voicesOf(a.page), ['English United Kingdom en_GB'], 'only that voice was needed');
  await a.ctx.close();

  // the en-US voice and the engine's en-US both say "speaking" but never start: en-GB speaks (the page's clock is moved by hand)
  const b = await open({ voices: PHONE, stuck: ['English United States', 'engine'] });
  await tap(b.page, '[data-act="menu"]');
  await b.page.clock.install();
  await tap(b.page, '[data-act="voice-test"]');
  await b.page.clock.runFor(5800);
  eq(await voicesOf(b.page, 0), ['English United States en_US'], 'a voice that says it is speaking gets 6 seconds');
  await b.page.clock.runFor(13000);
  eq(await b.page.textContent('#vs-msg'), 'الصوت «English United States» ما اشتغل على هذا الجهاز. اشتغل بداله: English United Kingdom · en-GB', 'stuck en-US voices: en-GB speaks');
  eq(await voicesOf(b.page, 0), ['English United States en_US', '(engine) en-US', 'English United Kingdom en_GB'], 'order of the tries: en-US, engine en-US, en-GB');
  { const log = await b.page.evaluate(() => window.__log); let gap = true;
    for (let i = 1; i < log.length; i++) if (log[i][0] === 'speak' && log[i - 1][0] === 'cancel' && log[i][1] - log[i - 1][1] < 140) gap = false;
    ok(gap && log[0][0] === 'speak', 'no stop is sent to a quiet engine, and every new try waits after its stop ' + JSON.stringify(log)); }
  await b.ctx.close();

  // a voice that reports an error: no waiting at all
  const c = await open({ voices: PHONE, failing: ['English United States'] });
  await tap(c.page, '[data-act="menu"]');
  const t1 = Date.now(); await tap(c.page, '[data-act="voice-test"]');
  eq(await msg(c.page, 'اشتغل'), 'الصوت «English United States» ما اشتغل على هذا الجهاز. اشتغل بداله: صوت الجهاز · en-US', 'a voice that reports an error: the next one speaks');
  ok(Date.now() - t1 < 1500, 'and at once, without the 3 seconds');
  await c.ctx.close();

  // nothing speaks at all: a clear message, and the word button is marked
  const d = await open({ voices: PHONE, silent: PHONE.map(v => v[0]).concat('engine') });
  await tap(d.page, '[data-act="menu"]');
  await d.page.clock.install();
  await tap(d.page, '[data-act="voice-test"]');
  await d.page.clock.runFor(17000);
  eq(await d.page.textContent('#vs-msg'), 'ما اشتغل أي صوت إنجليزي. شيّك على صوت الجوال، وعلى إعدادات «تحويل النص إلى كلام» فيه.', 'no voice speaks: a clear message');
  eq(await voicesOf(d.page, 0), ['English United States en_US', '(engine) en-US', 'English United Kingdom en_GB', 'English Australia en_AU', 'English Nigeria en_NG'], 'every kind was tried, en-NG last, never the Arabic voice');
  await d.page.keyboard.press('Escape');
  await tap(d.page, '.w-row[data-id="t01"]'); await tap(d.page, '#sheet-panel .wc-head [data-act="speak"]');
  await d.page.clock.runFor(17000);
  ok(await d.page.locator('#sheet-panel .wc-head .spk.mute').count() === 1, 'a word that could not be spoken: its button is marked');
  await d.ctx.close();

  // the page is hidden while it waits for a voice: it stops, and no other voice starts later
  const e = await open({ voices: PHONE, silent: ['English United States'] });
  await tap(e.page, '.w-row[data-id="t01"]'); await tap(e.page, '#sheet-panel .wc-head [data-act="speak"]');
  await e.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await e.page.waitForTimeout(3600);
  eq(await voicesOf(e.page), ['English United States en_US'], 'hidden page: the waiting stops, nothing else is spoken');
  await e.ctx.close();

  // only en-NG on the device: it is still used (better than silence)
  const f = await open({ voices: [['English Nigeria', 'en_NG'], ['Arabic', 'ar_SA']] });
  await tap(f.page, '.w-row[data-id="t01"]'); await tap(f.page, '#sheet-panel .wc-head [data-act="speak"]');
  eq(await voicesOf(f.page), ['English Nigeria en_NG'], 'en-NG is used only when it is the only English voice');
  await f.ctx.close();
}

// ---------- 9. wide screen ----------
{
  const { ctx, page } = await open({ width: 1280, height: 800 });
  await noOverflow(page, 'wide screen');
  eq([await page.locator('#dock').isHidden(), await page.locator('#actions [data-act="lesson"]').isVisible()], [true, true], 'wide screen: buttons in the header, no dock');
  await shot(page, 'vocab-wide');
  await ctx.close();
}

ok(errors.length === 0, 'script errors: ' + errors.join(' | '));
await browser.close();
server.close();
console.log(`\n${passed} checks passed, ${fails} failed.`);
process.exit(fails ? 1 : 0);
