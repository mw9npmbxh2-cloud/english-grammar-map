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
const each2 = (key, fn) => (C[key] || []).forEach((set, i) => { if (set && Array.isArray(set.accept) && Array.isArray(set.why_ar)) fn(set, `${key}[${i}] ${set.id}`); });
const checked = { marking: 0, utterances: 0, explanations: 0 };
// Sets written before 6 Dec 2026 (the teacher's first 18) carry only key and why_ar.
// Every later set must also carry, for each question, the exact evidence phrase and why each other option is wrong.
const LEGACY = new Set(['r4-a', 'r4-b', 'r4-c', 'r5-a', 'r6-a', 'r6-b', 'r6-c', 'l2-a', 'l2-b', 'l2-c', 'l3-a', 'l4-a', 'l4-b', 'l4-c', 'w1-a', 'w2-a', 's2-a', 's2-b']);
const flatText = t => String(t).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ');
const scriptText = s => typeof s === 'string' ? s : (s || []).map(l => l[1]).join('\n');
// evidence: one phrase or a list of phrases, each found word for word in the source
const evidenceOk = (ev, source, w) => {
  const list = [].concat(ev || []);
  if (!list.length || list.some(x => typeof x !== 'string' || x.trim().length < 3)) return bad(w, 'no evidence phrase');
  list.forEach(x => { if (!flatText(source).includes(flatText(x))) bad(w, `evidence is not in the text or script: "${x}"`); });
};
// wrong_ar for options: one entry per option, null for the key, a reason for every other option
const wrongOk = (wr, n, key, w) => {
  if (!Array.isArray(wr) || wr.length !== n) return bad(w, `wrong_ar needs ${n} entries (null for the correct option)`);
  wr.forEach((x, j) => { if (j === key ? x !== null : (typeof x !== 'string' || !x.trim())) bad(w, j === key ? 'wrong_ar must be null for the correct option' : `no reason why option ${j + 1} is wrong`); });
};
const audited = { questions: 0 };
const splitQ1 = t => /^.*?[.!?]\s+\S/.test(String(t || ''));
const whyOk = (list, n, w) => { if (!Array.isArray(list) || list.length !== n || list.some(x => typeof x !== 'string' || !x.trim())) bad(w, `needs ${n} why_ar explanations`); };
const mcq = (q, n, w, stemOptional) => {
  if (!(stemOptional && q.q === undefined) && (typeof q.q !== 'string' || !q.q.trim())) bad(w, 'no question text');
  if (!Array.isArray(q.options) || q.options.length !== n) bad(w, `needs ${n} options`);
  else if (new Set(q.options).size !== n) bad(w, 'repeated option');
  if (!Number.isInteger(q.key) || q.key < 0 || q.key >= n) bad(w, 'key out of range');
  if (typeof q.why_ar !== 'string' || !q.why_ar.trim()) bad(w, 'no why_ar');
  questions++;
};

