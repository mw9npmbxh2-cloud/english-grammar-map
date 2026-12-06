// Browser checks for b1-training.html (the B1 practice page).
// Needs Playwright with Chromium; it is a test tool, not a dependency of the site.
// Run: node tests/b1-browser.mjs            (exits 1 on any failure)
//      node tests/b1-browser.mjs --shots=DIR  also saves screenshots of every part into DIR
// These are automated checks in headless Chromium with a simulated speech engine.
// They do not prove anything about a real phone: real voices, real storage limits and
// real file handling still need a check by hand on the device.
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHOTS = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
const ONLY = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
if (SHOTS && !existsSync(SHOTS)) mkdirSync(SHOTS, { recursive: true });

// ---------- a static server for the repo root (one origin, like the real site) ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.md': 'text/plain' };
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
const U = BASE + 'b1-training.html';

let fails = 0, passed = 0;
const ok = (cond, msg) => { if (cond) passed++; else { fails++; console.log('FAIL  ' + msg); } };
const log = (...a) => console.log(...a);
const want = name => !ONLY.length || ONLY.includes(name);

// ---------- helpers ----------
const html = readFileSync(join(ROOT, 'b1-training.html'), 'utf8');
const C = JSON.parse(html.match(/<script type="application\/json" id="b1-content">([\s\S]*?)<\/script>/)[1]);
// Part id -> content key and answer type. Reserved full-test sets (full_test: true) are not practice sets.
const PARTS = {
  r1: ['reading_part1', 'mcq'], r2: ['reading_part2', 'match'], r3: ['reading_part3', 'mcq'], r4: ['reading_part4', 'bank'], r5: ['reading_part5', 'cloze'], r6: ['reading_part6', 'open'],
  l1: ['listening_part1', 'mcq'], l2: ['listening_part2', 'mcq'], l3: ['listening_part3', 'notes'], l4: ['listening_part4', 'mcq'],
};
const practice = id => (C[PARTS[id][0]] || []).filter(s => !s.full_test);
const reserved = id => (C[PARTS[id][0]] || []).filter(s => s.full_test);
const qsOf = set => set.items || set.questions;
const count = (id, set) => { const t = PARTS[id][1]; return t === 'open' || t === 'notes' ? set.accept.length : t === 'mcq' ? qsOf(set).length : set.key.length; };

// A speech engine that "speaks" instantly and records what it was asked to say.
const fakeSpeech = () => {
  const _st = window.setTimeout; window.setTimeout = (f, ms, ...a) => _st(f, ms >= 100 ? ms / (window.__fast || 25) : ms, ...a);
  window.__spoken = []; window.__mode = 'ok';
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  const fake = {
    speaking: false, pending: false, _tok: 0,
    getVoices() { return [{ name: 'Daniel', lang: 'en-GB' }, { name: 'Kate', lang: 'en-GB' }, { name: 'Samantha', lang: 'en-US' }]; },
    cancel() { this._tok++; this.speaking = false; },
    speak(u) {
      if (window.__mode === 'silent') return;
      const tok = this._tok; this.speaking = true; window.__spoken.push((u.voice && u.voice.name) + '|' + u.text);
      _st(() => { if (tok !== this._tok) return; u.onstart && u.onstart(); _st(() => { if (tok !== this._tok) return; this.speaking = false; u.onend && u.onend(); }, 3); }, 1);
    },
  };
  Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
};
const overflow = p => p.evaluate(() => {
  const W = document.documentElement.clientWidth, bad = [];
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('svg') && e.tagName !== 'svg') continue;
    if (e.classList.contains('sr')) continue;
    const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') continue;
    const b = e.getBoundingClientRect(); if (!b.width) continue;
    if (b.right > W + 0.5 || b.left < -0.5) bad.push(e.tagName + '.' + e.className + ' ' + Math.round(b.left) + '..' + Math.round(b.right));
  }
  return { W, sw: document.documentElement.scrollWidth, bad: bad.slice(0, 4) };
});
const noOverflow = async (p, where) => { const o = await overflow(p); ok(!o.bad.length && o.sw <= o.W, `${where}: horizontal overflow ${JSON.stringify(o)}`); };
const open = async (p, id) => { await p.goto(U); await p.click(`[data-go="${id}"]`); await p.waitForSelector('#exam:not([hidden]) .rq'); };
const pickSet = async (p, setId) => { const b = p.locator(`.setb[data-set="${setId}"]`); if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click(); };
const newPage = async (browser, opts = {}, init = fakeSpeech) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, ...opts });
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  return { ctx, p, errs };
};
const store = p => p.evaluate(() => { const o = {}; for (const k of Object.keys(localStorage).sort()) o[k] = localStorage.getItem(k); return o; });
const clearB1 = p => p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('omar_b1_')) localStorage.removeItem(k); });

// Answer every question of the set on screen. mode 'right' = all correct, 'wrong1' = first question wrong.
async function answer(p, id, set, mode = 'right') {
  const type = PARTS[id][1], n = count(id, set);
  for (let i = 0; i < n; i++) {
    const wrong = mode === 'wrong1' && i === 0;
    if (type === 'open' || type === 'notes') await p.fill('#g' + i, wrong ? 'zzz' : set.accept[i][set.accept[i].length - 1]);
    else if (type === 'cloze' || type === 'bank' || type === 'match') {
      await p.click('#g' + i);
      let v = String(set.key[i]);
      if (wrong) { const all = type === 'cloze' ? set.options[0].map((_, j) => String(j)) : Object.keys(set.options); const used = type === 'cloze' ? [v] : set.key; v = all.find(x => !used.includes(x)); }
      await p.click(`#sheet [data-v="${v}"]`);
    } else {
      const q = qsOf(set)[i];
      if (await p.locator(`#g${i}`).isHidden()) await p.click(`.nb[data-i="${i}"]`);
      await p.check(`#g${i} input[value="${wrong ? (q.key + 1) % q.options.length : q.key}"]`);
    }
  }
  return n;
}

