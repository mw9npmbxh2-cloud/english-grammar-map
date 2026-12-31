// Content and answer-checker checks for grammar-map.html (the Grammar Map app).
// Run: node tests/check.mjs   (no dependencies; exits 1 on any failure)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const file = fileURLToPath(new URL('../grammar-map.html', import.meta.url));
const html = readFileSync(file, 'utf8');

const fails = [];
const fail = (group, msg) => fails.push(`[${group}] ${msg}`);
const section = (name, count, before) => {
  const n = fails.length - before;
  console.log(`${n ? 'FAIL' : 'ok  '}  ${name}: ${count} checked${n ? `, ${n} failed` : ''}`);
};

// ---- load the app's own data and checker code -------------------------------------------
const script = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1];
if (!script) { console.error('No inline <script> found in index.html'); process.exit(1); }
try { new vm.Script(script, { filename: 'index.html <script>' }); }
catch (e) { console.error('index.html script does not parse: ' + e.message); process.exit(1); }

const between = (a, b) => {
  const i = script.indexOf(a), j = script.indexOf(b, i + 1);
  if (i < 0 || j < 0) { console.error(`Marker not found: ${i < 0 ? a : b}`); process.exit(1); }
  return script.slice(i, j);
};
const data = between('const BRANCHES=[', '/* ---------- أدوات');
// every block between "/* check:start" and "/* check:end */" is pure code (no DOM) and runs here as is
const blocks = script.split('/* check:start').slice(1).map(b => {
  const j = b.indexOf('/* check:end */');
  if (j < 0) { console.error('check:start without check:end'); process.exit(1); }
  return '/* check:start' + b.slice(0, j);
});
if (blocks.length < 4) { console.error(`expected 4 check blocks, found ${blocks.length}`); process.exit(1); }
const app = new Function(
  `'use strict';${data}\n${blocks.join('\n')}\n` +
  'return {BRANCHES,TOPICS,WHY,TR,norm,accepts,fullSentence,typoFix,itemsOf,gradeItem,ruleState,testOutPass,lapse,arNorm,readBackup};')();
const { BRANCHES, TOPICS, WHY, TR, norm, accepts, fullSentence, typoFix, itemsOf, gradeItem, ruleState, testOutPass, lapse, arNorm, readBackup } = app;
const rule = id => TOPICS.find(t => t.id === id);

// ---- 1. shape of every rule -------------------------------------------------------------
let mark = fails.length, fxTotal = 0, qzTotal = 0;
if (TOPICS.length !== 52) fail('shape', `expected 52 rules, found ${TOPICS.length}`);
if (new Set(TOPICS.map(t => t.id)).size !== TOPICS.length) fail('shape', 'duplicate rule ids');
for (const t of TOPICS) {
  const R = `rule ${t.id}`;
  fxTotal += t.fx.length; qzTotal += t.qz.length;
  if (!BRANCHES.some(b => b.id === t.b)) fail('shape', `${R}: unknown branch ${t.b}`);
  if (t.fx.length < 6) fail('shape', `${R}: ${t.fx.length} fx, need at least 6`);
  if (t.qz.length !== 2) fail('shape', `${R}: ${t.qz.length} qz, need exactly 2`);
  const why = WHY[t.id] || [], tr = TR[t.id] || [];
  if (why.length !== t.fx.length) fail('shape', `${R}: WHY has ${why.length} entries, fx has ${t.fx.length}`);
  if (tr.length !== t.fx.length) fail('shape', `${R}: TR has ${tr.length} entries, fx has ${t.fx.length}`);
  why.forEach((w, i) => { if (typeof w !== 'string' || !w.trim()) fail('shape', `${R} WHY[${i}] is empty`); });
  tr.forEach((w, i) => { if (typeof w !== 'string' || !w.trim()) fail('shape', `${R} TR[${i}] is empty`); });
  t.fx.forEach((p, i) => {
    const goods = [].concat(p[1]);
    if (typeof p[0] !== 'string' || !p[0].trim() || !goods.length || goods.some(g => typeof g !== 'string' || !g.trim()))
      fail('shape', `${R} fx[${i}] is malformed`);
  });
  t.qz.forEach((q, i) => {
    if (!Array.isArray(q[1]) || q[1].length !== 3 || new Set(q[1]).size !== 3 || !q[2])
      fail('shape', `${R} qz[${i}] needs 3 different options and a reason`);
  });
}
section('rule shape (fx >= 6, qz = 2, WHY/TR aligned with fx)', TOPICS.length, mark);

