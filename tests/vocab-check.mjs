// Data and logic checks for vocabulary.html (the Vocabulary page).
// Run: node tests/vocab-check.mjs   (no dependencies; exits 1 on any failure)
// Passing checks do not prove that a meaning, an example or a level is right: the teacher reviews the words.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const html = readFileSync(fileURLToPath(new URL('../vocabulary.html', import.meta.url)), 'utf8');
const CEFR = JSON.parse(readFileSync(fileURLToPath(new URL('./cefr-levels.json', import.meta.url)), 'utf8'));

const fails = [];
const fail = (group, msg) => fails.push(`[${group}] ${msg}`);
let mark = 0;
const section = (name, count) => {
  const n = fails.length - mark; mark = fails.length;
  console.log(`${n ? 'FAIL' : 'ok  '}  ${name}: ${count} checked${n ? `, ${n} failed` : ''}`);
};
const eq = (group, got, want, msg) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) fail(group, `${msg}: got ${g}, want ${w}`); };

// ---- load the page's own data and its pure logic ------------------------------------------
const dataText = (html.match(/<script type="application\/json" id="vocab-data">([\s\S]*?)<\/script>/) || [])[1];
if (!dataText) { console.error('No vocab-data block found in vocabulary.html'); process.exit(1); }
let DATA;
try { DATA = JSON.parse(dataText); } catch (e) { console.error('vocab-data is not valid JSON: ' + e.message); process.exit(1); }
const script = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1];
if (!script) { console.error('No inline <script> found in vocabulary.html'); process.exit(1); }
try { new vm.Script(script, { filename: 'vocabulary.html <script>' }); } catch (e) { console.error('vocabulary.html script does not parse: ' + e.message); process.exit(1); }
const blocks = script.split('/* check:start').slice(1).map(b => {
  const j = b.indexOf('/* check:end */');
  if (j < 0) { console.error('check:start without check:end'); process.exit(1); }
  return '/* check:start' + b.slice(0, j);
});
if (blocks.length !== 1) { console.error(`expected 1 check block, found ${blocks.length}`); process.exit(1); }
const NAMES = 'KEY,DAILY_NEW,CONFIRM_DAYS,IV,normAns,coreAns,osa,checkTyped,pattern,exParts,blankState,cleanState,wholeState,stateOf,newOrder,shownOn,pickNew,lessonIds,introduce,markKnown,gradeTyped,confirmFree,unconfirm,dueIds,counts,distractors,voiceOrder,voicePick,voiceRank,speakPlan,RATES,sentenceKeys,sentenceCheck,addSentence';
const app = new Function('DATA', `'use strict';${blocks[0]}\nreturn {${NAMES}};`)(DATA);
const { KEY, DAILY_NEW, CONFIRM_DAYS, checkTyped, pattern, exParts, blankState, cleanState, wholeState, stateOf, newOrder, shownOn, pickNew, lessonIds, introduce, markKnown, gradeTyped, confirmFree, unconfirm, dueIds, counts, distractors, voiceOrder, voicePick, speakPlan, sentenceKeys, sentenceCheck, addSentence } = app;

const TOPICS = DATA.topics, W = DATA.clusters;
const byId = Object.fromEntries(W.map(c => [c.id, c]));
const hasAr = s => /[؀-ۿ]/.test(s), hasLat = s => /[A-Za-z]/.test(s);
const str = x => typeof x === 'string' && x.trim() === x && x.length > 0;

