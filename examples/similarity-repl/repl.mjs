#!/usr/bin/env node
// Interactive REPL for exploring ternlight's idea of "same meaning".
//
// Type any sentence to rank it against the in-memory corpus.
// Type :help for commands. No document base, no network required for the
// built-in demos — everything runs on-CPU in this process.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import * as ternBase from '@ternlight/base';
import * as ternMini from '@ternlight/mini';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// Two model tiers, same API. base = 7 MB wire / quality tier, mini = 5 MB / fast
// tier. Every query shows both; :engine picks which one drives sort order.
const ENGINES = {
  base: { mod: ternBase, label: 'base (7MB, quality tier)' },
  mini: { mod: ternMini, label: 'mini (5MB, small/fast tier)' },
};
let activeEngine = 'base';
const otherOf = (name) => (name === 'base' ? 'mini' : 'base');

// Real corpus already shipped in this repo for the project's own quality
// eval — 100 real MS MARCO-style user queries, no download required.
const MSMARCO_PATH = path.join(HERE, '..', '..', 'eval', 'quality', 'corpus', 'spearman_smoke_1k.json');

// STS Benchmark (English) — human-scored sentence pairs, fetched on demand
// via scripts/fetch-stsb.mjs (not checked in; see that script for source/license).
const STSB_PATH = path.join(HERE, 'corpora', 'stsb-en-test.csv');

const DEMOS = {
  cases: [
    'I forgot my password and cannot log in',
    'How do I reset my account credentials?',
    'My invoice shows the wrong billing address',
    'I want a refund for my last order',
    'The mobile app crashes when I open settings',
    'Please cancel my subscription at the end of the month',
    'Where can I download my previous statements?',
    'The delivery arrived damaged and needs replacing',
    'I was charged twice for the same purchase',
    'How do I add a new user to my team account?',
  ],
  accounts: [
    'International Business Machines', 'IBM',
    'Delta Air Lines', 'Delta Faucet Company',
    'Acme Corporation', 'ACME Corp.',
    'United Parcel Service', 'UPS',
    'General Motors', 'General Electric',
    'Procter & Gamble', 'P&G',
    'Johnson & Johnson', 'J&J',
    'International Consolidated Airlines Group', 'IAG',
    'Hewlett-Packard', 'HP Inc.',
    '3M Company', 'Minnesota Mining and Manufacturing Company',
    'AT&T Inc.', 'American Telephone and Telegraph Company',
    'FedEx Corporation', 'Federal Express',
    'Alphabet Inc.', 'Google LLC',
    'Meta Platforms', 'Facebook Inc.',
    'Wells Fargo & Company', 'Wells Fargo Bank',
  ],
};

// corpus entries: { text, vecs: { base?, mini? } } — embeddings are computed
// lazily per engine so switching/comparing doesn't force a full re-embed.
let corpus = [];

function addToCorpus(texts) {
  for (const text of texts) {
    if (corpus.some((e) => e.text === text)) continue;
    corpus.push({ text, vecs: {} });
  }
}

function vecFor(entry, engineName) {
  if (!entry.vecs[engineName]) entry.vecs[engineName] = ENGINES[engineName].mod.embed(entry.text);
  return entry.vecs[engineName];
}

function bar(sim) {
  // similarity is in [-1, 1]; in practice ~[0, 1] for natural text
  const width = Math.round(Math.max(0, sim) * 30);
  return '█'.repeat(width).padEnd(30, '·');
}