// ---- 2. no wrong sentence may pass its own accepted answers -------------------------------
mark = fails.length;
for (const t of TOPICS) {
  const strict = !!t.strict;
  t.fx.forEach((p, i) => {
    const goods = [].concat(p[1]);
    if (accepts(p[0], goods, strict))
      fail('wrong=accepted', `rule ${t.id} fx[${i}]: wrong sentence is accepted: "${p[0]}"`);
    goods.forEach(g => {
      if (!accepts(g, goods, strict)) fail('wrong=accepted', `rule ${t.id} fx[${i}]: accepted answer is rejected: "${g}"`);
      if (norm(g, strict) === norm(p[0], strict)) fail('wrong=accepted', `rule ${t.id} fx[${i}]: answer equals the wrong sentence: "${g}"`);
    });
  });
}
section('wrong sentences rejected by their own answer list', fxTotal, mark);

// ---- 3. answer-checker cases (v1.1, Part 1) ------------------------------------------------
mark = fails.length;
const goodsOf = (id, i) => [].concat(rule(id).fx[i][1]);
const pairFor = good => {
  for (const t of TOPICS) for (let i = 0; i < t.fx.length; i++)
    if ([].concat(t.fx[i][1]).includes(good)) return { t, i };
  return null;
};
const cases = [
  // [typed, accepted sentence it is checked against, expected]
  ["He's just arrived at the clinic.", 'He has just arrived at the clinic.', true],
  ["I could not log in because I'd forgotten my password.", 'I could not log in because I had forgotten my password.', true],
  ["She's worked here for three years.", 'She has worked here for three years.', true],
  ["I'd like to speak to the manager.", 'I would like to speak to the manager.', true],
  ['He is just arrived at the clinic.', 'He has just arrived at the clinic.', false],
  ["She's to finish the report today.", 'She has to finish the report today.', false],
  ["He's two phones.", 'He has two phones.', false],
  ["You don't have to pay, it has free.", "You don't have to pay, it's free.", false],
  // contractions that were already accepted must stay accepted
  ['You do not have to pay, it is free.', "You don't have to pay, it's free.", true],
  ["He can't come today.", 'He cannot come today.', true],
  ["I haven't finished the report yet.", 'I have not finished the report yet.', true],
  ["She'd finish the report today.", 'She has to finish the report today.', false],
];
for (const [typed, good, want] of cases) {
  const hit = pairFor(good);
  if (!hit) { fail('checker', `no fx entry has the accepted answer "${good}"`); continue; }
  const got = accepts(typed, goodsOf(hit.t.id, hit.i), !!hit.t.strict);
  if (got !== want) fail('checker', `"${typed}" should be ${want ? 'ACCEPTED' : 'REJECTED'} for "${good}" (rule ${hit.t.id} fx[${hit.i}])`);
}
// strict rule (22): spacing counts
const strictRules = TOPICS.filter(t => t.strict);
if (!strictRules.some(t => t.id === 22)) fail('checker', 'rule 22 is no longer strict');
const strictCases = [
  [22, 4, 'The system was down. We called IT.', true],
  [22, 4, 'The system was down.  We called IT.', false],   // two spaces after the full stop
  [22, 4, 'The system was down.We called IT.', false],
  [22, 4, 'The system was down. we called IT.', false],
  [22, 4, '  The system was down. We called IT. ', true],  // outer spaces are not part of the answer
  [22, 2, 'The meeting starts at 9 AM.', true],
  [22, 2, 'The meeting  starts at 9 AM.', false],
];
for (const [id, i, typed, want] of strictCases) {
  const got = accepts(typed, goodsOf(id, i), true);
  if (got !== want) fail('checker', `strict: "${typed}" should be ${want ? 'ACCEPTED' : 'REJECTED'} (rule ${id} fx[${i}])`);
}
section('answer-checker accept/reject cases', cases.length + strictCases.length, mark);