// ---- 1. shape: 100 clusters, 25 a topic, every field of the cluster ------------------------
if (W.length !== 100) fail('shape', `expected 100 clusters, found ${W.length}`);
eq('shape', TOPICS.map(t => t.id), ['hospital', 'work', 'travel', 'daily'], 'topics');
for (const t of TOPICS) {
  const n = W.filter(c => c.t === t.id).length;
  if (n !== 25) fail('shape', `topic ${t.id}: ${n} clusters, need 25`);
  if (!str(t.ar) || !str(t.en) || !/^#[0-9a-f]{6}$/.test(t.color)) fail('shape', `topic ${t.id}: name or colour missing`);
}
if (new Set(W.map(c => c.id)).size !== W.length) fail('shape', 'duplicate cluster ids');
if (new Set(W.map(c => c.w.toLowerCase())).size !== W.length) fail('shape', 'duplicate headwords');
if (new Set(W.map(c => c.ar)).size !== W.length) fail('shape', 'two clusters have the same Arabic meaning');
const POS = ['noun', 'verb', 'adjective', 'adverb', 'phrase', 'phrasal verb', 'noun phrase'];
const AVOID = ['interpret', 'accurate', 'staff', 'security', 'appointment', 'certificate', 'deadline', 'privacy'];
for (const c of W) {
  const R = `${c.id} "${c.w}"`;
  if (!/^[hwtd]\d\d$/.test(c.id) || c.id[0] !== c.t[0]) fail('shape', `${R}: id does not match its topic`);
  if (!str(c.w) || !/^[a-z][a-z -]*[a-z]$/.test(c.w)) fail('shape', `${R}: headword must be plain lower-case English`);
  if (!POS.includes(c.pos)) fail('shape', `${R}: unknown part of speech "${c.pos}"`);
  if (c.lv !== 'B1' && c.lv !== 'B2') fail('shape', `${R}: level must be B1 or B2`);
  if (!Array.isArray(c.fam) || c.fam.some(f => !Array.isArray(f) || f.length !== 2 || !str(f[0]) || !str(f[1]) || !POS.includes(f[1]))) fail('shape', `${R}: word family is malformed`);
  if ((c.fam || []).some(f => f[0].toLowerCase() === c.w.toLowerCase())) fail('shape', `${R}: the headword is listed in its own family`);
  if (!Array.isArray(c.col) || c.col.length < 1 || c.col.length > 2 || c.col.some(k => !str(k) || hasAr(k))) fail('shape', `${R}: needs 1 or 2 collocations in English`);
  if (!str(c.ar) || !hasAr(c.ar)) fail('shape', `${R}: Arabic meaning missing`);
  if (hasLat(c.ar) || hasLat(c.ex_ar)) fail('shape', `${R}: the Arabic meaning and translation are shown as the question, so they must not hold English`);
  if (!str(c.ex) || hasAr(c.ex)) fail('shape', `${R}: example missing`);
  if (!str(c.ex_ar) || !hasAr(c.ex_ar)) fail('shape', `${R}: Arabic translation of the example missing`);
  if (!str(c.task) || !hasAr(c.task)) fail('shape', `${R}: task missing`);
  // the example holds the headword once, in braces, exactly as it is typed in practice
  const marks = c.ex.match(/\{[^}]*\}/g) || [];
  if (marks.length !== 1 || marks[0] !== `{${c.w}}`) fail('shape', `${R}: the example must hold {${c.w}} once`);
  const x = exParts(c);
  if (x.w !== c.w || x.full.includes('{') || x.full.includes('}') || !/[.?!]$/.test(x.full) || !/^[A-Z]/.test(x.full)) fail('shape', `${R}: example does not read as a sentence: "${x.full}"`);
  if (new RegExp(`\\b${c.w}\\b`, 'i').test(x.a + ' ' + x.b)) fail('shape', `${R}: the example shows the answer outside the gap`);
  // a collocation uses the headword or a family word
  const forms = [c.w, ...c.fam.map(f => f[0])].map(s => s.toLowerCase().replace(/-/g, ' '));
  const stem = c.w.split(' ')[0].slice(0, Math.max(3, c.w.split(' ')[0].length - 3)).toLowerCase();
  for (const k of c.col) if (!forms.some(f => k.toLowerCase().replace(/-/g, ' ').includes(f)) && !k.toLowerCase().includes(stem)) fail('shape', `${R}: collocation "${k}" does not use the word`);
  for (const k of ['not', 'near']) if (c[k] !== undefined && (!Array.isArray(c[k]) || c[k].some(v => !str(v)))) fail('shape', `${R}: "${k}" is malformed`);
  for (const n of c.near || []) if (!byId[n] || n === c.id) fail('shape', `${R}: near "${n}" is not another cluster`);
  if (AVOID.includes(c.w)) fail('shape', `${R}: a word the owner already uses`);
}
section('cluster shape (100 clusters, 25 a topic, all fields)', W.length);

// ---- 2. levels against the public list ----------------------------------------------------
let nl = 0;
for (const c of W) {
  nl++;
  if (c.est) {
    if (!c.w.includes(' ')) fail('level', `${c.id} "${c.w}": only a phrase may have an estimated level`);
    if (!CEFR.estimated.includes(c.w)) fail('level', `${c.id} "${c.w}": not in the list of estimated phrases`);
  } else {
    const lv = CEFR.levels[`${c.w}|${c.pos}`];
    if (!lv) fail('level', `${c.id} "${c.w}" (${c.pos}): no level in tests/cefr-levels.json`);
    else if (lv !== c.lv) fail('level', `${c.id} "${c.w}": page says ${c.lv}, the list says ${lv}`);
  }
}
if (Object.keys(CEFR.levels).length + CEFR.estimated.length !== W.length) fail('level', 'tests/cefr-levels.json holds words that are not in the page');
const b2 = W.filter(c => c.lv === 'B2').length;
if (b2 < 5 || b2 > 30) fail('level', `${b2} B2 words: the list is "B1, some B2"`);
section('levels match the CEFR-J snapshot (phrases marked as estimates)', nl);

