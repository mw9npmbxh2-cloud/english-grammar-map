// Browser checks for what the study pages share: the phone's Back button (Grammar Map, B2 Grammar, Vocabulary),
// "restore from text" and the "not saved" line (Grammar Map, B2 Grammar), the way home, and the landing page's look.
// Needs Playwright with Chromium; it is a test tool, not a dependency of the site.
// Run: node tests/pages-browser.mjs   (exits 1 on any failure)
//      --only=back,restore,home,landing runs some sections; --shots=DIR saves screenshots
// Every section runs at 360, 390 and 673 px, light and dark. Headless Chromium is not a phone: the Back button and the
// back gesture of the real device still need a check by hand.
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const arg = n => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').slice(n.length + 3);
const SHOTS = arg('shots'), ONLY = arg('only').split(',').filter(Boolean), want = n => !ONLY.length || ONLY.includes(n);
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

let fails = 0, passed = 0;
const ok = (cond, msg) => { if (cond) passed++; else { fails++; console.log('FAIL  ' + msg); } };
const eq = (got, wanted, msg) => ok(JSON.stringify(got) === JSON.stringify(wanted), `${msg}: got ${JSON.stringify(got)}, want ${JSON.stringify(wanted)}`);

const SIZES = [[360, 740], [390, 844], [673, 841]], VIEWS = SIZES.flatMap(([w, h]) => ['light', 'dark'].map(scheme => ({ w, h, scheme, name: `${w}-${scheme}` })));
const K = { gm: 'grammar_map_v2', b2: 'omar_b2_grammar_v1', voc: 'omar_vocab_v1' };
const FILE = { gm: 'grammar-map.html', b2: 'b2-grammar.html', voc: 'vocabulary.html' };
const DAY = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
// what the three pages saved before this version (older Grammar Map cards have no x)
const STORED = {
  gm: JSON.stringify({ items: { t29k: { b: 2, d: DAY + 2, r: 2, w: 0 }, t1f0: { b: 0, d: DAY, r: 0, w: 2 }, t1q1: { b: 1, d: DAY, r: 3, w: 1, x: 1 } }, sound: false, updatedAt: 7, log: { [DAY - 1]: [3, 2] }, theme: null, voice: 'gb' }),
  b2: JSON.stringify({ items: { t1k: { b: 1, d: DAY + 1, r: 1, w: 0 }, t28f6: { b: 0, d: DAY, r: 0, w: 1, x: 1 } }, sound: false, updatedAt: 9, log: { [DAY - 1]: [2, 1] }, theme: null, voice: 'us' }),
  voc: JSON.stringify({ v: 1, items: { h01: { s: 2, n: DAY - 3, b: 1, d: DAY, r: 1, w: 0, c: [] }, w05: { s: 1, n: DAY - 3, b: 0, d: DAY, r: 0, w: 1, c: [], x: 1 } }, voice: { name: '', rate: 1 }, topic: 'mix', log: { [DAY - 3]: [2, 1] }, updatedAt: 5 }),
};

const browser = await chromium.launch();
const errors = [];
async function device(v, seed = {}, init) {
  const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, colorScheme: v.scheme, locale: 'ar-SA' });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.on('pageerror', e => errors.push(v.name + ' ' + String(e)));
  await p.goto(BASE + 'tests/cefr-levels.json');
  await p.evaluate(d => { for (const k of Object.keys(d)) localStorage.setItem(k, d[k]); }, seed);
  return { ctx, p };
}
const store = p => p.evaluate(() => { const o = {}; for (const k of Object.keys(localStorage).sort()) o[k] = localStorage.getItem(k); return o; });
const openLayers = p => p.evaluate(() => ['sheet', 'drill', 'menu'].filter(x => { const e = document.getElementById(x); return e && !e.hidden; }).join());
const at = p => p.url().split('/').pop();
const noOverflow = async (p, where) => { const r = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); ok(r[0] <= r[1], `${where}: wider than the screen ${r}`); };
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: join(SHOTS, name + '.png') }); } };
// a step that this page took back itself needs a moment; a real person is slower than this
const settle = p => p.waitForTimeout(80);
// runs the jobs four at a time: every job has its own browser context, so they share nothing
async function pool(jobs, n = 4) { const q = jobs.slice(); await Promise.all(Array.from({ length: n }, async () => { while (q.length) { const j = q.shift(); try { await j.run(); } catch (e) { ok(false, `${j.name}: stopped: ${String(e).split('\n')[0]}`); } } })); }

