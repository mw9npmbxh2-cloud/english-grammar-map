// Content, answer-checker and mastery checks for b2-grammar.html (the B2 Grammar Map).
// Run: node tests/b2-check.mjs   (no dependencies; exits 1 on any failure)
// What a machine cannot judge (is each sentence natural, is each quiz answer the only defensible one)
// is left to the teacher: the PR lists every exercise with its answer.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const read = name => readFileSync(fileURLToPath(new URL('../' + name, import.meta.url)), 'utf8');
const html = read('b2-grammar.html');
const DRAFT = JSON.parse(read('tests/b2-draft.json'));   // the owner's 28-rule draft: titles, formulas, key, first example and its "why"

const fails = [];
const fail = (group, msg) => fails.push(`[${group}] ${msg}`);
const section = (name, count, before) => {
  const n = fails.length - before;
  console.log(`${n ? 'FAIL' : 'ok  '}  ${name}: ${count} checked${n ? `, ${n} failed` : ''}`);
};
const eq = (group, got, want, msg) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) fail(group, `${msg}: got ${g}, want ${w}`);
};

// ---- load the page's own data and checker code -------------------------------------------
const scripts = html.match(/<script>([\s\S]*?)<\/script>/g) || [];
if (scripts.length !== 1) { console.error(`expected one inline <script>, found ${scripts.length}`); process.exit(1); }
const script = scripts[0].replace(/^<script>|<\/script>$/g, '');
try { new vm.Script(script, { filename: 'b2-grammar.html <script>' }); }
catch (e) { console.error('b2-grammar.html script does not parse: ' + e.message); process.exit(1); }

const between = (src, a, b) => {
  const i = src.indexOf(a), j = src.indexOf(b, i + 1);
  if (i < 0 || j < 0) { console.error(`Marker not found: ${i < 0 ? a : b}`); process.exit(1); }
  return src.slice(i, j);
};
const data = between(script, 'const BRANCHES=[', '/* ---------- أدوات');
const blocks = script.split('/* check:start').slice(1).map(b => {
  const j = b.indexOf('/* check:end */');
  if (j < 0) { console.error('check:start without check:end'); process.exit(1); }
  return '/* check:start' + b.slice(0, j);
});
if (blocks.length < 4) { console.error(`expected 4 check blocks, found ${blocks.length}`); process.exit(1); }
const app = new Function(
  `'use strict';${data}\n${blocks.join('\n')}\n` +
  'return {BRANCHES,TOPICS,WHY,TR,SIG,IV,MASTER_B,MASTER_PCT,norm,accepts,fullSentence,typoFix,itemsOf,gradeItem,ruleState,testOutPass,lapse,arNorm,readBackup};')();
const { BRANCHES, TOPICS, WHY, TR, SIG, IV, MASTER_B, MASTER_PCT, norm, accepts, fullSentence, typoFix, itemsOf, gradeItem, ruleState, testOutPass, lapse, arNorm, readBackup } = app;
const rule = id => TOPICS.find(t => t.id === id);
const goodsOf = p => [].concat(p[1]);

// ---- 1. shape: 28 rules in 4 groups ---------------------------------------------------------
let mark = fails.length, fxTotal = 0, qzTotal = 0;
eq('shape', TOPICS.length, 28, 'number of rules');
eq('shape', TOPICS.map(t => t.id), Array.from({ length: 28 }, (_, i) => i + 1), 'rule ids 1..28 in the draft\'s order');
eq('shape', BRANCHES.map(b => [b.id, b.en, TOPICS.filter(t => t.b === b.id).length]),
  [[1, 'Exam Gaps', 7], [2, 'Core B2 Grammar', 11], [3, 'Accuracy', 6], [4, 'Score Boosters 165+', 4]], 'the 4 groups and their sizes');