// ---- 3. typed answers: one answer, small slips, never another word ---------------------------
const T = (id, typed) => checkTyped(typed, byId[id]);
const typedCases = [
  // [cluster, typed, ok, kind]
  ['h01', 'recover', true, 'exact'], ['h01', '  Recover. ', true, 'exact'], ['h01', 'to recover', true, 'exact'],
  ['h01', 'recovr', true, 'slip'], ['h01', 'recoevr', true, 'slip'], ['h01', 'recoverr', true, 'slip'], ['h01', 'recovers', true, 'slip'],
  ['h01', 'recovery', false, 'family'], ['h01', 'heal', false, 'other'], ['h01', 'get better', false, 'wrong'], ['h01', 'recvr', false, 'wrong'], ['h01', 'decover', false, 'wrong'],
  ['h01', '', false, 'empty'], ['h01', '   ', false, 'empty'],
  ['h02', 'a symptom', true, 'exact'], ['h02', 'symptoms', true, 'slip'], ['h02', 'simptom', true, 'slip'],
  ['h06', 'injection', false, 'other'], ['h06', 'infecton', true, 'slip'],
  ['h14', 'would', false, 'other'], ['h14', 'wuond', true, 'slip'],
  ['h16', 'heel', false, 'wrong'], ['h16', 'hael', false, 'wrong'],             // 4 letters: no slips
  ['h23', 'relive', false, 'other'], ['h23', 'relief', false, 'family'],
  ['h25', 'side effect', true, 'exact'], ['h25', 'side-effect', true, 'exact'], ['h25', 'side efect', true, 'slip'], ['h25', 'sideeffect', true, 'slip'], ['h25', 'side effort', false, 'wrong'], ['h25', 'effect', false, 'wrong'],
  ['w13', 'carer', false, 'other'], ['w13', 'carreer', true, 'slip'],
  ['w25', 'in charge of', true, 'exact'], ['w25', 'in charge', false, 'wrong'], ['w25', 'on charge of', false, 'wrong'], ['w25', 'in charg of', true, 'slip'],
  ['t06', 'custom', false, 'other'], ['t23', 'router', false, 'other'], ['t23', 'the route', true, 'exact'],
  ['t25', 'check in', true, 'exact'], ['t25', 'check-in', true, 'exact'], ['t25', 'checkin', true, 'slip'], ['t25', 'check out', false, 'wrong'], ['t25', 'chek in', true, 'slip'],
  ['d03', 'convince', false, 'other'], ['d04', 'persuade', false, 'other'],
  ['d14', 'patients', false, 'other'], ['d14', 'patient', false, 'family'], ['d14', 'patince', true, 'slip'],
  ['d22', 'sensitive', false, 'other'], ['d23', 'clarity', false, 'other'],
  ['d24', 'look forward to', true, 'exact'], ['d24', 'to look forward to', true, 'exact'], ['d24', 'look forward', false, 'wrong'], ['d24', 'look foward to', true, 'slip'],
  ['d25', 'run out of', true, 'exact'], ['d25', 'run out', false, 'wrong'], ['d25', 'ran out of', false, 'wrong'],
];
for (const [id, typed, ok, kind] of typedCases) {
  const r = T(id, typed);
  if (r.ok !== ok || r.kind !== kind) fail('typed', `${id} "${byId[id].w}" typed "${typed}": got ${r.ok}/${r.kind}, want ${ok}/${kind}`);
}
let nt = typedCases.length;
for (const c of W) {
  nt++;
  if (!T(c.id, c.w).ok || !T(c.id, c.w.toUpperCase()).ok) fail('typed', `${c.id} "${c.w}": its own answer is rejected`);
  // no other headword or family word, and none of its listed look-alikes, is ever accepted
  for (const o of W) for (const form of [o.w, ...o.fam.map(f => f[0])]) {
    if (o.id === c.id && form === c.w) continue;
    const same = form.toLowerCase().replace(/-/g, ' ') === c.w.toLowerCase();
    if (T(c.id, form).ok !== same) fail('typed', `${c.id} "${c.w}": "${form}" (${o.id}) is ${same ? 'rejected' : 'accepted'}`);
  }
  for (const n of c.not || []) if (T(c.id, n).ok) fail('typed', `${c.id} "${c.w}": the look-alike "${n}" is accepted`);
  for (const f of c.fam) { const r = T(c.id, f[0]); if (f[0].replace(/-/g, ' ') !== c.w && r.kind !== 'family') fail('typed', `${c.id} "${c.w}": family word "${f[0]}" is not recognised as family (${r.kind})`); }
  // the hint shows the first letter and one mark for every other letter
  const p = pattern(c.w);
  if (p[0] !== c.w[0] || p.replace(/ /g, '').length !== c.w.replace(/ /g, '').length || /[a-z]/.test(p.slice(1))) fail('typed', `${c.id} "${c.w}": letters hint is wrong: "${p}"`);
}
// first letter + number of letters gives one answer: no two clusters share a meaning question's whole hint
const hints = {};
for (const c of W) (hints[pattern(c.w)] = hints[pattern(c.w)] || []).push(c);
for (const k of Object.keys(hints)) for (const a of hints[k]) for (const b of hints[k])
  if (a.id < b.id && ((a.near || []).includes(b.id) || (b.near || []).includes(a.id))) fail('typed', `near-synonyms ${a.w} / ${b.w} have the same letters hint`);
section('typed answers (exact, small slips, never another word)', nt);

// ---- 4. five new a day, and the order they come in ------------------------------------------
const D0 = 20000;
let n4 = 0;
{
  const S = blankState();
  eq('daily', pickNew(S, D0, 'mix'), ['h01', 'w01', 't01', 'd01', 'h02'], 'first day, mixed'); n4++;
  eq('daily', pickNew(S, D0, 'travel'), ['t01', 't02', 't03', 't04', 't05'], 'first day, travel first'); n4++;
  eq('daily', newOrder('mix').length, 100, 'order holds every cluster once'); n4++;
  eq('daily', new Set(newOrder('work')).size, 100, 'topic-first order holds every cluster once'); n4++;
  eq('daily', newOrder('work').slice(0, 25).every(id => id[0] === 'w'), true, 'topic-first order starts with the topic'); n4++;
  const day1 = lessonIds(S, D0, 'mix');
  introduce(S, day1, D0);
  eq('daily', [DAILY_NEW, day1.length, shownOn(S, D0).length], [5, 5, 5], 'five shown on day 1'); n4++;
  eq('daily', pickNew(S, D0, 'mix'), [], 'no sixth new word on the same day'); n4++;
  eq('daily', lessonIds(S, D0, 'mix'), day1, 'the unfinished lesson stays the lesson'); n4++;
  day1.slice(0, 3).forEach(id => markKnown(S, id, D0));
  eq('daily', lessonIds(S, D0, 'mix'), day1.slice(3), 'only the unfinished words are left today'); n4++;
  const day2 = lessonIds(S, D0 + 1, 'mix');
  eq('daily', day2, [...day1.slice(3), 'w02', 't02', 'd02', 'h03', 'w03'], 'day 2: the open words first, then five new'); n4++;
  introduce(S, day2, D0 + 1);
  eq('daily', shownOn(S, D0 + 1).length, 5, 'five new on day 2'); n4++;
  // 20 days give all 100
  const S2 = blankState();
  for (let d = 0; d < 20; d++) { const ids = pickNew(S2, D0 + d, 'mix'); if (ids.length !== 5) fail('daily', `day ${d + 1}: ${ids.length} new words`); introduce(S2, ids, D0 + d); }
  eq('daily', [Object.keys(S2.items).length, pickNew(S2, D0 + 20, 'mix').length], [100, 0], 'all 100 after 20 days, then none'); n4++;
}
section('five new clusters a day', n4);

