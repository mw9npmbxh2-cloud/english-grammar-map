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
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); };
const tap = (page, sel) => page.locator(sel).first().click();
const visible = sel => `${sel}:visible`;
// what the engine was asked to say, read after a stop-and-wait (150 ms) can have passed
const spoken = async (page, wait = 300) => { if (wait) await page.waitForTimeout(wait); return page.evaluate(() => window.__spoken); };
const lastSpoken = async page => (await spoken(page)).pop();
const curWord = page => page.evaluate(() => document.querySelector('#drill-panel .wc-word')?.textContent || '');

// Works through a session: reads every study card, answers meanings and typed questions with `typed(cluster, n)`.
async function runSession(page, { meaning = () => true, typed = c => c.w } = {}) {
  const seen = { study: [], mean: [], type: [] };
  for (let guard = 0; guard < 200; guard++) {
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
      // which word is asked: the hint gives the first letter and the length; the gap or the meaning identifies it
      const info = await page.evaluate(() => ({ q: document.querySelector('#drill-panel .q')?.textContent || '', ar: document.querySelector('#drill-panel .q-ar')?.textContent || '', pat: document.querySelector('#drill-panel .pattern').childNodes[0].textContent }));
      const c = DATA.clusters.find(x => info.ar ? x.ar === info.ar : x.ex.replace(/\{[^}]*\}/, '') === info.q);
      ok(!!c, `typed question could be matched to a cluster (${JSON.stringify(info)})`);
      ok(!new RegExp(`\\b${c.w}\\b`, 'i').test(info.q + ' ' + info.ar), `typed question for ${c.w} does not show the answer`);
      eq(info.pat[0], c.w[0], `letters hint of ${c.w} starts with its first letter`);
      const n = seen.type.filter(x => x === c.id).length; seen.type.push(c.id);
      if (seen.type.length === 1) { await noOverflow(page, 'typed question'); await shot(page, 'vocab-typed-' + (info.ar ? 'meaning' : 'situation')); }
      const val = typed(c, n);
      if (val === null) await tap(page, '#drill-panel [data-act="reveal"]');
      else { await page.fill('#ans', val); await page.keyboard.press('Enter'); }
      await page.waitForSelector('#drill-panel .fb');
      if (seen.type.length === 1) await shot(page, 'vocab-feedback');
      await noOverflow(page, `typed feedback ${c.w}`);
      await tap(page, '#drill-panel [data-act="next"]');
    } else {
      const w = await curWord(page), c = DATA.clusters.find(x => x.w === w);
      seen.study.push(c.id);
      const txt = await page.locator('#drill-panel').innerText();
      for (const part of [c.ar, c.ex_ar, c.col[0], ...c.fam.map(f => f[0])]) ok(txt.includes(part), `study card of ${c.w} shows "${part}"`);
      ok(!(await page.locator('#drill-panel .mysent').count()) && !txt.includes(c.task), `study card of ${c.w}: no writing box in the lesson`);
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
  for (const part of [c.w, c.pos, c.lv, c.ar, 'recovery', ...c.col, c.ex.replace(/[{}]/g, ''), c.ex_ar, c.task]) ok(txt.includes(part), `word card shows "${part}"`);
  eq(await page.locator('#sheet-panel [data-act="confirm"]').count(), 0, 'no teacher button on a new word');
  eq(await page.locator('#sheet-panel .mysent textarea').count(), 1, 'the word card has the writing box');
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

  // ---------- 2. today's lesson: 5 words, study -> meaning -> typed ----------
  await tap(page, visible('[data-act="lesson"]'));
  const seen = await runSession(page);
  eq(seen.study, ['h01', 'w01', 't01', 'd01', 'h02'], 'the lesson studies the first five, one from each topic in turn');
  eq([[...seen.mean].sort(), [...seen.type].sort()], [[...seen.study].sort(), [...seen.study].sort()], 'each word gets one meaning question and one typed question');
  eq(await page.locator('#drill-panel .sum-score').innerText(), '5 / 5', 'summary: five typed right at the first try');
  await shot(page, 'vocab-summary');
  await tap(page, '#drill-panel [data-act="close-drill"]');
  let S = await state(page);
  eq(Object.keys(S.items).sort(), [...seen.study].sort(), 'five words are stored');
  ok(Object.values(S.items).every(r => r.s === 2 && r.b === 1 && r.r === 1 && r.w === 0 && r.c.length === 0), 'all five are Using after a right typed answer');
  eq(await page.locator('#stats .stat b').allInnerTexts(), ['0 / 100', '5', '0', '95'], 'header counts after the lesson');
  ok(/5 \/ 5/.test(await page.locator('#today').innerText()), 'today counter is 5 / 5');
  eq(await page.locator('[data-act="lesson"]').count(), 0, 'no sixth new word today');
  eq(await page.locator('[data-act="review"]').count(), 0, 'nothing to review today');
  eq(await keys(page), [...Object.keys(other), KEY].sort(), 'only the vocabulary key was added');
  const after = await page.evaluate(ks => Object.fromEntries(ks.map(k => [k, localStorage.getItem(k)])), Object.keys(other));
  eq(after, other, 'the other apps\' saved data is unchanged');

  // ---------- 3. the teacher confirms free use ----------
  await tap(page, '.w-row[data-id="h01"]');
  eq(await page.locator('#sheet-panel [data-act="confirm"]').count(), 1, 'a Using word has the teacher button');
  await tap(page, '#sheet-panel [data-act="confirm"]');
  eq((await state(page)).items.h01.c, [], 'the first press only arms the button');
  await tap(page, '#sheet-panel [data-act="confirm"]');
  S = await state(page);
  eq([S.items.h01.c.length, S.items.h01.s], [1, 2], 'second press: one confirmed day, still Using');
  eq(await page.locator('#sheet-panel [data-act="confirm"]').count(), 0, 'one confirmation a day');
  ok((await page.locator('.w-row[data-id="h01"] .st-chip').innerText()).includes('1/3'), 'the list shows 1/3');
  await shot(page, 'vocab-confirm');
  await tap(page, '#sheet-panel [data-act="unconfirm"]');
  eq((await state(page)).items.h01.c, [], 'today\'s confirmation can be taken back');
  await page.keyboard.press('Escape');

  // ---------- 3b. my own sentence on the word card: a family word and an irregular form are accepted ----------
  const msSave = async t => { await page.fill('#sheet-panel .ms-in', t); await tap(page, '#sheet-panel [data-act="ms-save"]'); };
  await tap(page, '.w-row[data-id="h01"]');
  await msSave('I recovered fast.');
  ok(/5 كلمات/.test(await page.locator('#sheet-panel .ms-res').innerText()), 'a sentence under five words is refused with the reason');
  await msSave('I like to eat rice every day.');
  ok(/تحتوي الكلمة/.test(await page.locator('#sheet-panel .ms-res').innerText()) && !(await state(page)).sentences, 'a sentence without the word is refused and not saved');
  await msSave('My father made a full recovery after his operation.');
  eq(await page.locator('#sheet-panel .ms-list li').count(), 1, 'a sentence with a family word (recovery for recover) is saved and listed on the card');
  await noOverflow(page, 'word card with a sentence');
  await shot(page, 'vocab-my-sentence');
  await page.keyboard.press('Escape');
  await tap(page, '.w-row[data-id="d01"]');
  await msSave('He apologized to me for being late.');
  eq(await page.locator('#sheet-panel .ms-list li').count(), 1, 'a sentence with the family verb (apologized for apology) is saved');
  await page.keyboard.press('Escape');
  S = await state(page);
  eq([Object.keys(S.sentences).sort(), S.sentences.h01[0].s, S.items.h01.s, S.items.h01.c], [['d01', 'h01'], 'My father made a full recovery after his operation.', 2, []], 'the sentences are stored; no confirmed day is given');
  ok(/2 جملة/.test(await page.locator('#view-list').innerText()) && await page.locator('[data-act="copy-sent"]').count() === 1, 'the list counts my sentences and offers to copy them');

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

// ---------- 6. the next days: wrong answers, slips, family words, review, Acquired ----------
{
  const T = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
  const start = { v: 1, items: {
    h01: { s: 2, n: T, b: 1, d: T + 1, r: 1, w: 0, c: [T, T + 1] }, w01: { s: 2, n: T, b: 1, d: T + 1, r: 1, w: 0, c: [] }, t01: { s: 2, n: T, b: 1, d: T + 1, r: 1, w: 0, c: [] },
    d01: { s: 1, n: T, b: 0, d: T, r: 0, w: 0, c: [] }, h02: { s: 0, n: T, b: 0, d: T, r: 0, w: 0, c: [] } }, voice: { name: '', rate: 1 }, topic: 'mix', log: {}, updatedAt: 1 };
  const { ctx, page } = await open({ width: 360, height: 740, days: 2, storage: { [KEY]: JSON.stringify(start) } });
  await noOverflow(page, 'first screen (360)');
  eq(await page.locator('#stats .stat b').allInnerTexts(), ['0 / 100', '3', '1', '96'], 'stored progress is shown');
  ok(/\(6\)/.test(await page.locator(visible('[data-act="lesson"]')).innerText()), 'lesson: the open word and five new');
  ok(/\(4\)/.test(await page.locator(visible('[data-act="review"]')).innerText()), 'review: four words due');

  // third confirmed day -> Acquired
  await tap(page, '.w-row[data-id="h01"]');
  await tap(page, '#sheet-panel [data-act="confirm"]'); await tap(page, '#sheet-panel [data-act="confirm"]');
  let S = await state(page);
  eq([S.items.h01.s, S.items.h01.c], [3, [T, T + 1, T + 2]], 'three different days: Acquired');
  eq(await page.locator('#stats .stat b').first().innerText(), '1 / 100', 'header shows one acquired word');
  await page.keyboard.press('Escape');

  // review by typing: a slip, a family word, "show me", a wrong word
  await tap(page, visible('[data-act="review"]'));
  const typed = (c, n) => n > 0 ? c.w : c.id === 'h01' ? 'recovr' : c.id === 'w01' ? 'promotion' : c.id === 't01' ? null : 'sorry';
  const fb = {};
  page.on('domcontentloaded', () => {});
  const grab = async () => { const w = await page.evaluate(() => document.querySelector('#fb .wc-word')?.textContent || ''); if (w && !fb[w]) fb[w] = await page.locator('#fb').innerText(); };
  const obs = setInterval(() => grab().catch(() => {}), 30);
  const seen = await runSession(page, { typed });
  clearInterval(obs);
  eq(seen.type.length, 7, 'three missed words come back once in the same session');
  ok(/recover/.test(fb.recover || '') && /recovr/.test(fb.recover || ''), 'a slip shows what was typed and the right spelling');
  ok(/promotion/.test(fb.promote || '') && /noun/.test(fb.promote || ''), 'a family word is named as family');
  eq(await page.locator('#drill-panel .sum-score').innerText(), '1 / 4', 'summary counts first tries only');
  await tap(page, '#drill-panel [data-act="close-drill"]');
  S = await state(page);
  eq([S.items.h01.b, S.items.h01.d, S.items.h01.s], [2, T + 5, 3], 'the slip counts as right: one step up');
  eq([S.items.w01.b, S.items.w01.d, S.items.w01.x, S.items.w01.s], [0, T + 3, 2, 2], 'family word: wrong, typed right after the answer, back tomorrow');
  eq([S.items.t01.w, S.items.t01.x], [1, 2], '"show me" counts as wrong');
  eq([S.items.d01.s, S.items.d01.x, S.items.d01.d], [1, 2, T + 3], 'a Learning word typed right only after the answer stays Learning');
  eq(S.log[T + 2], [7, 4], 'the day log counts typed answers');

  // lesson with a wrong meaning: the word stays New and comes back tomorrow
  await tap(page, visible('[data-act="lesson"]'));
  const les = await runSession(page, { meaning: c => c.id !== 'h02' });
  eq(les.study, ['h02', 'w02', 't02', 'd02', 'h03', 'w03'], 'the open word first, then five new');
  eq(les.mean.filter(x => x === 'h02').length, 2, 'a wrong meaning is asked once more');
  ok(!les.type.includes('h02'), 'no typed question before the meaning is known');
  await tap(page, '#drill-panel [data-act="close-drill"]');
  S = await state(page);
  eq([S.items.h02.s, S.items.w02.s], [0, 2], 'h02 is still New, the others are Using');
  ok(/\(1\)/.test(await page.locator(visible('[data-act="lesson"]')).innerText()), 'the open word is the only lesson left today');
  await ctx.close();
}

// ---------- 6c. my own sentence for a New word: Using at once; the day still has its five new words ----------
{
  const { ctx, page } = await open();
  const T = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
  const msSave = async t => { await page.fill('#sheet-panel .ms-in', t); await tap(page, '#sheet-panel [data-act="ms-save"]'); };
  await tap(page, '.w-row[data-id="h01"]');
  ok(/جديدة/.test(await page.locator('#sheet-panel .state-box h4').innerText()), 'h01 is New before the sentence');
  await msSave('I recovered fast.');
  ok(/5 كلمات/.test(await page.locator('#sheet-panel .ms-res').innerText()) && await page.evaluate(k => localStorage.getItem(k), KEY) === null, 'a short sentence on a New word is refused and nothing is stored');
  await msSave('I like to eat rice every day.');
  ok(/تحتوي الكلمة/.test(await page.locator('#sheet-panel .ms-res').innerText()) && await page.evaluate(k => localStorage.getItem(k), KEY) === null, 'a sentence without the word is refused and nothing is stored');
  await msSave('He recovered quickly after the operation.');
  eq(await page.locator('#sheet-panel .ms-list li').count(), 1, 'a valid sentence on a New word is saved and listed on the card');
  ok(!/تعلّم معناها/.test(await page.locator('#sheet-panel').innerText()), 'no "learn its meaning first" refusal');
  ok(/أستخدمها/.test(await page.locator('#sheet-panel .state-box h4').innerText()), 'the card shows the word as Using');
  await noOverflow(page, 'word card of a New word with a sentence');
  await shot(page, 'vocab-new-word-sentence');
  await page.keyboard.press('Escape');
  let S = await state(page);
  eq([S.items, S.sentences], [{ h01: { s: 2, n: T, b: 0, d: T, r: 0, w: 0, c: [], e: 1 } }, { h01: [{ t: T, s: 'He recovered quickly after the operation.' }] }], 'stored: Using, never Acquired, with the sentence and its day');
  eq(await page.locator('#stats .stat b').allInnerTexts(), ['0 / 100', '1', '0', '99'], 'header: one word Using, 99 New');
  ok(/0 \/ 5/.test(await page.locator('#today').innerText()), 'today counter is still 0 / 5: the sentence did not use up a new word');
  ok(/\(5\)/.test(await page.locator(visible('[data-act="lesson"]')).innerText()), 'the lesson still has five new words');
  await tap(page, visible('[data-act="lesson"]'));
  const les = await runSession(page);
  eq(les.study, ['w01', 't01', 'd01', 'h02', 'w02'], 'the lesson gives five new words, and the word with a sentence is not one of them');
  await tap(page, '#drill-panel [data-act="close-drill"]');
  ok(/5 \/ 5/.test(await page.locator('#today').innerText()) && await page.locator('[data-act="lesson"]').count() === 0, 'five new words today, no sixth');
  // a sentence for another New word after the lesson: Using, and still no sixth new word
  await tap(page, '.w-row[data-id="t02"]');
  await msSave('The train will depart from platform three.');
  eq(await page.locator('#sheet-panel .ms-list li').count(), 1, 'a second New word takes a sentence after the lesson');
  await page.keyboard.press('Escape');
  S = await state(page);
  eq([S.items.t02.s, S.items.t02.e, Object.keys(S.items).length], [2, 1, 7], 'it is Using; seven words are stored');
  ok(/5 \/ 5/.test(await page.locator('#today').innerText()) && await page.locator('[data-act="lesson"]').count() === 0, 'today counter stays 5 / 5');
  eq(await page.locator('#stats .stat b').allInnerTexts(), ['0 / 100', '7', '0', '93'], 'header: seven Using, 93 New');
  await ctx.close();
  // the next day: five more new words, and neither word with a sentence comes back as new
  const next = await open({ days: 1, storage: { [KEY]: JSON.stringify(S) } });
  ok(/\(5\)/.test(await next.page.locator(visible('[data-act="lesson"]')).innerText()), 'the next day: five new words');
  await tap(next.page, visible('[data-act="lesson"]'));
  const les2 = await runSession(next.page);
  eq(les2.study, ['d02', 'h03', 'w03', 't03', 'd03'], 'the next five in the usual order: t02 (it has a sentence) is passed over, h01 does not come back');
  await next.ctx.close();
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