// A realistic saved state: practice record, drafts and the other app's data on the same origin.
const T0 = 1796100000000;
const FIXTURE = {
  grammar_map_v2: JSON.stringify({ items: { t1k: { b: 3, d: 1, r: 2, w: 0 }, t2a: { b: 5, d: 9, r: 7, w: 1 } }, sound: true, updatedAt: T0 - 5e8, log: [1, 2], theme: 'dark', voice: 'x' }),
  omar_b1_trainer_v1: JSON.stringify({ v: 2, sets: {
    'r4-a': { first: { score: 4, max: 5, at: T0 }, reps: [{ score: 5, max: 5, at: T0 + 36e5 }] },
    'r4-b': { first: { score: 3, max: 5, at: T0 + 864e5 } },
    'r5-a': { first: { score: 5, max: 6, at: T0 + 2 * 864e5 } },
    'r6-a': { first: { score: 3, max: 6, at: T0 + 1e6 }, reps: [{ score: 4, max: 6, at: T0 + 2e6 }, { score: 6, max: 6, at: T0 + 3e6 }] },
    'r6-b': { first: { score: 5, max: 6, at: T0 + 3 * 864e5 } },
    'l2-a': { first: { score: 5, max: 6, at: T0 + 4e6 } },
    'l2-b': { first: { score: 6, max: 6, at: T0 + 4 * 864e5 } },
    'l3-a': { first: { score: 4, max: 6, at: T0 + 5e6 } },
    'l4-c': { first: { score: 2, max: 6, at: T0 + 6e6 } },
    'w1-a': { done: T0 + 7e6 }, 's2-a': { done: T0 + 8e6 },
  } }),
  omar_b1_w1: 'Hi Ms Noura,\n\nThank you for your email. A training day is a great idea!\nI would prefer a visit to a training centre because…',
  omar_b1_w2: 'My favourite day of the week is Friday.  It is special for me, because my family eats together.\n',
};
const seed = (p, data = FIXTURE) => p.evaluate(d => { for (const k of Object.keys(d)) localStorage.setItem(k, d[k]); }, data);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const browser = await chromium.launch();
const SCORED = Object.keys(PARTS).filter(id => practice(id).length && PARTS[id][1] !== 'match' || practice(id).length);

// ============================================================================
// 1. Existing progress is not touched (storage test with a fixture, not a phone)
// ============================================================================
if (want('fixture')) {
  const { ctx, p, errs } = await newPage(browser, { viewport: { width: 390, height: 844 } });
  await p.goto(BASE); await seed(p);
  await p.goto(U); ok(same(await store(p), FIXTURE), 'fixture: opening the page changes nothing');
  await p.reload(); ok(same(await store(p), FIXTURE), 'fixture: reload changes nothing');
  const row = await p.locator('.prow', { has: p.locator('[data-go="r4"]') }).innerText();
  ok(/Set A · 4\/5 ✓/.test(row) && /Set B · 3\/5/.test(row) && /Sets done: 2 of/.test(row), 'fixture: first-attempt scores shown from the stored record: ' + row.replace(/\n+/g, ' | '));
  for (const id of SCORED.concat(['w1', 'w2', 's2'])) {
    if (!(await p.locator(`[data-go="${id}"]`).count())) continue;
    await open(p, id); await p.click('#xhome'); await p.waitForSelector('#home:not([hidden])');
  }
  ok(same(await store(p), FIXTURE), 'fixture: opening and leaving every part changes nothing');
  await open(p, 'w1'); ok(await p.$eval('.setb[aria-pressed=true]', e => e.dataset.set) === 'w1-b', 'fixture: with email A done, the page offers the next new email');
  await pickSet(p, 'w1-a'); ok((await p.inputValue('#g0')) === FIXTURE.omar_b1_w1, 'fixture: writing draft is shown as saved');
  await p.goto(BASE + 'grammar-map.html'); await p.waitForTimeout(200);
  ok((await store(p)).omar_b1_trainer_v1 === FIXTURE.omar_b1_trainer_v1, 'fixture: the Grammar Map leaves the B1 record alone');
  await p.goto(U); await p.reload();
  const after = await store(p);
  for (const k of Object.keys(FIXTURE)) if (k !== 'grammar_map_v2') ok(after[k] === FIXTURE[k], 'fixture: ' + k + ' identical at the end');
  ok(!errs.length, 'fixture: console errors ' + JSON.stringify(errs));
  await ctx.close();
  log('fixture: stored progress identical after reloads and navigation');
}