function rank(query) {
  if (corpus.length === 0) {
    console.log('Corpus is empty. Use :add <sentence> or :demo cases | :demo accounts | :demo msmarco | :demo stsb');
    return;
  }
  const primary = activeEngine;
  const secondary = otherOf(primary);
  const qPrimary = ENGINES[primary].mod.embed(query);

  const scored = corpus
    .map((e) => ({ e, sim: ENGINES[primary].mod.cosineSim(qPrimary, vecFor(e, primary)) }))
    .sort((a, b) => b.sim - a.sim);
  const top = scored.slice(0, 15);

  const qSecondary = ENGINES[secondary].mod.embed(query);
  console.log(`\n  query: "${query}"  (top ${top.length} of ${scored.length}, sorted by ${primary})\n`);
  for (const { e, sim } of top) {
    const simOther = ENGINES[secondary].mod.cosineSim(qSecondary, vecFor(e, secondary));
    console.log(`  ${sim.toFixed(3).padStart(6)}  ${bar(sim)}  [${secondary} ${simOther.toFixed(3).padStart(6)}]  ${e.text}`);
  }
  console.log();
}

function compare(input) {
  const parts = input.split('::').map((s) => s.trim());
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    console.log('Usage: :cmp first sentence :: second sentence');
    return;
  }
  console.log(`\n  "${parts[0]}"  vs  "${parts[1]}"\n`);
  for (const name of ['base', 'mini']) {
    const { mod } = ENGINES[name];
    const sim = mod.cosineSim(mod.embed(parts[0]), mod.embed(parts[1]));
    console.log(`  ${name.padEnd(4)}  ${sim.toFixed(3).padStart(6)}  ${bar(sim)}`);
  }
  console.log();
}

// ── Generic dataset loading ──────────────────────────────────────────────────

// Minimal RFC4180-ish CSV line splitter: handles quoted fields with embedded
// commas and doubled-quote escapes ("" -> "). Good enough for STS-B-style data.
function parseCsvLine(line) {
  const fields = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      fields.push(field);
      field = '';
    } else {
      field += c;
    }
  }
  fields.push(field);
  return fields;
}

function parseStsbCsv(text) {
  const pairs = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const fields = parseCsvLine(line);
    if (fields.length < 3) continue;
    const score = parseFloat(fields[fields.length - 1]);
    const s2 = fields[fields.length - 2];
    const s1 = fields.slice(0, fields.length - 2).join(',');
    if (Number.isNaN(score) || !s1 || !s2) continue;
    pairs.push({ s1, s2, score });
  }
  return pairs;
}

function loadTextsFromFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const raw = fs.readFileSync(filePath, 'utf8');
  if (ext === '.json') {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) throw new Error('expected a JSON array of strings or {text} objects');
    return data.map((item) => (typeof item === 'string' ? item : item.text)).filter(Boolean);
  }
  if (ext === '.csv') {
    const pairs = parseStsbCsv(raw);
    const seen = new Set();
    const out = [];
    for (const { s1, s2 } of pairs) {
      if (!seen.has(s1)) { seen.add(s1); out.push(s1); }
      if (!seen.has(s2)) { seen.add(s2); out.push(s2); }
    }
    return out;
  }
  // plain text: one entry per non-empty line
  return raw.split('\n').map((l) => l.trim()).filter(Boolean);
}

function demoMsmarco() {
  if (!fs.existsSync(MSMARCO_PATH)) {
    console.log(`Not found: ${MSMARCO_PATH}`);
    return;
  }
  const items = JSON.parse(fs.readFileSync(MSMARCO_PATH, 'utf8'));
  addToCorpus(items.map((it) => it.text));
  console.log(`Loaded ${items.length} real MS MARCO queries (repo eval corpus). Corpus has ${corpus.length} entries.`);
}

function demoStsb() {
  if (!fs.existsSync(STSB_PATH)) {
    console.log(`Not found: ${STSB_PATH}\nRun: node scripts/fetch-stsb.mjs   (downloads the STS Benchmark English test split)`);
    return;
  }
  const texts = loadTextsFromFile(STSB_PATH);
  addToCorpus(texts);
  console.log(`Loaded ${texts.length} unique sentences from STS Benchmark. Corpus has ${corpus.length} entries.`);
}

// ── Calibration against human gold scores (STS Benchmark) ──────────────────
// Same rank-correlation math as eval/quality/spearman.js, applied to human
// scores instead of a teacher model's embeddings.