// ---- 5. states: New -> Learning -> Using -> Acquired ------------------------------------------
let n5 = 0;
{
  const S = blankState(), id = 'h01';
  eq('state', stateOf(S, id), 0, 'unseen is New'); n5++;
  eq('state', gradeTyped(S, id, true, D0), null, 'a word that was never shown cannot be graded'); n5++;
  eq('state', confirmFree(S, id, D0), false, 'a new word cannot be confirmed'); n5++;
  introduce(S, [id], D0);
  eq('state', [stateOf(S, id), gradeTyped(S, id, true, D0)], [0, null], 'shown, meaning not known: still New, no typed grade'); n5++;
  markKnown(S, id, D0);
  eq('state', [stateOf(S, id), dueIds(S, D0)], [1, [id]], 'meaning known: Learning, typed review due'); n5++;
  eq('state', confirmFree(S, id, D0), false, 'Learning cannot be confirmed by the teacher'); n5++;
  gradeTyped(S, id, true, D0);
  eq('state', S.items[id], { s: 2, n: D0, b: 1, d: D0 + 1, r: 1, w: 0, c: [] }, 'typed right: Using, back tomorrow'); n5++;
  // the teacher: three different days
  eq('state', [confirmFree(S, id, D0), confirmFree(S, id, D0), stateOf(S, id), S.items[id].c], [true, false, 2, [D0]], 'one confirmation a day'); n5++;
  eq('state', [confirmFree(S, id, D0 + 2), stateOf(S, id)], [true, 2], 'two days: still Using'); n5++;
  eq('state', [unconfirm(S, id, D0 + 2), S.items[id].c, unconfirm(S, id, D0 + 2)], [true, [D0], false], 'a confirmation can be taken back on its day'); n5++;
  confirmFree(S, id, D0 + 2);
  eq('state', [confirmFree(S, id, D0 + 5), stateOf(S, id), CONFIRM_DAYS], [true, 3, 3], 'three different days: Acquired'); n5++;
  eq('state', [unconfirm(S, id, D0 + 5), stateOf(S, id)], [true, 2], 'taking the third back makes it Using again'); n5++;
  confirmFree(S, id, D0 + 5);
  eq('state', [confirmFree(S, id, D0 + 6), counts(S)], [false, [99, 0, 0, 1]], 'an acquired word takes no more confirmations'); n5++;

  // typed review steps
  const card = (r, steps) => { const S3 = blankState(); S3.items.x01 = { s: 1, n: D0, b: 0, d: D0, r: 0, w: 0, c: [], ...r }; steps.forEach(([ok, day]) => gradeTyped(S3, 'x01', ok, day)); n5++; return S3.items.x01; };
  eq('state', card({}, [[false, D0]]), { s: 1, n: D0, b: 0, d: D0, r: 0, w: 1, c: [], x: 1 }, 'typed wrong: stays Learning, due today');
  eq('state', card({}, [[false, D0], [true, D0]]), { s: 1, n: D0, b: 0, d: D0 + 1, r: 1, w: 1, c: [], x: 2 }, 'right only after seeing the answer: not Using yet, back tomorrow');
  eq('state', card({}, [[false, D0], [true, D0], [true, D0 + 1]]), { s: 2, n: D0, b: 1, d: D0 + 2, r: 2, w: 1, c: [] }, 'right the next day: Using');
  eq('state', card({ s: 2, b: 3, d: D0 }, [[false, D0]]).b, 2, 'wrong: one step down');
  eq('state', card({ s: 2, b: 3, d: D0 }, [[false, D0], [false, D0]]).b, 2, 'two slips on one day cost one step');
  eq('state', card({ s: 2, b: 3, d: D0 }, [[false, D0]]).s, 2, 'a wrong answer does not take Using away');
  eq('state', card({ s: 2, b: 1, d: D0 + 1 }, [[true, D0]]).b, 1, 'right before the due day does not move the step');
  eq('state', card({ s: 2, b: 4, d: D0 }, [[true, D0]]), { s: 2, n: D0, b: 4, d: D0 + 21, r: 1, w: 0, c: [] }, 'top step: back in 21 days');
}
section('states (Learning, Using, teacher confirms three days)', n5);