// ============================================================================
// 1. Back closes the top layer only; closing by hand leaves no extra step
// ============================================================================
const UI = {
  gm: { ready: '.leaf', row: '.leaf[data-t="3"]', menu: '.hero [data-act="menu"]', drill: '#dock [data-act="mixed"], #dock [data-act="review"]', inSheet: '[data-act="drill-topic"]' },
  b2: { ready: '.leaf', row: '.leaf[data-t="5"]', menu: '.hero [data-act="menu"]', drill: '#dock [data-act="mixed"], #dock [data-act="review"]', inSheet: '[data-act="drill-topic"]' },
  voc: { ready: '.w-row', row: '.w-row[data-id="h04"]', menu: '.hero [data-act="menu"]', drill: '#dock [data-act="review"]', inSheet: null },
};
const focusOn = (p, sel) => p.evaluate(s => !!document.activeElement && document.activeElement.matches(s), sel);
async function backJob(id, v) {
  const u = UI[id], N = `back ${id} ${v.name}`, { ctx, p } = await device(v, { [K[id]]: STORED[id] });
  const enter = async () => { await p.goto(BASE + 'index.html'); await p.click(`a[href="${FILE[id]}"]`); await p.waitForSelector(u.ready); };
  const home = async why => { eq([at(p), await openLayers(p), await p.evaluate(() => document.documentElement.classList.contains('lock'))], [FILE[id], '', false], `${N}: ${why}: the page is there with nothing open`); };
  const back = async () => { await p.goBack(); await settle(p); };
  const leaves = async why => { await p.goBack(); await settle(p); eq(at(p), 'index.html', `${N}: ${why}: one Back leaves the page`); };
  await enter();

  // sheet, at a scrolled position
  await p.locator(u.row).scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, 60)); await p.waitForTimeout(60);
  const y = await p.evaluate(() => window.scrollY); ok(y > 100, `${N}: the page is scrolled (${y})`);
  const row = p.locator(u.row);
  await row.evaluate(e => { e.focus({ preventScroll: true }); e.click(); });
  eq(await openLayers(p), 'sheet', `${N}: the sheet is open`);
  await back(); await home('Back on a sheet');
  if (at(p) !== FILE[id]) await enter();
  ok(await focusOn(p, u.row), `${N}: Back on a sheet returns the focus to its row`);
  eq(await p.evaluate(() => window.scrollY), y, `${N}: Back on a sheet keeps the scroll position`);
  // the same place after closing by hand
  await row.evaluate(e => { e.focus({ preventScroll: true }); e.click(); }); await p.click('[data-act="close-sheet"]'); await settle(p);
  eq([await p.evaluate(() => window.scrollY), await focusOn(p, u.row)], [y, true], `${N}: ✕ on a sheet keeps the scroll position and the focus`);
  await leaves('after a sheet closed with ✕');

  // settings
  await enter(); await p.click(u.menu); await back(); await home('Back on the settings');
  if (at(p) !== FILE[id]) await enter();
  ok(await focusOn(p, u.menu), `${N}: Back on the settings returns the focus to the button`);
  // Forward must not bring an empty layer back, and must not add a step
  await p.goForward().catch(() => {}); await settle(p); await home('Forward after Back');
  await p.click(u.menu); eq(await openLayers(p), 'menu', `${N}: the settings open again after Forward`);
  await p.click('[data-act="close-menu"]'); await settle(p);
  await leaves('after Forward');

  // drill: an answer that was given but not passed with "next" is kept, exactly like ✕
  await enter(); const before = JSON.parse((await store(p))[K[id]]);
  await p.locator(u.drill).first().click(); eq(await openLayers(p), 'drill', `${N}: the drill is open`);
  if (id === 'voc') { await p.click('#drill-panel [data-act="reveal"]'); }
  else if (await p.locator('#drill-panel [data-act="reveal"]').count()) await p.click('#drill-panel [data-act="reveal"]');
  else if (await p.locator('#drill-panel .opt').count()) await p.click('#drill-panel .opt >> nth=0');
  else { await p.click('[data-act="k-show"]'); await p.click('[data-act="k-no"]'); }
  await back(); await home('Back in a drill');
  const count = S => Object.values(S.log).reduce((a, L) => a + L[0], 0);
  eq(count(JSON.parse((await store(p))[K[id]])), count(before) + 1, `${N}: Back in a drill keeps the answer that was given`);
  if (at(p) !== FILE[id]) await enter();
  await leaves('after a drill');

  // drill from a sheet is one layer
  if (u.inSheet) {
    await enter(); await p.click(u.row); await p.click(u.inSheet); eq(await openLayers(p), 'drill', `${N}: the drill took the sheet's place`);
    await back(); await home('Back in a drill opened from a sheet');
    if (at(p) !== FILE[id]) await enter();
    ok(await focusOn(p, u.row), `${N}: focus is on the row that opened the sheet`);
    await leaves('after a drill opened from a sheet');
    // and a sheet opened from the end of a drill
    await enter(); await p.click(u.row); await p.click('[data-act="test-out"]');
    for (let i = 0; i < 12 && !(await p.locator('#drill-panel .sum-score').count()); i++) {
      if (await p.locator('#drill-panel .opt').count()) await p.click('#drill-panel .opt[data-o="1"]'); else await p.click('#drill-panel [data-act="reveal"]');
      await p.click('#drill-panel [data-act="next"]');
    }
    await p.locator('#drill-panel [data-act="open-topic"]').first().click(); await settle(p); eq(await openLayers(p), 'sheet', `${N}: the summary opened a sheet`);
    await back(); await home('Back on a sheet opened from a summary');
    if (at(p) !== FILE[id]) await enter();
    await leaves('after a sheet opened from a summary');
  }

  // five rounds, closed in turn with ✕, Escape and the backdrop, then one Back
  await enter();
  for (let i = 0; i < 5; i++) {
    const s = i % 2 ? ['menu', u.menu] : ['sheet', u.row];
    await p.click(s[1]); eq(await openLayers(p), s[0], `${N}: round ${i + 1} opened`);
    if (i % 3 === 0) await p.click(`[data-act="close-${s[0]}"]`); else if (i % 3 === 1) await p.keyboard.press('Escape'); else await p.locator('#' + s[0]).dispatchEvent('click');
    eq(await openLayers(p), '', `${N}: round ${i + 1} closed`); if (i !== 2) await settle(p);   // one round goes straight on, without a pause
  }
  await settle(p); await leaves('after five open-and-close rounds');

  // closed and opened again in the same moment: still one step for the open layer
  await enter(); await p.click(u.menu);
  await p.evaluate(([m, r]) => { document.querySelector('[data-act="close-menu"]').click(); document.querySelector(r).click(); }, [u.menu, u.row]); await settle(p);
  eq(await openLayers(p), 'sheet', `${N}: closed one and opened another at once`); await back(); await home('Back after a quick change');
  if (at(p) !== FILE[id]) await enter();
  await p.click(u.menu); await p.evaluate(r => new Promise(done => { document.querySelector('[data-act="close-menu"]').click(); setTimeout(() => { document.querySelector(r).click(); done(); }, 0); }), u.row); await settle(p);
  eq(await openLayers(p), 'sheet', `${N}: opened another while the step was going away`); await back(); await home('Back after a very quick change');
  if (at(p) !== FILE[id]) await enter();
  await leaves('after quick changes');

  // reload with a layer open
  await enter(); await p.click(u.row); await p.reload(); await p.waitForSelector(u.ready); await p.waitForTimeout(250);
  await home('reload with a sheet open'); await leaves('after a reload with a sheet open');
  await ctx.close();
}
if (want('back')) await pool(VIEWS.flatMap(v => ['gm', 'b2', 'voc'].map(id => ({ name: `back ${id} ${v.name}`, run: () => backJob(id, v) }))));