function ranks(arr) {
  const n = arr.length;
  const idx = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k][1]] = avg;
    i = j + 1;
  }
  return r;
}

function pearson(x, y) {
  const n = x.length;
  let sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { sx += x[i]; sy += y[i]; }
  const mx = sx / n, my = sy / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    const ax = x[i] - mx, ay = y[i] - my;
    num += ax * ay; dx += ax * ax; dy += ay * ay;
  }
  return num / Math.sqrt(dx * dy);
}

function spearman(x, y) { return pearson(ranks(x), ranks(y)); }

function calibrate(argPath) {
  const filePath = argPath ? path.resolve(argPath) : STSB_PATH;
  if (!fs.existsSync(filePath)) {
    console.log(`Not found: ${filePath}\nRun: node scripts/fetch-stsb.mjs   (or pass :calibrate <path-to-csv>)`);
    return;
  }
  const pairs = parseStsbCsv(fs.readFileSync(filePath, 'utf8'));
  if (pairs.length === 0) {
    console.log('No pairs parsed. Expected CSV rows: sentence1,sentence2,gold_score');
    return;
  }

  console.log(`\n  calibrated against: ${path.relative(process.cwd(), filePath)}`);
  console.log(`  pairs:              ${pairs.length}\n`);

  const results = {};
  for (const name of ['base', 'mini']) {
    const { mod } = ENGINES[name];
    const vecCache = new Map();
    const vec = (s) => {
      if (!vecCache.has(s)) vecCache.set(s, mod.embed(s));
      return vecCache.get(s);
    };
    const rows = pairs.map(({ s1, s2, score }) => ({ s1, s2, gold: score, model: mod.cosineSim(vec(s1), vec(s2)) }));
    const rho = spearman(rows.map((r) => r.gold), rows.map((r) => r.model));
    results[name] = { rows, rho };
    console.log(`  spearman(${name.padEnd(4)} vs human gold): ${rho.toFixed(4)}`);
  }
  console.log(`  delta (base - mini):              ${(results.base.rho - results.mini.rho).toFixed(4)}`);
  console.log(`  (README's teacher-fidelity claim: base 0.844 vs mini 0.820 — this measures agreement with\n   human judgments directly, so the numbers won't match exactly, but the ordering should.)\n`);

  const byGoldDesc = [...results.base.rows].sort((a, b) => b.gold - a.gold);
  console.log('  highest-gold-similarity pairs (base / mini model scores):');
  for (const r of byGoldDesc.slice(0, 3)) {
    const rMini = results.mini.rows.find((x) => x.s1 === r.s1 && x.s2 === r.s2);
    console.log(`    gold=${r.gold.toFixed(2)}  base=${r.model.toFixed(3)}  mini=${rMini.model.toFixed(3)}  "${r.s1}" / "${r.s2}"`);
  }
  console.log('  lowest-gold-similarity pairs (base / mini model scores):');
  for (const r of byGoldDesc.slice(-3).reverse()) {
    const rMini = results.mini.rows.find((x) => x.s1 === r.s1 && x.s2 === r.s2);
    console.log(`    gold=${r.gold.toFixed(2)}  base=${r.model.toFixed(3)}  mini=${rMini.model.toFixed(3)}  "${r.s1}" / "${r.s2}"`);
  }
  console.log();
}

