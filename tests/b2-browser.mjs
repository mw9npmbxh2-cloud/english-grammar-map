// Browser checks for b2-grammar.html (the B2 Grammar Map) at phone width.
// Needs Playwright with Chromium; it is a test tool, not a dependency of the site.
// Run: node tests/b2-browser.mjs              (exits 1 on any failure)
//      node tests/b2-browser.mjs --shots=DIR  also saves screenshots into DIR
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
const U = BASE + 'b2-grammar.html';
const KEY = 'omar_b2_grammar_v1';

let fails = 0, passed = 0;
const ok = (cond, msg) => { if (cond) passed++; else { fails++; console.log('FAIL  ' + msg); } };
const eq = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${msg}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// the page's own rules, read from the file
const html = readFileSync(join(ROOT, 'b2-grammar.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const dataSrc = script.slice(script.indexOf('const BRANCHES=['), script.indexOf('/* ---------- أدوات'));
const { BRANCHES, TOPICS, WHY } = new Function(dataSrc + '\nreturn {BRANCHES,TOPICS,WHY};')();
const rule = id => TOPICS.find(t => t.id === id);
const cardIds = id => ['t' + id + 'k'].concat(rule(id).fx.map((_, i) => 't' + id + 'f' + i), rule(id).qz.map((_, i) => 't' + id + 'q' + i));

// A speech engine that records what it is asked to say, and a clock that can be moved by whole days.
const setup = ({ days, voices }) => {
  const shift = days * 864e5, now = Date.now.bind(Date);
  Date.now = () => now() + shift;
  window.__spoken = [];
  const list = voices.map(v => ({ name: v[0], lang: v[1], localService: true, default: false, voiceURI: v[0] }));
  class U { constructor(t) { this.text = t; this.lang = ''; this.rate = 1; this.voice = null; } }
  const synth = { speaking: false, pending: false, getVoices: () => list, cancel() {}, addEventListener() {}, removeEventListener() {},
    speak(u) { window.__spoken.push({ t: u.text, lang: u.lang, voice: u.voice ? u.voice.name : '' }); } };
  try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth }); } catch (e) {}
  window.SpeechSynthesisUtterance = U;
};
const VOICES = [['Daniel', 'en-GB'], ['Majed', 'ar-SA'], ['Samantha', 'en-US']];
// what the other pages keep on the same device: must come out of every run byte for byte
const OTHERS = {
  grammar_map_v2: JSON.stringify({ items: { t1k: { b: 2, d: 20000, r: 2, w: 0 }, t1f0: { b: 0, d: 20000, r: 0, w: 1, x: 1 } }, sound: true, updatedAt: 5, log: {}, theme: null, voice: 'gb' }),
  omar_b1_trainer_v1: JSON.stringify({ v: 2, sets: { 'r1-a': { first: { score: 4, max: 5, at: 1 } } } }),
  omar_b1_w1: 'A draft that belongs to the B1 page.',
  omar_vocab_v1: JSON.stringify({ v: 1, items: { h01: { s: 1, n: 20000, b: 1, d: 20001, r: 1, w: 0, c: [] } }, voice: { name: '', rate: 0.85 }, topic: 'hospital', log: {}, updatedAt: 3 }),
};

const browser = await chromium.launch();
const errors = [];
async function open({ width = 390, height = 844, days = 0, storage = null, voices = VOICES, others = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 900, isMobile: width < 900, locale: 'ar-SA' });
  await ctx.addInitScript(setup, { days, voices });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());   // the page must work without the web fonts
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + 'tests/cefr-levels.json');   // same origin, no app code: a place to seed storage first
  await page.evaluate(([o, k, s]) => { for (const x of Object.keys(o)) localStorage.setItem(x, o[x]); if (s) localStorage.setItem(k, s); }, [others ? OTHERS : {}, KEY, storage]);
  await page.goto(U);
  await page.waitForSelector('.leaf');
  return { ctx, page };
}
const store = p => p.evaluate(() => { const o = {}; for (const k of Object.keys(localStorage).sort()) o[k] = localStorage.getItem(k); return o; });
const state = async p => JSON.parse((await store(p))[KEY] || 'null');
const today = p => p.evaluate(() => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5));
const overflow = p => p.evaluate(() => {
  const W = document.documentElement.clientWidth, bad = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('[hidden]') || el.closest('svg')) continue;
    // a strip that scrolls sideways on purpose (the filter chips) may hold items past the edge
    let sc = false; for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowX)) { sc = true; break; }
    if (sc) continue;
    const r = el.getBoundingClientRect();
    if (r.width && (r.right > W + 1 || r.left < -1)) bad.push(el.tagName + '.' + String(el.className).slice(0, 30) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
  }
  return { W, sw: document.documentElement.scrollWidth, bad: bad.slice(0, 5) };
});
const noOverflow = async (p, where) => { const o = await overflow(p); ok(!o.bad.length && o.sw <= o.W, `${where}: horizontal overflow ${JSON.stringify(o)}`); };
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(450); await p.screenshot({ path: join(SHOTS, name + '.png') }); } };   // let the panel finish sliding in
const text = (p, sel) => p.locator(sel).first().innerText();
const openRule = async (p, id) => { await p.click(`.leaf[data-t="${id}"]`); await p.waitForSelector('#sheet:not([hidden]) .p-head'); };

// Answer the card on screen. how: 'right' | 'wrong' | 'reveal'. Returns the card id.
async function answer(p, how = 'right') {
  if (await p.locator('#drill-panel .badline').count()) {
    const bad = await text(p, '#drill-panel .badline');
    const t = TOPICS.find(t => t.fx.some(x => x[0] === bad)), i = t.fx.findIndex(x => x[0] === bad);
    if (how === 'reveal') await p.click('[data-act="reveal"]');
    else { await p.fill('#ans', how === 'right' ? [].concat(t.fx[i][1])[0] : bad + ' and this is not the answer'); await p.click('[data-act="check"]'); }
    await p.waitForSelector('#fb .fb');
    await p.click('[data-act="next"]');
    return 't' + t.id + 'f' + i;
  }
  if (await p.locator('#drill-panel .q').count()) {
    const q = await text(p, '#drill-panel .q');
    const t = TOPICS.find(t => t.qz.some(x => x[0] === q)), i = t.qz.findIndex(x => x[0] === q);
    await p.click(`.opt[data-o="${how === 'right' ? 0 : 1}"]`);
    await p.waitForSelector('#fb .fb');
    await p.click('[data-act="next"]');
    return 't' + t.id + 'q' + i;
  }
  const en = await text(p, '#drill-panel .k-en');
  const t = TOPICS.find(t => t.en === en);
  await p.click('[data-act="k-show"]');
  await p.click(how === 'right' ? '[data-act="k-yes"]' : '[data-act="k-no"]');
  return 't' + t.id + 'k';
}
const atSummary = p => p.locator('#drill-panel .sum-score').count();
async function runAll(p, how = 'right', max = 60) { const ids = []; while (!(await atSummary(p)) && max--) ids.push(await answer(p, how)); return ids; }

// ============================================================================
// 1. Home at phone widths: 28 rules in 4 groups, all new, nothing wider than the screen
// ============================================================================
for (const [width, height] of [[390, 844], [360, 740], [1280, 900]]) {
  const { ctx, page: p } = await open({ width, height });
  eq(await p.locator('.leaf').count(), 28, `home ${width}: 28 rules on the map`);
  eq(await p.locator('.bnode .b-en').allInnerTexts(), BRANCHES.map(b => b.en), `home ${width}: the 4 groups in order`);
  eq((await p.locator('.bnode .b-count').allInnerTexts()).map(s => s.replace(/\s/g, '')), ['0/7', '0/11', '0/6', '0/4'], `home ${width}: group sizes, nothing mastered`);
  eq(await p.locator('.leaf.st-new').count(), 28, `home ${width}: every rule starts as new`);
  eq(await p.locator('.st-chip.ok').count(), 0, `home ${width}: no rule is shown as mastered`);
  ok(/0\s*\/\s*28/.test(await text(p, '#hero-main')), `home ${width}: the header counts 0 / 28 mastered`);
  eq(await p.locator('.leaf .leaf-txt .en').allInnerTexts(), TOPICS.map(t => t.en), `home ${width}: rule titles in the draft's order`);
  ok(!(await p.locator('[data-f="A2"], [data-f="B1"]').count()), `home ${width}: no A2 / B1 filter here`);
  await noOverflow(p, `home ${width}`);
  await shot(p, `b2-home-${width}`);
  if (width === 390) {
    // nothing is written before the first answer, and the other pages' data is not read into this one
    eq(Object.keys(await store(p)), Object.keys(OTHERS).sort(), 'home: opening the page writes nothing');
    await p.fill('#search', 'wish'); await p.waitForTimeout(250);
    eq(await p.locator('.leaf').evaluateAll(a => a.map(e => +e.dataset.t)), [11], 'search: "wish" finds rule 11');
    await p.fill('#search', 'السببية'); await p.waitForTimeout(250);
    eq(await p.locator('.leaf').evaluateAll(a => a.map(e => +e.dataset.t)), [4], 'search: Arabic title finds rule 4');
    await p.fill('#search', ''); await p.waitForTimeout(250);
    await p.click('[data-act="view"][data-v="err"]');
    await noOverflow(p, 'progress view (empty)'); await shot(p, 'b2-progress-empty');
    await p.click('[data-act="view"][data-v="map"]');
    await p.click('[data-act="menu"]'); await p.waitForSelector('#menu:not([hidden])');
    ok(/أمريكي/.test(await text(p, '[data-act="voice"]')), 'settings: the voice starts as American');
    await noOverflow(p, 'settings'); await shot(p, 'b2-settings');
    await p.click('[data-act="close-menu"]');
  }
  await ctx.close();
}

// ============================================================================
// 2. Every rule card: the draft's content, 2 mistakes with "why", no self-tick button
// ============================================================================
{
  const { ctx, page: p } = await open({ width: 360, height: 740 });
  for (const t of TOPICS) {
    await openRule(p, t.id);
    const R = `rule ${t.id}`;
    eq(await text(p, '#sheet-panel h2'), t.en, `${R}: English title`);
    eq(await text(p, '#sheet-panel .p-ar'), t.ar, `${R}: Arabic title`);
    eq(await p.locator('#sheet-panel .f-row code').allInnerTexts(), t.f, `${R}: formula lines`);
    eq(await p.locator('#sheet-panel .f-row .f-tag').allInnerTexts(), t.fl.map(x => x[0]), `${R}: formula labels`);
    eq(await p.locator('#sheet-panel .pair').count(), 2, `${R}: two common mistakes`);
    eq(await p.locator('#sheet-panel .pair .why').count(), 2, `${R}: each mistake has its "why"`);
    const firstWrong = (await p.locator('#sheet-panel .pair .sent.was').first().innerText()).replace(/^✕\s*/, '').replace(/\s+/g, ' ').trim();
    eq(firstWrong, t.fx[0][0], `${R}: the first mistake is the draft's example`);
    const acts = await p.locator('#sheet-panel button').evaluateAll(a => a.map(b => b.dataset.act));
    eq(acts.filter(a => a !== 'speak').sort(), ['close-sheet', 'drill-topic', 'test-out'], `${R}: the card's buttons (no "mastered" tick, no reset before the first answer)`);
    ok(/جديد/.test(await text(p, '#sheet-panel .st-chip')) && /0%/.test(await text(p, '#sheet-panel .meter')), `${R}: starts as new at 0%`);
    await noOverflow(p, `${R} card`);
    if (t.id === 1 || t.id === 7 || t.id === 15) await shot(p, `b2-card-${t.id}`);
    await p.click('[data-act="close-sheet"]');
  }
  eq(await state(p), null, 'reading the cards writes nothing');
  await ctx.close();
}