// ============================================================================
// 2. Restore from text asks first; the "not saved" line
// ============================================================================
const LINE_OK = 'التقدّم محفوظ على هذا الجهاز.', LINE_BAD = 'المتصفح ما يحفظ التقدّم (وضع خاص أو التخزين مقفّل). تقدر تتدرب، بس ما ينحفظ.';
const blockable = () => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.__full) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; };
async function restoreJob(id, v) {
  const N = `restore ${id} ${v.name}`, other = id === 'gm' ? 'b2' : 'gm', { ctx, p } = await device(v, { [K[id]]: STORED[id], [K[other]]: STORED[other] }, blockable);
  await p.goto(BASE + FILE[id]); await p.waitForSelector('.leaf');
  eq(await store(p), { [K.gm]: STORED.gm, [K.b2]: STORED.b2 }, `${N}: opening the page changes nothing`);
  const first = await store(p), same = async why => eq(await store(p), first, `${N}: ${why}: nothing changed`);
  const three = id === 'gm' ? { t30k: { b: 1, d: DAY, r: 1, w: 0 }, t30f0: { b: 3, d: DAY + 7, r: 3, w: 0 }, t30q0: { b: 0, d: DAY, r: 0, w: 1 }, t2k: { b: 4, d: DAY + 21, r: 6, w: 0 } }
    : { t3k: { b: 1, d: DAY, r: 1, w: 0 }, t3f0: { b: 3, d: DAY + 7, r: 3, w: 0 }, t3q0: { b: 0, d: DAY, r: 0, w: 1, x: 1 }, t2f6: { b: 4, d: DAY + 21, r: 6, w: 0 } };
  const GOOD = JSON.stringify({ items: three, sound: true, updatedAt: 3, log: { [DAY]: [4, 3] }, theme: null, voice: 'us' });
  const paste = async t => { await p.fill('#backup', t); await p.click('[data-act="import-backup"]'); };
  const ask = p.locator('#backup-ask');
  await p.click('.hero [data-act="menu"]');
  // texts that are not a backup of this page
  for (const [t, what] of [['', 'empty'], ['{"items":', 'cut'], ['[]', 'a list'], ['{"sound":true}', 'no items'], ['{"items":[]}', 'items is a list'], ['{"items":"x"}', 'items is text'],
    ['{"items":{"t1k":"x"}}', 'a card is text'], ['{"items":{"t1k":{"d":1,"r":0,"w":0}}}', 'a card without its step'], ['{"items":{"t1k":{"b":"3","d":1,"r":0,"w":0}}}', 'a step that is text'], [GOOD.replace(/"d":\d+/, '"d":{}'), 'one bad card among good ones']]) {
    await paste(t); eq([await ask.isVisible().catch(() => false), /مو نسخة صحيحة/.test(await p.textContent('#backup-msg'))], [false, true], `${N}: refused (${what})`); await same(what);
  }
  await paste(STORED[other]); eq([await ask.isVisible().catch(() => false), /مو من هذي الصفحة/.test(await p.textContent('#backup-msg'))], [false, true], `${N}: a text of the other page is refused`); await same('text of the other page');
  // the question
  await paste(GOOD); await same('asking'); ok(await ask.isVisible().catch(() => false), `${N}: the question is shown`);
  const q = (await ask.innerText({ timeout: 500 }).catch(() => '')).replace(/\s+/g, ' ');
  const mine = id === 'gm' ? '3 بطاقات' : 'بطاقتين';
  ok(q.includes('نستبدل تقدّمك الحالي؟') && /في النص: 4 بطاقات/.test(q) && q.includes('على الجهاز: ' + mine), `${N}: the question has both numbers: ${q}`);
  eq(await ask.locator('button').allInnerTexts(), ['استبدل', 'إلغاء'], `${N}: the two buttons`);
  eq(await p.evaluate(() => document.activeElement.textContent), 'إلغاء', `${N}: focus starts on "إلغاء"`);
  await noOverflow(p, N); if (v.w === 390) await shot(p, `restore-${id}-${v.scheme}`);
  if (await ask.isVisible().catch(() => false)) {
    await p.click('[data-act="restore-no"]'); await same('"إلغاء"');
    eq([await ask.isVisible(), await p.inputValue('#backup'), await p.evaluate(() => document.activeElement.dataset.act)], [false, GOOD, 'import-backup'], `${N}: after "إلغاء" the text is still there`);
    // leaving with the question open is a "no"
    await paste(GOOD); await p.goBack(); await settle(p); await same('Back on the question'); eq([at(p), await openLayers(p)], [FILE[id], ''], `${N}: Back closes the settings`);
    await p.click('.hero [data-act="menu"]'); eq(await ask.isVisible(), false, `${N}: the question is gone when the settings open again`);
    // saving fails: the old progress stays, in storage and on the page
    await paste(GOOD); await p.evaluate(() => { window.__full = true; }); await p.click('[data-act="restore-yes"]'); await same('a failed save');
    ok(/رجّعنا تقدّمك/.test(await p.textContent('#backup-msg')), `${N}: a failed save is said: ${await p.textContent('#backup-msg')}`);
    await p.evaluate(() => { window.__full = false; }); await p.click('[data-act="sound"]');
    eq(JSON.parse((await store(p))[K[id]]).items, JSON.parse(STORED[id]).items, `${N}: after a failed save the page still holds the old progress`);
    // yes
    await paste(GOOD); await p.click('[data-act="restore-yes"]');
    eq(JSON.parse((await store(p))[K[id]]).items, three, `${N}: "استبدل" puts the text's cards in`); ok(/تم الاسترجاع: 4 بطاقات/.test(await p.textContent('#backup-msg')), `${N}: the result is said`);
    eq((await store(p))[K[other]], STORED[other], `${N}: the other page's progress is untouched`);
  }
  await ctx.close();

  // the line under the page
  const d = await device(v, { [K[id]]: STORED[id] }, blockable), q2 = d.p; await q2.goto(BASE + FILE[id]); await q2.waitForSelector('.leaf');
  const line = () => q2.locator('.foot > span').first().innerText();
  ok((await line()).startsWith(LINE_OK), `line ${id} ${v.name}: starts as saved`);
  await q2.evaluate(() => { window.__full = true; }); await q2.click('#btn-theme');
  ok((await line()).startsWith(LINE_BAD) && !(await line()).includes(LINE_OK), `line ${id} ${v.name}: says that progress is not saved: ${await line()}`);
  await noOverflow(q2, `line ${id} ${v.name}`);
  await q2.evaluate(() => { window.__full = false; }); await q2.click('#btn-theme');
  ok((await line()).startsWith(LINE_OK) && !(await line()).includes(LINE_BAD), `line ${id} ${v.name}: goes away when saving works again`);
  await d.ctx.close();
}
if (want('restore')) await pool(VIEWS.flatMap(v => ['gm', 'b2'].map(id => ({ name: `restore ${id} ${v.name}`, run: () => restoreJob(id, v) }))));

