// Content checks for b1-training.html (the B1 practice page).
// Run: node tests/b1-check.mjs   (no dependencies; exits 1 on any failure)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../b1-training.html', import.meta.url)), 'utf8');
const fails = [];
const bad = (where, msg) => fails.push(`${where}: ${msg}`);
const m = html.match(/<script type="application\/json" id="b1-content">([\s\S]*?)<\/script>/);
if (!m) { console.error('content block not found'); process.exit(1); }
let C;
try { C = JSON.parse(m[1]); } catch (e) { console.error('content block is not valid JSON: ' + e.message); process.exit(1); }

const gaps = t => [...String(t).matchAll(/\{(\d+)\}/g)].map(x => +x[1]);
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const isScript = s => Array.isArray(s) && s.length > 0 && s.every(l => Array.isArray(l) && (l[0] === 'M' || l[0] === 'F') && typeof l[1] === 'string' && l[1].trim());
const ids = new Set();
let sets = 0, questions = 0;
const each = (key, fn) => (C[key] || []).forEach((set, i) => {
  const w = `${key}[${i}]${set && set.id ? ' ' + set.id : ''}`;
  if (!set || typeof set.id !== 'string') return bad(w, 'no id');
  if (ids.has(set.id)) bad(w, 'duplicate id');
  ids.add(set.id); sets++;
  fn(set, w);
});
const whyOk = (list, n, w) => { if (!Array.isArray(list) || list.length !== n || list.some(x => typeof x !== 'string' || !x.trim())) bad(w, `needs ${n} why_ar explanations`); };
const mcq = (q, n, w) => {
  if (typeof q.q !== 'string' || !q.q.trim()) bad(w, 'no question text');
  if (!Array.isArray(q.options) || q.options.length !== n) bad(w, `needs ${n} options`);
  else if (new Set(q.options).size !== n) bad(w, 'repeated option');
  if (!Number.isInteger(q.key) || q.key < 0 || q.key >= n) bad(w, 'key out of range');
  if (typeof q.why_ar !== 'string' || !q.why_ar.trim()) bad(w, 'no why_ar');
  questions++;
};

each('reading_part4', (s, w) => {
  if (!same(gaps(s.text), range(16, 5))) bad(w, 'text must hold gaps {16} to {20} once each, in order');
  const letters = Object.keys(s.options || {});
  if (letters.join('') !== 'ABCDEFGH') bad(w, 'needs options A to H');
  if (!Array.isArray(s.key) || s.key.length !== 5 || s.key.some(k => !letters.includes(k)) || new Set(s.key).size !== 5) bad(w, 'key must be five different letters');
  whyOk(s.why_ar, 5, w); questions += 5;
});
each('reading_part5', (s, w) => {
  if (!same(gaps(s.text), range(21, 6))) bad(w, 'text must hold gaps {21} to {26} once each, in order');
  if (!Array.isArray(s.options) || s.options.length !== 6 || s.options.some(o => !Array.isArray(o) || o.length !== 4 || new Set(o).size !== 4)) bad(w, 'needs six lists of four different options');
  if (!Array.isArray(s.key) || s.key.length !== 6 || s.key.some(k => !Number.isInteger(k) || k < 0 || k > 3)) bad(w, 'key must be six numbers 0 to 3');
  else if (new Set(s.key).size === 1) bad(w, 'every answer is the same option');
  whyOk(s.why_ar, 6, w); questions += 6;
});
each('reading_part6', (s, w) => {
  if (!same(gaps(s.text), range(27, 6))) bad(w, 'text must hold gaps {27} to {32} once each, in order');
  if (!Array.isArray(s.accept) || s.accept.length !== 6 || s.accept.some(a => !Array.isArray(a) || !a.length || a.some(x => typeof x !== 'string' || !/^\S+$/.test(x)))) bad(w, 'accept must be six lists of one-word answers');
  whyOk(s.why_ar, 6, w); questions += 6;
});
each('listening_part2', (s, w) => {
  if (!Array.isArray(s.items) || s.items.length !== 6) return bad(w, 'needs six dialogues');
  s.items.forEach((q, i) => { mcq(q, 3, `${w} item ${i + 8}`); if (!isScript(q.script)) bad(`${w} item ${i + 8}`, 'script must be [["M"|"F", line], ...]'); });
  if (new Set(s.items.map(q => q.key)).size < 3) bad(w, 'the key does not use all three positions');
});
each('listening_part3', (s, w) => {
  if (!Array.isArray(s.lines) || !same(gaps(s.lines.join(' ')), range(14, 6))) bad(w, 'lines must hold gaps {14} to {19} once each, in order');
  if (!Array.isArray(s.accept) || s.accept.length !== 6 || s.accept.some(a => !Array.isArray(a) || !a.length || a.some(x => typeof x !== 'string' || !x.trim() || x.trim().split(/\s+/).length > 3))) bad(w, 'accept must be six lists of short answers');
  if (!(typeof s.script === 'string' ? s.script.trim() : isScript(s.script))) bad(w, 'no script');
  if (typeof s.intro !== 'string' || !/^You will hear /.test(s.intro)) bad(w, 'intro must start "You will hear "');
  whyOk(s.why_ar, 6, w); questions += 6;
});
each('listening_part4', (s, w) => {
  if (!Array.isArray(s.questions) || s.questions.length !== 6) return bad(w, 'needs six questions');
  s.questions.forEach((q, i) => mcq(q, 3, `${w} question ${i + 20}`));
  if (!isScript(s.script)) bad(w, 'script must be [["M"|"F", line], ...]');
  if (typeof s.instruction !== 'string' || !/^You will hear /.test(s.instruction)) bad(w, 'instruction must start "You will hear "');
  if (new Set(s.questions.map(q => q.key)).size < 3) bad(w, 'the key does not use all three positions');
});
each('writing_part1', (s, w) => {
  if (!Array.isArray(s.email) || s.email.filter(l => l.note).length !== 4) bad(w, 'the email needs exactly four notes');
  if (!s.task) bad(w, 'no task line');
});
each('writing_part2', (s, w) => { if (!s.notice || !s.task) bad(w, 'needs a notice and a task line'); });
each('speaking_part2', (s, w) => {
  if (typeof s.svg !== 'string' || !/^<svg[\s>]/.test(s.svg) || /<script|\son\w+=/i.test(s.svg)) bad(w, 'picture must be a plain <svg>');
  const n = (String(s.model || '').match(/\S+/g) || []).length;
  if (n < 70 || n > 90) bad(w, `model answer is ${n} words (70 to 90 wanted)`);
});

// The page itself: storage keys, indexing, self-containment.
if (/grammar_map/.test(html)) bad('page', 'must not mention the Grammar Map storage key');
const keys = new Set([...html.matchAll(/['"](omar_b1_[a-z0-9_]*)['"]/g)].map(x => x[1]));
for (const k of ['omar_b1_trainer_v1', 'omar_b1_w1', 'omar_b1_w2']) if (!keys.has(k)) bad('page', 'storage key missing: ' + k);
if (/localStorage\.(clear|removeItem|key)\b/.test(html)) bad('page', 'must not clear or walk localStorage');
if (!/<meta name="robots" content="noindex">/.test(html)) bad('page', 'robots noindex missing');
if (/<(script|link|img)[^>]+(src|href)=["']https?:/i.test(html)) bad('page', 'external dependency found');

if (fails.length) { console.error(fails.map(f => 'FAIL  ' + f).join('\n')); console.error(`\n${fails.length} problem(s).`); process.exit(1); }
console.log(`${sets} sets, ${questions} scored questions.\nAll B1 content checks passed.`);