// ============================================================================
// 3. "أعرفها، اختبرني": a pass is day 1 of 3; the rule comes back on two more days
// ============================================================================
let saved;
{
  const { ctx, page: p } = await open();
  const t0 = await today(p);
  await openRule(p, 4);
  await p.click('[data-act="test-out"]');
  ok(/1 \/ 5/.test(await text(p, '#drill-panel .d-count')), 'test: 5 questions');
  await noOverflow(p, 'test question'); await shot(p, 'b2-test-question');
  const asked = await runAll(p);
  eq(asked.length, 5, 'test: 5 cards asked');
  ok(/5 \/ 5/.test(await text(p, '#drill-panel .sum-score')), 'test: 5 / 5 on the first try');
  ok(/اليوم الأول من ثلاثة/.test(await text(p, '#drill-panel .verdict')), 'test: the result says "day 1 of 3": ' + await text(p, '#drill-panel .verdict'));
  ok(/ما انحسبت متقنة/.test(await text(p, '#drill-panel')) && /يومين مختلفين/.test(await text(p, '#drill-panel')), 'test: the result says the rule is not mastered and comes back on two more days');
  await noOverflow(p, 'test result'); await shot(p, 'b2-test-pass');
  await p.click('[data-act="close-drill"]');
  let S = await state(p);
  eq(cardIds(4).map(id => S.items[id] && [S.items[id].b, S.items[id].d - t0]), cardIds(4).map(() => [1, 1]), 'test: every card of the rule is on step 1 and due tomorrow');
  eq(Object.keys(S.items).length, 10, 'test: only this rule\'s cards were written');
  ok(/0\s*\/\s*28/.test(await text(p, '#hero-main')), 'test: still 0 / 28 mastered after a pass');
  ok(!(await p.locator('.leaf[data-t="4"] .st-chip.ok').count()) && /33%/.test(await text(p, '.leaf[data-t="4"] .st-chip')), 'test: the rule shows 33%, not "mastered"');
  await openRule(p, 4);
  eq(await p.locator('#sheet-panel [data-act="test-out"]').count(), 0, 'test: the test is not offered again once every card has been answered');
  ok(/قيد التعلّم/.test(await text(p, '#sheet-panel .st-chip')), 'test: the card says "learning"');
  // drilling the rule again the same day does not add a day
  await p.click('[data-act="drill-topic"]'); await runAll(p); await p.click('[data-act="close-drill"]');
  S = await state(p);
  eq(cardIds(4).map(id => S.items[id].b), cardIds(4).map(() => 1), 'same day: more right answers do not add a second day');
  saved = JSON.stringify(S);
  eq(Object.keys(await store(p)).sort(), Object.keys(OTHERS).concat(KEY).sort(), 'storage: the only new key is ' + KEY);
  await ctx.close();
}
{
  // the next day: the rule is back for review
  const { ctx, page: p } = await open({ days: 1, storage: saved });
  ok(/راجع/.test(await text(p, '.leaf[data-t="4"] .st-chip.due')), 'day 2: the rule is back for review');
  await p.click('#dock [data-act="review"]');
  eq((await runAll(p)).length, 10, 'day 2: all 10 cards are reviewed');
  await p.click('[data-act="close-drill"]');
  ok(/0\s*\/\s*28/.test(await text(p, '#hero-main')) && !(await p.locator('.st-chip.ok').count()), 'day 2: still not mastered after the second day');
  const S = await state(p), t = await today(p);
  eq(cardIds(4).map(id => [S.items[id].b, S.items[id].d - t]), cardIds(4).map(() => [2, 3]), 'day 2: step 2, next review in 3 days');
  saved = JSON.stringify(S);
  await ctx.close();
}
{
  // two days later nothing is due yet; on the third review day the rule is mastered
  let { ctx, page: p } = await open({ days: 3, storage: saved });
  eq(await p.locator('#dock [data-act="review"]').count(), 0, 'between reviews: nothing is due');
  await ctx.close();
  ({ ctx, page: p } = await open({ days: 4, storage: saved }));
  await p.click('#dock [data-act="review"]');
  await runAll(p); await p.click('[data-act="close-drill"]');
  ok(/1\s*\/\s*28/.test(await text(p, '#hero-main')), 'day 3: the rule is mastered after the third different day');
  eq(await p.locator('.leaf[data-t="4"] .st-chip.ok').count(), 1, 'day 3: the rule shows "mastered"');
  await noOverflow(p, 'home with a mastered rule'); await shot(p, 'b2-home-mastered');
  await ctx.close();
}

