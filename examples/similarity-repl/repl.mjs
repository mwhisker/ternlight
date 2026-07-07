#!/usr/bin/env node
// Interactive REPL for exploring ternlight's idea of "same meaning".
//
// Type any sentence to rank it against the in-memory corpus.
// Type :help for commands. No document base, no network — everything
// runs on-CPU in this process.

import readline from 'node:readline';
import { embed, cosineSim, engineInfo } from '@ternlight/base';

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
    'International Business Machines',
    'IBM',
    'Delta Air Lines',
    'Delta Faucet Company',
    'Acme Corporation',
    'ACME Corp.',
    'United Parcel Service',
    'UPS',
    'General Motors',
    'General Electric',
  ],
};

// corpus entries: { text, vec }
let corpus = [];

function addToCorpus(texts) {
  for (const text of texts) {
    if (corpus.some((e) => e.text === text)) continue;
    corpus.push({ text, vec: embed(text) });
  }
}

function bar(sim) {
  // similarity is in [-1, 1]; in practice ~[0, 1] for natural text
  const width = Math.round(Math.max(0, sim) * 30);
  return '█'.repeat(width).padEnd(30, '·');
}

function rank(query) {
  if (corpus.length === 0) {
    console.log('Corpus is empty. Use :add <sentence> or :demo cases | :demo accounts');
    return;
  }
  const q = embed(query);
  const scored = corpus
    .map((e) => ({ text: e.text, sim: cosineSim(q, e.vec) }))
    .sort((a, b) => b.sim - a.sim);
  console.log(`\n  query: "${query}"\n`);
  for (const { text, sim } of scored) {
    console.log(`  ${sim.toFixed(3)}  ${bar(sim)}  ${text}`);
  }
  console.log();
}

function compare(input) {
  const parts = input.split('::').map((s) => s.trim());
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    console.log('Usage: :cmp first sentence :: second sentence');
    return;
  }
  const sim = cosineSim(embed(parts[0]), embed(parts[1]));
  console.log(`\n  ${sim.toFixed(3)}  ${bar(sim)}\n  "${parts[0]}"  vs  "${parts[1]}"\n`);
}

function help() {
  console.log(`
  Type any sentence to rank it against the current corpus.

  :add <sentence>          add a sentence to the corpus
  :cmp <a> :: <b>          similarity of two sentences directly (no corpus needed)
  :demo cases              load sample support-case sentences
  :demo accounts           load sample company names (see how names behave!)
  :list                    show the current corpus
  :clear                   empty the corpus
  :help                    this help
  :quit                    exit (Ctrl+C / Ctrl+D also work)

  Reading scores: >0.7 near-paraphrase · 0.5-0.7 related · <0.4 different topic.
  Calibrate thresholds on your own data before automating decisions.
`);
}

function handle(line) {
  const input = line.trim();
  if (!input) return;

  if (input.startsWith(':')) {
    const [cmd, ...rest] = input.split(/\s+/);
    const arg = input.slice(cmd.length).trim();
    switch (cmd) {
      case ':add':
        if (!arg) return console.log('Usage: :add <sentence>');
        addToCorpus([arg]);
        console.log(`Added. Corpus has ${corpus.length} entries.`);
        return;
      case ':cmp':
        return compare(arg);
      case ':demo':
        if (!DEMOS[arg]) return console.log(`Unknown demo "${arg}". Available: ${Object.keys(DEMOS).join(', ')}`);
        addToCorpus(DEMOS[arg]);
        console.log(`Loaded "${arg}" demo. Corpus has ${corpus.length} entries.`);
        return;
      case ':list':
        if (corpus.length === 0) return console.log('Corpus is empty.');
        corpus.forEach((e, i) => console.log(`  ${String(i + 1).padStart(3)}. ${e.text}`));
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

console.log(`ternlight similarity REPL — ${engineInfo()}`);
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