// ---- 6. stored state: own key, nothing invented, a damaged value is left out -----------------
let n6 = 0;
{
  eq('storage', KEY, 'omar_vocab_v1', 'storage key'); n6++;
  const keys = [...script.matchAll(/(?:localStorage|sessionStorage)\.(?:getItem|setItem|removeItem)\(([^,)]+)/g)].map(m => m[1].trim());
  if (!keys.length || keys.some(k => k !== 'KEY')) fail('storage', `the page uses storage with something other than KEY: ${keys.join(', ')}`); n6++;
  for (const other of ['grammar_map_v2', 'omar_b1_', 'omar_b2_grammar_v1']) if (html.includes(other)) fail('storage', `the page mentions another app's key: ${other}`); n6++;
  if (/localStorage\.(clear|key)\b|sessionStorage|indexedDB|document\.cookie/.test(script)) fail('storage', 'the page touches storage beyond its own key'); n6++;
  if (/<script[^>]+src=|\bfetch\(|XMLHttpRequest|import\(/.test(html)) fail('storage', 'the page loads code or data from outside'); n6++;
  const good = { v: 1, items: { h01: { s: 2, n: D0, b: 2, d: D0 + 3, r: 2, w: 1, c: [D0, D0 + 1] }, w05: { s: 1, n: D0, b: 0, d: D0, r: 0, w: 2, c: [], x: 1 } }, voice: { name: 'Samantha', rate: 0.85 }, topic: 'work', log: { [D0]: [3, 2] }, updatedAt: 5 };
  eq('storage', cleanState(JSON.parse(JSON.stringify(good))), good, 'a whole state is kept as it is'); n6++;
  eq('storage', wholeState(good), true, 'whole state'); n6++;
  eq('storage', cleanState(null), blankState(), 'nothing stored'); n6++;
  eq('storage', cleanState({ v: 2, items: good.items }), blankState(), 'another version is not read'); n6++;
  const messy = { v: 1, items: { h01: good.items.h01, h02: { s: 9, n: D0, b: 0, d: D0, r: 0, w: 0, c: [] }, '__proto__x': good.items.h01, h03: 'x', h04: { s: 3, n: D0, b: 1, d: D0, r: 1, w: 0, c: [D0] }, h05: { s: 2, n: D0, b: 1, d: D0, r: 1, w: 0, c: [D0, D0, 'a', D0 + 1] } }, voice: { name: 5, rate: 7 }, topic: 'x', log: { a: [1, 1], 20001: [1] } };
  const c = cleanState(messy);
  eq('storage', Object.keys(c.items), ['h01', 'h04', 'h05'], 'damaged entries are left out'); n6++;
  eq('storage', [c.items.h04.s, c.items.h05.c, c.voice, c.topic, c.log], [2, [D0, D0 + 1], { name: '', rate: 1 }, 'mix', {}], 'Acquired needs three days; settings fall back'); n6++;
  eq('storage', [wholeState(messy), wholeState({ v: 1 }), wholeState('x'), wholeState({ v: 1, items: {} })], [false, false, false, true], 'wholeState'); n6++;
}
section('stored state and key isolation', n6);

// ---- 6b. my own sentence: five words and the word, a family word of the card or a form of one ----
let n6b = 0;
{
  const D0 = 20000, by = Object.fromEntries(W.map(c => [c.id, c]));
  const no = (t, id, why) => { if (sentenceCheck(t, by[id]) === null) fail('sentence', `${id}: "${t}" must be refused (${why})`); n6b++; };
  const yes = (t, id) => { const m = sentenceCheck(t, by[id]); if (m !== null) fail('sentence', `${id}: "${t}" must be accepted, got: ${m}`); n6b++; };
  no('I recovered fast.', 'h01', 'fewer than 5 words'); no('I like to eat rice every day.', 'h01', 'the word is not in it');
  no('', 'h01', 'empty'); no('recover', 'h01', 'one word'); no('The doctor gave me some good advice.', 'h03', 'no word of the cluster');
  yes('He recovered quickly after the operation.', 'h01'); yes('She made a full recovery last month.', 'h01'); yes('I am RECOVERING from a bad cold.', 'h01');
  // a family word of the card counts
  yes('Only a doctor can prescribe this medicine.', 'h03'); yes('He was unconscious for two minutes yesterday.', 'h07'); yes('You can always rely on my brother.', 'w09');
  yes('Does this job require a university degree?', 'w15'); yes('The train will depart from platform three.', 't02'); yes('Does this black bag belong to you?', 't24');
  // words in -y and -e change their spelling before an ending
  yes('He denied everything in front of us.', 'd09'); yes('She relied on her brother for help.', 'w09'); yes('He has many duties at the hospital.', 'w14');
  yes('They are hiring ten new nurses now.', 'w02'); yes('Doctors are curing more patients every year.', 'h04');
  // irregular forms of the verbs in the list
  yes('His nose bled for ten long minutes.', 'h17'); yes('She forgave him after a long time.', 'd10'); yes('We ran out of milk this morning.', 'd25');
  yes('I think you misunderstood my last message.', 'd13'); yes('I am looking forward to the weekend.', 'd24'); yes('Who is in charge of this department?', 'w25');
  // the example of every cluster is accepted, and so is every regular form of every verb on a card
  for (const c of W) {
    const t = c.ex.replace(/[{}]/g, ''); if (t.split(/\s+/).length >= 5) yes(t, c.id);
    for (const [w, pos] of [[c.w, c.pos], ...c.fam]) {
      if (pos !== 'verb' || /\s/.test(w)) continue;
      const e = /e$/.test(w), y = /[^aeiou]y$/.test(w), b = w.slice(0, -1);
      for (const f of [y ? b + 'ies' : w + 's', y ? b + 'ied' : e ? w + 'd' : w + 'ed', e ? b + 'ing' : w + 'ing']) yes(`one two three four ${f}`, c.id);
    }
    if (!sentenceKeys(c).length) fail('sentence', `${c.id}: no word to look for`); n6b++;
  }
  // saving: Learning becomes Using; never Acquired
  const S = blankState(); introduce(S, ['h03'], D0);
  markKnown(S, 'h03', D0);
  if (addSentence(S, 'h03', 'The doctor gave me some good advice.', D0) === null || S.sentences) fail('sentence', 'a refused sentence is not saved'); n6b++;
  eq('sentence', [addSentence(S, 'h03', ' Only a doctor can prescribe this medicine. ', D0), S.items.h03.s, S.items.h03.c, S.sentences], [null, 2, [], { h03: [{ t: D0, s: 'Only a doctor can prescribe this medicine.' }] }], 'a sentence with a family word is saved with its day; Learning becomes Using'); n6b++;
  eq('sentence', [cleanState(JSON.parse(JSON.stringify(S))), wholeState(S)], [S, true], 'a state with sentences is read back whole'); n6b++;
  // the box is drawn only where the card asks for it: the word card, not the study step of a lesson
  if (!/clusterHtml\(c,true\)\+stateBox\(c\)/.test(html) || !/اسمعها واقرأ مثالها<\/p>'\+clusterHtml\(c\)\+/.test(html)) fail('sentence', 'the writing box must be on the word card only'); n6b++;
}
section('my own sentence (the word, a family word or a form of one)', n6b);

// ---- 6c. a sentence for any word: New and Learning become Using; the day still has its five new words ----
let n6c = 0;
{
  const D0 = 20000, order = newOrder('mix'), SENT = { h01: 'He recovered quickly after the operation.', w01: 'She was promoted to manager last year.', h02: 'A fever is a common symptom of flu.', t01: 'We left our luggage at the hotel.', d01: 'He apologized to me for being late.' };
  const E = (cond, msg) => { if (!cond) fail('any word', msg); n6c++; };
  for (const id of Object.keys(SENT)) E(sentenceCheck(SENT[id], W.find(c => c.id === id)) === null, `${id}: the test sentence itself must be valid`);
  // a New word that no lesson has shown
  let S = blankState();
  E(addSentence(S, 'h01', 'Too short recover.', D0) !== null && !S.items.h01 && !S.sentences, 'a refused sentence on a New word saves nothing and leaves it New');
  E(addSentence(S, 'h01', 'I like to eat rice every day.', D0) !== null && !S.items.h01, 'a sentence without the word leaves a New word New');
  E(addSentence(S, 'zz99', SENT.h01, D0) !== null && !Object.keys(S.items).length, 'an unknown id saves nothing');
  eq('any word', [addSentence(S, 'h01', SENT.h01, D0), S.items.h01, S.sentences], [null, { s: 2, n: D0, b: 0, d: D0, r: 0, w: 0, c: [], e: 1 }, { h01: [{ t: D0, s: SENT.h01 }] }], 'a valid sentence on a New word: Using, saved with its day'); n6c++;
  eq('any word', [stateOf(S, 'h01'), counts(S)], [2, [99, 0, 1, 0]], 'the word counts as Using'); n6c++;
  // five new words a day all the same, and the word does not come back as new
  eq('any word', [shownOn(S, D0), pickNew(S, D0, 'mix'), lessonIds(S, D0, 'mix')], [[], order.filter(id => id !== 'h01').slice(0, 5), order.filter(id => id !== 'h01').slice(0, 5)], 'the same day: still five new words, without the one that has a sentence'); n6c++;
  addSentence(S, 'w01', SENT.w01, D0); addSentence(S, 'h02', SENT.h02, D0);
  const rest = order.filter(id => ['h01', 'w01', 'h02'].indexOf(id) < 0);
  eq('any word', [pickNew(S, D0, 'mix'), pickNew(S, D0, 'travel').length, pickNew(S, D0, 'hospital').some(id => S.items[id])], [rest.slice(0, 5), 5, false], 'three sentences on New words: still five new words today, none of the three'); n6c++;
  introduce(S, pickNew(S, D0, 'mix'), D0);
  eq('any word', [shownOn(S, D0).sort(), pickNew(S, D0, 'mix')], [rest.slice(0, 5).sort(), []], 'after today\'s five, no sixth: the words with a sentence are not counted and not added'); n6c++;
  addSentence(S, rest[7], 'one two three four ' + W.find(c => c.id === rest[7]).w, D0);
  eq('any word', [shownOn(S, D0).length, pickNew(S, D0, 'mix'), S.items[rest[7]].e], [5, [], 1], 'a sentence after the lesson does not open a sixth new word'); n6c++;
  rest.slice(0, 5).forEach(id => markKnown(S, id, D0));
  eq('any word', [pickNew(S, D0 + 1, 'mix'), lessonIds(S, D0 + 1, 'mix')], [rest.slice(5, 7).concat(rest.slice(8, 11)), rest.slice(5, 7).concat(rest.slice(8, 11))], 'the next day: the next five, and no word with a sentence among them'); n6c++;
  for (let d = 0; d < 30; d++) { const ids = lessonIds(S, D0 + 2 + d, 'mix'); E(ids.length <= 5 && !ids.some(id => S.items[id] && S.items[id].e), `day ${d + 2}: at most five, none with a sentence`); introduce(S, ids, D0 + 2 + d); ids.forEach(id => markKnown(S, id, D0 + 2 + d)); }
  E(Object.keys(S.items).length === 100 && pickNew(S, D0 + 40, 'mix').length === 0, 'every word is given once: 96 by lessons, 4 by a sentence');
  // a word a lesson has shown, meaning not known yet (state 0)
  S = blankState(); introduce(S, ['t01', 'd01'], D0);
  eq('any word', [addSentence(S, 't01', SENT.t01, D0 + 1), S.items.t01, lessonIds(S, D0 + 1, 'mix').indexOf('t01'), lessonIds(S, D0 + 1, 'mix')[0]], [null, { s: 2, n: D0, b: 0, d: D0, r: 0, w: 0, c: [] }, -1, 'd01'], 'a shown word whose meaning question is still open: Using, and it leaves the lesson; the other open word stays'); n6c++;
  eq('any word', shownOn(S, D0).sort(), ['d01', 't01'], 'it was one of its day\'s new words and still counts as one'); n6c++;
  // Learning, Using, Acquired
  markKnown(S, 'd01', D0 + 1);
  eq('any word', [addSentence(S, 'd01', SENT.d01, D0 + 1), S.items.d01.s, 'e' in S.items.d01], [null, 2, false], 'Learning becomes Using, as before'); n6c++;
  for (let i = 0; i < 6; i++) addSentence(S, 'd01', SENT.d01, D0 + 2 + i);
  eq('any word', [S.items.d01.s, S.items.d01.c, S.sentences.d01.length], [2, [], 7], 'sentences on many days never make a word Acquired'); n6c++;
  [0, 1, 2].forEach(d => confirmFree(S, 'd01', D0 + 10 + d)); addSentence(S, 'd01', SENT.d01, D0 + 20);
  eq('any word', S.items.d01.s, 3, 'an Acquired word stays Acquired'); n6c++;
  // the word made Using by a sentence is in the typed review at once, and is graded like any other
  S = blankState(); addSentence(S, 'h01', SENT.h01, D0);
  eq('any word', [dueIds(S, D0), gradeTyped(S, 'h01', true, D0)], [['h01'], { s: 2, n: D0, b: 1, d: D0 + 1, r: 1, w: 0, c: [], e: 1 }], 'its typed review is due the same day; a right answer moves it one step'); n6c++;
  E(confirmFree(S, 'h01', D0) && S.items.h01.c.length === 1, 'the teacher can confirm it like any Using word');
  // storage: the mark is kept, anything else in its place is dropped, and the backup accepts it
  eq('any word', [cleanState(JSON.parse(JSON.stringify(S))), wholeState(S)], [S, true], 'the state is read back whole'); n6c++;
  for (const e of [0, 2, true, '1', null]) E(!('e' in cleanState({ v: 1, items: { h01: { s: 2, n: D0, b: 0, d: D0, r: 0, w: 0, c: [], e } } }).items.h01), `e:${JSON.stringify(e)} is not kept`);
  const b1 = readFileSync(fileURLToPath(new URL('../b1-training.html', import.meta.url)), 'utf8'), mk = b1.match(/\/\*B1-MARK-START[\s\S]*?\*\/([\s\S]*?)\/\*B1-MARK-END\*\//);
  E(mk && new Function(mk[1] + '\nreturn {bkAppOk:bkAppOk};')().bkAppOk('omar_vocab_v1', JSON.stringify(S)), 'the site\'s backup accepts a state with a word that came in by a sentence');
  E(!/تعلّم معناها أولاً/.test(html), 'the refusal "learn its meaning first" is gone from the page');
}
section('a sentence for any word (New and Learning become Using; five new words a day)', n6c);

// ---- 7. meaning questions: three wrong meanings, never a near-synonym ------------------------
let n7 = 0;
{
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const c of W) for (let k = 0; k < 5; k++) {
    n7++;
    const d = distractors(c, rnd);
    if (d.length !== 3 || new Set(d).size !== 3 || d.includes(c.id)) fail('meaning', `${c.id}: needs three different wrong meanings`);
    for (const id of d) {
      if ((c.near || []).includes(id) || (byId[id].near || []).includes(c.id)) fail('meaning', `${c.id}: near-synonym ${id} offered as a wrong meaning`);
      if (byId[id].t !== c.t) fail('meaning', `${c.id}: a wrong meaning from another topic (${id})`);
    }
  }
  // pairs that mean almost the same must be marked, both ways
  for (const [a, b] of [['d03', 'd04'], ['h01', 'h16'], ['h05', 'h14'], ['h14', 'h24'], ['h12', 'h19'], ['d12', 'd18'], ['t01', 't24'], ['w03', 'w25'], ['w04', 'w16'], ['w03', 'w09']])
    if (!(byId[a].near || []).includes(b) || !(byId[b].near || []).includes(a)) fail('meaning', `${a} and ${b} must list each other as near`);
}
section('meaning questions (wrong meanings from the same topic, no near-synonym)', n7);

// ---- 8. upgrade my sentence -------------------------------------------------------------------
let n8 = 0;
{
  if (!Array.isArray(DATA.upgrades)) fail('upgrade', 'upgrades must be a list (empty until the teacher adds sentences)');
  if (!Array.isArray(DATA.upgrade_examples) || DATA.upgrade_examples.length !== 5) fail('upgrade', 'need 5 layout examples');
  for (const u of [...DATA.upgrades, ...DATA.upgrade_examples]) {
    n8++;
    if (!str(u.simple) || !str(u.better) || hasAr(u.simple) || hasAr(u.better)) fail('upgrade', `malformed: ${JSON.stringify(u)}`);
    const m = (u.better || '').match(/\{([^}]*)\}/g) || [];
    if (m.length !== 1) fail('upgrade', `"${u.better}": mark the stronger word once with {braces}`);
    const c = byId[u.word];
    if (!c) fail('upgrade', `"${u.better}": word "${u.word}" is not a cluster id`);
    else if (m[0] && !m[0].slice(1, -1).toLowerCase().startsWith(c.w.slice(0, Math.max(3, c.w.length - 2)))) fail('upgrade', `"${u.better}": the marked word is not "${c.w}"`);
    if (c && new RegExp(`\\b${c.w}`, 'i').test(u.simple)) fail('upgrade', `"${u.simple}": the simple sentence already has the word`);
  }
}
section('upgrade my sentence (empty list + 5 layout examples)', n8);

// ---- 9. voices: American first ---------------------------------------------------------------
let n9 = 0;
{
  const list = [{ name: 'Daniel', lang: 'en-GB' }, { name: 'Majed', lang: 'ar-SA' }, { name: 'Samantha', lang: 'en-US' }, { name: 'Google US English', lang: 'en_US' }, { name: 'Zarvox', lang: 'en-US' }, { name: 'Karen', lang: 'en-AU' }];
  eq('voice', voiceOrder(list).map(v => v.name), ['Google US English', 'Samantha', 'Daniel', 'Karen'], 'American first, Google first, no novelty voices'); n9++;
  eq('voice', voicePick(list, ''), { i: 3, us: true, found: false }, 'automatic'); n9++;
  eq('voice', voicePick(list, 'Samantha'), { i: 2, us: true, found: true }, 'chosen voice'); n9++;
  eq('voice', voicePick(list, 'Gone'), { i: 3, us: true, found: false }, 'a stored voice the device does not have: automatic'); n9++;
  eq('voice', voicePick([{ name: 'Daniel', lang: 'en-GB' }], ''), { i: 0, us: false, found: false }, 'no American voice: nearest English'); n9++;
  eq('voice', voicePick([{ name: 'Majed', lang: 'ar-SA' }], ''), { i: -1, us: false, found: false }, 'no English voice'); n9++;
  // the owner's order: en-US, then en-GB, then other English; en-NG is never ahead of another English voice
  const phone = [{ name: 'English Australia', lang: 'en_AU' }, { name: 'English Nigeria', lang: 'en_NG' }, { name: 'English United Kingdom', lang: 'en_GB' }, { name: 'English India', lang: 'en_IN' }, { name: 'English United States', lang: 'en_US' }, { name: 'Arabic', lang: 'ar_SA' }];
  eq('voice', voiceOrder(phone).map(v => v.lang), ['en_US', 'en_GB', 'en_AU', 'en_IN', 'en_NG'], 'en-US, en-GB, other English, en-NG last'); n9++;
  eq('voice', voiceOrder([{ name: 'A', lang: 'en-NG' }, { name: 'Google B', lang: 'en-NG' }, { name: 'C', lang: 'en-ZA' }, { name: 'D', lang: 'en-CA' }, { name: 'E', lang: 'en-IE' }]).map(v => v.name), ['C', 'D', 'E', 'Google B', 'A'], 'en-NG after every other English voice, also a Google one'); n9++;
  eq('voice', voicePick(phone.filter(v => !/US|GB/.test(v.lang)), '').i, 0, 'no en-US and no en-GB: another English voice, not en-NG'); n9++;
  eq('voice', voicePick([{ name: 'English Nigeria', lang: 'en_NG' }], '').i, 0, 'en-NG only when it is the only English voice'); n9++;
  // what is tried when a voice stays silent
  const plan = (l, name, bad) => speakPlan(l, name, bad).map(a => (a.i < 0 ? '(engine)' : l[a.i].name) + ' ' + a.lang).join(' | ');
  eq('voice', plan(phone, ''), 'English United States en_US | (engine) en-US | English United Kingdom en_GB | English Australia en_AU | English Nigeria en_NG', 'plan: en-US voice, the engine\'s en-US, en-GB, other English, en-NG'); n9++;
  eq('voice', plan(phone, 'English India'), 'English India en_IN | English United States en_US | (engine) en-US | English United Kingdom en_GB | English Australia en_AU | English Nigeria en_NG', 'plan: the chosen voice first'); n9++;
  eq('voice', plan(list, ''), 'Google US English en_US | (engine) en-US | Daniel en-GB | Karen en-AU', 'plan: one voice of each kind, no novelty voices'); n9++;
  eq('voice', plan(phone, '', { 'v:English United States': 1, 'lang:en-US': 1 }), 'English United Kingdom en_GB | English Australia en_AU | English Nigeria en_NG', 'plan: voices that stayed silent are left out'); n9++;
  eq('voice', plan([{ name: 'Daniel', lang: 'en-GB' }], '', { 'v:Daniel': 1, 'lang:en-US': 1 }), 'Daniel en-GB | (engine) en-US', 'plan: everything was silent: try all again'); n9++;
  eq('voice', speakPlan([], '', {}), [{ i: -1, lang: 'en-US', key: 'lang:en-US' }], 'no voice list: the engine is asked for en-US'); n9++;
  eq('voice', speakPlan([{ name: 'Majed', lang: 'ar-SA' }], 'Majed', {}), [{ i: -1, lang: 'en-US', key: 'lang:en-US' }], 'never a voice that is not English'); n9++;
  // the speech code keeps what b1-training.html does: start check, a wait after a stop, the sentence kept alive
  for (const [re, what] of [[/u\.onstart=begin/, 'checks that the voice started'], [/if\(wait>0\)TTS\.t=setTimeout\(attempt,wait\)/, 'waits after a stop before the next sentence'], [/TTS\.keep=u/, 'keeps the sentence alive while it is spoken'], [/u\.onerror=next/, 'goes to the next voice on an error']]) {
    if (!re.test(script)) fail('voice', 'speech code no longer ' + what); n9++;
  }
}
section('voice order (en-US, en-GB, other English, en-NG last) and fallback plan', n9);

// ---- result -----------------------------------------------------------------------------------
console.log(`\n${W.length} clusters: ${TOPICS.map(t => `${W.filter(c => c.t === t.id).length} ${t.id}`).join(', ')}. ${W.filter(c => c.lv === 'B1').length} B1, ${b2} B2 (${W.filter(c => c.est).length} estimated).`);
if (fails.length) {
  console.log(`\n${fails.length} failure(s):`);
  fails.forEach(f => console.log('  - ' + f));
  process.exit(1);
}
console.log('All checks passed.');