for (const t of TOPICS) {
  const R = `rule ${t.id}`;
  fxTotal += t.fx.length; qzTotal += t.qz.length;
  for (const k of ['ar', 'en', 'ex', 'key', 'lv']) if (typeof t[k] !== 'string' || !t[k].trim()) fail('shape', `${R}: "${k}" is empty`);
  if (!/^B2\+?$/.test(t.lv)) fail('shape', `${R}: level "${t.lv}"`);
  if (t.strict) fail('shape', `${R}: no strict rules on this page`);
  if (!Array.isArray(t.f) || !t.f.length || t.f.some(x => typeof x !== 'string' || !x.trim())) fail('shape', `${R}: formula lines`);
  if (!Array.isArray(t.fl) || t.fl.length !== t.f.length || t.fl.some(x => !x[0] || !/^[pnw]$/.test(x[1]))) fail('shape', `${R}: fl must label every formula line with p, n or w`);
  if (t.fx.length < 7) fail('shape', `${R}: ${t.fx.length} fx, need the draft's example and at least 6 new ones`);
  if (t.qz.length !== 2) fail('shape', `${R}: ${t.qz.length} qz, need exactly 2`);
  const why = WHY[t.id] || [], tr = TR[t.id];
  if (why.length !== t.fx.length) fail('shape', `${R}: WHY has ${why.length} entries, fx has ${t.fx.length}`);
  why.forEach((w, i) => {
    if (typeof w !== 'string' || !w.trim()) fail('shape', `${R} WHY[${i}] is empty`);
    else if (!/[؀-ۿ]/.test(w)) fail('shape', `${R} WHY[${i}] is not Arabic`);
    else if (i && w.length > 110) fail('shape', `${R} WHY[${i}] is long for a short "why" (${w.length} chars)`);
  });
  if (tr && tr.length !== t.fx.length) fail('shape', `${R}: TR is optional, but when present it must match fx`);
  t.fx.forEach((p, i) => {
    const goods = goodsOf(p);
    if (typeof p[0] !== 'string' || !p[0].trim() || !goods.length || goods.some(g => typeof g !== 'string' || !g.trim()))
      fail('shape', `${R} fx[${i}] is malformed`);
    if (new Set(goods.map(g => norm(g))).size !== goods.length) fail('shape', `${R} fx[${i}]: the same accepted answer twice`);
  });
  t.qz.forEach((q, i) => {
    if (!Array.isArray(q[1]) || q[1].length !== 3 || !q[2]) fail('shape', `${R} qz[${i}] needs 3 options and a reason`);
    if (!/[؀-ۿ]/.test(q[2] || '')) fail('shape', `${R} qz[${i}]: the reason is not Arabic`);
  });
}
for (const id of Object.keys(SIG)) if (!rule(+id)) fail('shape', `SIG has an unknown rule ${id}`);
for (const id of Object.keys(WHY)) if (!rule(+id)) fail('shape', `WHY has an unknown rule ${id}`);
section('rule shape (28 rules, 7 / 11 / 6 / 4, fx >= 7, qz = 2, WHY aligned with fx)', TOPICS.length, mark);