// ---- 4. model sentences shown and spoken after a quiz answer -------------------------------
mark = fails.length;
for (const t of TOPICS) t.qz.forEach((q, i) => {
  const s = fullSentence(q[0], q[1][0]);
  const where = `rule ${t.id} qz[${i}]: "${s}"`;
  if (/\s[.,?!;:]/.test(s)) fail('model sentence', `space before punctuation in ${where}`);
  if (/\s{2,}/.test(s)) fail('model sentence', `double space in ${where}`);
  if (s !== s.trim() || !s) fail('model sentence', `empty or untrimmed in ${where}`);
  if (s.includes('___')) fail('model sentence', `blank left in ${where}`);
});
section('quiz model sentences from fullSentence()', qzTotal, mark);

// ---- 5. a wrong answer moves a card down one step (v1.2) ----------------------------------
mark = fails.length;
const T = 20000, eq = (group, got, want, msg) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) fail(group, `${msg}: got ${g}, want ${w}`);
};
let n5 = 0;
const card = (r, steps) => { const items = { c: r && { ...r } }; if (!r) delete items.c;
  steps.forEach(([ok, day]) => gradeItem(items, 'c', ok, day)); n5++; return items.c; };
eq('grade', card({ b: 3, d: T, r: 3, w: 0 }, [[false, T]]), { b: 2, d: T, r: 3, w: 1, x: 1 }, 'b3 wrong -> b2, due today');
eq('grade', card({ b: 4, d: T, r: 5, w: 0 }, [[false, T]]).b, 3, 'b4 wrong -> b3');
eq('grade', card({ b: 0, d: T, r: 0, w: 1, x: 1 }, [[false, T + 1]]).b, 0, 'b0 wrong stays b0');
eq('grade', card(null, [[false, T]]), { b: 0, d: T, r: 0, w: 1, x: 1 }, 'new card wrong');
eq('grade', card({ b: 3, d: T, r: 3, w: 0 }, [[false, T], [false, T]]).b, 2, 'two slips on the same day cost one step');
eq('grade', card({ b: 3, d: T, r: 3, w: 0 }, [[false, T], [true, T]]), { b: 2, d: T + 1, r: 4, w: 1, x: 2 }, 'same-day retry: back tomorrow, step kept');
eq('grade', card({ b: 3, d: T, r: 3, w: 0 }, [[false, T], [true, T], [true, T + 1]]), { b: 3, d: T + 8, r: 5, w: 1 }, 'next-day review clears the slip');
eq('grade', card({ b: 3, d: T, r: 3, w: 0 }, [[false, T], [true, T], [false, T + 1]]).b, 1, 'wrong again the next day costs another step');
eq('grade', card({ b: 1, d: T + 1, r: 1, w: 0 }, [[true, T]]).b, 1, 'right answer before the due day does not move the card');
eq('grade', card(null, [[true, T], [true, T + 1]]), { b: 2, d: T + 4, r: 2, w: 0 }, 'two right answers on two days -> b2');
// old saves have no x: b0 with w>0 meant "last answer wrong"
eq('grade', [lapse({ b: 0, d: T, r: 0, w: 2 }), lapse({ b: 1, d: T, r: 1, w: 2 }), lapse({ b: 0, d: T, r: 0, w: 0 })], [1, 0, 0], 'lapse() on v1.1 records');
eq('grade', card({ b: 0, d: T - 3, r: 0, w: 2 }, [[true, T]]), { b: 1, d: T + 1, r: 1, w: 2 }, 'v1.1 missed card answered right later');
section('grading: a wrong answer moves a card down one step', n5, mark);