// ============================================================================
// 2. Every practice set can be answered, checked and repeated
// ============================================================================
if (want('sets')) {
  const full = [['360-light', { width: 360, height: 740 }, 'light'], ['1280-dark', { width: 1280, height: 800 }, 'dark']];
  const light = [['360-dark', { width: 360, height: 740 }, 'dark'], ['768-light', { width: 768, height: 1024 }, 'light'], ['1280-light', { width: 1280, height: 800 }, 'light']];
  for (const [name, vp, scheme] of full.concat(light)) {
    const all = full.some(f => f[0] === name);
    const { ctx, p, errs } = await newPage(browser, { viewport: vp, colorScheme: scheme });
    await p.goto(BASE); await p.evaluate(s => localStorage.setItem('grammar_map_v2', s), FIXTURE.grammar_map_v2);
    await p.goto(U); await noOverflow(p, name + ' home');
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}-home.png`, fullPage: true });
    let sets = 0;
    for (const id of SCORED) {
      const list = practice(id);
      for (let si = 0; si < (all ? list.length : 1); si++) {
        const set = list[si], L = String.fromCharCode(65 + si), w = `${name} ${id} set ${L}`;
        await open(p, id);
        const pressed = await p.$eval('.setb[aria-pressed=true]', e => e.dataset.set);
        ok(pressed === set.id, `${w}: unseen set offered first, got ${pressed}`);
        await noOverflow(p, w + ' before');
        if (SHOTS && si === 0) await p.screenshot({ path: `${SHOTS}/${name}-${id}.png` });
        const n = await answer(p, id, set, 'right');
        ok(await p.locator('.nb.done').count() === n, `${w}: every question marked answered in the bottom bar`);
        await p.click('[data-act=check]');
        let sc = await p.textContent('.score b'); ok(sc === `${n} / ${n}`, `${w}: first score ${sc}`);
        ok((await p.textContent('.counted')).startsWith('First attempt'), `${w}: first attempt recorded`);
        ok(await p.locator('.why[lang=ar][dir=rtl]').count() >= n, `${w}: Arabic explanation for every question`);
        ok(await p.locator('#body input:not([disabled]), #body button.gap:not([disabled])').count() === 0, `${w}: answers are locked after checking`);
        await noOverflow(p, w + ' checked');
        if (SHOTS && si === 0) await p.screenshot({ path: `${SHOTS}/${name}-${id}-checked.png`, fullPage: true });
        await p.click('[data-act=again]');
        ok((await p.textContent('#pstrip')).includes('Repeat'), `${w}: repeat is labelled`);
        await answer(p, id, set, 'wrong1'); await p.click('[data-act=check]');
        sc = await p.textContent('.score b'); ok(sc === `${n - 1} / ${n}`, `${w}: repeat score ${sc}`);
        ok((await p.textContent('.counted')).startsWith('Repeat'), `${w}: repeat not counted`);
        const e = JSON.parse((await store(p)).omar_b1_trainer_v1).sets[set.id];
        ok(e && e.first.score === n && e.reps.length === 1 && e.reps[0].score === n - 1, `${w}: record ${JSON.stringify(e)}`);
        sets++;
      }
    }
    for (const id of ['w1', 'w2', 's1', 's2', 's3', 's4']) {
      if (!(await p.goto(U), await p.locator(`[data-go="${id}"]`).count())) continue;
      await open(p, id); await noOverflow(p, `${name} ${id}`);
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}-${id}.png`, fullPage: true });
    }
    ok((await store(p)).grammar_map_v2 === FIXTURE.grammar_map_v2, name + ': grammar_map_v2 unchanged');
    ok(!errs.length, name + ': console errors ' + JSON.stringify(errs));
    log(`${name}: ${sets} practice sets answered, checked and repeated`);
    await ctx.close();
  }
}

