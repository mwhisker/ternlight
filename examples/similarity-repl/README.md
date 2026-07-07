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
support-case sentences is preloaded):

```
> cant sign into my account

  0.582  █████████████████·············  How do I reset my account credentials?
  0.523  ████████████████··············  I forgot my password and cannot log in
  0.440  █████████████·················  How do I add a new user to my team account?
  0.280  ████████······················  Please cancel my subscription at the end of the month
  ...
```

## Commands

| Command | Effect |
|---|---|
| `<any text>` | rank it against the current corpus |
| `:add <sentence>` | add a sentence to the corpus |
| `:cmp <a> :: <b>` | similarity of two sentences directly, no corpus needed |
| `:demo cases` | load sample support-case sentences |
| `:demo accounts` | load sample company names |
| `:list` / `:clear` | show / empty the corpus |
| `:help` / `:quit` | help / exit |

## Reading the scores

Cosine similarity of two unit vectors: **> 0.7** near-paraphrase,
**0.5–0.7** clearly related, **< 0.4** different topic. Calibrate a
threshold on your own data before automating any decision on it.

Try `:demo accounts` and query `IBM Corporation` — string-overlapping names
score high, but the model has no aliasing knowledge ("UPS" vs "United Parcel
Service" scores low). Sentence embeddings suit prose similarity, not
entity/name matching.