// ============================================================================
// 3. The way home, and stored progress that opens unchanged
// ============================================================================
if (want('home')) await pool(VIEWS.map(v => ({ name: 'home ' + v.name, run: async () => {
  const { ctx, p } = await device(v, { [K.gm]: STORED.gm, [K.b2]: STORED.b2, [K.voc]: STORED.voc }), first = await store(p), look = {};
  for (const id of ['voc', 'gm', 'b2']) {
    await p.goto(BASE + FILE[id]); await p.waitForSelector(UI[id].ready); await noOverflow(p, `home ${id} ${v.name}`);
    if (id !== 'voc') await shot(p, `top-${id}-${v.name}`);
    const a = p.locator('.wrap > a.back'); eq(await a.count(), 1, `home ${id} ${v.name}: a link at the top`); if (!(await a.count())) continue;
    look[id] = await a.evaluate(e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return [e.textContent, e.getAttribute('href'), s.color, s.fontSize, s.fontWeight, s.fontFamily, Math.round(r.top), Math.round(r.right), Math.round(r.height)]; });
    ok(await a.evaluate(e => e.getBoundingClientRect().bottom <= document.querySelector('.hero').getBoundingClientRect().top + 1), `home ${id} ${v.name}: it is above the header`);
    eq(look[id], look.voc, `home ${id} ${v.name}: the same as on the Vocabulary page`);
    await a.click(); await p.waitForSelector('a.card'); eq(at(p), 'index.html', `home ${id} ${v.name}: goes to the landing page`);
  }
  eq(await store(p), first, `home ${v.name}: stored progress of the three pages opens unchanged`);
  await ctx.close();
} })));