// ============================================================================
// 3. Practice rules: first attempt, mastery, guard; review items of PR #3
// ============================================================================
if (want('rules')) {
  const { ctx, p, errs } = await newPage(browser);
  const doSet = async (id, si, wrongN) => {
    const set = practice(id)[si];
    await open(p, id); await pickSet(p, set.id); await answer(p, id, set, 'right');
    for (let i = 0; i < wrongN; i++) { await p.click('#g' + i); await p.click('#sheet [data-v=""]'); }
    await p.click('[data-act=check]'); if (wrongN) await p.click('[data-act=check]');
    return p.textContent('.score b');
  };
  const r4row = async () => { await p.goto(U); return p.locator('.prow', { has: p.locator('[data-go="r4"]') }).innerText(); };
  await p.goto(U);
  await doSet('r4', 0, 0); await doSet('r4', 1, 2); await doSet('r4', 2, 1);
  let row = await r4row();
  ok(/Not mastered yet/.test(row) && /Sets done: 3 of 3/.test(row) && /Repeat Set A/.test(row), 'mastery: pass, fail, pass is not mastered; all seen so a repeat is offered: ' + row.replace(/\n+/g, ' | '));
  await clearB1(p);
  await doSet('r4', 0, 1); await doSet('r4', 1, 0);
  row = await r4row(); ok(/(^|\n)Mastered/.test(row) && /Start Set C/.test(row), 'mastery: two first attempts in a row at 4/5 or better; unseen C offered');
  // review item 2: the stored score cannot be improved by checking again
  await open(p, 'r4'); await pickSet(p, 'r4-a'); await p.click('[data-act=check]'); await p.click('[data-act=check]');
  ok((await p.textContent('.score b')) === '0 / 5' && (await p.textContent('.counted')).startsWith('Repeat'), 'an empty repeat scores 0/5 and is not counted');
  await answer(p, 'r4', practice('r4')[0], 'right').catch(() => {});
  ok(JSON.parse((await store(p)).omar_b1_trainer_v1).sets['r4-a'].first.score === 4, 'review 2: first-attempt score cannot be changed by later attempts');
  row = await r4row(); ok(/(^|\n)Mastered/.test(row), 'a repeat does not change mastery');
  // guard for unanswered questions
  await clearB1(p); await open(p, 'r6'); await p.fill('#g0', 'than'); await p.click('[data-act=check]');
  ok(/5 questions not answered/.test(await p.textContent('#practice')) && await p.locator('.score').count() === 0, 'unanswered questions: one warning before marking');
  ok(!(await store(p)).omar_b1_trainer_v1, 'nothing recorded before the second press');
  // review item 3: history and links
  await open(p, 'r4'); const h0 = await p.evaluate(() => history.length);
  for (let i = 0; i < 5; i++) await p.click('[data-act=nextq]');
  ok(p.url().endsWith('#reading-5') && await p.$eval('.nb.cur', e => e.textContent) === '21', 'next arrow crosses into Part 5 at question 21');
  await p.click('[data-act=prev]'); ok(p.url().endsWith('#reading-4') && await p.$eval('.nb.cur', e => e.textContent) === '20', 'previous arrow returns to question 20');
  await p.click('[data-part="r6"]'); await p.click('[data-part="r5"]');
  ok(await p.evaluate(() => history.length) === h0, 'review 3: moving between parts adds no history entries');
  await p.click('#xhome'); await p.waitForSelector('#home:not([hidden])');
  ok(!/#./.test(p.url()), 'review 3: Home returns to the home screen: ' + p.url());
  await p.click('[data-go="l4"]'); await p.waitForSelector('#exam:not([hidden]) .rq'); await p.goBack(); await p.waitForSelector('#home:not([hidden])');
  ok(true, 'review 3: browser Back from a part returns home in one step');
  await p.goto(U + '#listening-3'); ok((await p.textContent('.rq')) === 'Questions 14–19', 'deep link opens the part');
  await p.goto(U + '#nonsense<img src=x onerror=alert(1)>'); ok(await p.locator('#home h1').isVisible(), 'a bad hash shows the home screen');
  ok(await p.locator('a[href="index.html"]').count() === 1, 'review 3: link back to index.html');
  // Reading Part 4: sentences move, reset, keyboard, drag
  await open(p, 'r4'); await pickSet(p, 'r4-a'); await p.click('[data-act=again]').catch(() => {});
  await p.click('#g0'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  const first = await p.$eval('#g0', e => e.textContent); await p.click('#g1');
  const tag = await p.locator('#sheet small').first().textContent(); await p.click('#sheet [role=option]:nth-of-type(2)');
  ok(tag === 'in gap 16' && (await p.$eval('#g0', e => e.textContent)) === '16' && (await p.$eval('#g1', e => e.textContent)) === first, 'Part 4: a sentence moves from one gap to another');
  await p.click('[data-act=reset]'); ok(await p.locator('.bank .chip').count() === 8 && await p.locator('.nb.done').count() === 0, 'Part 4: Reset clears every gap');
  await p.click('#g2'); await p.keyboard.press('Escape'); ok(await p.evaluate(() => document.activeElement.id) === 'g2', 'Escape closes the list and returns focus to the gap');
  await p.dragAndDrop('.bank .chip >> nth=2', '#g3'); ok((await p.$eval('#g3', e => e.textContent)) === C.reading_part4[0].options.C, 'Part 4: drag a sentence into a gap');
  // review item 9: every field has a label; right and wrong are not shown by colour alone
  for (const id of ['r6', 'l3', 'w1', 'w2', 's2']) {
    await open(p, id);
    const bare = await p.$$eval('#body input, #body textarea', els => els.filter(e => !(e.getAttribute('aria-label') || (e.id && document.querySelector('label[for="' + e.id + '"]')) || e.closest('label'))).length);
    ok(bare === 0, `review 9: every field in ${id} has a label`);
  }
  await clearB1(p); await open(p, 'r5'); await p.click('[data-act=check]'); await p.click('[data-act=check]');
  ok(await p.locator('#body .mk.bad[aria-label="incorrect"]').count() === 6, 'review 9: wrong answers carry a ✗ mark, not only a colour');
  ok(await p.evaluate(() => document.documentElement.lang === 'en' && [...document.querySelectorAll('.why')].every(e => e.lang === 'ar' && e.dir === 'rtl')), 'review 9: page is lang=en, Arabic blocks are lang=ar dir=rtl');
  // review item 10: what is typed in a speaking part survives a set change and a reload
  await open(p, 's2'); await pickSet(p, 's2-a'); await p.fill('#g0', 'In this picture I can see a family.');
  await pickSet(p, 's2-b'); ok((await p.inputValue('#g0')) === '', 'review 10: the second photograph starts empty');
  await pickSet(p, 's2-a'); ok((await p.inputValue('#g0')) === 'In this picture I can see a family.', 'review 10: text kept when switching photograph');
  await p.reload(); await p.waitForSelector('#exam:not([hidden]) .rq'); await pickSet(p, 's2-a');
  ok((await p.inputValue('#g0')) === 'In this picture I can see a family.', 'review 10: text kept after a reload');
  await p.click('[data-act=talk]'); await p.waitForTimeout(1700); const t1 = await p.textContent('#xtimer'); await pickSet(p, 's2-b');
  const t2 = await p.textContent('#xtimer');
  ok(/^0:5\d left$/.test(t1) && t2 === '1:00 left', `review 10: the minute belongs to one photograph (A running: ${t1}, B not started: ${t2})`);
  // Speaking Parts 1, 3 and 4: the task, a timer started by hand, a model answer, a checklist, and notes that are kept
  for (const [id, key, mins] of [['s1', 'speaking_part1', 2], ['s3', 'speaking_part3', 3], ['s4', 'speaking_part4', 3]]) {
    const ss = C[key], A = ss[0], B = ss[1], note = `Practice note for ${A.id}.`;
    await open(p, id); await pickSet(p, A.id);
    ok((await p.textContent('#xtimer')) === `${mins}:00 left`, `${id}: the timer waits at ${mins}:00 until it is started`);
    if (A.prompts) ok(await p.locator('.prompts svg.pic[role=img]').count() === A.prompts.length && (await p.textContent('.rubric')).includes(A.situation), `${id}: situation and ${A.prompts.length} pictures shown`);
    else ok(await p.locator('.tq li').count() === A.questions.length, `${id}: ${A.questions.length} questions shown`);
    ok(await p.locator('.selfc li').count() === A.checklist.length, `${id}: checklist shown`);
    ok(await p.locator('.model').count() === 0, `${id}: model answer hidden at first`);
    await p.click('[data-act=model]');
    ok((await p.textContent('.model')).includes(Array.isArray(A.model[0]) ? A.model[0][1] : A.model[1]), `${id}: model answer shown on request`);
    await p.fill('#g0', note); await pickSet(p, B.id); ok((await p.inputValue('#g0')) === '', `${id}: the next set starts empty`);
    await pickSet(p, A.id); ok((await p.inputValue('#g0')) === note && (await store(p))['omar_b1_s_' + A.id] === note, `${id}: notes kept under omar_b1_s_${A.id}`);
    await p.click('[data-act=talk]'); await p.waitForTimeout(1300);
    ok(new RegExp(`^${mins - 1}:5\\d left$`).test(await p.textContent('#xtimer')), `${id}: timer runs after "Start" (${await p.textContent('#xtimer')})`);
    await p.click('[data-act=done]'); const e = JSON.parse((await store(p)).omar_b1_trainer_v1).sets[A.id];
    ok(e && e.done > 0 && !e.first, `${id}: "I practised this set" saves done, never a score`);
    await p.reload(); await p.waitForSelector('#exam:not([hidden]) .rq'); await pickSet(p, A.id);
    ok((await p.inputValue('#g0')) === note, `${id}: notes kept after a reload`);
    const bare = await p.$$eval('#body input, #body textarea', els => els.filter(x => !(x.getAttribute('aria-label') || (x.id && document.querySelector('label[for="' + x.id + '"]')))).length);
    ok(bare === 0, `${id}: the text box has a label`);
  }
  await p.goto(U); ok(/Sets done: 1 of 3/.test(await p.locator('.prow', { has: p.locator('[data-go="s3"]') }).innerText()), 'speaking: the home screen counts the practised set');
  // Writing: every task opens, has a model answer on request, and keeps its own draft
  for (const [id, key] of [['w1', 'writing_part1'], ['w2', 'writing_part2']]) for (const set of C[key]) {
    const dk = set.draft_key || 'omar_b1_w_' + set.id, text = `Draft for ${set.id}. It has two sentences.`;
    await open(p, id); await pickSet(p, set.id);
    ok(await p.locator(set.email ? '.email .el .note' : set.sentence ? '.notice.story b' : '.notice h3').count() === (set.email ? 4 : 1), `${set.id}: the task is shown`);
    ok(await p.locator('.model').count() === 0, `${set.id}: model answer hidden at first`);
    await p.click('[data-act=model]'); ok((await p.locator('.model').innerText()).includes(set.model.split('\n')[0]), `${set.id}: model answer shown on request`);
    await p.fill('#g0', text); ok((await store(p))[dk] === text, `${set.id}: draft saved under ${dk}`);
    if (set.sentence) {
      await p.click('[data-act=wcheck]'); ok(await p.locator('.checks li:not(.y)', { hasText: 'begins with the sentence' }).count() === 1, `${set.id}: a story that does not begin with the given sentence is flagged`);
      await p.fill('#g0', set.sentence + ' Then I went home.'); await p.click('[data-act=wcheck]');
      ok(await p.locator('.checks li.y', { hasText: 'begins with the sentence' }).count() === 1, `${set.id}: the given first sentence is recognised`);
      await p.fill('#g0', text);
    }
  }
  await p.reload(); await p.waitForSelector('#exam:not([hidden]) .rq');
  for (const set of C.writing_part2) { await pickSet(p, set.id); ok((await p.inputValue('#g0')) === `Draft for ${set.id}. It has two sentences.`, `${set.id}: draft kept after a reload`); }
  // review item 11 and word count
  await open(p, 'w1'); await p.fill('#g0', 'Hello Ms Noura. i think it is a great idea.See you at 5 p.m. tomorrow');
  ok((await p.textContent('#wc')) === 'Words: 15', 'word count: ' + await p.textContent('#wc'));
  await p.click('[data-act=wcheck]'); const checks = await p.locator('.checks').innerText();
  ok(/1 place with no space/.test(checks) && /"i" on its own/.test(checks), 'review 11: "idea.See" is flagged once, "p.m." is not: ' + checks.replace(/\n/g, ' | '));
  ok(!errs.length, 'rules: console errors ' + JSON.stringify(errs));
  await ctx.close();
  log('rules: mastery, first attempt, navigation, labels, drafts');
}

// ============================================================================
// 4. Audio (simulated speech engine): twice, no controls, counted only when it really starts
// ============================================================================
if (want('audio')) {
  const { ctx, p, errs } = await newPage(browser);
  const finished = () => p.waitForFunction(() => /has finished/.test(document.querySelector('#audio').textContent), null, { timeout: 90000 });
  const spoken = () => p.evaluate(() => window.__spoken);
  await open(p, 'l3'); await pickSet(p, 'l3-a'); await p.click('[data-act=audio]'); await p.waitForSelector('.playing .eq');
  ok((await p.textContent('.playing')).includes('Audio is playing'), 'audio: "Audio is playing" indicator');
  ok(await p.locator('#audio button').count() === 0, 'review 4: no control while playing, so a tap cannot restart it or use a listen');
  await finished();
  let sp = await spoken();
  ok(sp.filter(x => /ninety minutes/.test(x)).length === 2 && sp.filter(x => /Now listen again/.test(x)).length === 1, 'audio: Part 3 heard exactly twice');
  ok(sp.length > 20 && sp.every(x => x.split('|')[1].length <= 220), 'review 5: long text is spoken sentence by sentence (' + sp.length + ' utterances)');
  ok(await p.locator('#audio button').count() === 0, 'audio: after two plays there is no way to hear it again before checking');
  await open(p, 'l2'); await pickSet(p, 'l2-a'); await p.evaluate(() => { window.__spoken = []; }); await p.click('[data-act=audio]');
  await p.waitForFunction(() => /Question 9/.test(document.querySelector('#audio').textContent), null, { timeout: 30000 });
  ok(await p.$eval('.nb.cur', e => e.textContent) === '9', 'audio: the screen follows the recording to question 9');
  sp = await spoken(); const voices = new Set(sp.filter(x => !/^Samantha/.test(x)).map(x => x.split('|')[0]));
  ok(voices.has('Daniel') && voices.has('Kate'), 'audio: two different voices in a dialogue ' + [...voices]);
  const line8 = C.listening_part2[0].items[0].script[0][1].split(/[.?!]/)[0];
  ok(sp.filter(x => x.includes(line8)).length === 2, 'audio: dialogue 8 played twice before dialogue 9');
  await p.click('[data-part="l3"]'); await p.waitForTimeout(300); const n1 = (await spoken()).length; await p.waitForTimeout(500);
  ok(n1 === (await spoken()).length, 'review 4: audio stops when leaving the part');
  await p.click('[data-part="l2"]'); ok(/Continue the recording/.test(await p.textContent('#audio')), 'audio: "Continue" offered after leaving');
  await p.evaluate(() => { window.__spoken = []; }); await p.click('[data-act=audio]'); await finished();
  sp = await spoken(); ok(sp.filter(x => x.includes(line8)).length === 0, 'audio: finished recordings are not played again');
  await p.click('[data-act=check]'); await p.click('[data-act=check]');
  ok(await p.locator('.script').count() === 6 && await p.locator('[data-replay]').count() === 6, 'after checking: scripts and free replay');
  ok(/Checked/.test(await p.textContent('#audio')), 'review 4: wording after checking is correct');
  await p.evaluate(() => { window.__spoken = []; }); await p.click('[data-replay="2"]'); await p.waitForTimeout(400); ok((await spoken()).length > 0, 'free replay plays');
  await p.goto(U); await p.evaluate(() => { window.__mode = 'silent'; }); await p.click('[data-go="l4"]'); await p.waitForSelector('#exam:not([hidden]) .rq'); await p.click('[data-act=audio]');
  await p.waitForFunction(() => /not available/.test(document.querySelector('#audio').textContent), null, { timeout: 30000 });
  ok(/Nothing was counted/.test(await p.textContent('#audio')), 'review 4: when nothing can play, no listen is counted');
  const set4 = await p.$eval('.setb[aria-pressed=true]', e => e.dataset.set), line4 = C.listening_part4.find(s => s.id === set4).script[0][1].split(/[.?!]/)[0];
  await p.evaluate(() => { window.__mode = 'ok'; window.__spoken = []; }); await p.click('[data-act=audio]'); await finished();
  ok((await spoken()).filter(x => x.includes(line4)).length === 2, 'audio: after a failed start both listens remain');
  // Listening Part 1: three pictures per question, the question itself is read before its recording
  await p.goto(U); await open(p, 'l1'); await pickSet(p, 'l1-a');
  ok(await p.locator('#g0 .opts.pics label.opt svg.pic[role=img]').count() === 3, 'Part 1: three picture options');
  ok((await p.$$eval('#g0 svg.pic', a => a.map(e => e.getAttribute('aria-label')))).every(x => x && x.length > 2), 'Part 1: every picture has a text description for screen readers');
  ok(await p.locator('#g0 .cap').count() === 0, 'Part 1: no caption under a picture before checking');
  await p.evaluate(() => { window.__spoken = []; }); await p.click('[data-act=audio]');
  await p.waitForFunction(() => /Question 2/.test(document.querySelector('#audio').textContent), null, { timeout: 30000 });
  sp = await spoken(); const q1 = C.listening_part1[0].items[0];
  ok(sp.filter(x => x.includes(q1.q)).length === 1, 'Part 1: the narrator reads the question once, before the recording');
  ok(sp.filter(x => x.includes(q1.script[0][1].split(/[.?!]/)[0])).length === 2, 'Part 1: recording 1 played twice before recording 2');
  await p.click('#g1 label.opt >> nth=0'); await p.click('[data-act=check]'); await p.click('[data-act=check]');
  ok(await p.locator('#body .cap').count() === 21 && await p.locator('#body .script').count() === 7, 'Part 1 after checking: captions under all pictures and seven scripts');
  ok(!errs.length, 'audio: console errors ' + JSON.stringify(errs));
  await ctx.close();
  log('audio: simulated speech engine checks done');
}

// ============================================================================
// 5. Bad storage, no speech, no clipboard: the page still works
// ============================================================================
if (want('robust')) {
  const cases = [
    ['storage throws', () => { const t = () => { throw new DOMException('denied', 'SecurityError'); }; Storage.prototype.getItem = t; Storage.prototype.setItem = t; }],
    ['localStorage getter throws', () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); }],
    ['stored null', () => { try { localStorage.setItem('omar_b1_trainer_v1', 'null'); } catch (e) {} }],
    ['stored legacy numbers', () => { try { localStorage.setItem('omar_b1_trainer_v1', '{"r6":18,"l3":0}'); } catch (e) {} }],
    ['stored damaged record', () => { try { localStorage.setItem('omar_b1_trainer_v1', '{"v":2,"sets":{"r4-a":{"first":{"score":"x","max":5}},"r4-b":7,"r6-a":{"first":{"score":99,"max":6,"at":1}},"x":{"reps":"no"},"r4-c":{"first":{"score":4,"max":5,"at":5}}}}'); } catch (e) {} }],
    ['stored not json', () => { try { localStorage.setItem('omar_b1_trainer_v1', '{{{'); } catch (e) {} }],
    ['no speechSynthesis', () => { delete window.speechSynthesis; delete Window.prototype.speechSynthesis; }],
    ['speak throws', () => { window.speechSynthesis.speak = () => { throw new Error('x'); }; }],
    ['no clipboard', () => { Object.defineProperty(Navigator.prototype, 'clipboard', { get() { return undefined; }, configurable: true }); document.execCommand = () => false; }],
    ['clipboard rejects', () => { Object.defineProperty(Navigator.prototype, 'clipboard', { get() { return { writeText: () => Promise.reject(new Error('no')) }; }, configurable: true }); document.execCommand = () => { throw new Error('x'); }; }],
  ];
  for (const [name, init] of cases) {
    const { ctx, p, errs } = await newPage(browser, { viewport: { width: 390, height: 844 } }, init);
    try {
      await p.goto(U); ok(await p.locator('.prow').count() >= 9, `review 7 (${name}): the home screen lists the parts`);
      await p.click('[data-go="l2"]'); await p.waitForSelector('#exam:not([hidden]) .rq'); await p.click('[data-act=audio]', { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(200);
      if (/speech|speak/.test(name)) ok(/not available/.test(await p.textContent('#audio')), `${name}: says audio is not available`);
      await p.check('#g0 input[value="2"]'); await p.click('[data-act=check]'); await p.click('[data-act=check]');
      ok(/^\d \/ 6$/.test(await p.textContent('.score b')), `${name}: a set can be checked`);
      await p.click('#xhome'); await p.waitForSelector('#home:not([hidden])'); await p.click('[data-go="w1"]'); await p.waitForSelector('#exam:not([hidden]) .rq');
      await p.fill('#g0', 'abc def'); await p.click('[data-act=copy]'); await p.waitForTimeout(150);
      const msg = await p.textContent('#pmsg');
      ok(/clipboard/.test(name) ? /Could not copy/.test(msg) : /Copied|Could not copy/.test(msg), `review 6 (${name}): copy button answers "${msg}"`);
      await p.click('#xhome'); await p.waitForSelector('#home:not([hidden])');
      if (/throws/.test(name) && /torage/.test(name)) ok(await p.locator('.nosave').count() === 1, `${name}: says the record is not being saved`);
    } catch (e) { ok(false, `${name}: ${e.message.split('\n')[0]}`); }
    ok(!errs.length, `${name}: page errors ${JSON.stringify(errs)}`);
    await ctx.close();
  }
  log('robust: ' + cases.length + ' failure cases handled');
}

// ============================================================================
// 6. Progress backup: export, import with a clear yes, cancel, invalid files
// ============================================================================
if (want('backup')) {
  const { ctx, p, errs } = await newPage(browser, { viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const { readFileSync, writeFileSync, mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'b1-backup-'));
  const b1 = o => Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'omar_b1_backup_v1'));
  await p.goto(BASE); await seed(p); await p.goto(U);
  ok(await p.locator('#backup [data-bk=export]').count() === 1 && await p.locator('#backup [data-bk=import]').count() === 1, 'backup: Export progress and Import progress are on the home screen');
  // export
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-bk=export]')]);
  const fileA = join(dir, 'a.json'); await dl.saveAs(fileA);
  ok(/^b1-practice-backup-\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename()), 'backup: file name ' + dl.suggestedFilename());
  const A = JSON.parse(readFileSync(fileA, 'utf8'));
  ok(A.app === 'b1-practice' && A.format === 1 && !isNaN(Date.parse(A.exportedAt)), 'backup: file header');
  ok(same(Object.keys(A.keys).sort(), ['omar_b1_trainer_v1', 'omar_b1_w1', 'omar_b1_w2']) && Object.keys(A.keys).every(k => A.keys[k] === FIXTURE[k]), 'backup: the file holds exactly the stored B1 values');
  ok(!/grammar_map/.test(readFileSync(fileA, 'utf8')), 'backup: the other app\'s data is not in the file');
  let st = await store(p);
  ok(same(b1(st), FIXTURE) && JSON.parse(st.omar_b1_backup_v1).lastExport.items === 3, 'backup: export changes nothing except its own note (omar_b1_backup_v1)');
  ok(/Backup made/.test(await p.textContent('#bkmsg')) && /Last export/.test(await p.textContent('#backup')), 'backup: export is confirmed on screen');
  // a different state on the device
  const OTHER = { 'r4-a': { first: { score: 1, max: 5, at: T0 + 9e8 } }, 'r1-a': { first: { score: 5, max: 5, at: T0 + 9e8 } } };
  const DEVICE = { grammar_map_v2: FIXTURE.grammar_map_v2, omar_b1_trainer_v1: JSON.stringify({ v: 2, sets: OTHER }), omar_b1_w1: 'Other draft', 'omar_b1_s_s1-a': 'A note that is not in the backup', 'omar_b1_w_w2-c': 'A story draft that is not in the backup' };
  const reset = async () => { await clearB1(p); await seed(p, DEVICE); await p.goto(U); };
  const choose = async (file) => { await p.setInputFiles('#bkfile', file); };
  await reset(); const before = await store(p);
  // cancel
  await choose(fileA); await p.waitForSelector('.bkask');
  ok(/practice record \(11 sets\), 2 writing drafts/.test(await p.textContent('.bkask')) && /practice record \(2 sets\), 1 writing draft/.test(await p.textContent('.bkask')), 'backup: the question shows what the file holds and what is on the device');
  ok(same(await store(p), before), 'backup: nothing is written before the answer');
  ok(await p.evaluate(() => document.activeElement && document.activeElement.dataset.bk) === 'cancel', 'backup: focus starts on Cancel');
  await p.click('[data-bk=cancel]');
  ok(same(await store(p), before) && /cancelled/.test(await p.textContent('#bkmsg')) && await p.locator('.bkask').count() === 0, 'backup: Cancel leaves every stored value as it was');
  await p.reload(); ok(same(await store(p), before), 'backup: still unchanged after a reload');
  // invalid files
  const bad = { 'not-json.json': 'hello', 'array.json': '[]', 'other-app.json': '{"app":"x","format":1,"keys":{"omar_b1_w1":"x"}}', 'format.json': JSON.stringify({ ...A, format: 9 }), 'no-keys.json': '{"app":"b1-practice","format":1}',
    'foreign-only.json': JSON.stringify({ ...A, keys: { grammar_map_v2: '{"x":1}' } }), 'damaged-record.json': JSON.stringify({ ...A, keys: { ...A.keys, omar_b1_trainer_v1: '{"v":2,"sets":{"r4-a":{"first":{"score":99,"max":5,"at":1}}}}' } }), 'empty.json': '' };
  for (const [name, text] of Object.entries(bad)) {
    const f = join(dir, name); writeFileSync(f, text); await p.goto(U); await choose(f);
    await p.waitForFunction(() => document.querySelector('#bkmsg').textContent.length > 0);
    ok(await p.locator('.bkask').count() === 0 && /not changed|Nothing was imported/.test(await p.textContent('#bkmsg')) && same(await store(p), before), `backup: invalid file refused, nothing changed (${name}): ${await p.textContent('#bkmsg')}`);
  }
  // a file that also carries keys that do not belong to the trainer
  const fileMixed = join(dir, 'mixed.json'); writeFileSync(fileMixed, JSON.stringify({ ...A, keys: { ...A.keys, grammar_map_v2: '{"hacked":true}', other_key: 'x' } }));
  await p.goto(U); await choose(fileMixed); await p.waitForSelector('.bkask');
  ok(/2 items in the file do not belong/.test(await p.textContent('.bkask')), 'backup: foreign keys in a file are announced as ignored');
  await p.click('[data-bk=confirm]'); await p.waitForSelector('#bkmsg:not(:empty)');
  st = await store(p);
  ok(st.grammar_map_v2 === FIXTURE.grammar_map_v2 && !('other_key' in st), 'backup: import never writes a key outside the trainer (the other app\'s data is untouched)');
  ok(Object.keys(A.keys).every(k => st[k] === A.keys[k]), 'backup: after "Replace", the stored values equal the file exactly');
  ok(st['omar_b1_s_s1-a'] === DEVICE['omar_b1_s_s1-a'] && st['omar_b1_w_w2-c'] === DEVICE['omar_b1_w_w2-c'], 'backup: items that are not in the file stay as they were');
  ok(/Imported: practice record \(11 sets\)/.test(await p.textContent('#bkmsg')) && JSON.parse(st.omar_b1_backup_v1).lastImport.items === 3, 'backup: import is confirmed on screen and noted');
  const row = await p.locator('.prow', { has: p.locator('[data-go="r4"]') }).innerText();
  ok(/Set A · 4\/5/.test(row) && /Set B · 3\/5/.test(row), 'backup: the home screen shows the imported first-attempt scores at once');
  const sorted = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
  await p.reload(); ok(same(b1(await store(p)), sorted({ ...FIXTURE, 'omar_b1_s_s1-a': DEVICE['omar_b1_s_s1-a'], 'omar_b1_w_w2-c': DEVICE['omar_b1_w_w2-c'] })), 'backup: imported data identical after a reload');
  await open(p, 'w1'); await pickSet(p, 'w1-a'); ok((await p.inputValue('#g0')) === FIXTURE.omar_b1_w1, 'backup: an imported draft is shown in its task');
  // text instead of a file
  await p.goto(U); await p.click('.bkalt summary'); await p.click('[data-bk=showtext]');
  const text = await p.inputValue('#bktext'); const T = JSON.parse(text);
  ok(T.app === 'b1-practice' && T.keys.omar_b1_trainer_v1 === FIXTURE.omar_b1_trainer_v1 && !/grammar_map/.test(text), 'backup: the text version holds the same data');
  await reset(); await p.click('.bkalt summary'); await p.fill('#bktext', 'nonsense'); await p.click('[data-bk=readtext]');
  ok(/not a backup/.test(await p.textContent('#bkmsg')) && same(await store(p), before), 'backup: bad text refused, nothing changed');
  await p.fill('#bktext', text); await p.click('[data-bk=readtext]'); await p.waitForSelector('.bkask'); await p.click('[data-bk=confirm]');
  st = await store(p); ok(st.omar_b1_trainer_v1 === FIXTURE.omar_b1_trainer_v1 && st.grammar_map_v2 === FIXTURE.grammar_map_v2, 'backup: import from text works after the same question');
  // nothing to export
  await clearB1(p); await p.goto(U); await p.click('[data-bk=export]');
  ok(/no progress to export/.test(await p.textContent('#bkmsg')), 'backup: an empty record is not exported');
  await p.setViewportSize({ width: 360, height: 740 }); await p.goto(U); await noOverflow(p, 'backup 360');
  ok(!errs.length, 'backup: console errors ' + JSON.stringify(errs));
  await ctx.close();
  log('backup: export, import, cancel and invalid files checked');
}

await browser.close(); server.close();
console.log(`\n${passed} browser checks passed, ${fails} failed.`);
process.exit(fails ? 1 : 0);
