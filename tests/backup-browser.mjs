// Browser check of the site's backup across pages: progress made on the Grammar Map, B2 Grammar and Vocabulary pages
// goes into the file that "Export progress" (b1-training.html) makes, and "Import progress" puts it back.
// Needs Playwright with Chromium; it is a test tool, not a dependency of the site.
// Run: node tests/backup-browser.mjs   (exits 1 on any failure)
// A headless browser is not a phone: saving and opening the file on the real device still needs a check by hand.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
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
const GMP = BASE + 'grammar-map.html', B1 = BASE + 'b1-training.html', B2 = BASE + 'b2-grammar.html', VOC = BASE + 'vocabulary.html', BLANK = BASE + 'tests/cefr-levels.json';
const K_B2 = 'omar_b2_grammar_v1', K_VOC = 'omar_vocab_v1', K_GM = 'grammar_map_v2', K_B1 = 'omar_b1_trainer_v1';

let fails = 0, passed = 0;
const ok = (cond, msg) => { if (cond) passed++; else { fails++; console.log('FAIL  ' + msg); } };
const eq = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${msg}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const browser = await chromium.launch();
const errors = [];
const dir = mkdtempSync(join(tmpdir(), 'site-backup-'));
async function device(seed = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, acceptDownloads: true });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(BLANK);
  await p.evaluate(d => { for (const k of Object.keys(d)) localStorage.setItem(k, d[k]); }, seed);
  return { ctx, p };
}
const store = p => p.evaluate(() => { const o = {}; for (const k of Object.keys(localStorage).sort()) o[k] = localStorage.getItem(k); return o; });
const GM = JSON.stringify({ items: { t1k: { b: 2, d: 20000, r: 2, w: 0 } }, sound: true, updatedAt: 7, log: {}, theme: null, voice: 'gb' });
const TRAINER = JSON.stringify({ v: 2, sets: { 'r1-a': { first: { score: 4, max: 5, at: 1765000000000 } } } });

// ---------- device A: real progress on the three pages, then Export on the B1 page ----------
let fileA, A, stA;
{
  const { ctx, p } = await device({ [K_GM]: GM, [K_B1]: TRAINER });
  // B2 Grammar: the rule card of rule 1 and its first cards
  await p.goto(B2); await p.waitForSelector('.leaf');
  await p.click('.leaf[data-t="1"]'); await p.click('[data-act="drill-topic"]');
  await p.click('[data-act="k-show"]'); await p.click('[data-act="k-yes"]');
  for (let i = 0; i < 3; i++) {
    if (await p.locator('#drill-panel .opt').count()) await p.click('.opt[data-o="0"]');
    else await p.click('[data-act="reveal"]');
    await p.click('[data-act="next"]');
  }
  await p.click('[data-act="close-drill"]');
  eq((await store(p))[K_GM], GM, 'device A: the B2 page did not touch the Grammar Map data');
  // Grammar Map: two more cards, on top of the older card that was there
  await p.goto(GMP); await p.waitForSelector('.leaf');
  await p.click('.leaf[data-t="29"]'); await p.click('[data-act="drill-topic"]');
  await p.click('[data-act="k-show"]'); await p.click('[data-act="k-yes"]');
  if (await p.locator('#drill-panel .opt').count()) await p.click('.opt[data-o="1"]'); else await p.click('[data-act="reveal"]');
  await p.click('[data-act="close-drill"]');
  const gmA = (await store(p))[K_GM]; eq(Object.keys(JSON.parse(gmA).items).length, 3, 'device A: the Grammar Map saved 3 cards');
  // Vocabulary: today's five words, the study cards and the first questions
  await p.goto(VOC); await p.waitForSelector('.w-row');
  await p.locator('[data-act="lesson"]:visible').first().click();
  for (let i = 0; i < 5; i++) await p.locator('#drill-panel [data-act="next"]').first().click();
  await p.locator('#drill-panel [data-act="close-drill"]').first().click();
  stA = await store(p);
  const b2 = JSON.parse(stA[K_B2] || 'null'), voc = JSON.parse(stA[K_VOC] || 'null');
  ok(b2 && Object.keys(b2.items).length === 4, 'device A: the B2 page saved 4 cards');
  ok(voc && voc.v === 1 && Object.keys(voc.items).length === 5, 'device A: the Vocabulary page saved 5 words');
  eq([stA[K_GM], stA[K_B1]], [gmA, TRAINER], 'device A: Vocabulary did not touch the Grammar Map, no page touched the B1 record');

  await p.goto(B1); await p.waitForSelector('#backup [data-bk=export]');
  ok(/Grammar Map, B2 Grammar and Vocabulary/.test(await p.textContent('#backup')), 'B1 page: the backup box says it also holds Grammar Map, B2 Grammar and Vocabulary progress');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-bk=export]')]);
  fileA = join(dir, 'a.json'); await dl.saveAs(fileA);
  A = JSON.parse(readFileSync(fileA, 'utf8'));
  eq([A.app, A.format], ['b1-practice', 1], 'export: the file format is unchanged');
  eq(Object.keys(A.keys).sort(), [K_B1, K_B2, K_VOC, K_GM].sort(), 'export: the file holds the B1 record and the three other apps, nothing else');
  eq([A.keys[K_GM], A.keys[K_B2], A.keys[K_VOC], A.keys[K_B1]], [stA[K_GM], stA[K_B2], stA[K_VOC], TRAINER], 'export: the values in the file are exactly the stored ones');
  ok(/Grammar Map \(3 cards\), B2 grammar \(4 cards\)/.test(await p.textContent('#backup')) && /vocabulary \(5 words\)/.test(await p.textContent('#backup')), 'export: the confirmation names Grammar Map (3 cards), B2 grammar (4 cards) and vocabulary (5 words): ' + (await p.textContent('#bkmsg')));
  const after = await store(p); delete after.omar_b1_backup_v1;
  eq(after, stA, 'export: nothing on the device changed except the backup note');
  await ctx.close();
}