function help() {
  console.log(`
  Type any sentence to rank it against the current corpus.

  :engine [base|mini]      show/switch which tier drives ranking & sort order (both scores always shown)
  :add <sentence>          add a sentence to the corpus
  :cmp <a> :: <b>          similarity of two sentences directly, both engines (no corpus needed)
  :demo cases              load sample support-case sentences
  :demo accounts           load sample company names + real aliases (see how names behave!)
  :demo msmarco            load 100 real queries already shipped in this repo's own eval corpus
  :demo stsb               load ~2.5k unique sentences from STS Benchmark (run fetch-stsb.mjs first)
  :load <path>             load a corpus from a local .json (array of strings/{text}), .csv (STS-B style pairs), or .txt (one per line)
  :calibrate [path.csv]    Spearman correlation vs human gold scores, base AND mini side by side (default: STS Benchmark)
  :list                    show the current corpus
  :clear                   empty the corpus
  :help                    this help
  :quit                    exit (Ctrl+C / Ctrl+D also work)

  Reading scores: >0.7 near-paraphrase · 0.5-0.7 related · <0.4 different topic.
  Calibrate thresholds on your own data before automating decisions.

  Larger real corpus: run "node scripts/fetch-stsb.mjs" once (downloads the
  STS Benchmark English test split, ~1400 human-scored sentence pairs), then
  ":demo stsb" or ":calibrate".
`);
}

function handle(line) {
  const input = line.trim();
  if (!input) return;

  if (input.startsWith(':')) {
    const [cmd] = input.split(/\s+/);
    const arg = input.slice(cmd.length).trim();
    switch (cmd) {
      case ':engine':
        if (!arg) {
          console.log(`Active: ${activeEngine}`);
          for (const name of ['base', 'mini']) console.log(`  ${name.padEnd(4)}  ${ENGINES[name].label}  —  ${ENGINES[name].mod.engineInfo()}`);
          return;
        }
        if (!ENGINES[arg]) return console.log(`Unknown engine "${arg}". Use base or mini.`);
        activeEngine = arg;
        console.log(`Active engine: ${activeEngine} (${ENGINES[activeEngine].label})`);
        return;
      case ':add':
        if (!arg) return console.log('Usage: :add <sentence>');
        addToCorpus([arg]);
        console.log(`Added. Corpus has ${corpus.length} entries.`);
        return;
      case ':cmp':
        return compare(arg);
      case ':demo':
        if (arg === 'msmarco') return demoMsmarco();
        if (arg === 'stsb') return demoStsb();
        if (!DEMOS[arg]) return console.log(`Unknown demo "${arg}". Available: ${Object.keys(DEMOS).join(', ')}, msmarco, stsb`);
        addToCorpus(DEMOS[arg]);
        console.log(`Loaded "${arg}" demo. Corpus has ${corpus.length} entries.`);
        return;
      case ':load':
        if (!arg) return console.log('Usage: :load <path-to-.json|.csv|.txt>');
        try {
          const texts = loadTextsFromFile(path.resolve(arg));
          addToCorpus(texts);
          console.log(`Loaded ${texts.length} texts from ${arg}. Corpus has ${corpus.length} entries.`);
        } catch (err) {
          console.log(`Failed to load ${arg}: ${err.message}`);
        }
        return;
      case ':calibrate':
        return calibrate(arg || null);
      case ':list':
        if (corpus.length === 0) return console.log('Corpus is empty.');
        corpus.forEach((e, i) => console.log(`  ${String(i + 1).padStart(4)}. ${e.text}`));
        return;
      case ':clear':
        corpus = [];
        console.log('Corpus cleared.');
        return;
      case ':help':
        return help();
      case ':quit':
      case ':exit':
        process.exit(0);
      default:
        console.log(`Unknown command ${cmd}. Try :help`);
        return;
    }
  }

  rank(input);
}

console.log('ternlight similarity REPL');
console.log(`  base  (7MB, quality tier): ${ternBase.engineInfo()}`);
console.log(`  mini  (5MB, small/fast):   ${ternMini.engineInfo()}`);
console.log(`Active engine: ${activeEngine}. Every query shows both scores; use :engine to switch the primary/sort one.`);
console.log('Loaded "cases" demo corpus. Type a sentence to see what matches, or :help for commands.\n');
addToCorpus(DEMOS.cases);

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
rl.prompt();
rl.on('line', (line) => {
  try {
    handle(line);
  } catch (err) {
    console.error(`Error: ${err.message}`);
  }
  rl.prompt();
});
rl.on('close', () => process.exit(0));
