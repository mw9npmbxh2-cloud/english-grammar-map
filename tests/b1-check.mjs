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
  const pure = new Function(mk[1] + '\nreturn {sentences:sentences,arHtml:arHtml,writeChecks:writeChecks,words:words,cleanRec:cleanRec,backupKeys:backupKeys,backupMake:backupMake,backupRead:backupRead,backupSummary:backupSummary};')();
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
    if (allow.join() !== 'omar_b1_trainer_v1,omar_b1_fulltest_v1,omar_b1_w1,omar_b1_w2,omar_b1_w_w1-b,omar_b1_s_s2-a') bad('backup', 'allowlist is wrong: ' + allow.join());
    const rec = JSON.stringify({ v: 2, sets: { 'r4-a': { first: { score: 4, max: 5, at: 1 } }, 'w1-a': { done: 3 } } });
    const stored = { omar_b1_trainer_v1: rec, omar_b1_w1: 'Hi Ms Noura,\n', 'omar_b1_s_s2-a': '', grammar_map_v2: '{"secret":1}', omar_b1_backup_v1: '{}' };
    const made = pure.backupMake(allow, k => (k in stored ? stored[k] : null), Date.UTC(2026, 11, 6, 12));
    if (made.app !== 'b1-practice' || made.format !== 1 || made.exportedAt !== '2026-12-06T12:00:00.000Z') bad('backup', 'export header is wrong');
    if (Object.keys(made.keys).join() !== 'omar_b1_trainer_v1,omar_b1_w1,omar_b1_s_s2-a' || made.keys.omar_b1_trainer_v1 !== rec) bad('backup', 'export holds the wrong keys: ' + Object.keys(made.keys).join());
    if (/grammar_map|omar_b1_backup_v1/.test(JSON.stringify(made))) bad('backup', 'export holds a key that is not on the allowlist');
    const back = pure.backupRead(JSON.stringify(made), allow);
    if (!back.ok || JSON.stringify(back.keys) !== JSON.stringify(made.keys) || back.skipped.length) bad('backup', 'a file made by export is not read back exactly');
    const file = (keys, extra) => JSON.stringify(Object.assign({ app: 'b1-practice', format: 1, exportedAt: 'x', keys }, extra || {}));
    const mixed = pure.backupRead(file({ grammar_map_v2: '{"hacked":1}', omar_b1_w2: 'text', other: 'x', omar_b1_backup_v1: '{}', omar_b1_w1: 5 }), allow);
    if (!mixed.ok || Object.keys(mixed.keys).join() !== 'omar_b1_w2' || mixed.skipped.length !== 4) bad('backup', 'keys that are not on the allowlist must be ignored: ' + JSON.stringify(mixed));
    const refuse = [['', 'empty'], ['not json', 'not JSON'], ['[]', 'array'], ['null', 'null'], ['{"app":"other","format":1,"keys":{}}', 'other app'], [file({}, { format: 2 }), 'other format'],
      [JSON.stringify({ app: 'b1-practice', format: 1 }), 'no keys'], [file([]), 'keys is a list'], [file({}), 'no data'], [file({ grammar_map_v2: '{}' }), 'only a foreign key'],
      [file({ omar_b1_trainer_v1: 'x' }), 'record not JSON'], [file({ omar_b1_trainer_v1: '{"v":1,"sets":{}}' }), 'old record version'], [file({ omar_b1_trainer_v1: '{"v":2,"sets":{"a":{"first":{"score":9,"max":5,"at":1}}}}' }), 'impossible score'],
      [file({ omar_b1_trainer_v1: rec, omar_b1_fulltest_v1: '[]' }), 'damaged full test record'], [file({ omar_b1_w1: 'x'.repeat(200001) }), 'text too long'], ['x'.repeat(3000001), 'file too big']];
    for (const [t, what] of refuse) { const r = pure.backupRead(t, allow); if (r.ok || typeof r.error !== 'string' || !r.error) bad('backup', 'an invalid file is accepted: ' + what); }
    if (pure.backupSummary({ omar_b1_trainer_v1: rec, omar_b1_w1: 'a', omar_b1_w2: ' ', 'omar_b1_s_s2-a': 'b' }) !== 'practice record (2 sets), 1 writing draft, 1 speaking note') bad('backup', 'summary is wrong: ' + pure.backupSummary({ omar_b1_trainer_v1: rec, omar_b1_w1: 'a', omar_b1_w2: ' ', 'omar_b1_s_s2-a': 'b' }));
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
if (/grammar_map/.test(html)) bad('page', 'must not mention the Grammar Map storage key');
const keys = new Set([...html.matchAll(/['"](omar_b1_[a-z0-9_]*)['"]/g)].map(x => x[1]));
for (const k of ['omar_b1_trainer_v1', 'omar_b1_w1', 'omar_b1_w2', 'omar_b1_backup_v1']) if (!keys.has(k)) bad('page', 'storage key missing: ' + k);
if (/localStorage\.(clear|removeItem|key)\b/.test(html)) bad('page', 'must not clear or walk localStorage');
if (!/<meta name="robots" content="noindex">/.test(html)) bad('page', 'robots noindex missing');
if (/<(script|link|img)[^>]+(src|href)=["']https?:/i.test(html)) bad('page', 'external dependency found');

if (fails.length) { console.error(fails.map(f => 'FAIL  ' + f).join('\n')); console.error(`\n${fails.length} problem(s).`); process.exit(1); }
console.log(`${sets} sets, ${questions} scored questions (${audited.questions} with evidence and reasons checked), ${checked.marking} Listening Part 3 marking cases.\nAll B1 content checks passed.`);