// ============================================================================
// 4. The landing page looks like the study pages
// ============================================================================
const CARDS = [['grammar-map.html', 'خريطة القواعد', 'Grammar Map · قواعد A2 إلى B1'], ['b2-grammar.html', 'قواعد B2', 'B2 Grammar · قواعد اختبار B2 First'],
  ['b1-training.html', 'تدريب B1', 'B1 Training · قراءة، استماع، كلام، كتابة'], ['vocabulary.html', 'المفردات', 'Vocabulary · خمس كلمات جديدة كل يوم، B1 إلى B2']];
if (want('landing')) await pool(VIEWS.map(v => ({ name: 'landing ' + v.name, run: async () => {
  const { ctx, p } = await device(v), N = 'landing ' + v.name;
  const css = (sel, props) => p.locator(sel).first().evaluate((e, ps) => { const s = getComputedStyle(e); return ps.map(x => s[x]); }, props);
  const PAGE = ['backgroundColor', 'color', 'fontFamily'], CARD = ['backgroundColor', 'borderRadius'], FX = ['backgroundImage', 'position'];
  await p.goto(BASE + 'grammar-map.html'); await p.waitForSelector('.bnode');
  const wantLook = [await css('body', PAGE), await css('.bnode', CARD), await css('.bgfx', FX), await css('.brand h1', ['fontFamily', 'fontWeight']), await css('.brand p', ['color'])];
  await p.goto(BASE + 'index.html');
  eq([await css('body', PAGE), await css('a.card', CARD), await p.locator('.bgfx').count() ? await css('.bgfx', FX) : null, await css('h1', ['fontFamily', 'fontWeight']), await css('p.sub', ['color'])], wantLook, `${N}: page, cards, ink and fonts are the Grammar Map's`);
  eq(await p.locator('a.card').evaluateAll(a => a.map(e => [e.getAttribute('href'), e.querySelector('b').textContent, e.querySelector('span').textContent])), CARDS, `${N}: the four cards, their text and their order`);
  eq(await p.locator('a.card i').evaluateAll(a => new Set(a.map(e => getComputedStyle(e).color)).size), 4, `${N}: one colour per card`);
  const low = await p.evaluate(() => {   // text contrast of every card on its own background, at least 4.5
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), px = cols => { c.clearRect(0, 0, 1, 1); cols.forEach(x => { c.fillStyle = x; c.fillRect(0, 0, 1, 1); }); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const L = a => { const [r, g, b] = a.map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, bg = getComputedStyle(document.body).backgroundColor, out = [];
    for (const a of document.querySelectorAll('a.card')) for (const e of a.children) { const back = [bg, getComputedStyle(a).backgroundColor], x = L(px(back)), y = L(px(back.concat(getComputedStyle(e).color))), r = (Math.max(x, y) + .05) / (Math.min(x, y) + .05); if (r < 4.5) out.push(e.textContent + ' ' + r.toFixed(2)); }
    return out;
  });
  eq(low, [], `${N}: readable contrast`); eq(await p.locator('script').count(), 0, `${N}: no scripts`);
  await noOverflow(p, N); await shot(p, N.replace(' ', '-'));
  await ctx.close();
} })));

eq(errors, [], 'no page errors');
await browser.close();
server.close();
console.log(`\n${passed} checks passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