// ============================================================================
// 4. A failed test, "show me", wrong answers: no credit
// ============================================================================
{
  const { ctx, page: p } = await open();
  const t0 = await today(p);
  await openRule(p, 5);
  await p.click('[data-act="test-out"]');
  const first = await answer(p, 'wrong');
  const rest = await runAll(p);
  ok(/لسا ما ثبتت/.test(await text(p, '#drill-panel .verdict')), 'failed test: the result says not yet');
  await p.click('[data-act="close-drill"]');
  let S = await state(p);
  eq(Object.keys(S.items).sort(), [first].concat(rest).sort(), 'failed test: only the 5 asked cards are recorded');
  eq([S.items[first].b, S.items[first].w, S.items[first].x, S.items[first].d - t0], [0, 1, 1, 0], 'failed test: the missed card is due today');
  await openRule(p, 5);
  eq(await p.locator('#sheet-panel [data-act="test-out"]').count(), 1, 'failed test: the test can be taken again');
  // "show me" is counted as a wrong answer
  await p.click('[data-act="close-sheet"]'); await openRule(p, 6);
  await p.click('[data-act="drill-topic"]');
  eq(await answer(p, 'right'), 't6k', 'drill: starts with the rule card');
  const revealed = await answer(p, 'reveal');
  S = await state(p);
  eq([S.items[revealed].b, S.items[revealed].w, S.items[revealed].x], [0, 1, 1], '"show me" counts as wrong: no step, due today');
  // a typed wrong answer shows the correction and the Arabic "why"
  const bad = await text(p, '#drill-panel .badline').catch(() => '');
  if (bad) {
    await p.fill('#ans', bad + ' no'); await p.click('[data-act="check"]'); await p.waitForSelector('#fb .fb.bad');
    ok(await p.locator('#fb .why').count() === 1 && await p.locator('#fb .sent.now').count() === 1, 'wrong answer: correction and "why" are shown');
    await noOverflow(p, 'feedback'); await shot(p, 'b2-feedback');
    await p.click('#fb [data-act="speak"]');
    const said = await p.evaluate(() => window.__spoken.slice(-1)[0]);
    eq([said.lang, said.voice], ['en-US', 'Samantha'], 'speech: American voice by default');
    await p.click('[data-act="next"]');
  }
  await p.click('[data-act="close-drill"]');
  ok(/0\s*\/\s*28/.test(await text(p, '#hero-main')), 'no rule is mastered after wrong answers');
  await p.click('[data-act="view"][data-v="err"]');
  ok(await p.locator('#view-err .err-row').count() >= 2, 'progress view lists the rules with mistakes');
  await noOverflow(p, 'progress view'); await shot(p, 'b2-progress');
  // quick diagnostic: one sentence from 12 rules not seen yet
  await p.click('[data-act="view"][data-v="map"]');
  await p.click('[data-act="diag"]');
  ok(/1 \/ 12/.test(await text(p, '#drill-panel .d-count')), 'diagnostic: 12 sentences');
  await p.click('[data-act="close-drill"]');
  // backup text inside the page: copy, wipe, paste back
  const before = (await store(p))[KEY];
  await p.click('[data-act="menu"]');
  const backup = await p.inputValue('#backup');
  await p.evaluate(k => localStorage.removeItem(k), KEY); await p.reload(); await p.waitForSelector('.leaf');
  eq(await p.locator('.leaf.st-new').count(), 28, 'backup text: after a wipe the map is empty');
  await p.click('[data-act="menu"]'); await p.fill('#backup', backup); await p.click('[data-act="import-backup"]'); await p.click('[data-act="restore-yes"]');
  eq(JSON.parse((await store(p))[KEY]).items, JSON.parse(before).items, 'backup text: the same cards are back');
  await p.fill('#backup', '{"items":'); await p.click('[data-act="import-backup"]');
  ok(/مو نسخة صحيحة/.test(await text(p, '#backup-msg')), 'backup text: a damaged text is refused');
  // the other pages' data never changed
  const st = await store(p);
  eq(Object.keys(OTHERS).map(k => st[k] === OTHERS[k]), Object.keys(OTHERS).map(() => true), 'storage: grammar_map_v2, omar_b1_* and omar_vocab_v1 are untouched');
  eq(Object.keys(st).sort(), Object.keys(OTHERS).concat(KEY).sort(), 'storage: no other key was written');
  await ctx.close();
}

// ============================================================================
// 5. Landing page: the B2 Grammar card
// ============================================================================
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const p = await ctx.newPage();
  await p.goto(BASE + 'index.html');
  eq(await p.locator('a.card').evaluateAll(a => a.map(e => e.getAttribute('href'))), ['grammar-map.html', 'b2-grammar.html', 'b1-training.html', 'vocabulary.html'], 'landing: four cards, B2 Grammar next to the Grammar Map');
  ok(/B2/.test(await text(p, 'a.card[href="b2-grammar.html"]')), 'landing: the B2 Grammar card is labelled');
  await noOverflow(p, 'landing 390'); await shot(p, 'landing-390');
  await p.click('a.card[href="b2-grammar.html"]'); await p.waitForSelector('.leaf');
  ok(/b2-grammar\.html$/.test(p.url()), 'landing: the card opens the B2 page');
  await p.click('.foot a[href="index.html"]'); await p.waitForSelector('a.card');
  ok(/index\.html$/.test(p.url()), 'B2 page: the footer link goes back to the landing page');
  await ctx.close();
}

eq(errors, [], 'no page errors');
await browser.close();
server.close();
console.log(`\n${passed} checks passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