// ---------- device B: other data on it; Import brings the file's progress back ----------
{
  const GM_B = JSON.stringify({ items: { t9k: { b: 4, d: 20100, r: 9, w: 1 } }, sound: false, updatedAt: 99, log: {}, theme: 'dark', voice: 'us' });
  const B2_B = JSON.stringify({ items: { t28k: { b: 1, d: 20001, r: 1, w: 0 } }, sound: true, updatedAt: 1, log: {}, theme: null, voice: 'us' });
  const { ctx, p } = await device({ [K_GM]: GM_B, [K_B2]: B2_B });
  await p.goto(B1); await p.waitForSelector('#backup [data-bk=import]');
  const before = await store(p);
  await p.setInputFiles('#bkfile', fileA); await p.waitForSelector('.bkask');
  const ask = await p.textContent('.bkask');
  ok(/Grammar Map \(3 cards\)/.test(ask) && /Grammar Map \(1 card\)/.test(ask) && /B2 grammar \(4 cards\)/.test(ask) && /vocabulary \(5 words\)/.test(ask) && /B2 grammar \(1 card\)/.test(ask), 'import: the question shows what the file holds and what is on the device: ' + ask.replace(/\s+/g, ' ').slice(0, 260));
  eq(await store(p), before, 'import: nothing is written before the answer');
  await p.click('[data-bk=cancel]');
  eq(await store(p), before, 'import: Cancel leaves everything as it was');
  await p.setInputFiles('#bkfile', fileA); await p.waitForSelector('.bkask'); await p.click('[data-bk=confirm]'); await p.waitForSelector('#bkmsg:not(:empty)');
  const st = await store(p);
  eq([st[K_GM], st[K_B2], st[K_VOC], st[K_B1]], [stA[K_GM], stA[K_B2], stA[K_VOC], TRAINER], 'import: Grammar Map, B2 Grammar, Vocabulary and B1 progress equal the file exactly');
  eq(Object.keys(st).filter(k => ![K_GM, K_B1, K_B2, K_VOC, 'omar_b1_backup_v1'].includes(k)), [], 'import: no other key was written');
  // the pages show the imported progress
  await p.goto(B2); await p.waitForSelector('.leaf');
  ok(await p.locator('.leaf[data-t="1"]:not(.st-new)').count() === 1 && await p.locator('.leaf.st-new').count() === 27, 'B2 page: rule 1 shows the imported progress, the other 27 are new');
  await p.goto(GMP); await p.waitForSelector('.leaf');
  ok(await p.locator('.leaf:not(.st-new)').count() === 2, 'Grammar Map page: the two rules with imported cards show progress');
  await p.goto(VOC); await p.waitForSelector('.w-row');
  ok(/5 \/ 5/.test(await p.locator('#today').innerText()), 'Vocabulary page: today\'s five imported words are counted');
  eq(await store(p), st, 'opening the pages after the import changes nothing');

  // an older backup (made before these pages existed) still imports and leaves the other pages' progress alone
  const old = join(dir, 'old.json');
  writeFileSync(old, JSON.stringify({ app: 'b1-practice', format: 1, exportedAt: '2026-11-20T10:00:00.000Z', keys: { [K_B1]: TRAINER, omar_b1_w1: 'An old draft.' } }));
  await p.goto(B1); await p.setInputFiles('#bkfile', old); await p.waitForSelector('.bkask'); await p.click('[data-bk=confirm]'); await p.waitForSelector('#bkmsg:not(:empty)');
  const st2 = await store(p);
  eq([st2[K_B2], st2[K_VOC], st2[K_GM], st2.omar_b1_w1], [stA[K_B2], stA[K_VOC], stA[K_GM], 'An old draft.'], 'old backup: imports as before; Grammar Map, B2 and Vocabulary progress stay as they were');

  // damaged values for the other apps' keys are refused as a whole
  for (const [name, keys] of Object.entries({
    'map not json': { [K_GM]: '{"items":' }, 'map without items': { [K_GM]: '{"sound":true}' }, 'map card is text': { [K_GM]: '{"items":{"t1k":"x"}}' }, 'map card without its step': { [K_GM]: '{"items":{"t1k":{"d":1,"r":0,"w":0}}}' },
    'b2 not json': { [K_B2]: '{"items":' }, 'b2 foreign card id': { [K_B2]: '{"items":{"evil":{"b":1,"d":1,"r":1,"w":0}}}' },
    'b2 bad step': { [K_B2]: '{"items":{"t1k":{"b":9,"d":1,"r":1,"w":0}}}' }, 'vocab wrong version': { [K_VOC]: '{"v":2,"items":{}}' },
    'vocab bad state': { [K_VOC]: '{"v":1,"items":{"h01":{"s":7,"n":1,"b":1,"d":1,"r":1,"w":0,"c":[]}}}' },
  })) {
    const f = join(dir, name.replace(/\s/g, '-') + '.json');
    writeFileSync(f, JSON.stringify({ ...A, keys: { ...A.keys, ...keys } }));
    await p.goto(B1); await p.setInputFiles('#bkfile', f);
    await p.waitForFunction(() => document.querySelector('#bkmsg').textContent.length > 0);
    ok(await p.locator('.bkask').count() === 0 && /damaged\. Nothing was imported/.test(await p.textContent('#bkmsg')), `damaged file refused (${name}): ${await p.textContent('#bkmsg')}`);
    eq(await store(p), st2, `damaged file (${name}): nothing changed`);
  }
  await ctx.close();
}

// ---------- device C: empty. After the import the four apps are the same as on device A, byte for byte ----------
{
  const { ctx, p } = await device();
  await p.goto(B1); await p.setInputFiles('#bkfile', fileA); await p.waitForSelector('.bkask');
  ok(/On this device now: nothing/.test(await p.textContent('.bkask')), 'empty device: the question says there is nothing on it');
  await p.click('[data-bk=confirm]'); await p.waitForSelector('#bkmsg:not(:empty)');
  const st = await store(p), note = st.omar_b1_backup_v1; delete st.omar_b1_backup_v1;
  eq(st, stA, 'empty device: every key equals device A byte for byte'); ok(!!note, 'empty device: the import is noted');
  for (const u of [GMP, B2, VOC, B1]) { await p.goto(u); await p.waitForTimeout(150); }
  const after = await store(p); delete after.omar_b1_backup_v1; eq(after, stA, 'empty device: opening the four pages changes nothing');
  await ctx.close();
}

eq(errors, [], 'no page errors');
await browser.close();
server.close();
console.log(`\n${passed} checks passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