// ---- 6. rule mastery: 85% of cards at b>=2 and no slip in the last review -------------------
mark = fails.length;
let n6 = 0;
const R1 = rule(1), ids1 = itemsOf(R1).map(x => x.id);   // 9 cards
const rs = (items, want, msg) => { n6++; eq('mastery', ruleState(R1, items, T).state === 'mastered', want, msg); };
const fill = (k, rec) => Object.fromEntries(ids1.slice(0, k).map(id => [id, { ...rec }]));
rs(fill(9, { b: 3, d: T + 5, r: 3, w: 0 }), true, 'v1.1 mastered rule (all b3) stays mastered');
rs(fill(9, { b: 2, d: T + 2, r: 2, w: 0 }), true, 'all cards b2');
rs(fill(8, { b: 2, d: T + 2, r: 2, w: 0 }), true, '8 of 9 cards b2 (89%)');
rs(fill(7, { b: 2, d: T + 2, r: 2, w: 0 }), false, '7 of 9 cards b2 (78%)');
rs({ ...fill(9, { b: 2, d: T + 2, r: 2, w: 0 }), [ids1[4]]: { b: 2, d: T, r: 2, w: 1, x: 1 } }, false, 'a slip in the last review blocks mastery');
rs({ ...fill(9, { b: 3, d: T + 2, r: 3, w: 0 }), [ids1[4]]: { b: 2, d: T + 1, r: 3, w: 1, x: 2 } }, false, 'slip corrected the same day still blocks until the next review');
rs({ ...fill(8, { b: 2, d: T + 2, r: 2, w: 0 }), [ids1[8]]: { b: 0, d: T - 2, r: 0, w: 1 } }, false, 'v1.1 record b0 w1 counts as a slip');
const R17 = rule(17), n17 = itemsOf(R17).length;   // 11 cards: 10 needed
eq('mastery', [9, 10].map(k => ruleState(R17, Object.fromEntries(itemsOf(R17).slice(0, k).map(x => [x.id, { b: 2, d: T + 3, r: 2, w: 0 }])), T).state), ['learning', 'mastered'], `rule 17 (${n17} cards): 9 vs 10 at b2`);
n6++;
eq('mastery', ruleState(R1, {}, T).pct, 0, 'empty rule pct'); n6++;
section('rule mastery (85% at b>=2, no slip)', n6, mark);

// ---- 7. test-out 5/5 masters the whole rule ---------------------------------------------
mark = fails.length;
let n7 = 0;
for (const tp of TOPICS) {
  const items = {};
  testOutPass(tp, items, T); n7++;
  const ids = itemsOf(tp).map(x => x.id);
  if (!ids.every(id => items[id] && items[id].b >= 2 && items[id].d === T + 7)) fail('test-out', `rule ${tp.id}: not every card b>=2 and due in 7 days`);
  if (ruleState(tp, items, T).state !== 'mastered') fail('test-out', `rule ${tp.id}: not mastered after a pass`);
}
{
  const items = { [ids1[0]]: { b: 1, d: T, r: 1, w: 3, x: 1 }, [ids1[1]]: { b: 4, d: T + 20, r: 6, w: 0 }, [ids1[2]]: { b: 3, d: T + 2, r: 4, w: 1 } };
  testOutPass(R1, items, T); n7++;
  eq('test-out', items[ids1[0]], { b: 2, d: T + 7, r: 1, w: 3 }, 'old slip cleared, counts kept');
  eq('test-out', items[ids1[1]], { b: 4, d: T + 20, r: 6, w: 0 }, 'a later review date is kept');
  eq('test-out', items[ids1[2]], { b: 3, d: T + 7, r: 4, w: 1 }, 'an earlier review date moves to +7');
  // the one review after 7 days: right keeps it mastered, wrong drops it
  const ok = JSON.parse(JSON.stringify(items)), bad = JSON.parse(JSON.stringify(items));
  gradeItem(ok, ids1[0], true, T + 7); gradeItem(bad, ids1[0], false, T + 7); n7 += 2;
  eq('test-out', [ruleState(R1, ok, T + 7).state, ruleState(R1, bad, T + 7).state], ['mastered', 'due'], 'review after 7 days');
}
section('test-out pass masters the whole rule', n7, mark);

