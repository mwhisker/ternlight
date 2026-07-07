#!/usr/bin/env node
// Downloads the STS Benchmark English test split (1379 human-scored sentence
// pairs) so :demo stsb and :calibrate have real data to run against.
//
// Source: https://github.com/PhilipMay/stsb-multi-mt (English original of the
// STS Benchmark, https://ixa2.si.ehu.eus/stswiki/index.php/STSbenchmark).
// Scores are CC BY-SA 4.0; see that repo's LICENSE for source-text terms.
// Not checked into this repo — fetched on demand, like the corpora under
// eval/quality/corpus/ are derived from cached training data rather than committed raw.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const URL = 'https://raw.githubusercontent.com/PhilipMay/stsb-multi-mt/main/data/stsb-en-test.csv';
const OUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'corpora');
const OUT_FILE = path.join(OUT_DIR, 'stsb-en-test.csv');

const res = await fetch(URL);
if (!res.ok) throw new Error(`fetch failed: ${res.status} ${res.statusText}`);
const text = await res.text();

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT_FILE, text);
console.log(`wrote ${OUT_FILE} (${text.split('\n').filter(Boolean).length} pairs)`);
