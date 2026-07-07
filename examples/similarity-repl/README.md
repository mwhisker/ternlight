# similarity-repl

An interactive terminal REPL for exploring what ternlight considers
semantically similar — no document base, no network, nothing to connect.
Everything runs on-CPU in the Node process.

```bash
cd examples/similarity-repl
npm install
npm start
```

Type any sentence to rank it against the in-memory corpus (a sample set of
support-case sentences is preloaded). Both model tiers are loaded — `base`
(7 MB, quality) and `mini` (5 MB, small/fast) — and every query shows both;
the bracketed number is the non-active engine's score for the same entry:

```
> cant sign into my account

  0.582  █████████████████·············  [mini  0.571]  How do I reset my account credentials?
  0.523  ████████████████··············  [mini  0.412]  I forgot my password and cannot log in
  0.440  █████████████·················  [mini  0.447]  How do I add a new user to my team account?
  0.280  ████████······················  [mini  0.252]  Please cancel my subscription at the end of the month
  ...
```

## Commands

| Command | Effect |
|---|---|
| `<any text>` | rank it against the current corpus (top 15 shown, both engines' scores) |
| `:engine [base\|mini]` | show or switch which tier drives ranking/sort order — both scores are always shown regardless |
| `:add <sentence>` | add a sentence to the corpus |
| `:cmp <a> :: <b>` | similarity of two sentences directly with both engines, no corpus needed |
| `:demo cases` | load sample support-case sentences |
| `:demo accounts` | load sample company names + real aliases |
| `:demo msmarco` | load 100 real queries already shipped in this repo's own eval corpus — zero download |
| `:demo stsb` | load ~2.5k unique sentences from the STS Benchmark (run the fetch script first, see below) |
| `:load <path>` | load your own corpus from a `.json` (array of strings or `{text}` objects), `.csv` (STS-B-style pairs), or `.txt` (one sentence per line) |
| `:calibrate [path.csv]` | Spearman correlation of model similarity vs. human gold scores, **for both engines side by side** (defaults to the STS Benchmark) |
| `:list` / `:clear` | show / empty the corpus |
| `:help` / `:quit` | help / exit |

## Comparing base (7 MB) vs. mini (5 MB)

Both tiers share the same API and both output 384-dim vectors, so they're
directly comparable. Nothing to configure — both are loaded at startup, and
every ranked result and `:cmp` shows both scores. `:engine` only changes
which one determines *sort order*; the corpus doesn't need reloading when you
switch since embeddings are cached per engine, per sentence.

For a quantitative comparison rather than eyeballing individual queries, run
`:calibrate` (see below) — it reports each tier's Spearman correlation
against 1379 human similarity judgments, e.g. on one run: `base 0.7943` vs.
`mini 0.7533`, the same direction as the project's own claimed teacher-fidelity
numbers (0.844 vs. 0.820). Note `:calibrate` embeds ~2700 unique sentences
with *both* engines, so it takes something like a minute.

## Testing against a larger, real corpus

Two options that don't require finding your own dataset:

**Zero-setup (100 sentences):** `:demo msmarco` loads real MS MARCO-style
queries already shipped in this repo at
`eval/quality/corpus/spearman_smoke_1k.json` — no network needed.

**Larger, with ground truth (~2.5k sentences, human-scored):**

```bash
node scripts/fetch-stsb.mjs   # downloads STS Benchmark English test split (once)
```

then in the REPL:

```
:demo stsb                    # 2552 unique sentences to query against
:calibrate                    # Spearman correlation vs. 1379 human similarity judgments
```

`:calibrate` is the rigorous version of eyeballing rankings — it embeds every
sentence pair from the [STS Benchmark](https://ixa2.si.ehu.eus/stswiki/index.php/STSbenchmark)
(via the [stsb-multi-mt](https://github.com/PhilipMay/stsb-multi-mt) mirror;
scores are CC BY-SA 4.0, see that repo for source-text licensing), scores
each pair with `cosineSim`, and reports the Spearman rank correlation against
the human gold scores — the same metric this repo's own
`eval/quality/spearman.js` uses, just against human judgments instead of a
teacher model. On a fresh run this scored **ρ ≈ 0.79** against 1379 pairs,
consistent with the general-prose quality the project claims.

To try any other open dataset (Quora Question Pairs, AG News, your own
export), download it and point `:load` at it — plain text or JSON works out
of the box; STS-B-style `sentence1,sentence2,score` CSVs are auto-detected
and reduced to their unique sentences.

## Reading the scores

Cosine similarity of two unit vectors: **> 0.7** near-paraphrase,
**0.5–0.7** clearly related, **< 0.4** different topic. Calibrate a
threshold on your own data before automating any decision on it.

Try `:demo accounts` and query `IBM Corporation` — string-overlapping names
score high, but the model has no aliasing knowledge ("UPS" vs "United Parcel
Service" scores low). Sentence embeddings suit prose similarity, not
entity/name matching.