// ---- 8. typo tolerance ---------------------------------------------------------------------
mark = fails.length;
const typoCases = [
  // [typed, accepted answers, wrong sentence, strict, expected correction or '' for "still wrong"]
  ['The nurse hleped me with the forms.', ['The nurse helped me with the forms.'], 'The nurse help me with the forms.', false, 'helped'],
];
const fromRule = (id, i, typed, want) => { const p = rule(id).fx[i]; typoCases.push([typed, [].concat(p[1]), p[0], !!rule(id).strict, want]); };
fromRule(1, 0, 'He wroks in the hospital every day.', 'works');
fromRule(1, 0, 'He works in the hospitl every day.', 'hospital');
fromRule(1, 0, 'He works in the hosiptal every day.', 'hospital');
fromRule(1, 0, 'He work in the hospital every day.', '');           // the grammar itself
fromRule(1, 0, 'He workss in the hospital every day.', '');         // letter inside the -s ending
fromRule(1, 3, 'She doesnt work on Fridays.', "doesn't");
fromRule(1, 3, 'She does nto work on Fridays.', '');                // "not" is a grammar word
fromRule(3, 2, 'I sent the reprot two days ago.', 'report');
fromRule(3, 2, 'I send the report two days ago.', '');              // send / sent
fromRule(3, 5, 'The patient leaved the clinic an hour ago.', '');   // = the wrong sentence
fromRule(6, 2, 'She has workd here for three years.', '');          // -ed ending
fromRule(9, 3, 'I could not log in because I had forgoten my password.', 'forgotten');
fromRule(15, 1, 'She is an doctor at the hospital.', '');           // a / an
fromRule(16, 1, 'We bought new equipments.', '');                   // plural s
fromRule(19, 3, 'The new system is better thn the old one.', '');   // then / than
fromRule(19, 4, 'Today is the busyest day of the week.', '');       // y -> iest
fromRule(26, 3, 'The files is stored on the server.', '');          // is / are
fromRule(30, 5, "The hospital changed it's logo.", '');
fromRule(39, 3, 'Either the printer nor the scanner works.', '');   // either / neither
fromRule(44, 0, 'This is the doctors office.', '');                 // possessive apostrophe
fromRule(47, 0, 'It depends of the manager.', '');                  // short preposition
fromRule(22, 2, 'The meeting starst at 9 AM.', '');                 // strict rule: never
fromRule(22, 4, 'The system was down. We callde IT.', '');
for (const [typed, goods, bad, strict, want] of typoCases) {
  const got = accepts(typed, goods, strict) ? '(exact)' : typoFix(typed, goods, strict, bad);
  if (got !== want) fail('typo', `"${typed}" -> ${JSON.stringify(got)}, want ${want ? JSON.stringify(want) : 'still wrong'}`);
}
// no wrong sentence may pass as a typo of its own correction
for (const t of TOPICS) t.fx.forEach((p, i) => {
  if (typoFix(p[0], p[1], !!t.strict, p[0])) fail('typo', `rule ${t.id} fx[${i}]: wrong sentence passes as a typo`);
});
section('typo tolerance (one letter in one word)', typoCases.length + fxTotal, mark);

// ---- 9. Arabic search normalisation -------------------------------------------------------
mark = fails.length;
const hay = r => arNorm([r.ar, r.en, r.ex, r.key, r.f.join(' ')].join(' '));
const search = [['الازمنه', 27], ['أدوات', 15], ['اداه', 0], ['الإلزام', 12], ['الالزام', 12], ['المبنى للمجهول', 26], ['صحح', 0], ['شرطيه', 24]];
let n9 = 0;
for (const [q, id] of search) {
  n9++;
  const hits = TOPICS.filter(r => hay(r).includes(arNorm(q))).map(r => r.id);
  if (id && !hits.includes(id)) fail('search', `"${q}" does not find rule ${id}`);
}
eq('search', arNorm('أإآةىـّ'), 'اااهي', 'arNorm letters'); n9++;
section('Arabic search normalisation', n9, mark);