// the correct option must move around: every position used, none more than `most` times
const spread = (keys, n, most, w) => {
  const c = Array.from({ length: n }, (_, j) => keys.filter(k => k === j).length);
  if (c.some(x => x > most) || c.filter(Boolean).length < Math.min(n, 3)) bad(w, `the key does not move around enough: ${keys.map(k => 'ABCD'[k]).join('')}`);
};
// audited multiple choice: evidence found in the source, a reason for every wrong option
const audit = (q, source, w) => { evidenceOk(q.evidence, source, w); wrongOk(q.wrong_ar, (q.options || []).length, q.key, w); audited.questions++; };
each('reading_part1', (s, w) => {
  if (!Array.isArray(s.items) || s.items.length !== 5) return bad(w, 'needs five short texts');
  s.items.forEach((q, i) => {
    const wi = `${w} question ${1 + i}`;
    mcq(q, 3, wi, true);
    if (!/^(notice|sign|label|message|note|email)$/.test(q.kind)) bad(wi, 'kind must be notice, sign, label, message, note or email');
    if (typeof q.text !== 'string' || q.text.trim().length < 40) bad(wi, 'no text');
    else if (q.text.split(/\s+/).length > 60) bad(wi, 'text is too long for Part 1');
    audit(q, q.text, wi);
  });
  if (new Set(s.items.map(q => q.kind)).size < 3) bad(w, 'use at least three kinds of text');
  spread(s.items.map(q => q.key), 3, 2, w);
});
each('reading_part2', (s, w) => {
  const letters = Object.keys(s.options || {});
  if (letters.join('') !== 'ABCDEFGH') return bad(w, 'needs texts A to H');
  if (!Array.isArray(s.people) || s.people.length !== 5 || s.people.some(x => !x || !x.name || !x.text)) return bad(w, 'needs five people with a name and a text');
  if (typeof s.intro !== 'string' || !/^The people below all want to /.test(s.intro)) bad(w, 'intro must start "The people below all want to "');
  if (letters.some(l => !s.options[l] || !s.options[l].title || !s.options[l].text) || new Set(letters.map(l => s.options[l].title)).size !== 8) bad(w, 'every text needs its own title and a text');
  if (!Array.isArray(s.key) || s.key.length !== 5 || s.key.some(k => !letters.includes(k)) || new Set(s.key).size !== 5) return bad(w, 'key must be five different letters');
  if (s.key.join('') === 'ABCDE' || s.key.every((k, i) => i === 0 || k > s.key[i - 1])) bad(w, 'the key is in alphabetical order');
  whyOk(s.why_ar, 5, w); questions += 5;
  if (!Array.isArray(s.evidence) || s.evidence.length !== 5 || !Array.isArray(s.wrong_ar) || s.wrong_ar.length !== 5) return bad(w, 'needs evidence and wrong_ar for five people');
  s.key.forEach((k, i) => {
    const wi = `${w} question ${6 + i}`;
    evidenceOk(s.evidence[i], s.options[k].text, wi);
    if ([].concat(s.evidence[i]).length < 2) bad(wi, 'give the evidence for at least two of the person\'s needs');
    const wr = s.wrong_ar[i];
    if (!wr || typeof wr !== 'object' || Array.isArray(wr) || !Object.keys(wr).length) return bad(wi, 'wrong_ar must explain at least the nearest wrong text');
    Object.keys(wr).forEach(l => { if (!letters.includes(l) || l === k || typeof wr[l] !== 'string' || !wr[l].trim()) bad(wi, `wrong_ar entry "${l}" is not a wrong text with a reason`); });
    audited.questions++;
  });
});
each('reading_part3', (s, w) => {
  if (typeof s.text !== 'string' || s.text.split(/\s+/).length < 250 || s.text.split(/\s+/).length > 420) bad(w, 'the text should be 250 to 420 words');
  if (!Array.isArray(s.questions) || s.questions.length !== 5) return bad(w, 'needs five questions');
  s.questions.forEach((q, i) => { mcq(q, 4, `${w} question ${11 + i}`); audit(q, s.text, `${w} question ${11 + i}`); });
  spread(s.questions.map(q => q.key), 4, 2, w);
});
each('reading_part4', (s, w) => {
  if (!same(gaps(s.text), range(16, 5))) bad(w, 'text must hold gaps {16} to {20} once each, in order');
  const letters = Object.keys(s.options || {});
  if (letters.join('') !== 'ABCDEFGH') bad(w, 'needs options A to H');
  if (!Array.isArray(s.key) || s.key.length !== 5 || s.key.some(k => !letters.includes(k)) || new Set(s.key).size !== 5) bad(w, 'key must be five different letters');
  whyOk(s.why_ar, 5, w); questions += 5;
  if (LEGACY.has(s.id) || !Array.isArray(s.key)) return;
  if (!Array.isArray(s.evidence) || s.evidence.length !== 5 || !Array.isArray(s.wrong_ar) || s.wrong_ar.length !== 5) return bad(w, 'needs evidence and wrong_ar for five gaps');
  s.key.forEach((k, i) => {
    const wi = `${w} gap ${16 + i}`, wr = s.wrong_ar[i];
    evidenceOk(s.evidence[i], s.text, wi);
    if (!wr || typeof wr !== 'object' || Array.isArray(wr) || !Object.keys(wr).length) return bad(wi, 'wrong_ar must explain at least the nearest wrong sentence');
    Object.keys(wr).forEach(l => { if (!letters.includes(l) || l === k || typeof wr[l] !== 'string' || !wr[l].trim()) bad(wi, `wrong_ar entry "${l}" is not a wrong sentence with a reason`); });
    audited.questions++;
  });
  letters.filter(l => !s.key.includes(l)).forEach(l => { if (!s.wrong_ar.some(wr => wr && wr[l])) bad(w, `the extra sentence ${l} is never explained`); });
});
each('reading_part5', (s, w) => {
  if (!same(gaps(s.text), range(21, 6))) bad(w, 'text must hold gaps {21} to {26} once each, in order');
  if (!Array.isArray(s.options) || s.options.length !== 6 || s.options.some(o => !Array.isArray(o) || o.length !== 4 || new Set(o).size !== 4)) bad(w, 'needs six lists of four different options');
  if (!Array.isArray(s.key) || s.key.length !== 6 || s.key.some(k => !Number.isInteger(k) || k < 0 || k > 3)) bad(w, 'key must be six numbers 0 to 3');
  else if (new Set(s.key).size === 1) bad(w, 'every answer is the same option');
  whyOk(s.why_ar, 6, w); questions += 6;
  if (LEGACY.has(s.id) || !Array.isArray(s.key) || !Array.isArray(s.options)) return;
  const done = String(s.text).replace(/\{(\d+)\}/g, (_, n) => s.options[n - 21][s.key[n - 21]]);
  if (!Array.isArray(s.evidence) || s.evidence.length !== 6 || !Array.isArray(s.wrong_ar) || s.wrong_ar.length !== 6) return bad(w, 'needs evidence and wrong_ar for six gaps');
  s.key.forEach((k, i) => {
    evidenceOk(s.evidence[i], done, `${w} gap ${21 + i}`); wrongOk(s.wrong_ar[i], 4, k, `${w} gap ${21 + i}`);
    if (!flatText(s.evidence[i]).includes(s.options[i][k])) bad(`${w} gap ${21 + i}`, 'the evidence phrase must contain the correct word');
    audited.questions++;
  });
});
each('reading_part6', (s, w) => {
  if (!same(gaps(s.text), range(27, 6))) bad(w, 'text must hold gaps {27} to {32} once each, in order');
  if (!Array.isArray(s.accept) || s.accept.length !== 6 || s.accept.some(a => !Array.isArray(a) || !a.length || a.some(x => typeof x !== 'string' || !/^\S+$/.test(x)))) bad(w, 'accept must be six lists of one-word answers');
  whyOk(s.why_ar, 6, w); questions += 6;
  if (LEGACY.has(s.id) || !Array.isArray(s.accept)) return;
  const done = String(s.text).replace(/\{(\d+)\}/g, (_, n) => s.accept[n - 27][0]);
  if (!Array.isArray(s.evidence) || s.evidence.length !== 6) return bad(w, 'needs evidence for six gaps');
  s.accept.forEach((a, i) => {
    evidenceOk(s.evidence[i], done, `${w} gap ${27 + i}`);
    if (!new RegExp('(^|[^A-Za-z])' + a[0] + '([^A-Za-z]|$)', 'i').test(s.evidence[i])) bad(`${w} gap ${27 + i}`, 'the evidence phrase must contain the correct word');
    audited.questions++;
  });
});
// pictures: clocks, dates, prices and signs are drawn by the page; every other drawing comes from "pictures" in the content block
const PICS = C.pictures || {};
Object.keys(PICS).forEach(name => {
  const v = PICS[name], w = `pictures.${name}`;
  if (typeof v !== 'string' || !v.trim()) return bad(w, 'no drawing');
  if (/<\s*(script|image|foreignObject|use|a|style|iframe)\b|\son\w+\s*=|href|url\(|javascript:|&#/i.test(v)) bad(w, 'only plain shapes are allowed in a drawing');
  [...v.matchAll(/<\s*([a-zA-Z]+)/g)].forEach(t => { if (!['path', 'circle', 'rect', 'text', 'ellipse', 'line', 'g'].includes(t[1])) bad(w, `tag <${t[1]}> is not allowed`); });
  if (/"/.test(v)) bad(w, 'use single quotes inside a drawing');
});
const usedPics = new Set();
const picOk = (o, w) => {
  if (!o || typeof o !== 'object' || typeof o.alt !== 'string' || !o.alt.trim()) return bad(w, 'a picture needs a description (alt)');
  if (o.pic === 'clock') { if (!/^([1-9]|1[0-2]):[0-5]\d$/.test(o.time || '')) bad(w, 'clock time must look like 7:45'); }
  else if (o.pic === 'calendar') { if (!o.top || !o.big) bad(w, 'calendar needs top and big'); }
  else if (o.pic === 'tag' || o.pic === 'sign') { if (!o.big || !o.sub) bad(w, `${o.pic} needs big and sub`); }
  else if (o.pic === 'icon') { if (!PICS[o.name]) bad(w, `no drawing called "${o.name}"`); usedPics.add(o.name); }
  else bad(w, 'unknown kind of picture');
};
each('listening_part1', (s, w) => {
  if (!Array.isArray(s.items) || s.items.length !== 7) return bad(w, 'needs seven recordings');
  s.items.forEach((q, i) => {
    const wi = `${w} question ${i + 1}`;
    mcq(q, 3, wi);
    if (splitQ1(q.q)) bad(wi, 'the question must be one sentence (it is read aloud before the recording)');
    if (!isScript(q.script)) return bad(wi, 'script must be [["M"|"F", line], ...]');
    (q.options || []).forEach((o, j) => picOk(o, `${wi} picture ${'ABC'[j]}`));
    if (new Set((q.options || []).map(o => JSON.stringify([o && o.pic, o && o.name, o && o.time, o && o.top, o && o.big, o && o.sub]))).size !== 3 || new Set((q.options || []).map(o => o && o.alt)).size !== 3) bad(wi, 'two pictures are the same');
    if (new Set((q.options || []).map(o => o && o.pic)).size !== 1) bad(wi, 'the three pictures must be of the same kind');
    audit(q, scriptText(q.script), wi);
  });
  const mono = s.items.filter(q => isScript(q.script) && q.script.length === 1).length;
  if (mono < 1 || mono > 3) bad(w, 'use one to three monologues and dialogues for the rest');
  s.items.forEach((q, i) => { if (isScript(q.script) && q.script.length > 1 && new Set(q.script.map(l => l[0])).size < 2) bad(`${w} question ${i + 1}`, 'a dialogue needs two different voices'); });
  spread(s.items.map(q => q.key), 3, 3, w);
});
each('listening_part2', (s, w) => {
  if (!Array.isArray(s.items) || s.items.length !== 6) return bad(w, 'needs six dialogues');
  s.items.forEach((q, i) => { mcq(q, 3, `${w} item ${i + 8}`); if (!isScript(q.script)) bad(`${w} item ${i + 8}`, 'script must be [["M"|"F", line], ...]'); });
  if (!LEGACY.has(s.id)) s.items.forEach((q, i) => { if (isScript(q.script)) audit(q, scriptText(q.script), `${w} item ${i + 8}`); if (!splitQ1(q.q)) bad(`${w} item ${i + 8}`, 'the question needs a context sentence and a question'); });
  if (new Set(s.items.map(q => q.key)).size < 3) bad(w, 'the key does not use all three positions');
});
each('listening_part3', (s, w) => {
  if (!Array.isArray(s.lines) || !same(gaps(s.lines.join(' ')), range(14, 6))) bad(w, 'lines must hold gaps {14} to {19} once each, in order');
  if (!Array.isArray(s.accept) || s.accept.length !== 6 || s.accept.some(a => !Array.isArray(a) || !a.length || a.some(x => typeof x !== 'string' || !x.trim() || x.trim().split(/\s+/).length > 4))) bad(w, 'accept must be six lists of short answers');
  if (!(typeof s.script === 'string' ? s.script.trim() : isScript(s.script))) bad(w, 'no script');
  if (typeof s.intro !== 'string' || !/^You will hear /.test(s.intro)) bad(w, 'intro must start "You will hear "');
  whyOk(s.why_ar, 6, w); questions += 6;
  if (LEGACY.has(s.id) || !Array.isArray(s.accept)) return;
  if (!Array.isArray(s.evidence) || s.evidence.length !== 6) return bad(w, 'needs evidence for six gaps');
  s.evidence.forEach((e, i) => { evidenceOk(e, scriptText(s.script), `${w} gap ${14 + i}`); audited.questions++; });
  // the answer must not be readable from the printed notes
  s.accept.forEach((a, i) => { if (a.some(x => x.length > 2 && flatText(s.lines.join(' ')).toLowerCase().includes(' ' + x.toLowerCase() + ' '))) bad(`${w} gap ${14 + i}`, 'an accepted answer is printed in the notes'); });
});
each('listening_part4', (s, w) => {
  if (!Array.isArray(s.questions) || s.questions.length !== 6) return bad(w, 'needs six questions');
  s.questions.forEach((q, i) => mcq(q, 3, `${w} question ${i + 20}`));
  if (!isScript(s.script)) bad(w, 'script must be [["M"|"F", line], ...]');
  if (!LEGACY.has(s.id) && isScript(s.script)) s.questions.forEach((q, i) => audit(q, scriptText(s.script), `${w} question ${i + 20}`));
  if (typeof s.instruction !== 'string' || !/^You will hear /.test(s.instruction)) bad(w, 'instruction must start "You will hear "');
  if (new Set(s.questions.map(q => q.key)).size < 3) bad(w, 'the key does not use all three positions');
});
// Writing: every task has a model answer of about 100 words (shown only when asked for).
const modelOk = (s, w) => { const n = (String(s.model || '').match(/\S*[A-Za-z0-9]\S*/g) || []).length; if (n < 90 || n > 120) bad(w, `model answer is ${n} words (90 to 120 wanted)`); };
each('writing_part1', (s, w) => {
  if (!Array.isArray(s.email) || s.email.filter(l => l.note).length !== 4) bad(w, 'the email needs exactly four notes');
  if (!s.task || !s.lead || !s.from || !s.subject) bad(w, 'needs a lead, a sender, a subject and a task line');
  modelOk(s, w);
});
each('writing_part2', (s, w) => {
  if (!s.task || !s.lead) bad(w, 'needs a lead and a task line');
  if (s.kind === 'story') {
    if (typeof s.sentence !== 'string' || !/[.!?]$/.test(s.sentence) || s.notice) bad(w, 'a story needs its first sentence and no notice');
    else if (!String(s.model || '').startsWith(s.sentence)) bad(w, 'the model story must begin with the given sentence');
  } else if (s.kind === 'article') { if (!s.notice || !s.notice.head || !s.notice.title || !s.notice.body) bad(w, 'an article needs a notice'); }
  else bad(w, 'kind must be article or story');
  modelOk(s, w);
});
for (const [k, n, what] of [['writing_part1', 3, 'emails'], ['writing_part2', 4, 'tasks']]) if ((C[k] || []).length < n) bad(k, `needs ${n} ${what}`);
for (const kind of ['article', 'story']) if ((C.writing_part2 || []).filter(s => s.kind === kind).length < 2) bad('writing_part2', `needs two ${kind} tasks`);
each('speaking_part2', (s, w) => {
  if (typeof s.svg !== 'string' || !/^<svg[\s>]/.test(s.svg) || /<script|\son\w+=/i.test(s.svg)) bad(w, 'picture must be a plain <svg>');
  const n = (String(s.model || '').match(/\S+/g) || []).length;
  if (n < 70 || n > 90) bad(w, `model answer is ${n} words (70 to 90 wanted)`);
});

// Speaking Parts 1, 3 and 4: not scored. Each set shows a task, a model answer and a short checklist.
const listOk = (l, min, max) => Array.isArray(l) && l.length >= min && l.length <= max && l.every(x => typeof x === 'string' && x.trim());
const wordsIn = t => (String(t).match(/\S+/g) || []).length;
const talk = (s, w) => {
  if (typeof s.name !== 'string' || !s.name.trim()) bad(w, 'no name');
  if (!listOk(s.checklist, 3, 5)) bad(w, 'needs a checklist of three to five lines');
};
const asked = (s, w, min, max) => {
  talk(s, w);
  if (!listOk(s.questions, min, max)) return bad(w, `needs ${min} to ${max} questions`);
  if (s.questions.some(q => !/[.?]$/.test(q))) bad(w, 'every question ends with ? or .');
  if (!listOk(s.model, s.questions.length, s.questions.length)) return bad(w, 'needs one model answer for each question');
  s.model.forEach((a, i) => { if (i > 0 && (wordsIn(a) < 12 || wordsIn(a) > 45)) bad(`${w} model answer ${i + 1}`, `${wordsIn(a)} words (12 to 45 wanted)`); });
};
each('speaking_part1', (s, w) => asked(s, w, 7, 9));
each('speaking_part3', (s, w) => {
  talk(s, w);
  for (const k of ['situation', 'here', 'task']) if (typeof s[k] !== 'string' || !s[k].trim()) bad(w, `no ${k}`);
  if (!Array.isArray(s.prompts) || s.prompts.length < 5 || s.prompts.length > 6) return bad(w, 'needs five or six pictures');
  s.prompts.forEach((o, j) => picOk(o, `${w} picture ${j + 1}`));
  if (new Set(s.prompts.map(o => o.name)).size !== s.prompts.length) bad(w, 'a picture is used twice');
  const m = s.model;
  if (!Array.isArray(m) || m.length < 8 || m.some(l => !Array.isArray(l) || !/^[AB]$/.test(l[0]) || typeof l[1] !== 'string' || !l[1].trim())) return bad(w, 'model must be a conversation [["A"|"B", line], ...] of eight lines or more');
  if (m.some((l, i) => i > 0 && l[0] === m[i - 1][0])) bad(w, 'the speakers in the model must take turns');
  const n = wordsIn(m.map(l => l[1]).join(' '));
  if (n < 130 || n > 240) bad(w, `model conversation is ${n} words (130 to 240 wanted)`);
});
each('speaking_part4', (s, w) => asked(s, w, 4, 6));
if ((C.speaking_part3 || []).length !== (C.speaking_part4 || []).length) bad('speaking_part4', 'needs one set for each Part 3 set (same topic)');
Object.keys(PICS).forEach(name => { if (!usedPics.has(name)) bad(`pictures.${name}`, 'this drawing is not used by any set'); });

// Sets rule: every scored part has at least three practice sets and exactly one reserved full-test set.
// The reserved set has an id ending in -t, carries evidence and reasons, and is never a practice set.
const SCORED_PARTS = ['reading_part1', 'reading_part2', 'reading_part3', 'reading_part4', 'reading_part5', 'reading_part6', 'listening_part1', 'listening_part2', 'listening_part3', 'listening_part4'];
for (const k of SCORED_PARTS) {
  const all = C[k] || [], res = all.filter(s => s.full_test !== undefined), prac = all.filter(s => s.full_test === undefined);
  if (prac.length < 3) bad(k, `only ${prac.length} practice sets (three needed)`);
  if (res.length !== 1 || res[0].full_test !== true) bad(k, `needs exactly one set with "full_test": true (found ${res.length})`);
  else { if (!/-t$/.test(res[0].id)) bad(k, 'the reserved set id must end in -t'); if (LEGACY.has(res[0].id)) bad(k, 'a reserved set cannot be one of the original practice sets'); }
  prac.forEach(s => { if (/-t$/.test(s.id)) bad(k, `practice set ${s.id} has a reserved id`); });
}
Object.keys(C).filter(k => Array.isArray(C[k]) && !SCORED_PARTS.includes(k)).forEach(k => C[k].forEach(s => { if (s && s.full_test !== undefined) bad(k, 'only scored parts can hold a reserved set'); }));

// Explanations: where a gap accepts two different words, the Arabic explanation names each of them.
const named = (why, word) => new RegExp('(^|[^A-Za-z])' + word + '([^A-Za-z]|$)', 'i').test(why);
each2('reading_part6', (s, w) => s.accept.forEach((a, i) => { if (a.length > 1) a.forEach(x => { if (!named(s.why_ar[i], x)) bad(`${w} gap ${27 + i}`, `explanation does not mention "${x}"`); }); }));

// Listening Part 3 marking, run with the page's own code (the block between the two B1-MARK markers).
// 1 = right, 2 = right but repeats a word printed beside the gap (shown with the Arabic note), 0 = wrong.
const mk = html.match(/\/\*B1-MARK-START[\s\S]*?\*\/([\s\S]*?)\/\*B1-MARK-END\*\//);
if (!mk) bad('page', 'marking block not found');
else {
  const { noteMark, gapSides } = new Function(mk[1] + '\nreturn {noteMark:noteMark,gapSides:gapSides};')();
  let cases = 0;
  const expect = (set, n, answer, want) => {
    const [before, after] = gapSides(set.lines, n);
    const got = noteMark(set.accept[n - 14], answer, before, after);
    cases++;
    if (got !== want) bad(`${set.id} gap ${n}`, `"${answer}" marked ${got}, expected ${want}`);
  };
  if (typeof C.repeat_note_ar !== 'string' || !C.repeat_note_ar.trim()) bad('content', 'repeat_note_ar (the note for a repeated printed word) is missing');
  if (!/noteMark\([^)]*\)===2\?[^:]*repeat_note_ar/.test(html)) bad('page', 'the repeated-word note is not shown in the feedback');
  // Every set: each accepted answer is right alone, and right with the note when the printed neighbour is repeated.
  (C.listening_part3 || []).forEach(set => (set.accept || []).forEach((list, i) => {
    const n = 14 + i, [before, after] = gapSides(set.lines, n);
    const prev = (before.match(/[A-Za-z0-9']+/g) || []).pop(), next = (after.match(/[A-Za-z0-9']+/g) || [])[0];
    list.forEach(a => {
      expect(set, n, a, 1);
      expect(set, n, '  ' + a.toUpperCase() + '. ', 1);
      if (prev && !/^(the|a|an)$/i.test(prev)) expect(set, n, prev + ' ' + a, 2);
      if (next) expect(set, n, a + ' ' + next, 2);
      if (prev && next) expect(set, n, prev + ' ' + a + ' ' + next, 2);
      expect(set, n, 'xx ' + a, 0);
      expect(set, n, a + ' xx', 0);
    });
    expect(set, n, '', 0);
    if (prev) expect(set, n, prev, 0);
    if (next) expect(set, n, next, 0);
  }));
  // Set A, case by case.
  const A = (C.listening_part3 || []).find(s => s.id === 'l3-a');
  if (!A) bad('listening_part3', 'set l3-a not found');
  else [
    [14, '90', 1], [14, 'ninety', 1], [14, '90 minutes', 2], [14, 'about 90 minutes', 2], [14, 'Ninety minutes.', 2], [14, 'about ninety', 2],
    [14, '9 minutes', 0], [14, '90 hours', 0], [14, 'minutes', 0], [14, 'about minutes', 0],
    [15, 'cars', 1], [15, 'old cars', 2], [15, 'see old cars', 2], [15, 'car', 0], [15, 'old car', 0], [15, 'new cars', 0], [15, 'old', 0],
    [16, 'space room', 1], [16, 'the space room', 2], [16, 'is the space room', 2], [16, 'a space room', 1], [16, 'space', 0], [16, 'the room', 0],
    [17, 'photos', 1], [17, 'take photos', 2], [17, 'photographs in the space room', 2], [17, 'photo', 0], [17, 'take photo', 0],
    [18, '11.30', 1], [18, '11:30', 1], [18, 'at 11.30', 2], [18, 'at half past eleven', 2], [18, 'at 12.30', 0],
    [19, '5', 1], [19, "five o'clock", 1], [19, "at five o'clock", 2], [19, 'closes at 5 pm', 2], [19, 'at 6', 0],
  ].forEach(([n, a, want]) => expect(A, n, a, want));
  checked.marking = cases;
}

// ---------------------------------------------------------------------------
// Review of PR #3, "should fix later" items that can be checked without a browser.
// (The others are in tests/b1-browser.mjs.)
// ---------------------------------------------------------------------------
if (mk) {
  const pure = new Function(mk[1] + '\nreturn {sentences:sentences,arHtml:arHtml,writeChecks:writeChecks,words:words,cleanRec:cleanRec,backupKeys:backupKeys,backupMake:backupMake,backupRead:backupRead,backupSummary:backupSummary,FT_PLAN:FT_PLAN,FT_LABEL:FT_LABEL,ftMax:ftMax,ftEstimate:ftEstimate,ftFormula:ftFormula,ftClean:ftClean,ftWhole:ftWhole,voiceClean:voiceClean,voiceOrder:voiceOrder,voicePick:voicePick,VOICE_RATES:VOICE_RATES,BK_FIXED:BK_FIXED,BK_APPS:BK_APPS,bkAppOk:bkAppOk};')();
  // 5. Long recordings are spoken sentence by sentence: no utterance may be long enough to be cut off.
  const lines = [];
  const addScript = (s, w) => { if (typeof s === 'string') lines.push([w, s]); else (s || []).forEach(l => lines.push([w, l[1]])); };
  for (const k of ['listening_part1', 'listening_part2']) (C[k] || []).forEach(s => (s.items || []).forEach((q, i) => addScript(q.script, `${s.id} item ${i + 1}`)));
  for (const k of ['listening_part3', 'listening_part4']) (C[k] || []).forEach(s => addScript(s.script, s.id));
  let utter = 0;
  lines.forEach(([w, t]) => pure.sentences(t).forEach(x => { utter++; if (x.length > 220) bad(w, `one spoken sentence is ${x.length} characters (220 at most): "${x.slice(0, 50)}…"`); }));
  if (pure.sentences('It costs 3.50 today. Dr. Ali is here! Is he? Yes.').length !== 4) bad('page', 'sentences() splits wrongly');
  checked.utterances = utter;
  // 8. Arabic explanations: every English fragment is isolated, arrows point the reading way.
  const strip = h => h.replace(/<span lang="en" dir="ltr">[^<]*<\/span>/g, '');
  const allWhy = [];
  const walk = (o, k) => { if (typeof o === 'string') { if (/^(why_ar|wrong_ar|extra_ar|repeat_note_ar|tips_ar)$/.test(k)) allWhy.push(o); } else if (Array.isArray(o)) o.forEach(x => walk(x, k)); else if (o && typeof o === 'object') Object.keys(o).forEach(x => walk(o[x], /^(why_ar|wrong_ar|extra_ar|tips_ar)$/.test(k) ? k : x)); };
  walk(C, '');
  allWhy.forEach(t => {
    const h = pure.arHtml(t), rest = strip(h);
    if (/[A-Za-z]/.test(rest.replace(/&(amp|lt|gt|quot|#39);/g, ''))) bad('explanation', `English outside an isolated span: "${t.slice(0, 60)}"`);
    if (/→/.test(rest)) bad('explanation', `arrow not turned for right-to-left reading: "${t.slice(0, 60)}"`);
  });
  if (allWhy.length < 81) bad('content', 'explanations not found for the isolation check');
  if (!/<span lang="en" dir="ltr">more<\/span>/.test(pure.arHtml('بعد more ومقارنة → than')) || !/←/.test(pure.arHtml('بعد more ومقارنة → than'))) bad('page', 'arHtml() does not isolate English or turn the arrow');
  checked.explanations = allWhy.length;
  // 11. Writing self-check: "p.m." is not a missing space; "idea.See" is.
  const glue = t => pure.writeChecks('write', { email: [] }, t)[1];
  if (!glue('See you at 5 p.m. tomorrow, at 9.30 a.m. Thanks.')[0]) bad('page', 'writing check flags "p.m." as a missing space');
  if (glue('It is a great idea.See you.')[0]) bad('page', 'writing check misses "idea.See"');
  if (pure.words('See you at 5 p.m. tomorrow') !== 6) bad('page', 'word count is wrong for "p.m."');
  // a story must begin with the sentence that was given; every writing model passes the automatic checks
  const story = { sentence: 'Sami was about to leave work when his phone rang.' };
  const starts = t => pure.writeChecks('write', story, t).find(c => /begins with the sentence/.test(c[1]));
  if (!starts('sami was about to leave work when his phone rang. He stopped.')[0] || starts('One day Sami was about to leave work when his phone rang.')[0]) bad('page', 'story check does not test the first sentence');
  if (pure.writeChecks('write', { email: [] }, 'x').some(c => /begins with/.test(c[1]))) bad('page', 'the first-sentence check appears on an email');
  for (const k of ['writing_part1', 'writing_part2']) (C[k] || []).forEach(s => pure.writeChecks('write', s, s.model || '').forEach(c => { if (!c[0] && !/^Check yourself/.test(c[1])) bad(`${k} ${s.id}`, 'the model answer fails the page\'s own check: ' + c[1]); }));
  // Progress backup: an explicit list of keys, nothing else is ever read from or written to the browser.
  {
    const drafts = ['omar_b1_w_w1-b', 'omar_b1_s_s2-a', 'omar_b1_s_s2-a', 'grammar_map_v2', 'omar_b1_backup_v1', 'omar_b1_w1', 'other', 'omar_b1_x_1', '__proto__'];
    const allow = pure.backupKeys(drafts);
    if (allow.join() !== 'omar_b1_trainer_v1,omar_b1_fulltest_v1,omar_b1_w1,omar_b1_w2,omar_b1_w_w1-b,omar_b1_s_s2-a,grammar_map_v2,omar_b2_grammar_v1,omar_vocab_v1') bad('backup', 'allowlist is wrong: ' + allow.join());
    const rec = JSON.stringify({ v: 2, sets: { 'r4-a': { first: { score: 4, max: 5, at: 1 } }, 'w1-a': { done: 3 } } });
    const stored = { omar_b1_trainer_v1: rec, omar_b1_w1: 'Hi Ms Noura,\n', 'omar_b1_s_s2-a': '', other: '{"secret":1}', omar_b1_voice: '{}', omar_b1_backup_v1: '{}' };
    const made = pure.backupMake(allow, k => (k in stored ? stored[k] : null), Date.UTC(2026, 11, 6, 12));
    if (made.app !== 'b1-practice' || made.format !== 1 || made.exportedAt !== '2026-12-06T12:00:00.000Z') bad('backup', 'export header is wrong');
    if (Object.keys(made.keys).join() !== 'omar_b1_trainer_v1,omar_b1_w1,omar_b1_s_s2-a' || made.keys.omar_b1_trainer_v1 !== rec) bad('backup', 'export holds the wrong keys: ' + Object.keys(made.keys).join());
    if (/secret|omar_b1_voice|omar_b1_backup_v1/.test(JSON.stringify(made))) bad('backup', 'export holds a key that is not on the allowlist');
    const back = pure.backupRead(JSON.stringify(made), allow);
    if (!back.ok || JSON.stringify(back.keys) !== JSON.stringify(made.keys) || back.skipped.length) bad('backup', 'a file made by export is not read back exactly');
    const file = (keys, extra) => JSON.stringify(Object.assign({ app: 'b1-practice', format: 1, exportedAt: 'x', keys }, extra || {}));
    const mixed = pure.backupRead(file({ grammar_map_v1: '{"hacked":1}', omar_b1_w2: 'text', other: 'x', omar_b1_backup_v1: '{}', omar_b1_w1: 5 }), allow);
    if (!mixed.ok || Object.keys(mixed.keys).join() !== 'omar_b1_w2' || mixed.skipped.length !== 4) bad('backup', 'keys that are not on the allowlist must be ignored: ' + JSON.stringify(mixed));
    const refuse = [['', 'empty'], ['not json', 'not JSON'], ['[]', 'array'], ['null', 'null'], ['{"app":"other","format":1,"keys":{}}', 'other app'], [file({}, { format: 2 }), 'other format'],
      [JSON.stringify({ app: 'b1-practice', format: 1 }), 'no keys'], [file([]), 'keys is a list'], [file({}), 'no data'], [file({ other: '{"items":{}}' }), 'only a foreign key'],
      [file({ omar_b1_trainer_v1: 'x' }), 'record not JSON'], [file({ omar_b1_trainer_v1: '{"v":1,"sets":{}}' }), 'old record version'], [file({ omar_b1_trainer_v1: '{"v":2,"sets":{"a":{"first":{"score":9,"max":5,"at":1}}}}' }), 'impossible score'],
      [file({ omar_b1_trainer_v1: rec, omar_b1_fulltest_v1: '[]' }), 'damaged full test record'], [file({ omar_b1_w1: 'x'.repeat(200001) }), 'text too long'], ['x'.repeat(3000001), 'file too big']];
    for (const [t, what] of refuse) { const r = pure.backupRead(t, allow); if (r.ok || typeof r.error !== 'string' || !r.error) bad('backup', 'an invalid file is accepted: ' + what); }
    if (pure.backupSummary({ omar_b1_trainer_v1: rec, omar_b1_w1: 'a', omar_b1_w2: ' ', 'omar_b1_s_s2-a': 'b' }) !== 'practice record (2 sets), 1 writing draft, 1 speaking note') bad('backup', 'summary is wrong: ' + pure.backupSummary({ omar_b1_trainer_v1: rec, omar_b1_w1: 'a', omar_b1_w2: ' ', 'omar_b1_s_s2-a': 'b' }));
  }
  // Progress backup, the other study apps: Grammar Map, B2 Grammar and Vocabulary travel in the same file, each under its own key.
  {
    const allow = pure.backupKeys([]);
    if (pure.BK_APPS.join() !== 'grammar_map_v2,omar_b2_grammar_v1,omar_vocab_v1') bad('backup', 'the other apps on the allowlist are wrong: ' + pure.BK_APPS.join());
    const b2 = JSON.stringify({ items: { t1k: { b: 1, d: 20000, r: 1, w: 0 }, t1f0: { b: 0, d: 20000, r: 0, w: 2, x: 1 }, t28q1: { b: 4, d: 20021, r: 5, w: 0 } }, sound: true, updatedAt: 5, log: { 20000: [3, 2] }, theme: null, voice: 'gb' });
    const gm = JSON.stringify({ items: { t29k: { b: 2, d: 20003, r: 2, w: 0 }, t1f0: { b: 0, d: 20000, r: 0, w: 2 } }, sound: true, updatedAt: 5, log: { 20000: [3, 2] }, theme: 'dark', voice: 'gb' });
    const voc = JSON.stringify({ v: 1, items: { h01: { s: 2, n: 20000, b: 1, d: 20001, r: 1, w: 0, c: [20000] }, d25: { s: 0, n: 20000, b: 0, d: 20000, r: 0, w: 0, c: [] } }, voice: { name: '', rate: 1 }, topic: 'mix', log: {}, updatedAt: 5 });
    const rec = JSON.stringify({ v: 2, sets: { 'r4-a': { first: { score: 4, max: 5, at: 1 } } } });
    const stored = { omar_b1_trainer_v1: rec, omar_b2_grammar_v1: b2, omar_vocab_v1: voc, grammar_map_v2: gm, grammar_map_v1: '{"items":{}}' };
    const made = pure.backupMake(allow, k => (k in stored ? stored[k] : null), Date.UTC(2026, 11, 10, 12));
    if (Object.keys(made.keys).join() !== 'omar_b1_trainer_v1,grammar_map_v2,omar_b2_grammar_v1,omar_vocab_v1') bad('backup', 'export with the other apps holds the wrong keys: ' + Object.keys(made.keys).join());
    if (made.keys.grammar_map_v2 !== gm || made.keys.omar_b2_grammar_v1 !== b2 || made.keys.omar_vocab_v1 !== voc) bad('backup', 'the other apps\' values must be exported unchanged');
    const back = pure.backupRead(JSON.stringify(made), allow);
    if (!back.ok || JSON.stringify(back.keys) !== JSON.stringify(made.keys) || back.skipped.length) bad('backup', 'a file with the other apps is not read back exactly');
    if (pure.backupSummary(made.keys) !== 'practice record (1 set), Grammar Map (2 cards), B2 grammar (3 cards), vocabulary (2 words)' || pure.backupSummary({ grammar_map_v2: '{"items":{"t1k":{}}}' }) !== 'Grammar Map (1 card)') bad('backup', 'summary with the other apps is wrong: ' + pure.backupSummary(made.keys));
    const file = keys => JSON.stringify({ app: 'b1-practice', format: 1, exportedAt: 'x', keys });
    // a backup made before these apps existed is still read, and names none of their keys (so their data on the device is left alone)
    const old = pure.backupRead(file({ omar_b1_trainer_v1: rec, omar_b1_w1: 'Hi' }), allow);
    if (!old.ok || Object.keys(old.keys).join() !== 'omar_b1_trainer_v1,omar_b1_w1') bad('backup', 'an older backup must still be read: ' + JSON.stringify(old));
    // only one of the apps in the file
    const one = pure.backupRead(file({ omar_vocab_v1: voc }), allow);
    if (!one.ok || Object.keys(one.keys).join() !== 'omar_vocab_v1') bad('backup', 'a file with only the vocabulary progress must be read');
    const refuse = [[{ omar_b2_grammar_v1: 'x' }, 'B2 not JSON'], [{ omar_b2_grammar_v1: '{"sound":true}' }, 'B2 without items'], [{ omar_b2_grammar_v1: '{"items":[]}' }, 'B2 items is a list'],
      [{ omar_b2_grammar_v1: '{"items":{"t1k":{"b":9,"d":1,"r":0,"w":0}}}' }, 'B2 impossible step'], [{ omar_b2_grammar_v1: '{"items":{"evil":{"b":1,"d":1,"r":0,"w":0}}}' }, 'B2 unknown card id'], [{ omar_b2_grammar_v1: '{"items":{"t1k":"x"}}' }, 'B2 card is text'],
      [{ omar_vocab_v1: '{"items":{}}' }, 'vocabulary without version'], [{ omar_vocab_v1: '{"v":1,"items":{"h01":{"s":7,"n":1,"b":0,"d":1,"r":0,"w":0,"c":[]}}}' }, 'vocabulary impossible state'],
      [{ omar_vocab_v1: '{"v":1,"items":{"h01":{"s":1,"n":1,"b":0,"d":1,"r":0,"w":0}}}' }, 'vocabulary card without its days'], [{ omar_b1_trainer_v1: rec, omar_vocab_v1: 'null' }, 'good record with damaged vocabulary'],
      [{ omar_vocab_v1: JSON.stringify({ v: 1, items: {}, pad: 'x'.repeat(200001) }) }, 'vocabulary too long']];
    for (const [keys, what] of refuse) { const r = pure.backupRead(file(keys), allow); if (r.ok || !/Nothing was imported/.test(r.error || '')) bad('backup', 'a damaged file is accepted: ' + what); }
    if (!pure.bkAppOk('omar_b2_grammar_v1', '{"items":{}}') || !pure.bkAppOk('omar_vocab_v1', '{"v":1,"items":{}}') || pure.bkAppOk('grammar_map_v1', '{"items":{}}')) bad('backup', 'bkAppOk accepts or refuses the wrong value');
    if (/grammar_map_v1/.test(JSON.stringify(made))) bad('backup', 'a key that is not on the allowlist is exported');
    // The Grammar Map: whatever its own page can use is imported (tests/check.mjs compares the two card by card); a value it cannot use stops the import
    const wide = JSON.stringify({ items: { t1k: { b: 3, d: 1, r: 2, w: 0 }, t2a: { b: 5, d: 9, r: 7, w: 1 }, t9f0: null }, log: [1, 2], pad: 'x'.repeat(200001) });
    const w = pure.backupRead(file({ grammar_map_v2: wide }), allow);
    if (!w.ok || w.keys.grammar_map_v2 !== wide) bad('backup', 'a Grammar Map value that its page accepts is refused: ' + JSON.stringify(w).slice(0, 120));
    for (const [v, what] of [['x', 'not JSON'], ['null', 'null'], ['{"sound":true}', 'no items'], ['{"items":[]}', 'items is a list'], ['{"items":5}', 'items is a number'], ['{"items":{"t1k":"x"}}', 'a card is text'], ['{"items":{"t1k":{"d":1,"r":0,"w":0}}}', 'a card without its step']]) {
      const r = pure.backupRead(file({ omar_b1_trainer_v1: rec, grammar_map_v2: v }), allow);
      if (r.ok || !/Grammar Map progress in this backup is damaged\. Nothing was imported/.test(r.error || '')) bad('backup', 'a damaged Grammar Map value is accepted: ' + what);
    }
  }
  // 6c. Full test: the blueprint, the estimate and the stored state.
  {
    const P = pure.FT_PLAN, KEYOF = { r: 'reading_part', l: 'listening_part' };
    const plan = paper => P[paper].parts.map(x => x[0] + ':' + x[1]).join(' ');
    if (plan('reading') !== 'r1:5 r2:5 r3:5 r4:5 r5:6 r6:6' || pure.ftMax('reading') !== 32) bad('full test', 'Reading blueprint must be 5+5+5+5+6+6 = 32, found ' + plan('reading'));
    if (plan('listening') !== 'l1:7 l2:6 l3:6 l4:6' || pure.ftMax('listening') !== 25) bad('full test', 'Listening blueprint must be 7+6+6+6 = 25, found ' + plan('listening'));
    if (P.reading.mins !== 45) bad('full test', 'the Reading test lasts 45 minutes');
    if (JSON.stringify(P.reading.anchors) !== '[[13,120],[23,140],[29,160]]' || JSON.stringify(P.listening.anchors) !== '[[11,120],[18,140],[23,160]]') bad('full test', 'the estimate must use the agreed anchors only');
    // the content really holds that paper: one reserved set per part, the planned number of questions, no question twice
    for (const paper of ['reading', 'listening']) {
      const seen = new Set(); let total = 0;
      for (const [id, n] of P[paper].parts) {
        const list = (C[KEYOF[id[0]] + id[1]] || []).filter(s => s.full_test === true), set = list[0];
        if (list.length !== 1) { bad('full test', id + ': exactly one reserved set expected'); continue; }
        const qs = set.items || set.questions, count = set.accept ? set.accept.length : qs ? qs.length : set.key.length;
        if (count !== n) bad(set.id, `the full test needs ${n} questions here, the reserved set has ${count}`);
        total += count;
        const texts = qs ? qs.map(q => q.q + '|' + JSON.stringify(q.options)) : set.accept ? set.accept.map((a, i) => i + JSON.stringify(a) + JSON.stringify(set.lines && set.lines[i])) : set.key.map((k, i) => set.id + i + k);
        for (const t of texts) { if (seen.has(t)) bad(set.id, 'a question appears twice in the full test'); seen.add(t); }
      }
      if (total !== pure.ftMax(paper)) bad('full test', `${paper}: ${total} questions in the content, ${pure.ftMax(paper)} planned`);
    }
    // reserved material is not a copy of practice material: no question, option, title, heading or line of text is shared inside a part
    for (const k of SCORED_PARTS) {
      const strs = (o, acc, key) => {
        if (typeof o === 'string') { if (!['why_ar', 'wrong_ar', 'instruction', 'intro', 'alt'].includes(key)) { const t = o.replace(/^You will hear [^.]*\. /, ''); if (t.length > 20) acc.add(t); } }
        else if (Array.isArray(o)) o.forEach(x => strs(x, acc, key));
        else if (o && typeof o === 'object') for (const kk of Object.keys(o)) strs(o[kk], acc, ['why_ar', 'wrong_ar', 'instruction', 'intro'].includes(key) ? key : kk);
        return acc;
      };
      const prac = new Set(); C[k].filter(s => !s.full_test).forEach(s => strs(s, prac, ''));
      for (const s of C[k].filter(s => s.full_test)) for (const t of strs(s, new Set(), '')) if (prac.has(t)) bad(s.id, 'reserved set repeats practice material: ' + JSON.stringify(t));
    }
    const est = { reading: { 0: 'below 120', 12: 'below 120', 13: '120', 14: '122', 18: '130', 22: '138', 23: '140', 24: '143', 25: '147', 26: '150', 27: '153', 28: '157', 29: '160', 30: 'above 160', 32: 'above 160' },
      listening: { 0: 'below 120', 10: 'below 120', 11: '120', 12: '123', 13: '126', 14: '129', 15: '131', 16: '134', 17: '137', 18: '140', 19: '144', 20: '148', 21: '152', 22: '156', 23: '160', 24: 'above 160', 25: 'above 160' } };
    for (const paper of Object.keys(est)) for (const raw of Object.keys(est[paper])) if (pure.ftEstimate(paper, +raw) !== est[paper][raw]) bad('full test', `estimate for ${paper} ${raw} is ${pure.ftEstimate(paper, +raw)}, expected ${est[paper][raw]}`);
    for (const paper of ['reading', 'listening']) {
      let last = 0;
      for (let raw = 0; raw <= pure.ftMax(paper); raw++) { const e = pure.ftEstimate(paper, raw); if (/^\d+$/.test(e)) { if (+e < 120 || +e > 160 || +e < last) bad('full test', `estimate ${paper} ${raw} = ${e} is outside 120-160 or goes down`); last = +e; } }
      if (pure.ftEstimate(paper, NaN) !== 'below 120') bad('full test', 'a missing score must not get a number');
    }
    if (pure.FT_LABEL !== 'Approximate practice estimate - not an official Cambridge score.') bad('full test', 'the estimate label was changed');
    if (!/13 = 120, 23 = 140, 29 = 160/.test(pure.ftFormula('reading')) || !/120 \+ \(score − 13\) × 2;/.test(pure.ftFormula('reading')) || !/140 \+ \(score − 23\) × 20 ÷ 6/.test(pure.ftFormula('reading'))) bad('full test', 'Reading formula text: ' + pure.ftFormula('reading'));
    if (!/11 = 120, 18 = 140, 23 = 160/.test(pure.ftFormula('listening')) || !/120 \+ \(score − 11\) × 20 ÷ 7/.test(pure.ftFormula('listening')) || !/140 \+ \(score − 18\) × 4\./.test(pure.ftFormula('listening'))) bad('full test', 'Listening formula text: ' + pure.ftFormula('listening'));
    // stored state
    const none = JSON.stringify({ v: 1, active: { reading: null, listening: null }, attempts: [] });
    for (const raw of [null, 'x', 7, [], {}, { v: 2 }, { v: 1, active: 5, attempts: 'x' }, { v: 1, active: { reading: { ids: 'x' } } }]) if (JSON.stringify(pure.ftClean(raw)) !== none) bad('full test', 'ftClean() accepts a bad state: ' + JSON.stringify(raw));
    const ans = { 'r1-t': ['0', '', '2', '1', '0'] }, ids = ['r1-t', 'r2-t', 'r3-t', 'r4-t', 'r5-t', 'r6-t'], lids = ['l1-t', 'l2-t', 'l3-t', 'l4-t'];
    const att = { paper: 'reading', startedAt: 5, endedAt: 9, reason: 'time', ids, ans, score: 20, max: 32, parts: [['r1', 3, 5], ['r2', 3, 5], ['r3', 3, 5], ['r4', 3, 5], ['r5', 4, 6], ['r6', 4, 6]].map(x => ({ id: x[0], score: x[1], max: x[2] })) };
    const state = { v: 1, active: { reading: { ids, startedAt: 100, ans, pos: { part: 'r3', i: 2 }, deadline: 2700100 }, listening: { ids: lids, startedAt: 7, ans: {}, pos: { part: 'l2', i: 1 }, play: 9, heard: true, checkUntil: 0 } }, attempts: [att] };
    if (JSON.stringify(pure.ftClean(state)) !== JSON.stringify(state)) bad('full test', 'ftClean() changes a valid state: ' + JSON.stringify(pure.ftClean(state)));
    if (!pure.ftWhole(state) || !pure.ftWhole(JSON.parse(none))) bad('full test', 'ftWhole() refuses a valid state');
    const broken = [
      { ...state, active: { ...state.active, reading: { ...state.active.reading, deadline: 'soon' } } }, { ...state, active: { ...state.active, reading: { ...state.active.reading, ids: ids.slice(1) } } },
      { ...state, active: { ...state.active, listening: { ...state.active.listening, ans: { x: [5] } } } }, { ...state, attempts: [{ ...att, score: 40 }] }, { ...state, attempts: [{ ...att, paper: 'writing' }] },
      { ...state, attempts: [{ ...att, parts: att.parts.slice(1) }] }, { ...state, attempts: [att, null] }, { ...state, v: 2 }, [] ];
    broken.forEach((b, i) => { if (pure.ftWhole(b)) bad('full test', 'ftWhole() accepts a damaged state (case ' + i + ')'); });
    const kept = pure.ftClean(broken[0]); if (kept.active.reading !== null || !kept.active.listening || kept.attempts.length !== 1) bad('full test', 'a test without a valid deadline must not be treated as running; the rest is kept');
    const stored = pure.backupRead(JSON.stringify({ app: 'b1-practice', format: 1, exportedAt: 1, keys: { omar_b1_fulltest_v1: JSON.stringify(state) } }), ['omar_b1_fulltest_v1']);
    if (!stored.ok || stored.keys.omar_b1_fulltest_v1 !== JSON.stringify(state)) bad('backup', 'a valid full-test record is refused');
    if (pure.backupRead(JSON.stringify({ app: 'b1-practice', format: 1, exportedAt: 1, keys: { omar_b1_fulltest_v1: JSON.stringify(broken[3]) } }), ['omar_b1_fulltest_v1']).ok) bad('backup', 'a full-test record with an impossible score is accepted');
  }
  // 6d. Listening voice: the stored setting and the automatic choice.
  {
    const def = JSON.stringify({ v: 1, f: '', m: '', rate: 1 });
    for (const raw of [null, 'x', 7, [], {}, { v: 2, f: 'A' }, { v: 1, f: 5, m: ['x'], rate: 3 }, { v: 1, f: 'x'.repeat(121), rate: '0.85' }]) if (JSON.stringify(pure.voiceClean(raw)) !== def) bad('voice', 'voiceClean() accepts a bad setting: ' + JSON.stringify(raw).slice(0, 60));
    const good = { v: 1, f: 'Google UK English Female', m: 'Daniel', rate: 0.85 };
    if (JSON.stringify(pure.voiceClean({ ...good, extra: 1 })) !== JSON.stringify(good)) bad('voice', 'voiceClean() changes a valid setting');
    if (JSON.stringify(pure.VOICE_RATES.map(r => r[0])) !== '[0.75,0.85,1,1.15]' || !pure.VOICE_RATES.every(r => JSON.stringify(pure.voiceClean({ v: 1, rate: r[0] }).rate) === String(r[0]))) bad('voice', 'the speeds are 0.75, 0.85, 1 and 1.15');
    const V = [{ name: 'Samsung English Male', lang: 'en_US' }, { name: 'Google US English', lang: 'en-US' }, { name: 'Karen', lang: 'en-AU' }, { name: 'English India', lang: 'en-IN' }, { name: 'Daniel', lang: 'en-GB' },
      { name: 'Microsoft Sonia Online (Natural)', lang: 'en-GB' }, { name: 'Google UK English Female', lang: 'en-GB' }, { name: 'Google Deutsch', lang: 'de-DE' }, { name: 'Bells', lang: 'en-US' }, { name: 'Google UK English Male', lang: 'en_GB' }, null, { name: 'x' }];
    const names = l => l.map(v => v.name).join(' | ');
    if (names(pure.voiceOrder(V)) !== 'Google UK English Female | Google UK English Male | Microsoft Sonia Online (Natural) | Daniel | Google US English | Samsung English Male | Karen | English India') bad('voice', 'order must be: en-GB first, Google first, then natural voices; found ' + names(pure.voiceOrder(V)));
    if (pure.voiceOrder(V).some((v, k) => V[v.i].name !== v.name)) bad('voice', 'voiceOrder() must keep the index of each voice');
    if (pure.voiceOrder([]).length || pure.voiceOrder(null).length || pure.voiceOrder([{ name: 'Google Deutsch', lang: 'de-DE' }]).length) bad('voice', 'no English voice means an empty list');
    if (names(pure.voiceOrder([{ name: 'Bells', lang: 'en-US' }])) !== 'Bells') bad('voice', 'a novelty voice is used only when it is the only English voice');
    const pick = (list, pref) => { const k = pure.voicePick(list, pref); return [k.F, k.M, k.N].map(i => i < 0 ? '-' : list[i].name).join(' / ') + (k.same ? ' (same)' : ''); };
    const cases = [
      [V, null, 'Google UK English Female / Google UK English Male / Microsoft Sonia Online (Natural)'],
      [V, { f: '', m: 'Daniel' }, 'Google UK English Female / Daniel / Daniel'],
      [V, { f: 'Karen', m: '' }, 'Karen / Google UK English Male / Karen'],
      [V, { f: 'Daniel', m: 'Daniel' }, 'Daniel / Daniel / Daniel (same)'],
      [V, { f: 'Not Here', m: 'Gone' }, 'Google UK English Female / Google UK English Male / Microsoft Sonia Online (Natural)'],
      [V, { f: 'Google Deutsch', m: 'Bells' }, 'Google UK English Female / Google UK English Male / Microsoft Sonia Online (Natural)'],
      [[{ name: 'Daniel', lang: 'en-GB' }, { name: 'Kate', lang: 'en-GB' }, { name: 'Samantha', lang: 'en-US' }], null, 'Kate / Daniel / Samantha'],
      [[{ name: 'English United Kingdom', lang: 'en_GB' }], null, 'English United Kingdom / English United Kingdom / English United Kingdom (same)'],
      [[{ name: 'English United Kingdom', lang: 'en_GB' }, { name: 'English United States', lang: 'en_US' }], null, 'English United Kingdom / English United States / English United Kingdom'],
      [[{ name: 'English United Kingdom', lang: 'en_GB' }, { name: 'English United States', lang: 'en_US' }], { f: 'English United States', m: '' }, 'English United States / English United Kingdom / English United States'],
      [[], null, '- / - / - (same)'], [[{ name: 'Google Deutsch', lang: 'de-DE' }], { f: 'Google Deutsch' }, '- / - / - (same)'],
    ];
    for (const [list, pref, want] of cases) if (pick(list, pref) !== want) bad('voice', `voicePick(${JSON.stringify(pref)}) on ${list.length} voices: ${pick(list, pref)}, expected ${want}`);
    if (pure.BK_FIXED.includes('omar_b1_voice') || pure.backupKeys(['omar_b1_voice']).includes('omar_b1_voice')) bad('backup', 'the voice setting is a device setting and must not be exported');
  }
  // 7. A damaged stored record never breaks the page and is never "repaired" into invented scores.
  const empty = JSON.stringify({ v: 2, sets: {} });
  for (const raw of [null, 'x', 7, [], {}, { v: 1, sets: {} }, { v: 2 }, { v: 2, sets: [] }, { r6: 18 }]) if (JSON.stringify(pure.cleanRec(raw)) !== empty) bad('page', 'cleanRec() accepts a bad record: ' + JSON.stringify(raw));
  const good = { v: 2, sets: { 'r4-a': { first: { score: 4, max: 5, at: 1 }, reps: [{ score: 5, max: 5, at: 2 }] }, 'w1-a': { done: 3 } } };
  if (JSON.stringify(pure.cleanRec(good)) !== JSON.stringify(good)) bad('page', 'cleanRec() changes a valid record');
  const mixed = pure.cleanRec({ v: 2, sets: { a: { first: { score: 9, max: 5, at: 1 } }, b: 7, c: { first: { score: 4, max: 5, at: 5 } } } });
  if (JSON.stringify(mixed) !== JSON.stringify({ v: 2, sets: { c: { first: { score: 4, max: 5, at: 5 } } } })) bad('page', 'cleanRec() keeps an impossible score');
}
// 9. The focus ring is visible on the page and card backgrounds in both colour schemes (3:1 or better).
{
  const lum = hex => { const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const themes = [html.match(/:root\{color-scheme:light;([^}]*)\}/), html.match(/\(prefers-color-scheme:dark\)\{:root\{color-scheme:dark;([^}]*)\}/)];
  themes.forEach((t, i) => {
    if (!t) return bad('page', 'colour variables not found');
    const v = Object.fromEntries([...t[1].matchAll(/--([a-z]+):(#[0-9a-f]{6})/g)].map(x => [x[1], x[2]]));
    for (const bg of ['bg', 'card', 'nav']) if (ratio(v.focus, v[bg]) < 3) bad('page', `focus ring contrast ${ratio(v.focus, v[bg]).toFixed(1)}:1 on --${bg} (${i ? 'dark' : 'light'})`);
    for (const [fg, bg] of [['ink', 'bg'], ['ink', 'card'], ['soft', 'bg'], ['soft', 'card'], ['ok', 'okbg'], ['bad', 'badbg'], ['warn', 'warnbg'], ['acc', 'card']]) if (ratio(v[fg], v[bg]) < 4.5) bad('page', `text contrast --${fg} on --${bg} is ${ratio(v[fg], v[bg]).toFixed(1)}:1 (${i ? 'dark' : 'light'})`);
  });
}
// 13. Leftovers of the first version.
if ((html.match(/<style/g) || []).length !== 1 || html.indexOf('<style') > html.indexOf('</head>')) bad('page', 'one <style> block, inside <head>');
if (/data-theme|onvoiceschanged/.test(html)) bad('page', 'leftover data-theme rule or onvoiceschanged handler');
// 14. Not indexed, and no personal name in the title.
if (!/<title>B1 practice<\/title>/.test(html)) bad('page', 'title must be "B1 practice"');
{
  const landing = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
  if (!/<meta name="robots" content="noindex">/.test(landing)) bad('index.html', 'robots noindex missing');
  if (/<script/i.test(landing)) bad('index.html', 'the landing page must stay script-free');
}

// The page itself: storage keys, indexing, self-containment.
{ // keys of other pages: only the three apps of the backup, and only through its allowlist (never read or written by name)
  const other = new Set([...html.matchAll(/\b(grammar_map\w*|omar_(?!b1_)[a-z0-9]\w*)/g)].map(x => x[1]));
  if ([...other].sort().join() !== 'grammar_map_v2,omar_b2_grammar_v1,omar_vocab_v1') bad('page', 'mentions storage keys of other pages: ' + [...other].join());
  if (/localStorage\.\w+\(\s*['"](?!omar_b1_)/.test(html)) bad('page', 'reads or writes a key of another page by name');
}
const keys = new Set([...html.matchAll(/['"](omar_b1_[a-z0-9_]*)['"]/g)].map(x => x[1]));
for (const k of ['omar_b1_trainer_v1', 'omar_b1_w1', 'omar_b1_w2', 'omar_b1_backup_v1', 'omar_b1_fulltest_v1', 'omar_b1_voice']) if (!keys.has(k)) bad('page', 'storage key missing: ' + k);
if (!html.includes('Approximate practice estimate - not an official Cambridge score.')) bad('page', 'the estimate label is missing');
if ((html.match(/Cambridge/g) || []).length > 6) bad('page', 'the word "Cambridge" is used more often than the disclaimer and the estimate label need');
if (/localStorage\.(clear|removeItem|key)\b/.test(html)) bad('page', 'must not clear or walk localStorage');
if (!/<meta name="robots" content="noindex">/.test(html)) bad('page', 'robots noindex missing');
if (/<(script|link|img)[^>]+(src|href)=["']https?:/i.test(html)) bad('page', 'external dependency found');

if (fails.length) { console.error(fails.map(f => 'FAIL  ' + f).join('\n')); console.error(`\n${fails.length} problem(s).`); process.exit(1); }
console.log(`${sets} sets, ${questions} scored questions (${audited.questions} with evidence and reasons checked), ${checked.marking} Listening Part 3 marking cases.\nAll B1 content checks passed.`);
