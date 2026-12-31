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
  window.__spoken = []; window.__rates = []; window.__mode = 'ok'; window.__wake = [];
  // a screen wake lock that only keeps a log
  try { Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: t => { window.__wake.push('on:' + t); return Promise.resolve({ release() { window.__wake.push('off'); return Promise.resolve(); }, addEventListener() {} }); } } }); } catch (e) {}
  // the page can be "hidden" and shown again: __hide(true) / __hide(false)
  window.__hidden = false;
  try { Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__hidden ? 'hidden' : 'visible' }); } catch (e) {}
  window.__hide = h => { window.__hidden = h; document.dispatchEvent(new Event('visibilitychange')); };
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  const fake = {
    speaking: false, pending: false, _tok: 0,
    getVoices() { return window.__voices || [{ name: 'Daniel', lang: 'en-GB' }, { name: 'Kate', lang: 'en-GB' }, { name: 'Samantha', lang: 'en-US' }]; },
    cancel() { this._tok++; this.speaking = false; },
    speak(u) {
      if (window.__mode === 'silent') return;
      const tok = this._tok; this.speaking = true; window.__spoken.push((u.voice && u.voice.name) + '|' + u.text); window.__rates.push(Math.round(u.rate * 1000) / 1000);
      _st(() => { if (tok !== this._tok) return; u.onstart && u.onstart(); _st(() => { if (tok !== this._tok) return; this.speaking = false; u.onend && u.onend(); }, window.__utt || 3); }, 1);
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
// 4. Audio in practice (simulated speech engine): play, pause, replay, skip, no limit; stop when the page is hidden
// ============================================================================
if (want('audio')) {
  const { ctx, p, errs } = await newPage(browser);
  const finished = () => p.waitForFunction(() => /has finished/.test(document.querySelector('#audio').textContent), null, { timeout: 90000 });
  const spoken = () => p.evaluate(() => window.__spoken);
  const texts = async () => (await spoken()).map(x => x.slice(x.indexOf('|') + 1));
  const reset = () => p.evaluate(() => { window.__spoken = []; window.__rates = []; });
  const quiet = async (ms = 450) => { const n = (await spoken()).length; await p.waitForTimeout(ms); return (await spoken()).length === n; };
  const until = (f, arg) => p.waitForFunction(f, arg, { timeout: 30000, polling: 20 });
  const btns = () => p.$$eval('#audio button', b => b.map(x => x.textContent.replace(/[^A-Za-z0-9 ]/g, '').trim()));
  await p.goto(U); await seed(p); await p.goto(U);

  // ---- one long recording (Part 3) ----
  await open(p, 'l3'); await pickSet(p, 'l3-a');
  ok(same(await btns(), ['Play']) && /plays twice, as in the exam/.test(await p.textContent('#audio')), 'audio: before the start there is one Play button ' + await btns());
  await p.click('[data-act=audio]'); await p.waitForSelector('.playing .eq');
  // the same box first says "Starting the audio…": wait for the speech to start before reading it (a slow machine is still starting here)
  await p.waitForFunction(() => /Audio is playing/.test((document.querySelector('.playing') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
  ok((await p.textContent('.playing')).includes('Audio is playing'), 'audio: "Audio is playing" indicator');
  ok(same(await btns(), ['Pause', 'Replay', 'Skip']), 'practice: Pause, Replay and Skip while a recording plays ' + await btns());
  await finished();
  let sp = await spoken();
  ok(sp.filter(x => /ninety minutes/.test(x)).length === 2 && sp.filter(x => /Now listen again/.test(x)).length === 1, 'audio: Part 3 is played twice, as in the exam');
  ok(sp.length > 20 && sp.every(x => x.split('|')[1].length <= 220), 'review 5: long text is spoken sentence by sentence (' + sp.length + ' utterances)');
  ok(same(await btns(), ['Play again']), 'practice: after the end it can be played again ' + await btns());
  await p.click('[data-act=audio]'); await finished();
  ok((await spoken()).filter(x => /ninety minutes/.test(x)).length === 4, 'practice: there is no limit on listening');
  ok((await store(p)).omar_b1_trainer_v1 === FIXTURE.omar_b1_trainer_v1, 'practice: listening again does not touch the saved record');
  // pause in the middle of a sentence, continue from that sentence
  const L3 = C.listening_part3.find(x => x.id === 'l3-a'), first3 = L3.script.split(/(?<=[.?!])\s/)[0];
  await p.fill('#g0', 'my answer'); await reset(); await p.evaluate(() => { window.__utt = 150; });
  await p.click('[data-act=audio]'); await until(() => window.__spoken.length >= 7);
  await p.click('[data-au=pause]'); const before = await texts();
  ok(await quiet(), 'pause: the audio stops at once');
  ok(/Paused/.test(await p.textContent('#audio')) && same(await btns(), ['Continue', 'Replay', 'Skip']), 'pause: "Continue", Replay and Skip are offered ' + await btns());
  ok((await p.inputValue('#g0')) === 'my answer', 'pause: the answers stay');
  await p.click('[data-act=audio]'); await until(n => window.__spoken.length > n, before.length);
  let after = await texts();
  ok(after[before.length] === before[before.length - 1], 'continue: goes on from the sentence that was interrupted, not from the beginning');
  ok(!after.slice(before.length).some(t => t === first3) || before.length < 3, 'continue: the recording is not restarted');
  // replay: this recording from its first sentence, without the announcement
  await until(n => window.__spoken.length > n + 3, before.length); await reset(); await p.click('[data-au=replay]'); await until(() => window.__spoken.length >= 2);
  after = await texts(); ok(after[0] === first3, 'replay: the recording starts again from its first sentence (' + after[0].slice(0, 30) + '…)');
  // skip: the only recording of this part ends
  await p.click('[data-au=skip]'); await finished(); ok(await quiet(300), 'skip: on the last recording the audio ends');
  await p.evaluate(() => { window.__utt = 3; });

  // ---- several recordings (Part 2) ----
  await open(p, 'l2'); await pickSet(p, 'l2-a'); await reset();
  ok(same(await btns(), ['Play question 8']), 'Part 2: the Play button names the question on screen ' + await btns());
  await p.click('[data-act=audio]');
  await until(() => /Question 9/.test(document.querySelector('#audio').textContent));
  ok(await p.$eval('.nb.cur', e => e.textContent) === '9', 'audio: the screen follows the recording to question 9');
  sp = await spoken(); const voices = new Set(sp.filter(x => !/^Samantha/.test(x)).map(x => x.split('|')[0]));
  ok(voices.has('Daniel') && voices.has('Kate'), 'audio: two different voices in a dialogue ' + [...voices]);
  const L2 = C.listening_part2[0].items, line = i => L2[i].script[0][1].split(/[.?!]/)[0];
  ok(sp.filter(x => x.includes(line(0))).length === 2, 'audio: dialogue 8 played twice before dialogue 9');
  await p.evaluate(() => { window.__utt = 120; }); await p.click('[data-au=skip]');
  await until(() => /Question 10 · first time/.test(document.querySelector('#audio').textContent));
  ok(await p.$eval('.nb.cur', e => e.textContent) === '10', 'skip: the next recording starts and the screen moves to it');
  // pause, look at another question, come back
  await p.check('#g2 input[value="1"]');
  await p.click('[data-au=pause]'); await p.click('.nb[data-i="5"]');
  ok(same(await btns(), ['Play question 13', 'Replay', 'Skip']), 'paused, on another question: Play offers that question ' + await btns());
  await p.click('.nb[data-i="2"]'); ok((await btns())[0] === 'Continue', 'paused, back on the same question: Continue');
  await p.click('.nb[data-i="5"]'); await reset(); await p.click('[data-act=audio]'); await until(() => /Question 13 · first time/.test(document.querySelector('#audio').textContent));
  ok((await texts()).some(t => t.includes(line(5))) || (await until(l => window.__spoken.some(x => x.includes(l)), line(5)), true), 'Play on another question plays that recording');
  // leaving the part
  await p.click('[data-part="l3"]'); ok(await quiet(), 'review 4: audio stops when leaving the part');
  await p.click('[data-part="l2"]');
  ok(/Paused/.test(await p.textContent('#audio')) && /left this part/.test(await p.textContent('#audio')) && (await btns())[0] === 'Continue', 'leaving: "Continue" is offered on return');
  ok(await p.locator('#g2 input[value="1"]').isChecked().catch(() => false) || await p.evaluate(() => !!document.querySelector('#g2 input[value="1"]:checked')), 'leaving: the answers are kept');
  // the page is hidden (another app, screen off)
  await reset(); await p.click('[data-act=audio]'); await until(() => window.__spoken.length >= 3);
  await p.evaluate(() => window.__hide(true)); const hid = await texts();
  ok(await quiet(), 'hidden: the audio stops when the page is hidden');
  await p.evaluate(() => window.__hide(false));
  ok(await quiet(), 'hidden: nothing plays by itself when he comes back');
  ok(/because you left the page/.test(await p.textContent('#audio')) && (await btns())[0] === 'Continue', 'hidden: "Continue" is shown on return');
  ok(await p.evaluate(() => !!document.querySelector('#g2 input[value="1"]:checked')), 'hidden: the answers are kept');
  await p.click('[data-act=audio]'); await until(n => window.__spoken.length > n, hid.length);
  ok((await texts())[hid.length] === hid[hid.length - 1], 'hidden: "Continue" goes on from the interrupted sentence');
  // the screen is kept awake while audio plays, and released when it stops
  let wake = await p.evaluate(() => window.__wake);
  ok(wake[wake.length - 1] === 'on:screen', 'wake lock: held while audio plays ' + wake.slice(-3));
  await p.click('[data-au=pause]'); await p.waitForTimeout(50); wake = await p.evaluate(() => window.__wake);
  ok(wake[wake.length - 1] === 'off', 'wake lock: released on pause');
  await p.evaluate(() => { window.__utt = 3; window.__fast = 400; }); await p.click('[data-act=audio]'); await finished(); await p.waitForTimeout(50);
  wake = await p.evaluate(() => window.__wake);
  ok(wake[wake.length - 1] === 'off' && wake.filter(x => x === 'off').length === wake.filter(x => x !== 'off').length, 'wake lock: released at the end; every lock was released');
  await p.evaluate(() => { window.__fast = 25; });
  // checking: first attempt recorded as before; scripts, the player and free replay stay
  await answer(p, 'l2', C.listening_part2[0], 'wrong1'); await p.click('[data-act=check]');
  ok(JSON.parse((await store(p)).omar_b1_trainer_v1).sets['l2-a'].reps.slice(-1)[0].score === 5, 'practice: scoring is unchanged (a repeat of l2-a is stored as a repeat, 5/6)');
  ok(JSON.parse((await store(p)).omar_b1_trainer_v1).sets['l2-a'].first.score === 5 && JSON.parse(FIXTURE.omar_b1_trainer_v1).sets['l2-a'].first.at === JSON.parse((await store(p)).omar_b1_trainer_v1).sets['l2-a'].first.at, 'practice: the first-attempt score is not changed');
  ok(await p.locator('.script').count() === 6 && await p.locator('[data-replay]').count() === 6, 'after checking: scripts and a play button for every recording');
  ok(/Checked/.test(await p.textContent('#audio')) && (await btns()).some(b => /^Play/.test(b)), 'after checking: the player is still there');
  await reset(); await p.click('[data-replay="2"]'); await p.waitForTimeout(400); ok((await spoken()).length > 0, 'free replay plays');
  await p.click('[data-replay="2"]');

  // ---- no sound at all ----
  await p.goto(U); await p.evaluate(() => { window.__mode = 'silent'; }); await p.click('[data-go="l4"]'); await p.waitForSelector('#exam:not([hidden]) .rq'); await p.click('[data-act=audio]');
  await p.waitForFunction(() => /did not start/.test(document.querySelector('#audio').textContent), null, { timeout: 30000 });
  ok((await btns()).includes('Try again') && (await btns()).includes('Read the script instead'), 'no sound: "Try again" and the script are offered ' + await btns());
  const set4 = await p.$eval('.setb[aria-pressed=true]', e => e.dataset.set), line4 = C.listening_part4.find(s => s.id === set4).script[0][1].split(/[.?!]/)[0];
  await p.evaluate(() => { window.__mode = 'ok'; window.__spoken = []; }); await p.click('[data-act=audio]'); await finished();
  ok((await spoken()).filter(x => x.includes(line4)).length === 2, 'audio: after a failed start the recording plays normally');
  // an interruption reported by the browser itself leads to "Continue", not to a dead screen
  await p.evaluate(() => { window.__utt = 200; window.__spoken = []; }); await p.click('[data-act=audio]'); await until(() => window.__spoken.length >= 3);
  await p.evaluate(() => { const s = speechSynthesis; s._tok++; s.speaking = false; });   // the engine goes quiet without any event
  ok(same(await btns(), ['Pause', 'Replay', 'Skip']), 'a silent engine: the controls are still there, so he can replay or continue');
  await p.click('[data-au=replay]'); await until(() => window.__spoken.length >= 5); ok(true, 'a silent engine: Replay starts the audio again');
  await p.click('[data-au=pause]'); await p.evaluate(() => { window.__utt = 3; });

  // ---- Listening Part 1: three pictures per question, the question itself is read before its recording ----
  await p.goto(U); await open(p, 'l1'); await pickSet(p, 'l1-a');
  ok(await p.locator('#g0 .opts.pics label.opt svg.pic[role=img]').count() === 3, 'Part 1: three picture options');
  ok((await p.$$eval('#g0 svg.pic', a => a.map(e => e.getAttribute('aria-label')))).every(x => x && x.length > 2), 'Part 1: every picture has a text description for screen readers');
  ok(await p.locator('#g0 .cap').count() === 0, 'Part 1: no caption under a picture before checking');
  await reset(); await p.click('[data-act=audio]');
  await until(() => /Question 2/.test(document.querySelector('#audio').textContent));
  sp = await spoken(); const q1 = C.listening_part1[0].items[0];
  ok(sp.filter(x => x.includes(q1.q)).length === 1, 'Part 1: the narrator reads the question once, before the recording');
  ok(sp.filter(x => x.includes(q1.script[0][1].split(/[.?!]/)[0])).length === 2, 'Part 1: recording 1 played twice before recording 2');
  await p.click('[data-au=pause]');
  await p.click('.nb[data-i="1"]'); await p.click('#g1 label.opt >> nth=0'); await p.click('[data-act=check]'); await p.click('[data-act=check]');
  ok(await p.locator('#body .cap').count() === 21 && await p.locator('#body .script').count() === 7, 'Part 1 after checking: captions under all pictures and seven scripts');
  await p.setViewportSize({ width: 360, height: 740 }); await open(p, 'l2'); await p.click('[data-act=audio]'); await p.waitForSelector('[data-au=pause]'); await noOverflow(p, 'player 360');
  await p.click('.vset summary'); await noOverflow(p, 'player with voice settings 360'); await p.click('[data-au=pause]');
  ok(!errs.length, 'audio: console errors ' + JSON.stringify(errs));
  await ctx.close();
  log('audio: practice player, pause, replay, skip, hidden page and wake lock checked');
}

// ============================================================================
// 4b. Voice and speed: picker, stored choice, practice only for speed, full test unchanged
// ============================================================================
if (want('voice')) {
  const VOICES = [{ name: 'Samsung English Male', lang: 'en_US' }, { name: 'Google US English', lang: 'en-US' }, { name: 'Karen', lang: 'en-AU' }, { name: 'Daniel', lang: 'en-GB' },
    { name: 'Google UK English Female', lang: 'en-GB' }, { name: 'Google Deutsch', lang: 'de-DE' }, { name: 'Bells', lang: 'en-US' }, { name: 'Google UK English Male', lang: 'en_GB' }];
  const { ctx, p, errs } = await newPage(browser, { viewport: { width: 360, height: 740 } });
  await ctx.addInitScript(v => { window.__voices = v; }, VOICES);
  const VK = 'omar_b1_voice';
  const opts = id => p.$$eval('#' + id + ' option', o => o.map(x => x.textContent));
  const spoken = () => p.evaluate(() => window.__spoken);
  const until = (f, arg) => p.waitForFunction(f, arg, { timeout: 30000, polling: 20 });
  await p.goto(U); await seed(p); await p.goto(U);
  ok(await p.locator('section.vsec #vsf').count() === 1 && await p.locator('section.vsec #vsm').count() === 1 && await p.locator('section.vsec #vsrate').count() === 1, 'voice: the home screen has a voice for women, a voice for men and a speed');
  let o = await opts('vsf');
  ok(same(o.slice(1), ['Google UK English Female · en-GB', 'Google UK English Male · en-GB', 'Daniel · en-GB', 'Google US English · en-US', 'Samsung English Male · en-US', 'Karen · en-AU']), 'voice: English voices only, British first, Google first ' + JSON.stringify(o.slice(1)));
  ok(o[0] === 'Automatic (Google UK English Female)' && (await opts('vsm'))[0] === 'Automatic (Google UK English Male)', 'voice: "Automatic" names the voice it uses ' + o[0]);
  ok((await store(p))[VK] === undefined, 'voice: nothing is stored before a choice is made');
  await noOverflow(p, 'home with voice settings 360');
  // choose and remember
  await p.selectOption('#vsm', 'Daniel'); await p.selectOption('#vsrate', '0.85');
  ok(same(JSON.parse((await store(p))[VK]), { v: 1, f: '', m: 'Daniel', rate: 0.85 }), 'voice: the choice is stored under omar_b1_voice ' + (await store(p))[VK]);
  await p.reload();
  ok((await p.inputValue('#vsm')) === 'Daniel' && (await p.inputValue('#vsrate')) === '0.85' && (await p.inputValue('#vsf')) === '', 'voice: the choice is shown again after a reload');
  await p.click('[data-vs=testm]'); await until(() => window.__spoken.length >= 2);
  let sp = await spoken();
  ok(sp[0] === 'Daniel|Hello. This is the voice for the man’s lines.', 'voice: "Test" speaks with the chosen voice ' + sp[0]);
  await p.click('[data-vs=testf]'); await until(() => window.__spoken.some(x => /^Google UK English Female\|Hello/.test(x)));
  ok(true, 'voice: "Test" for the other voice');
  // practice uses the voices and the speed
  await p.evaluate(() => { window.__spoken = []; window.__rates = []; });
  await p.click('[data-go="l2"]'); await p.waitForSelector('#exam:not([hidden]) .rq'); await pickSet(p, 'l2-a');
  ok(await p.locator('details.vset #vsm').count() === 1 && (await p.inputValue('#vsm')) === 'Daniel', 'voice: the same settings are on the practice page');
  await p.evaluate(() => { window.__utt = 60; }); await p.click('[data-act=audio]');
  await until(() => /Question 9/.test(document.querySelector('#audio').textContent));
  sp = await spoken(); let rates = await p.evaluate(() => window.__rates);
  const who = new Set(sp.map(x => x.split('|')[0]));
  ok(who.has('Daniel') && who.has('Google UK English Female') && who.size === 2, 'voice: practice speaks with the chosen voices ' + [...who]);
  ok(rates.length > 5 && rates.every(r => [0.8075, 0.765].some(x => Math.abs(r - x) < 0.002)), 'speed: practice uses the chosen speed (0.85 × normal) ' + [...new Set(rates)]);
  // a change during play is used at once and does not restart the recording
  const n0 = sp.length, last = sp[n0 - 1].split('|')[1];
  await p.click('.vset summary'); await p.selectOption('#vsrate', '1.15'); await until(n => window.__spoken.length > n + 1, n0);
  sp = await spoken(); rates = await p.evaluate(() => window.__rates);
  ok([1.0925, 1.035].some(x => Math.abs(rates[rates.length - 1] - x) < 0.002), 'speed: a change is used at once ' + rates[rates.length - 1]);
  ok(sp[n0].split('|')[1] === last || sp[n0].split('|')[1] === sp[n0 - 1].split('|')[1], 'speed: the audio goes on from the same sentence');
  await p.click('[data-au=pause]'); await p.evaluate(() => { window.__utt = 3; });
  ok(JSON.parse((await store(p))[VK]).rate === 1.15, 'speed: the new speed is stored');
  // the full test: chosen voices, normal speed, no settings, no practice controls
  await p.goto(U + '#test-listening'); await p.click('[data-ft=start]'); await p.waitForSelector('#exam:not([hidden]) .rq');
  ok(await p.locator('.vset').count() === 0 && await p.locator('#vsbody').count() === 0, 'full test: no voice or speed settings inside the test');
  await p.evaluate(() => { window.__spoken = []; window.__rates = []; window.__wake = []; window.__fast = 600; }); await p.click('[data-act=audio]');
  await until(() => /Part 1 · Question 1/.test(document.querySelector('#audio').textContent));
  ok(await p.locator('#audio button').count() === 0 && await p.locator('[data-au]').count() === 0, 'full test: still no pause, replay or skip');
  ok((await p.evaluate(() => window.__wake))[0] === 'on:screen', 'full test: the screen is kept awake while the test plays');
  await p.evaluate(() => window.__hide(true)); await p.waitForTimeout(100); await p.evaluate(() => window.__hide(false));
  ok(/Continue the recording/.test(await p.textContent('#audio')) && await p.locator('#audio button').count() === 1 && await p.locator('[data-au]').count() === 0, 'full test: a hidden page stops the test and shows only "Continue"');
  await p.click('[data-act=audio]');
  await p.waitForFunction(k => JSON.parse(localStorage.getItem(k)).active.listening.checkUntil > 0, 'omar_b1_fulltest_v1', { timeout: 60000, polling: 50 });
  sp = await spoken(); rates = await p.evaluate(() => window.__rates);
  ok(rates.length > 100 && rates.every(r => r === 0.95 || r === 0.9), 'full test: always at normal speed, whatever the practice speed is ' + [...new Set(rates)]);
  ok(sp.some(x => /^Daniel\|/.test(x)) && sp.some(x => /^Google UK English Female\|/.test(x)), 'full test: uses the chosen voices');
  ok(sp.filter(x => /Now listen again/.test(x)).length === 15, 'full test: every recording still plays exactly twice');
  await p.click('[data-ft=finish]'); await p.click('[data-ft=finish]'); await p.waitForSelector('.ftres');
  // a stored voice that this device does not have
  const gone = JSON.stringify({ v: 1, f: 'Voice From Another Phone', m: '', rate: 1 });
  await p.evaluate(([k, v]) => localStorage.setItem(k, v), [VK, gone]); await p.goto(U);
  ok((await store(p))[VK] === gone && /not on this device/.test((await opts('vsf')).join('|')), 'voice: a voice that is missing on this device is kept in the setting and automatic is used');
  await p.evaluate(() => { window.__spoken = []; }); await p.click('[data-vs=testf]'); await until(() => window.__spoken.length >= 1);
  ok(/^Google UK English Female\|/.test((await spoken())[0]), 'voice: automatic voice speaks when the stored one is missing');
  await p.evaluate(k => localStorage.setItem(k, '{"v":7,"f":5}'), VK); await p.goto(U);
  ok((await p.inputValue('#vsf')) === '' && (await p.inputValue('#vsrate')) === '1' && (await store(p))[VK] === '{"v":7,"f":5}', 'voice: a damaged setting is ignored and not overwritten by opening the page');
  // nothing else is touched; the backup does not carry the device's voice
  const st = await store(p);
  ok(['grammar_map_v2', 'omar_b1_trainer_v1', 'omar_b1_w1', 'omar_b1_w2'].every(k => st[k] === FIXTURE[k]), 'voice: the practice record, the drafts and the other app\'s data are byte-identical');
  await p.click('.bkalt summary'); await p.click('[data-bk=showtext]');
  ok(!/omar_b1_voice/.test(await p.inputValue('#bktext')), 'voice: the setting is a device setting and is not part of the progress backup');
  // no English voice at all
  await ctx.addInitScript(() => { window.__voices = [{ name: 'Google Deutsch', lang: 'de-DE' }]; }); await p.goto(U);
  ok(/No English voice/.test(await p.textContent('#vsbody')), 'voice: a clear message when the device has no English voice');
  ok(!errs.length, 'voice: console errors ' + JSON.stringify(errs));
  await ctx.close();
  log('voice: picker, stored choice, speed in practice only, full test unchanged');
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
      if (/speech|speak/.test(name)) ok(/not available|did not start/.test(await p.textContent('#audio')), `${name}: says that there is no audio`);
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
  ok(same(Object.keys(A.keys).sort(), ['grammar_map_v2', 'omar_b1_trainer_v1', 'omar_b1_w1', 'omar_b1_w2']) && Object.keys(A.keys).every(k => A.keys[k] === FIXTURE[k]), 'backup: the file holds exactly the stored values');
  let st = await store(p);
  ok(same(b1(st), FIXTURE) && JSON.parse(st.omar_b1_backup_v1).lastExport.items === 4, 'backup: export changes nothing except its own note (omar_b1_backup_v1)');
  ok(/Backup made/.test(await p.textContent('#bkmsg')) && /Last export/.test(await p.textContent('#backup')), 'backup: export is confirmed on screen');
  // a different state on the device
  const OTHER = { 'r4-a': { first: { score: 1, max: 5, at: T0 + 9e8 } }, 'r1-a': { first: { score: 5, max: 5, at: T0 + 9e8 } } };
  const GM_DEV = JSON.stringify({ items: { t9k: { b: 1, d: 5, r: 1, w: 0 } }, sound: false, updatedAt: 1, log: {}, theme: null, voice: 'gb' });
  const DEVICE = { grammar_map_v2: GM_DEV, omar_b1_trainer_v1: JSON.stringify({ v: 2, sets: OTHER }), omar_b1_w1: 'Other draft', 'omar_b1_s_s1-a': 'A note that is not in the backup', 'omar_b1_w_w2-c': 'A story draft that is not in the backup' };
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
    'foreign-only.json': JSON.stringify({ ...A, keys: { other_key: '{"items":{}}' } }), 'damaged-map.json': JSON.stringify({ ...A, keys: { ...A.keys, grammar_map_v2: '{"hacked":true}' } }), 'damaged-record.json': JSON.stringify({ ...A, keys: { ...A.keys, omar_b1_trainer_v1: '{"v":2,"sets":{"r4-a":{"first":{"score":99,"max":5,"at":1}}}}' } }), 'empty.json': '' };
  for (const [name, text] of Object.entries(bad)) {
    const f = join(dir, name); writeFileSync(f, text); await p.goto(U); await choose(f);
    await p.waitForFunction(() => document.querySelector('#bkmsg').textContent.length > 0);
    ok(await p.locator('.bkask').count() === 0 && /not changed|Nothing was imported/.test(await p.textContent('#bkmsg')) && same(await store(p), before), `backup: invalid file refused, nothing changed (${name}): ${await p.textContent('#bkmsg')}`);
  }
  // a file that also carries keys that do not belong to the trainer
  const fileMixed = join(dir, 'mixed.json'); writeFileSync(fileMixed, JSON.stringify({ ...A, keys: { ...A.keys, omar_b1_voice: '{"hacked":true}', other_key: 'x' } }));
  await p.goto(U); await choose(fileMixed); await p.waitForSelector('.bkask');
  ok(/2 items in the file do not belong/.test(await p.textContent('.bkask')), 'backup: foreign keys in a file are announced as ignored');
  await p.click('[data-bk=confirm]'); await p.waitForSelector('#bkmsg:not(:empty)');
  st = await store(p);
  ok(!('omar_b1_voice' in st) && !('other_key' in st), 'backup: import never writes a key that is not on the list');
  ok(Object.keys(A.keys).every(k => st[k] === A.keys[k]), 'backup: after "Replace", the stored values equal the file exactly');
  ok(st['omar_b1_s_s1-a'] === DEVICE['omar_b1_s_s1-a'] && st['omar_b1_w_w2-c'] === DEVICE['omar_b1_w_w2-c'], 'backup: items that are not in the file stay as they were');
  ok(/Imported: practice record \(11 sets\)/.test(await p.textContent('#bkmsg')) && JSON.parse(st.omar_b1_backup_v1).lastImport.items === 4, 'backup: import is confirmed on screen and noted');
  const row = await p.locator('.prow', { has: p.locator('[data-go="r4"]') }).innerText();
  ok(/Set A · 4\/5/.test(row) && /Set B · 3\/5/.test(row), 'backup: the home screen shows the imported first-attempt scores at once');
  const sorted = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
  await p.reload(); ok(same(b1(await store(p)), sorted({ ...FIXTURE, 'omar_b1_s_s1-a': DEVICE['omar_b1_s_s1-a'], 'omar_b1_w_w2-c': DEVICE['omar_b1_w_w2-c'] })), 'backup: imported data identical after a reload');
  await open(p, 'w1'); await pickSet(p, 'w1-a'); ok((await p.inputValue('#g0')) === FIXTURE.omar_b1_w1, 'backup: an imported draft is shown in its task');
  // text instead of a file
  await p.goto(U); await p.click('.bkalt summary'); await p.click('[data-bk=showtext]');
  const text = await p.inputValue('#bktext'); const T = JSON.parse(text);
  ok(T.app === 'b1-practice' && T.keys.omar_b1_trainer_v1 === FIXTURE.omar_b1_trainer_v1 && Object.keys(A.keys).every(k => T.keys[k] === A.keys[k]), 'backup: the text version holds the same data');
  await reset(); await p.click('.bkalt summary'); await p.fill('#bktext', 'nonsense'); await p.click('[data-bk=readtext]');
  ok(/not a backup/.test(await p.textContent('#bkmsg')) && same(await store(p), before), 'backup: bad text refused, nothing changed');
  await p.fill('#bktext', text); await p.click('[data-bk=readtext]'); await p.waitForSelector('.bkask'); await p.click('[data-bk=confirm]');
  st = await store(p); ok(st.omar_b1_trainer_v1 === FIXTURE.omar_b1_trainer_v1 && st.grammar_map_v2 === FIXTURE.grammar_map_v2, 'backup: import from text works after the same question');
  // nothing to export
  await clearB1(p); await p.evaluate(() => localStorage.removeItem('grammar_map_v2')); await p.goto(U); await p.click('[data-bk=export]');
  ok(/no progress to export/.test(await p.textContent('#bkmsg')), 'backup: an empty record is not exported');
  await p.setViewportSize({ width: 360, height: 740 }); await p.goto(U); await noOverflow(p, 'backup 360');
  ok(!errs.length, 'backup: console errors ' + JSON.stringify(errs));
  await ctx.close();
  log('backup: export, import, cancel and invalid files checked');
}

// ============================================================================
// 7. Full test: reserved sets, saved state, deadline, listening sequence, result
// ============================================================================
if (want('fulltest')) {
  const FK = 'omar_b1_fulltest_v1', LABEL = 'Approximate practice estimate - not an official Cambridge score.';
  const RP = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'], LP = ['l1', 'l2', 'l3', 'l4'];
  const { ctx, p, errs } = await newPage(browser, { viewport: { width: 360, height: 740 } });
  const ft = pg => pg.evaluate(k => JSON.parse(localStorage.getItem(k)), FK);
  const part = async (pg, id) => { await pg.click(`.np[data-part="${id}"]`); await pg.waitForFunction(n => { const e = document.querySelector('.np.on b'); return !!e && e.textContent === 'Part ' + n; }, id.slice(1)); };
  const feedback = pg => pg.evaluate(() => ['[data-act=check]', '.tips', '.score', '.why', '.ev', '.mk', '.fb', '.setb', '[data-act=script]', '[data-act=replay]', '.cap'].filter(q => document.querySelector('#exam ' + q)));
  const practiceText = pg => pg.evaluate(() => [...document.querySelectorAll('#home section.paper:not(.ft):not(.backup):not(.vsec)')].map(e => e.innerText).join('\n'));
  await p.goto(U); await seed(p); await p.goto(U);
  const fixtureB1 = Object.fromEntries(Object.keys(FIXTURE).sort().map(k => [k, FIXTURE[k]]));
  const homeBefore = await practiceText(p);

  // reserved sets exist, one per part, and practice never offers them
  for (const id of [...RP, ...LP]) {
    ok(reserved(id).length === 1 && practice(id).length >= 3, `${id}: at least 3 practice sets and exactly 1 reserved set`);
    await open(p, id);
    const offered = await p.$$eval('.setb[data-set]', b => b.map(x => x.dataset.set));
    ok(same(offered, practice(id).map(s => s.id)) && !offered.some(x => /-t$/.test(x)), `${id}: practice offers only the practice sets (${offered})`);
  }
  await p.goto(U + '#reading-1'); await p.waitForSelector('#exam:not([hidden]) .rq');
  ok(!(await p.locator('#exam').innerText()).includes(reserved('r1')[0].items[0].options[0]), 'practice addresses carry no set id, so a reserved set cannot be opened as practice');
  ok(!homeBefore.includes('full test') && !/Set T/.test(homeBefore), 'home: practice rows do not mention the reserved sets');

  // ---------- Reading ----------
  await p.goto(U);
  ok(await p.locator('section.ft [data-ft=open]').count() === 2 && /Not started/.test(await p.locator('section.ft').innerText()), 'home: full test section with a Reading and a Listening paper');
  await noOverflow(p, 'home with full test 360');
  await p.click('[data-ft=open][data-paper=reading]');
  ok(/45 minutes/.test(await p.locator('.ftrules').innerText()) && (await store(p))[FK] === undefined, 'reading: the rules are shown first and nothing is started or stored yet');
  const t0 = Date.now(); await p.click('[data-ft=start]'); await p.waitForSelector('#exam:not([hidden]) .rq');
  let S = await ft(p); const R0 = S.active.reading;
  ok(same(R0.ids, RP.map(id => reserved(id)[0].id)), 'reading: the started test holds a snapshot of the reserved set ids ' + R0.ids);
  ok(R0.deadline - R0.startedAt === 45 * 60000 && Math.abs(R0.startedAt - t0) < 5000, 'reading: the deadline is stored, 45 minutes after the start');
  ok(/45 min left/.test(await p.textContent('#xtimer')), 'reading: the countdown is shown');
  ok(!(await feedback(p)).length, 'reading: no check button, tips, set picker or feedback while the test runs ' + await feedback(p));
  await noOverflow(p, 'reading test 360');
  // answer Part 1 (first question wrong) and see every answer saved at once
  await answer(p, 'r1', reserved('r1')[0], 'wrong1');
  S = await ft(p); const k1 = reserved('r1')[0].items.map(q => String(q.key)); k1[0] = String((reserved('r1')[0].items[0].key + 1) % 3);
  ok(same(S.active.reading.ans['r1-t'], k1), 'reading: each answer is saved as it is given ' + JSON.stringify(S.active.reading.ans['r1-t']));
  for (const id of ['r2', 'r3']) { await part(p, id); await answer(p, id, reserved(id)[0]); }
  S = await ft(p); ok(S.active.reading.pos.part === 'r3', 'reading: the position is saved after navigation ' + JSON.stringify(S.active.reading.pos));
  ok(!(await feedback(p)).length, 'reading: still no feedback after answering');
  const mid = (await store(p))[FK];
  // reload: same test, same answers, same deadline
  await p.reload(); await p.waitForSelector('#exam:not([hidden]) .rq');
  ok((await store(p))[FK] === mid, 'reading: a reload changes nothing in the saved test');
  ok(await p.locator('.np.on').innerText().then(t => /Part 3/.test(t)), 'reading: after a reload the test continues in the same part');
  ok(await p.locator('#g0 input:checked').count() === 1, 'reading: answers are shown again after a reload');
  // a new browser session with the same storage (tab closed, browser restarted)
  const state = await ctx.storageState();
  const B = await newPage(browser, { viewport: { width: 360, height: 740 }, storageState: state });
  await B.p.goto(U);
  ok(await B.p.locator('#home').isVisible() && /In progress/.test(await B.p.locator('section.ft').innerText()) && /Continue/.test(await B.p.locator('[data-ft=open][data-paper=reading]').innerText()), 'reading: in a new session the home screen offers "Continue"; the test is not restarted and not opened by itself');
  ok((await store(B.p))[FK] === mid, 'reading: a new session leaves the saved test exactly as it was');
  await B.p.click('[data-ft=open][data-paper=reading]'); await B.p.waitForSelector('#exam:not([hidden]) .rq');
  S = await ft(B.p); ok(S.active.reading.startedAt === R0.startedAt && S.active.reading.deadline === R0.deadline && same(S.active.reading.ans['r2-t'], reserved('r2')[0].key), 'reading: start time, deadline and answers are the same in the new session');
  ok(!B.errs.length, 'reading (new session): console errors ' + JSON.stringify(B.errs)); await B.ctx.close();
  // finish the paper
  for (const id of ['r4', 'r5', 'r6']) { await part(p, id); await answer(p, id, reserved(id)[0]); }
  await p.click('[data-ft=finish]');
  ok(/cannot change your answers/.test(await p.locator('#practice').innerText()) && (await ft(p)).active.reading, 'reading: "Finish" asks first');
  await p.click('[data-ft=nofinish]'); ok(!(await p.locator('[data-ft=nofinish]').count()) && (await ft(p)).active.reading, 'reading: "Go back" keeps the test running');
  await p.click('[data-ft=finish]'); await p.click('[data-ft=finish]'); await p.waitForSelector('.ftres');
  S = await ft(p); let A1 = S.attempts[0];
  ok(S.active.reading === null && S.attempts.length === 1 && A1.paper === 'reading' && A1.score === 31 && A1.max === 32 && A1.reason === 'finished', 'reading: the attempt is filed with its score ' + A1.score + '/' + A1.max);
  ok(same(A1.parts.map(x => x.score + '/' + x.max), ['4/5', '5/5', '5/5', '5/5', '6/6', '6/6']), 'reading: part scores follow the blueprint 5+5+5+5+6+6');
  const res = await p.locator('.ftres').innerText();
  ok(/31 \/ 32/.test(await p.textContent('.ftraw')) && /above 160/.test(await p.textContent('.ftest')) && (await p.textContent('.ftlabel')) === LABEL, 'reading: raw score, estimate and the exact label');
  ok(res.indexOf('31 / 32') < res.indexOf('Estimate') && res.indexOf('Estimate') < res.indexOf(LABEL), 'reading: the raw score comes first, then the estimate with its label');
  ok(/13 = 120, 23 = 140, 29 = 160/.test(await p.locator('.ftdoc').textContent()), 'reading: the formula and its anchors are documented on the result');
  ok(await p.evaluate(() => location.hash) === '#result-reading-1', 'reading: the result has its own address');
  await noOverflow(p, 'reading result 360');
  let st = await store(p);
  ok(Object.keys(fixtureB1).every(k => st[k] === fixtureB1[k]), 'reading: the practice record, the drafts and the other app\'s data are byte-identical after a full test');
  await p.goto(U); ok(await practiceText(p) === homeBefore, 'reading: practice rows on the home screen are unchanged by the full test');
  ok(/Last result: 31 \/ 32/.test(await p.locator('section.ft').innerText()), 'home: the full-test result is shown in its own section');
  // review
  await p.click('section.ft a[href="#result-reading-1"]'); await p.waitForSelector('.ftres'); await p.click('[data-ft=review]'); await p.waitForSelector('#exam:not([hidden]) .rq');
  ok(await p.locator('#body input:not([disabled])').count() === 0 && await p.locator('.why').count() >= 5 && /Review/.test(await p.textContent('#pstrip')), 'review: answers are locked and the explanations are shown');
  await part(p, 'r6'); ok(await p.locator('.fb li').count() === 6 && await p.locator('#body input:not([disabled])').count() === 0, 'review: every part can be reviewed');
  ok((await store(p))[FK] === JSON.stringify(S), 'review: looking at a finished test changes nothing');
  await p.click('[data-ft=result]'); await p.waitForSelector('.ftres');
  // time runs out while the page is closed
  await p.goto(U + '#test-reading'); await p.waitForSelector('.ftrules');
  ok(/already done this paper once/.test(await p.locator('#home').innerText()), 'reading: a repeat is announced as a repeat');
  await p.click('[data-ft=start]'); await p.waitForSelector('#exam:not([hidden]) .rq');
  await answer(p, 'r1', reserved('r1')[0]);
  await p.evaluate(k => { const o = JSON.parse(localStorage.getItem(k)); o.active.reading.deadline = Date.now() - 60000; o.active.reading.startedAt -= 46 * 60000; localStorage.setItem(k, JSON.stringify(o)); }, FK);
  await p.reload(); await p.waitForSelector('.ftres');
  S = await ft(p);
  ok(S.active.reading === null && S.attempts.length === 2 && S.attempts[1].reason === 'time' && S.attempts[1].score === 5, 'timeout while away: the test is submitted with the answers given, not restarted');
  ok(S.attempts[1].endedAt <= Date.now() - 59000, 'timeout while away: the end time is the deadline, not the time of the visit');
  ok(/time ran out/.test(await p.locator('.ftres').innerText()) && /5 \/ 32/.test(await p.textContent('.ftraw')) && /below 120/.test(await p.textContent('.ftest')), 'timeout while away: the result says so');
  // time runs out during the test
  await p.goto(U + '#test-reading'); await p.click('[data-ft=start]'); await p.waitForSelector('#exam:not([hidden]) .rq');
  await part(p, 'r6'); await p.fill('#g0', reserved('r6')[0].accept[0][0]);
  await p.evaluate(k => { const o = JSON.parse(localStorage.getItem(k)); o.active.reading.deadline = Date.now() + 2500; localStorage.setItem(k, JSON.stringify(o)); }, FK);
  await p.reload(); await p.waitForSelector('#exam:not([hidden]) .rq');
  ok(/0:0\d left/.test(await p.textContent('#xtimer')) && await p.locator('#xtimer.low').count() === 1, 'timeout: the last minutes are counted in seconds');
  await p.waitForSelector('.ftres', { timeout: 8000 });
  S = await ft(p);
  ok(S.active.reading === null && S.attempts.length === 3 && S.attempts[2].reason === 'time' && S.attempts[2].score === 1, 'timeout: at the deadline the test is submitted automatically');
  await p.click('[data-ft=review]'); await p.waitForSelector('#exam:not([hidden]) .rq');
  ok(await p.locator('#body input:not([disabled])').count() === 0, 'timeout: the answers are locked');
  log('full test: Reading paper, resume, finish, review and both time-outs checked');

  // ---------- Listening ----------
  const recs = [];
  for (const id of LP) { const set = reserved(id)[0]; for (const r of (set.items || [set])) { const l = typeof r.script === 'string' ? r.script : r.script[0][1]; recs.push(l.slice(0, 40)); } }
  ok(recs.length === 15 && new Set(recs).size === 15, 'listening: 15 recordings in the paper (7 + 6 + 1 + 1)');
  const heard = pg => pg.evaluate(R => { const all = window.__spoken.map(x => x.slice(x.indexOf('|') + 1)).join(' '); return R.map(r => all.split(r).length - 1); }, recs);
  const until = (pg, f, ms = 60000) => pg.waitForFunction(f, FK, { timeout: ms, polling: 50 });
  await p.goto(U); await p.click('[data-ft=open][data-paper=listening]');
  ok(/twice/.test(await p.locator('.ftrules').innerText()), 'listening: the rules are shown first');
  await p.click('[data-ft=start]'); await p.waitForSelector('#exam:not([hidden]) .rq');
  S = await ft(p);
  ok(same(S.active.listening.ids, LP.map(id => reserved(id)[0].id)) && S.active.listening.play === 0 && !S.active.listening.heard, 'listening: the started test holds the reserved set ids');
  ok(await p.locator('#xtimer').isHidden(), 'listening: no clock while the recordings play');
  await p.waitForTimeout(400); ok((await p.evaluate(() => window.__spoken.length)) === 0, 'listening: nothing plays before "Start the recording"');
  await p.evaluate(() => { window.__fast = 600; });
  await p.click('[data-act=audio]');
  await until(p, k => JSON.parse(localStorage.getItem(k)).active.listening.checkUntil > 0);
  ok(same(await heard(p), recs.map(() => 2)), 'listening: every recording is played exactly twice ' + await heard(p));
  ok((await p.evaluate(() => window.__spoken.filter(x => /Now listen again/.test(x)).length)) === 15, 'listening: "Now listen again" before every second play');
  ok(await p.locator('.np.on').innerText().then(t => /Part 4/.test(t)), 'listening: the screen follows the recording to the last part');
  ok(/recordings have finished/.test(await p.textContent('#audio')) && await p.locator('#audio button').count() === 0, 'listening: after the end there is no way to play anything again');
  await p.evaluate(() => window.__hide(true)); await p.evaluate(() => window.__hide(false));
  ok(/recordings have finished/.test(await p.textContent('#audio')) && await p.locator('#audio button').count() === 0 && (await ft(p)).active.listening.checkUntil > 0, 'listening: hiding the page in the check time changes nothing');
  ok(/Check: [12]:\d\d left/.test(await p.textContent('#xtimer')), 'listening: two minutes of check time are counted down');
  const cu = (await ft(p)).active.listening.checkUntil; ok(Math.abs(cu - Date.now() - 120000) < 8000, 'listening: the end of the check time is stored');
  for (const id of LP) { await part(p, id); await answer(p, id, reserved(id)[0], id === 'l2' ? 'wrong1' : 'right'); }
  ok(!(await feedback(p)).length, 'listening: no feedback, script or replay during the test ' + await feedback(p));
  await noOverflow(p, 'listening test 360');
  await p.click('[data-ft=finish]'); await p.click('[data-ft=finish]'); await p.waitForSelector('.ftres');
  S = await ft(p); let L1 = S.attempts[3];
  ok(S.active.listening === null && L1.paper === 'listening' && L1.score === 24 && L1.max === 25 && same(L1.parts.map(x => x.score + '/' + x.max), ['7/7', '5/6', '6/6', '6/6']), 'listening: scored 24/25 by the blueprint 7+6+6+6');
  ok(/24 \/ 25/.test(await p.textContent('.ftraw')) && /above 160/.test(await p.textContent('.ftest')) && (await p.textContent('.ftlabel')) === LABEL && /11 = 120, 18 = 140, 23 = 160/.test(await p.locator('.ftdoc').textContent()), 'listening: raw score, estimate, label and formula');
  await p.click('[data-ft=review]'); await p.waitForSelector('#exam:not([hidden]) .rq');
  ok(await p.locator('#body input:not([disabled])').count() === 0 && /Checked/.test(await p.textContent('#audio')), 'listening review: answers locked, script and audio available');

  // an interrupted Listening test: nothing plays by itself, finished recordings are not repeated
  await p.goto(U + '#test-listening'); await p.click('[data-ft=start]'); await p.waitForSelector('#exam:not([hidden]) .rq');
  // the page is hidden before any sound was heard: the test has not begun
  await p.evaluate(() => { window.__fast = 1; window.__mode = 'silent'; window.__spoken = []; });
  await p.click('[data-act=audio]'); await p.evaluate(() => window.__hide(true));
  ok(await p.locator('#audio [data-act=audio]').count() === 1 && await p.locator('#audio button').count() === 1 && (await ft(p)).active.listening.play === 0 && (await p.evaluate(() => window.__spoken.length)) === 0, 'listening: hidden before any sound, the test waits at the first recording');
  await p.evaluate(() => { window.__hide(false); window.__mode = 'ok'; });
  await p.evaluate(() => { window.__fast = 25; window.__spoken = []; });
  await p.click('[data-act=audio]');
  await p.waitForFunction(() => /Part 1 · Question 1 · first time/.test(document.querySelector('#audio').textContent), null, { polling: 20 });
  ok(await p.locator('#audio button').count() === 0, 'listening: while a recording plays there is no pause, stop or replay control');
  await part(p, 'l3'); const n1 = await p.evaluate(() => window.__spoken.length);
  ok(/Audio is playing/.test(await p.textContent('#audio')), 'listening: looking at another part does not stop the recording');
  await p.waitForFunction(() => /Question 2/.test(document.querySelector('#audio').textContent), null, { polling: 20 });
  ok((await p.evaluate(() => window.__spoken.length)) > n1 && await p.locator('.np.on').innerText().then(t => /Part 1/.test(t)), 'listening: the screen moves on with the next recording');
  // ---- the page is hidden during the test: it stops cleanly, "Continue" on return, no extra play ----
  const label = re => p.waitForFunction(r => new RegExp(r).test(document.querySelector('#audio').textContent), re, { polling: 10, timeout: 30000 });
  const said = (r, n) => p.waitForFunction(([r, n]) => window.__spoken.filter(x => x.includes(r)).length >= n, [r, n], { polling: 10, timeout: 30000 });
  const hide = h => p.evaluate(h => window.__hide(h), h);
  const nlisten = () => p.evaluate(() => window.__spoken.filter(x => /Now listen again/.test(x)).length);
  const play = async () => (await ft(p)).active.listening.play;
  const audioBtns = async () => [await p.locator('#audio button').count(), await p.locator('#audio [data-act=audio]').count(), await p.locator('[data-au]').count()];
  // (a) in the middle of a first play
  await p.evaluate(() => { window.__utt = 250; });
  await label('Question 3 · first time');
  await part(p, 'l3'); await p.fill('#g0', 'kept answer');
  const ansBefore = JSON.stringify((await ft(p)).active.listening.ans);
  await said(recs[2], 1);
  await p.evaluate(() => { window.__wake = []; });
  await hide(true);
  let nH = await p.evaluate(() => window.__spoken.length); await p.waitForTimeout(700);
  ok((await p.evaluate(() => window.__spoken.length)) === nH, 'hidden page: the test audio stops at once');
  let at = await p.textContent('#audio');
  ok(/Continue the recording/.test(at) && /left the page/.test(at) && /answers are kept/.test(at), 'hidden page: "Continue" and "Your answers are kept" are shown');
  ok(same(await audioBtns(), [1, 1, 0]), 'hidden page: the only button is "Continue"; no pause, replay or skip ' + await audioBtns());
  ok(await play() === 4 && (await ft(p)).active.listening.heard, 'hidden page: the place in the test is the interrupted play (first play of question 3)');
  ok((await p.evaluate(() => window.__wake)).includes('off'), 'hidden page: the screen lock is released');
  await hide(false); await p.waitForTimeout(500);
  ok((await p.evaluate(() => window.__spoken.length)) === nH && /Continue the recording/.test(await p.textContent('#audio')), 'hidden page: nothing plays by itself on return');
  ok((await p.inputValue('#g0')) === 'kept answer' && JSON.stringify((await ft(p)).active.listening.ans) === ansBefore, 'hidden page: the answers are kept');
  await p.evaluate(() => { window.__spoken = []; window.__wake = []; window.__utt = 3; });
  await p.click('[data-act=audio]');
  await label('Question 3 · first time');
  ok(same(await audioBtns(), [0, 0, 0]) && (await p.evaluate(() => window.__wake))[0] === 'on:screen', 'after "Continue": the test plays again with no controls, screen kept awake');
  await p.evaluate(() => { window.__utt = 250; });
  await label('Question 4 · second time'); await said(recs[3], 2);
  let hd = await heard(p);
  ok(hd[2] === 2 && hd[1] === 0 && hd[0] === 0, 'after "Continue": the interrupted recording starts again from its beginning and gets its two plays, no third; finished recordings are not repeated ' + hd.slice(0, 5));
  // (b) in the middle of a second play
  await hide(true); await hide(false);
  ok(await play() === 7 && /Continue the recording/.test(await p.textContent('#audio')), 'hidden in a second play: the place is that second play');
  await p.evaluate(() => { window.__spoken = []; window.__utt = 3; });
  await p.click('[data-act=audio]');
  await label('Question 5 · first time');
  hd = await heard(p);
  ok(hd[3] === 1 && await nlisten() === 1, 'hidden in a second play: "Continue" plays it once more as the second play, not a first and a second ' + hd.slice(0, 5));
  // (c) in the silence after a second play: that recording is finished
  await p.evaluate(() => { window.__fast = 1; });
  await p.waitForFunction(k => JSON.parse(localStorage.getItem(k)).active.listening.play === 10, FK, { polling: 10, timeout: 60000 });
  ok(/Question 5 · second time/.test(await p.textContent('#audio')), 'the silence after the second play of question 5');
  await hide(true); await hide(false);
  ok(await play() === 10 && /Continue the recording/.test(await p.textContent('#audio')), 'hidden in the silence after a second play: the test stops');
  await p.evaluate(() => { window.__spoken = []; window.__fast = 25; });
  await p.click('[data-act=audio]');
  await label('Question 6 · first time'); await said(recs[5], 1);
  hd = await heard(p);
  ok(hd[4] === 0 && hd[5] === 1, 'hidden in the silence after a second play: "Continue" goes on with the next recording, the finished one gets no third play ' + hd.slice(0, 7));
  await until(p, k => JSON.parse(localStorage.getItem(k)).active.listening.play >= 5);
  await p.reload(); await p.waitForSelector('#exam:not([hidden]) .rq');
  const P = (await ft(p)).active.listening.play;
  await p.waitForTimeout(500);
  ok((await p.evaluate(() => window.__spoken.length)) === 0 && /Continue the recording/.test(await p.textContent('#audio')), 'listening: after a reload nothing plays until "Continue" is pressed');
  ok((await ft(p)).active.listening.play === P && P >= 5, 'listening: the place in the test is kept (play ' + P + ' of 30)');
  await p.evaluate(() => { window.__fast = 600; });
  await p.click('[data-act=audio]');
  await until(p, k => JSON.parse(localStorage.getItem(k)).active.listening.checkUntil > 0);
  const exp = recs.map((_, r) => r < Math.floor(P / 2) ? 0 : r === Math.floor(P / 2) && P % 2 ? 1 : 2);
  ok(same(await heard(p), exp), 'listening: after "Continue", finished recordings are not played again and the rest play to the end ' + await heard(p));
  // the check time ends by itself
  await part(p, 'l3'); await p.fill('#g0', reserved('l3')[0].accept[0][0]);
  await p.evaluate(k => { const o = JSON.parse(localStorage.getItem(k)); o.active.listening.checkUntil = Date.now() + 2000; localStorage.setItem(k, JSON.stringify(o)); }, FK);
  await p.reload(); await p.waitForSelector('#exam:not([hidden]) .rq');
  ok(/recordings have finished/.test(await p.textContent('#audio')) && (await p.inputValue('#g0')) === reserved('l3')[0].accept[0][0], 'listening: in the check time a reload keeps the answers and plays nothing');
  await p.waitForSelector('.ftres', { timeout: 8000 });
  S = await ft(p);
  ok(S.active.listening === null && S.attempts.length === 5 && S.attempts[4].score === 1 && S.attempts[4].reason === 'finished', 'listening: when the check time is up the test is submitted automatically');

  // both papers can be in progress at once; a damaged entry never starts or restarts a test
  await p.goto(U); st = await store(p);
  ok(Object.keys(fixtureB1).every(k => st[k] === fixtureB1[k]), 'full test: after five attempts the practice record, drafts and the other app\'s data are still byte-identical');
  ok(await practiceText(p) === homeBefore, 'full test: practice rows still unchanged');
  ok(await p.locator('section.ft .scores li').count() === 5, 'home: every full-test attempt is listed');
  await p.click('.bkalt summary'); await p.click('[data-bk=showtext]');
  const T = JSON.parse(await p.inputValue('#bktext'));
  ok(T.keys[FK] === st[FK] && JSON.parse(T.keys[FK]).attempts.length === 5, 'backup: the export includes the full-test attempts');
  await p.evaluate(k => localStorage.setItem(k, '{"v":1,"active":{"reading":{"ids":"x"}},"attempts":"no"}'), FK);
  await p.goto(U + '#test-reading'); await p.waitForSelector('.ftrules');
  ok(await p.locator('[data-ft=start]').count() === 1 && (await store(p))[FK].includes('"ids":"x"'), 'a damaged full-test record does not break the page and is not overwritten by opening it');
  await p.goto(U + '#result-reading-9'); ok(await p.locator('#home section.ft').count() === 1, 'a result that does not exist leads home');
  ok(!errs.length, 'full test: console errors ' + JSON.stringify(errs));
  if (SHOTS) { await p.evaluate((k, v) => localStorage.setItem(k, v), FK, st[FK]).catch(() => {}); }
  await ctx.close();
  log('full test: Listening paper, interruption, check time and storage separation checked');
}

await browser.close(); server.close();
console.log(`\n${passed} browser checks passed, ${fails} failed.`);
process.exit(fails ? 1 : 0);