// ---- 10. a backup is checked before it replaces anything: the text in Settings here, the file on the B1 page ----
mark = fails.length;
let n10 = 0;
{
  const mk = readFileSync(fileURLToPath(new URL('../b1-training.html', import.meta.url)), 'utf8').match(/\/\*B1-MARK-START[\s\S]*?\*\/([\s\S]*?)\/\*B1-MARK-END\*\//);
  const { bkAppOk } = new Function(mk[1] + '\nreturn {bkAppOk:bkAppOk};')();
  const one = r => JSON.stringify({ items: { t1k: r } }), both = (text, want, msg) => { n10++; eq('backup', [!readBackup(text).bad, bkAppOk('grammar_map_v2', text)], [want, want], msg + ' [text, file]'); };
  // everything any version of this page has saved, and everything it can still use
  both('{"items":{}}', true, 'no cards yet');
  both(JSON.stringify({ items: { t1k: { b: 3, d: T, r: 0, w: 0 }, t1f0: { b: 0, d: T, r: 0, w: 2 }, t52q1: { b: 4, d: T, r: 9, w: 1 } }, sound: true, updatedAt: 1, log: {} }), true, 'v1.0 cards: no x, no theme, no voice');
  both(JSON.stringify({ items: { t1k: { b: 2, d: T, r: 1, w: 1, x: 2 } }, log: [1, 2], theme: 'dark', voice: 'x' }), true, 'v1.2 card with x; an odd log is not a reason to refuse');
  both(one({ b: 5, d: T, r: 7, w: 1 }), true, 'a step above 4 (the page counts it as 4)');
  both(one({ b: 1, d: T }), true, 'no counts (the page starts them again)'); both(one({ b: 1, d: null, r: null, w: null }), true, 'null counts (how a browser stores NaN)');
  both(one(null), true, 'null card = never answered');
  { const items = {}; TOPICS.forEach(tp => itemsOf(tp).forEach((x, k) => gradeItem(items, x.id, k % 4 !== 0, T))); testOutPass(rule(28), items, T); both(JSON.stringify({ items }), true, 'every card of the page'); }
  // what it cannot use
  for (const [t, m] of [['', 'empty'], ['x', 'not JSON'], ['null', 'null'], ['[]', 'a list'], ['{"sound":true}', 'no items'], ['{"items":null}', 'items null'], ['{"items":[]}', 'items is a list'], ['{"items":5}', 'items is a number'],
    [one('x'), 'card is text'], [one(7), 'card is a number'], [one([1, 2]), 'card is a list'], [one({ d: T, r: 1, w: 0 }), 'no step'], [one({ b: '3', d: T, r: 1, w: 0 }), 'step is text'], [one({ b: 1, d: {}, r: 1, w: 0 }), 'day is an object'], [one({ b: 1, d: T, r: 'x', w: 0 }), 'count is text']]) both(t, false, m);
  // the text of another page: an id that this page never had. Shared ids cannot be told apart.
  eq('backup', ['t1f6', 't53k', 't2a', 'h01'].map(id => readBackup(JSON.stringify({ items: { t1k: { b: 1, d: 1, r: 1, w: 0 }, [id]: { b: 1, d: 1, r: 1, w: 0 } } })).bad), Array(4).fill('other'), 'ids of another page'); n10++;
}
section('backup is checked before it replaces anything', n10, mark);

// ---- result -------------------------------------------------------------------------------
console.log(`\n${TOPICS.length} rules, ${fxTotal} correction sentences, ${qzTotal} quiz questions.`);
if (fails.length) {
  console.log(`\n${fails.length} failure(s):`);
  fails.forEach(f => console.log('  - ' + f));
  process.exit(1);
}
console.log('All checks passed.');