// ---- 2. the owner's draft is kept as he wrote it; what he asked to leave out is out --------
mark = fails.length;
eq('draft', DRAFT.length, 28, 'draft fixture size');
const CLS = { pos: 'p', neg: 'n', warn: 'w' };
for (const d of DRAFT) {
  const t = rule(d.id), R = `rule ${d.id}`;
  if (!t) { fail('draft', `${R} is missing`); continue; }
  eq('draft', t.b, d.group, `${R}: group`);
  eq('draft', t.en, d.en, `${R}: English title`);
  eq('draft', t.ar, d.ar, `${R}: Arabic title`);
  eq('draft', t.key, d.key, `${R}: key tip (the draft's trap text)`);
  eq('draft', t.f, d.formulas.map(f => f[2]), `${R}: formula lines`);
  eq('draft', t.fl, d.formulas.map(f => [f[0], CLS[f[1]]]), `${R}: formula labels`);
  eq('draft', t.fx[0][0], d.wrong, `${R}: wrong example`);
  eq('draft', goodsOf(t.fx[0])[0], d.right, `${R}: right example (shown first)`);
  eq('draft', (WHY[t.id] || [])[0], d.why, `${R}: Arabic "why" of his example`);
}
// not taken from the draft: "already mastered (6)", "proven in your tests", "9/20"; and no CDN framework
const OUT = [/9\s*\/\s*20/, /المُ?تقَ?نة مسبقًا/, /already mastered/i, /proven/i, /المثبتة في اختباريك/, /b2_platform_style_map/, /tailwind/i, /lucide/i, /cdn\./i, /unpkg/i, /jsdelivr/i];
for (const re of OUT) if (re.test(html)) fail('draft', `the page contains ${re}`);
if (/<script[^>]+src=/i.test(html)) fail('draft', 'the page loads an external script');
eq('draft', (html.match(/https?:\/\/[^\s"'<>)]+/g) || []).filter(u => !/^https:\/\/fonts\.(googleapis|gstatic)\.com/.test(u) && !/^http:\/\/www\.w3\.org\//.test(u)), [], 'outside addresses other than the font files');
// no self-tick: nothing on the page can mark a rule as mastered by one press
for (const re of [/data-act="(?:mark-)?master/i, /toggleMaster|markMastered|setMastered/]) if (re.test(html)) fail('draft', `self-tick control found: ${re}`);
section('the draft is kept (titles, formulas, key, example, why); excluded parts are out', DRAFT.length * 9 + OUT.length + 3, mark);

// ---- 3. no wrong sentence may pass its own accepted answers -------------------------------
mark = fails.length;
for (const t of TOPICS) t.fx.forEach((p, i) => {
  const goods = goodsOf(p);
  if (accepts(p[0], goods, false)) fail('wrong=accepted', `rule ${t.id} fx[${i}]: wrong sentence is accepted: "${p[0]}"`);
  goods.forEach(g => {
    if (!accepts(g, goods, false)) fail('wrong=accepted', `rule ${t.id} fx[${i}]: accepted answer is rejected: "${g}"`);
    if (norm(g) === norm(p[0])) fail('wrong=accepted', `rule ${t.id} fx[${i}]: answer equals the wrong sentence: "${g}"`);
  });
  if (typoFix(p[0], p[1], false, p[0])) fail('wrong=accepted', `rule ${t.id} fx[${i}]: wrong sentence passes as a typo`);
});
section('wrong sentences rejected by their own answer list', fxTotal, mark);

// ---- 4. one answer per question; every exercise is its own ---------------------------------
mark = fails.length;
const seen = new Map();
const once = (s, where) => { const k = norm(s); if (seen.has(k)) fail('one answer', `${where} repeats ${seen.get(k)}: "${s}"`); else seen.set(k, where); };
const GM = read('grammar-map.html'), B1 = read('b1-training.html');
const inOther = s => GM.includes(s) || B1.includes(s);
for (const t of TOPICS) {
  t.fx.forEach((p, i) => {
    once(p[0], `rule ${t.id} fx[${i}]`);
    if (!/^[A-Z]/.test(p[0]) || !/[.?!)]$/.test(p[0])) fail('one answer', `rule ${t.id} fx[${i}]: not a full sentence: "${p[0]}"`);
    if (i && inOther(p[0])) fail('one answer', `rule ${t.id} fx[${i}] is copied from another page: "${p[0]}"`);
    goodsOf(p).forEach(g => { if (i && inOther(g)) fail('one answer', `rule ${t.id} fx[${i}]: answer copied from another page: "${g}"`); });
  });
  t.qz.forEach((q, i) => {
    const where = `rule ${t.id} qz[${i}]`;
    once(q[0], where);
    if (q[0].split('______').length !== 2) fail('one answer', `${where}: needs exactly one blank`);
    if (/_/.test(q[0].replace('______', ''))) fail('one answer', `${where}: stray underscore`);
    if (inOther(q[0])) fail('one answer', `${where} is copied from another page`);
    const full = q[1].map(o => norm(fullSentence(q[0], o)));
    if (new Set(full).size !== 3) fail('one answer', `${where}: two options give the same sentence`);
    if (new Set(q[1].map(o => o.trim().toLowerCase())).size !== 3) fail('one answer', `${where}: two options are the same`);
    // the right option must not also be the answer of a correction sentence in the same rule written as "wrong"
    t.fx.forEach((p, k) => { if (norm(p[0]) === full[0]) fail('one answer', `${where}: its right sentence is fx[${k}]'s wrong sentence`); });
    q[1].slice(1).forEach(o => t.fx.forEach((p, k) => goodsOf(p).forEach(g => {
      if (norm(g) === norm(fullSentence(q[0], o))) fail('one answer', `${where}: distractor "${o}" gives a sentence accepted in fx[${k}]`);
    })));
  });
}
// The teacher's rule: an acceptable sentence is not a mistake. These were taken out of the "wrong" side
// in the review of PR #6 (acceptable in everyday English) and must not come back as mistakes.
const ACCEPTABLE = [
  'Neither of the answers are correct.',
  'She acts as if she is the manager, but she only started last week.',
  'He spends money as though he has millions, but he is always in debt.',
  'My colleague treats me as if I am a child.',
  'Suppose you win the lottery tomorrow, what would you do?', 'Suppose you win the lottery, what would you do?',
  'Imagine you can travel anywhere for free. Where would you go?',
  "Imagine we don't have the internet. How would we work?",
  'Did you used to play football at school?', 'By 2030, the company will open ten new branches.',
];
for (const s of ACCEPTABLE) for (const t of TOPICS) t.fx.forEach((p, i) => {
  if (norm(p[0]) === norm(s)) fail('one answer', `rule ${t.id} fx[${i}]: an acceptable sentence is shown as a mistake: "${s}"`);
});
// where the page asks for the unreal past, the present form the teacher called acceptable is accepted as a correction
for (const [i, s] of [[1, ACCEPTABLE[1]], [2, ACCEPTABLE[5]], [3, ACCEPTABLE[6]], [4, ACCEPTABLE[2]], [5, ACCEPTABLE[3]], [6, ACCEPTABLE[7]]])
  if (!accepts(s, rule(28).fx[i][1], false)) fail('one answer', `rule 28 fx[${i}] refuses an acceptable sentence: "${s}"`);
section('one answer per question, no repeated or copied exercise; acceptable sentences are not mistakes', fxTotal + qzTotal + ACCEPTABLE.length + 6, mark);

// ---- 5. model sentences shown and spoken after a quiz answer -------------------------------
mark = fails.length;
for (const t of TOPICS) t.qz.forEach((q, i) => {
  const s = fullSentence(q[0], q[1][0]);
  const where = `rule ${t.id} qz[${i}]: "${s}"`;
  if (/\s[.,?!;:]/.test(s)) fail('model sentence', `space before punctuation in ${where}`);
  if (/\s{2,}/.test(s)) fail('model sentence', `double space in ${where}`);
  if (s !== s.trim() || !s) fail('model sentence', `empty or untrimmed in ${where}`);
  if (s.includes('___')) fail('model sentence', `blank left in ${where}`);
  if (!/^[A-Z]/.test(s) || !/[.?!]$/.test(s)) fail('model sentence', `not a full sentence in ${where}`);
});
section('quiz model sentences from fullSentence()', qzTotal, mark);

// ---- 6. answer-checker cases on this page's sentences --------------------------------------
mark = fails.length;
const cases = [
  // [rule, fx index, typed, expected]
  [2, 0, 'Despite the rain, we went out.', true],
  [2, 0, 'although it was raining we went out', true],
  [2, 0, 'Despite of the rain, we went out.', false],
  [2, 0, 'Although the rain, we went out.', false],
  [3, 0, 'The flight was delayed because it snowed.', true],
  [3, 0, 'The flight was delayed due to it snowed.', false],
  [4, 0, 'He got his brakes repaired yesterday.', true],
  [4, 0, 'He had repaired his brakes yesterday.', false],
  [10, 2, "If I had not missed my flight yesterday, I would be in Dubai now.", true],
  [10, 2, "If I hadn't missed my flight yesterday, I'd be in Dubai now.", true],
  [10, 2, "If I haven't missed my flight yesterday, I would be in Dubai now.", false],
  [11, 3, "I'd rather you didn't smoke in the car.", true],
  [11, 3, 'I would rather you did not smoke in the car.', true],
  [11, 3, "I'd rather you don't smoke in the car.", false],
  [12, 0, 'You should not have told him the secret.', true],
  [12, 0, "You shouldn't of told him the secret.", false],
  [14, 0, "We'd been waiting for an hour when the bus finally arrived.", true],
  [14, 0, 'We were waiting for an hour when the bus finally arrived.', false],
  [18, 0, 'I lived in Riyadh when I was young.', true],
  [22, 0, 'After the exam, I was completely exhausted.', true],
  [22, 0, 'After the exam, I was so exhausted.', false],
  [24, 0, "You will not pass unless you study.", true],
  [26, 0, 'Not only did he passed the test, but he also got top marks.', false],
  [28, 0, 'He talks as if he knew everything.', true],
  [28, 0, "He talks as if he knew everything (he doesn't).", true],
  [28, 0, "He talks as if he know everything.", false],
  // corrections added after review: another right way to fix the same sentence is accepted too
  [26, 0, 'He not only passed the test, but he also got top marks.', true],
  [26, 1, 'I have never seen such a crowded airport.', true],
  [26, 1, 'Never I have seen such a crowded airport.', false],
  [16, 0, 'This exam is harder than the last one.', true],
  [16, 0, 'This exam is so harder than the last one.', false],
  [3, 5, 'Since the weather was bad, the school trip was postponed.', true],
  [18, 2, 'My father would take us fishing every weekend when we were kids.', true],
  [18, 2, 'My father was used to taking us fishing every weekend when we were kids.', false],
  [28, 2, 'Suppose you won the lottery, what would you do?', true],
  [28, 2, 'Suppose you win the lottery, what would you do?', true],          // acceptable today, so it is accepted
  [28, 2, 'Suppose you would won the lottery, what would you do?', false],
  [28, 5, 'My colleague treats me as if I am a child.', true],
  [28, 5, 'My colleague treats me as if I being a child.', false],
  [19, 4, 'The results of the blood test are ready.', true],
];
for (const [id, i, typed, want] of cases) {
  const p = rule(id).fx[i];
  if (accepts(typed, p[1], false) !== want) fail('checker', `"${typed}" should be ${want ? 'ACCEPTED' : 'REJECTED'} (rule ${id} fx[${i}])`);
}
const typoCases = [
  // [rule, fx index, typed, expected correction or '' for "still wrong"]
  [1, 0, 'She grew very patient after the tirp.', 'trip'],
  [1, 0, 'She grew very patiense after the trip.', ''],            // next to the wrong word of the question
  [1, 3, 'It is imposible to finish the report by noon.', 'impossible'],
  [4, 1, 'She had her car washd before the trip.', ''],             // letter inside the -ed ending: the grammar itself
  [6, 1, 'We interviewed six candidates, two of whon had hospital experience.', ''],   // who / whom is the rule
  [9, 1, 'The heavy rain prevented us from leaving the hotl.', 'hotel'],
  [13, 0, 'By next month, I will have finished the cuorse.', 'course'],
  [19, 0, 'The number of students are increasing.', ''],            // = the wrong sentence
  [21, 1, 'Could you give me some infromation about the visa?', 'information'],
  [23, 0, 'I have a few freinds here, so I am happy.', 'friends'],
  [23, 3, 'Neither the manager not his assistant was in the office.', ''],             // nor is a grammar word
];
for (const [id, i, typed, want] of typoCases) {
  const p = rule(id).fx[i];
  const got = accepts(typed, p[1], false) ? '(exact)' : typoFix(typed, p[1], false, p[0]);
  if (got !== want) fail('typo', `"${typed}" -> ${JSON.stringify(got)}, want ${want ? JSON.stringify(want) : 'still wrong'}`);
}
section('answer-checker and typo cases', cases.length + typoCases.length, mark);

// ---- 7. grading and mastery: right on 3 different days, without help ------------------------
mark = fails.length;
const T = 20000;
let n7 = 0;
eq('mastery', [MASTER_B, MASTER_PCT, IV], [3, 85, [0, 1, 3, 7, 21]], 'MASTER_B, MASTER_PCT, IV'); n7++;
const card = (r, steps) => { const items = {}; if (r) items.c = { ...r };
  steps.forEach(([ok, day]) => gradeItem(items, 'c', ok, day)); n7++; return items.c; };
eq('mastery', card(null, [[true, T]]), { b: 1, d: T + 1, r: 1, w: 0 }, 'day 1: right -> step 1, back tomorrow');
eq('mastery', card(null, [[true, T], [true, T], [true, T]]).b, 1, 'three right answers on ONE day are still one day');
eq('mastery', card(null, [[true, T], [true, T + 1]]), { b: 2, d: T + 4, r: 2, w: 0 }, 'day 2 -> step 2, back in 3 days');
eq('mastery', card(null, [[true, T], [true, T + 1], [true, T + 2], [true, T + 3]]).b, 2, 'answering before the due day does not count as a day');
eq('mastery', card(null, [[true, T], [true, T + 1], [true, T + 4]]).b, 3, 'day 3 -> step 3');
eq('mastery', card({ b: 3, d: T, r: 3, w: 0 }, [[false, T]]), { b: 2, d: T, r: 3, w: 1, x: 1 }, 'a wrong answer (or "show me") takes a step back');
eq('mastery', card({ b: 2, d: T, r: 2, w: 0 }, [[false, T], [true, T]]), { b: 1, d: T + 1, r: 3, w: 1, x: 2 }, 'corrected the same day: no step gained, back tomorrow');
const R1 = rule(1), ids1 = itemsOf(R1).map(x => x.id);
eq('mastery', ids1.length, 10, 'rule 1 has 10 cards (key + 7 corrections + 2 quiz)'); n7++;
const fill = (k, rec, tp = R1) => Object.fromEntries(itemsOf(tp).slice(0, k).map(x => [x.id, { ...rec }]));
const rs = (items, want, msg) => { n7++; eq('mastery', ruleState(R1, items, T).state, want, msg); };
rs({}, 'new', 'a rule with no answers is new');
rs(fill(10, { b: 1, d: T + 1, r: 1, w: 0 }), 'learning', 'all cards right on 1 day: not mastered');
rs(fill(10, { b: 2, d: T + 3, r: 2, w: 0 }), 'learning', 'all cards right on 2 days: not mastered');
rs(fill(10, { b: 3, d: T + 7, r: 3, w: 0 }), 'mastered', 'all cards right on 3 days: mastered');
rs(fill(9, { b: 3, d: T + 7, r: 3, w: 0 }), 'mastered', '9 of 10 cards on day 3 (90%)');
rs(fill(8, { b: 3, d: T + 7, r: 3, w: 0 }), 'learning', '8 of 10 cards on day 3 (80%)');
rs({ ...fill(10, { b: 3, d: T + 7, r: 3, w: 0 }), [ids1[4]]: { b: 3, d: T, r: 4, w: 1, x: 1 } }, 'due', 'a wrong answer in the last review blocks mastery');
rs({ ...fill(10, { b: 4, d: T + 7, r: 3, w: 0 }), [ids1[4]]: { b: 3, d: T + 1, r: 4, w: 1, x: 2 } }, 'learning', 'a slip corrected the same day still blocks until the next review');
// every rule, played right every day from the first day: mastered on the third answering day, never before
for (const tp of TOPICS) {
  const items = {}, days = [];
  for (let day = T; day < T + 10 && ruleState(tp, items, day).state !== 'mastered'; day++) {
    const due = itemsOf(tp).filter(x => !items[x.id] || items[x.id].d <= day);
    if (due.length) days.push(day - T);
    for (let k = 0; k < 3; k++) itemsOf(tp).forEach(x => gradeItem(items, x.id, true, day));   // even three rounds a day
    if (days.length < 3 && ruleState(tp, items, day).state === 'mastered') fail('mastery', `rule ${tp.id}: mastered after ${days.length} day(s)`);
  }
  n7++;
  eq('mastery', days, [0, 1, 4], `rule ${tp.id}: days on which answers counted`);
}
eq('mastery', ruleState(R1, {}, T).pct, 0, 'empty rule pct'); n7++;
section('grading and mastery (3 different days, 85% of cards, no slip)', n7, mark);

// ---- 8. "أعرفها، اختبرني": a pass is day 1 of 3, never mastery ------------------------------
mark = fails.length;
let n8 = 0;
for (const tp of TOPICS) {
  const items = {}, its = itemsOf(tp);
  // the test asks 5 cards; all right on the first try
  its.filter(x => x.kind === 'f').slice(0, 4).concat(its.filter(x => x.kind === 'q').slice(0, 1)).forEach(x => gradeItem(items, x.id, true, T));
  testOutPass(tp, items, T); n8++;
  if (!its.every(x => items[x.id] && items[x.id].b === 1 && items[x.id].d === T + 1)) fail('test-out', `rule ${tp.id}: after a pass every card must be at step 1 and due tomorrow`);
  const st = ruleState(tp, items, T);
  if (st.state !== 'learning' || st.seen !== st.n || Math.abs(st.pct - 1 / 3) > 1e-9) fail('test-out', `rule ${tp.id}: after a pass the rule must be "learning" at one third, got ${st.state} ${st.pct}`);
  // a second pass the same day changes nothing
  const snap = JSON.stringify(items); testOutPass(tp, items, T);
  if (JSON.stringify(items) !== snap) fail('test-out', `rule ${tp.id}: a second pass on the same day changed the cards`);
  if (ruleState(tp, items, T + 1).state !== 'due') fail('test-out', `rule ${tp.id}: the rule must come back for review the next day`);
  its.forEach(x => gradeItem(items, x.id, true, T + 1));
  if (ruleState(tp, items, T + 1).state === 'mastered') fail('test-out', `rule ${tp.id}: mastered after the test and ONE review day`);
  if (!its.every(x => items[x.id].d === T + 4)) fail('test-out', `rule ${tp.id}: second review must be 3 days later`);
  its.forEach(x => gradeItem(items, x.id, true, T + 4));
  if (ruleState(tp, items, T + 4).state !== 'mastered') fail('test-out', `rule ${tp.id}: not mastered after the test and two review days`);
}
{
  const items = { [ids1[0]]: { b: 0, d: T, r: 1, w: 3, x: 1 }, [ids1[1]]: { b: 4, d: T + 20, r: 6, w: 0 }, [ids1[2]]: { b: 2, d: T + 2, r: 4, w: 1 }, [ids1[3]]: { b: 1, d: T, r: 1, w: 1, x: 2 } };
  testOutPass(R1, items, T); n8++;
  eq('test-out', items[ids1[0]], { b: 0, d: T, r: 1, w: 3, x: 1 }, 'a card with an uncorrected mistake is not lifted or cleared');
  eq('test-out', items[ids1[1]], { b: 4, d: T + 20, r: 6, w: 0 }, 'a card further on is kept');
  eq('test-out', items[ids1[2]], { b: 2, d: T + 2, r: 4, w: 1 }, 'a card on step 2 is kept');
  eq('test-out', items[ids1[3]], { b: 1, d: T, r: 1, w: 1, x: 2 }, 'a slip corrected today is kept');
  eq('test-out', items[ids1[5]], { b: 1, d: T + 1, r: 0, w: 0 }, 'a card never answered: step 1, due tomorrow');
  eq('test-out', ruleState(R1, items, T).state, 'due', 'the rule is not mastered');
}
// the page offers the test only while some card of the rule was never answered, and says what a pass means
if (!script.includes("(st.state==='mastered'||st.seen>=st.n?''")) fail('test-out', 'the test button must be hidden once every card of the rule has been answered');
if (!script.includes('انحسب لك اليوم الأول من ثلاثة')) fail('test-out', 'the pass message must say "day 1 of 3"');
if (/القاعدة كاملة انحسبت متقنة/.test(script)) fail('test-out', 'the Grammar Map pass message ("whole rule mastered") is still on the page');
n8 += 3;
section('test-out: a pass counts as day 1 of 3 only', n8, mark);

// ---- 9. storage: one key of its own ---------------------------------------------------------
mark = fails.length;
let n9 = 0;
eq('storage', (script.match(/const KEY='([^']+)'/) || [])[1], 'omar_b2_grammar_v1', 'KEY'); n9++;
const lsCalls = script.match(/localStorage\.[A-Za-z]+\([^)]*\)?/g) || [];
eq('storage', lsCalls.filter(c => !/^localStorage\.(getItem|setItem)\(KEY[,)]/.test(c)), [], 'every localStorage call uses KEY'); n9++;
if (lsCalls.length < 2) fail('storage', 'expected the page to read and write its key'); n9++;
for (const re of [/grammar_map_v2/, /omar_b1_/, /omar_vocab/, /sessionStorage/, /indexedDB/, /document\.cookie/, /localStorage\s*\[/, /localStorage\.(clear|removeItem|key)\b/, /window\.claude/, /firestore|cloudPush|cloudInit/i]) {
  n9++; if (re.test(html)) fail('storage', `the page mentions ${re}`);
}
// a real saved state of this page is accepted by the site's backup (b1-training.html, Export / Import progress)
{
  const mk = B1.match(/\/\*B1-MARK-START[\s\S]*?\*\/([\s\S]*?)\/\*B1-MARK-END\*\//);
  if (!mk) fail('storage', 'B1 mark block not found');
  else {
    const bk = new Function(mk[1] + '\nreturn {BK_APPS:BK_APPS,bkAppOk:bkAppOk,backupKeys:backupKeys};')();
    const items = {};
    TOPICS.forEach(tp => itemsOf(tp).forEach((x, k) => gradeItem(items, x.id, k % 4 !== 0, T)));
    testOutPass(rule(28), items, T);
    const saved = JSON.stringify({ items, sound: true, updatedAt: 1, log: { [T]: [280, 210] }, theme: null, voice: 'us' });
    n9 += 3;
    if (!bk.BK_APPS.includes('omar_b2_grammar_v1') || !bk.backupKeys([]).includes('omar_b2_grammar_v1')) fail('storage', 'omar_b2_grammar_v1 is not on the backup allowlist');
    if (!bk.bkAppOk('omar_b2_grammar_v1', saved)) fail('storage', 'the backup refuses a real saved state of this page');
    if (bk.bkAppOk('omar_b2_grammar_v1', saved.replace('"t1k"', '"zz"'))) fail('storage', 'the backup accepts a card id this page never writes');
  }
}
// the backup text in Settings is checked by the same rule, and a text of the Grammar Map is refused when its ids show it
{
  const c = { b: 1, d: T, r: 1, w: 0 }, one = (id, r) => readBackup(JSON.stringify({ items: { t1k: c, [id]: r } }));
  const all = {}; TOPICS.forEach(tp => itemsOf(tp).forEach(x => { all[x.id] = c; }));
  eq('storage', [readBackup(JSON.stringify({ items: all })).n, readBackup('{"items":{}}').n, one('t2f6', { ...c, x: 1 }).n], [280, 0, 2], 'restore: this page\'s texts are read');
  eq('storage', ['', 'x', 'null', '[]', '{"sound":true}', '{"items":[]}', '{"items":"x"}'].map(t => readBackup(t).bad), Array(7).fill('shape'), 'restore: not a backup');
  eq('storage', ['x', null, [1], { d: 1, r: 1, w: 0 }, { ...c, b: 9 }, { ...c, b: '1' }, { ...c, d: null }].map(r => one('t2k', r).bad), Array(7).fill('shape'), 'restore: one damaged card stops it');
  eq('storage', ['t29k', 't52q1', 't17f7', 'h01'].map(id => one(id, c).bad), Array(4).fill('other'), 'restore: ids of another page');
  n9 += 4;
}
section('storage (only omar_b2_grammar_v1; state accepted by the backup)', n9, mark);

// ---- 10. Arabic search ----------------------------------------------------------------------
mark = fails.length;
const hay = r => arNorm([r.ar, r.en, r.ex, r.key, r.f.join(' ')].join(' '));
const search = [['causative', 4], ['despite', 2], ['wish', 11], ['passive', 27], ['السببيه', 4], ['الشرطيات', 10], ['ضمائر الوصل', 6], ['أدوات التعريف', 20], ['inversion', 26], ['enough', 7]];
for (const [q, id] of search) {
  const hits = TOPICS.filter(r => hay(r).includes(arNorm(q))).map(r => r.id);
  if (!hits.includes(id)) fail('search', `"${q}" does not find rule ${id}`);
}
section('search finds rules in Arabic and English', search.length, mark);

// ---- result -------------------------------------------------------------------------------
console.log(`\n${TOPICS.length} rules, ${fxTotal} correction sentences (${fxTotal - TOPICS.length} new), ${qzTotal} quiz questions.`);
if (fails.length) {
  console.log(`\n${fails.length} failure(s):`);
  fails.forEach(f => console.log('  - ' + f));
  process.exit(1);
}
console.log('All B2 checks passed.');
