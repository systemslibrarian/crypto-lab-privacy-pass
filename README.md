# Privacy Pass

## What It Is

An in-browser teaching demo of RFC 9578 token type `0x0001`: VOPRF(P-384, SHA-384). It performs real P-384 group arithmetic and RFC 9380 hash-to-curve through `@noble/curves`, while the blind, evaluation, DLEQ proof, finalization, token construction, and private redemption checks are visible in this repository. It is not production crypto: it has no HTTP transport, attester, rate-limit deployment model, key-consistency protocol, batching, or server-side protection.

A Challenge at the end of the page lets you write your own Python program that reads the pooled ledgers of the issuer and the origin and says which client redeemed a token.

## Exhibits

1. Issue a token to watch the client blind its token input, the issuer evaluate it, and the client reject or accept the DLEQ proof before finalizing.
2. Redeem the token at a separate origin. The origin recomputes the VOPRF output with the issuer key and rejects a reused nonce in the browser-session spent set. Both outcomes render green: the page compares the origin's decision against the one the protocol requires (first presentation accepted, every later one refused) and reserves the alarm colour for the origin disagreeing with that, so the refusal reads as the mechanism working rather than as a failure.
3. Pool the issuer and origin ledgers. Under a shared issuer key, correct blinding prevents the direct token-input point comparison from linking issuance to redemption. This test excludes timing and network metadata; choosing `BROKEN: remove blinding` makes the matching input point visible and triggers an alarm.
4. Choose `BROKEN: per-client published key` to publish a different issuer key to each client in the fixture, and size that fixture with the client-roster control — two, three, or four clients. Every DLEQ proof verifies and every token redeems, but a colluding issuer and origin can partition the redemptions by key id, and the link map draws one line per key bucket at whichever size is running.
5. Choose `BROKEN: unpublished issuer key` to have the issuer answer under a key it never published. The DLEQ proof is valid under the issuer's own key and worthless against the published one, so the careful client aborts before finalizing, and the sub-panel shows the origin refusing the token a client that verified against the responding key would have kept.
6. Challenge: write a Python program that links a redeemed token to one of two clients, and measure how often it is right.

## Challenge: Link a Token to a Client

The Challenge has two exercises. In every game, Alice and Bob each get one token, and a fair coin (the hidden bit) decides which of them redeems a token at the origin. The student writes `def adversary(oracle) -> int` and returns 0 for Alice or 1 for Bob. A game is won when the answer equals the hidden bit. Every game makes new issuer keys, new nonces and new tokens, and it uses the lab's own `Client`, `Issuer` and `Origin`.

| Exercise | What the lab does | Predicted success |
| --- | --- | --- |
| Broken issuance | a fair coin picks one of two broken modes: the blind is always 1 (`unblinded`), or each client gets a different public key (`per-client-key`) | 100% for the worked solution, 75% for a program that attacks only one of the two modes, 50% for a guess |
| Private issuance | every request has a new random blind, and both clients have the same public key | 50% for every program that uses only the two ledgers |

`oracle.ledgers()` may be called once per game. It returns the mode, the issuer's two records (client name, public key and `TokenRequest`) and the redeemed token from the origin. `oracle.hash_to_group(token_input)` takes the first 98 bytes of a token and returns their input point: the point on P-384 before the client multiplies it by the blind. It is a public calculation without a secret, and it may be called 8 times per game. An exception, more calls than allowed, an answer other than 0 or 1, or a timeout is an error. It is never counted as a win or a loss.

The 50% for private issuance is a statement about these two ledgers only. For every token and every request there is exactly one blind that connects them, and all blinds are equally likely. The time of a request, network addresses and other traces are not part of the game. The lab also does not show how clients can check that they all got the same public key.

The student's Python runs in a separate frame inside the page. The file `privacy-pass-python-kit.zip` contains the same games for Python 3.10 or newer, without any other package: starters, worked solutions and `run_game.py`. Its curve arithmetic is a separate small Python version for this classroom game only. The page's game and the kit are both tested against the RFC 9578 vectors and against six games calculated with a third library, [CIRCL](https://github.com/cloudflare/circl). See [python/README.md](python/README.md).

## When to Use It

Use this to learn why Privacy Pass can convey an issuer's authorization without carrying an account identity into a different origin. Do not use this page as an implementation, interoperability target, or evidence that a deployment provides anonymity: deployment policy and key consistency are outside its scope.

## Live Demo

https://systemslibrarian.github.io/crypto-lab-privacy-pass/

Issue, redeem, replay, and deliberately break a token flow in one browser session. The three roles are local teaching objects, not network services.

## What Can Go Wrong

Removing the blind makes an issuer's input point directly comparable with a redemption. Skipping DLEQ verification lets an issuer evaluate under a different key than the one it published. A valid DLEQ proof for one client does not prove the issuer used that same key for every client; key consistency is deliberately not implemented here.

## Real-World Usage

Privacy Pass protocols support anonymous authorization tokens for applications such as challenge and abuse mitigation. RFC 9576 defines the architecture, RFC 9577 defines common token structures, and RFC 9578 defines this VOPRF token type. Type `0x0002` uses [Blind RSA](https://www.rfc-editor.org/rfc/rfc9474), is publicly verifiable, and is not implemented here.

## The Other Token Type: Blind RSA and √eNFS (2026)

Quantum computers already exist. A fault-tolerant quantum computer uses error correction to keep a calculation on track. It may still be too small or too slow to compromise real RSA keys. **Q-Day** for RSA is when a quantum computer can do that in a practical amount of time. The research below concerns a separate risk on ordinary computers.

RFC 9578 specifies two issuance types: `0x0001` VOPRF, privately verifiable and used by this lab, and `0x0002` Blind RSA, publicly verifiable (RFC 9578 §§8.2.1–8.2.2). Shea et al. name Apple Private Access Tokens, Fastly, Persona, Cloudflare, and iCloud Private Relay as Blind RSA deployments ([IACR ePrint 2026/2131, §7.2](https://eprint.iacr.org/2026/2131.pdf)).

Blind RSA exposes an issuer as a raw RSA oracle on blinded values. Attack queries are indistinguishable from honest issuance queries, providing the phase-1 access required by √eNFS. Lysyanskaya proved RSABSSA secure under one-more RSA, but the paper argues that assumption does not model this delayed-target RSA attack ([RFC 9474 §7](https://www.rfc-editor.org/rfc/rfc9474#section-7); [ePrint §7.2](https://eprint.iacr.org/2026/2131.pdf)). The measured 1024-bit result took 1,380 CPU core-years over five months and made `2^32` oracle queries. Separately, the paper extrapolates that at 2048 bits the attack needs about `2^90` computation and `2^43` queries: roughly `2^38` CAPTCHAs at 30 tokens each. Cloudflare's more than `2^43` total HTTP requests per day are an infrastructure comparison, not available Blind RSA signing queries. The paper's hypothetical scale calculation assumes Apple's one-per-minute limit: about 17 million years for one device, and the paper then gives 2.3 days across the 2.3 billion active Apple devices it cites. Both are quoted as published: 17 million years divided by 2.3 billion devices is nearer 2.7 days, so the 2.3 is the paper's figure, not a recomputation. Persona's per-call price gives a hypothetical estimate of about $13 trillion. Key-rotation epochs range from hours to weeks (ePrint §7.2).

The paper's mitigations are frequent key rotation in the short term, larger keys in the medium term, and zero-knowledge proofs or post-quantum schemes in the long term. Use the VOPRF type when public verifiability is unnecessary. This lab does not run the attack: its VOPRF path is not an RSA oracle, so √eNFS does not apply to it. See the [Crypto Lab RSA Forge √eNFS section](https://systemslibrarian.github.io/crypto-lab-rsa-forge/#oracle-without-factoring) for the adjacent RSA demo.

## How to Run Locally

```bash
npm ci
npm run dev
```

## Build & Verify

```bash
npm test
npm run build
npx playwright install chromium
npm run test:a11y
npm run test:challenge-mutations
```

`npm test` first runs the 16 tests of the Python kit and then the unit suite. `npm run test:challenge-mutations` makes 45 deliberate mistakes in the Challenge's game, one at a time, and requires the named test to notice each one. It saves the result in `mutation-evidence-challenge.json`.

The unit suite has 27 tests, and 11 of them cover the Challenge's game. It iterates the vector corpus in `src/kat/`: 3 RFC 9497 Appendix A.4.2 P-384 VOPRF vectors and 5 RFC 9578 Appendix A.1 type-`0x0001` issuance vectors. `vite.config.ts` measures that corpus and defines the counts the page prints, and **the gate re-counts the same corpus from `e2e/claims.spec.ts` and compares each printed part to it** — the total and both halves. That second half is what the sentence here used to assume: until 2026-09-22 the oracle checked only that the total the page published equalled the two numbers the page itself printed, which is true of any pair of numbers it chooses to print, so a literal in `src/kat/` survived that check even when it was WRONG — a literal 4 rendered "9 vectors: 4 RFC 9497 … + 5 RFC 9578" over three RFC 9497 vectors with every test green. Any count that disagrees with the vectors on disk now fails (`M20`). The unit suite also covers strict request, response, and token parsing and serialization; the live Client, Issuer, and Origin exchange those byte encodings rather than sharing protocol objects. It also covers batch proofs, value-derived linkability, proof failures, and replay rejection. The Playwright gate runs 34 tests from 31 declarations — the overflow check runs at two viewports, and the check of the finished Challenge at three — covering WCAG 2.1 A/AA on every reachable protocol state, arithmetic palette contrast, responsive overflow, complete rendered wire lengths, all three broken modes, visual link counts at two fixture sizes, the fail-closed abort, replay, verdict retirement, `[hidden]` behavior, verdict coverage, and the Challenge with real Python runs. The implementation follows [RFC 9497](https://www.rfc-editor.org/rfc/rfc9497), [RFC 9578](https://www.rfc-editor.org/rfc/rfc9578), and [RFC 9380](https://www.rfc-editor.org/rfc/rfc9380).

## Verdict Coverage

Every outcome this page renders carries a `data-verdict` marker and every number it renders
carries a `data-claim` marker, and `e2e/verdicts.spec.ts` derives coverage by walking the live
DOM rather than trusting a list. The walk is the denominator both coverage rules are applied
to, so it visits **every option of every control that changes what renders** — four modes, the
three client-roster sizes inside the mode they parameterise, four command buttons, and the
wire-values disclosure, whose contents do not render at all while it is closed. Per control, not
the cross-product. The Challenge is a component that many labs share. Its own output names start with
`student-`, and they show the result of a student's program, so the walk leaves out these names and
`e2e/challenge.spec.ts` tests them. Any other marker in the Challenge still counts, and so do the
rules for colours, words and numbers. Five checks run:

- every marker the page renders, in either family, must appear in `e2e/verdict-mutations.json`
  with a mutation that forced it false, and every marker the manifest claims must actually
  render. Measurements are in that loop on the same terms as verdicts: a rendered number with no
  mutation fails the build;
- nothing may carry verdict styling, verdict vocabulary, or an unmarked number in a result region
  — "verdict styling" is resolved from the `--good` / `--alarm` tokens at runtime, so an inline
  colour with no class is caught as well as a copied class, and a number is caught by unit
  (`1,632 B`, `52 bytes`) or as a bare integer, because a number does not look like a claim and is
  invisible to the other two detectors;
- every recorded kill must go through `e2e/expect-verdict.ts`, which asserts a marker's text, its
  `data-result` and the palette it paints itself in as ONE claim, and **must be observed doing so
  at runtime**. The helpers append every `(spec, test, marker)` pair they EXECUTE to a run-scoped
  sink under `test-results/`, and the check reads that sink. It used to read the spec's source and
  ask whether the call appeared in the killing test's text, which is a mention rather than an
  assertion: commenting the call out left the text in place, and the rule was file-granular, so a
  call in any other test satisfied every record naming that file. Both now fail, because neither
  one runs. A test that did not run at all is also a failure rather than a skip — a check that
  cannot look must not report clean. Two of the recorded mutations (`M10`, `M5`) move only the
  state and would survive a `toContainText` kill. The pair is per test, so a decoy call on the same
  marker inside the same test still satisfies it — measured, not assumed, and noted in
  `e2e/coverage.ts`; what covers that case is re-applying the mutation, which is what the records
  in `e2e/verdict-mutations.json` are;
- the killing test may not build its expectation out of the marker it is asserting. Runtime
  observation cannot see this one — a tautological call really does execute — so this rule reads
  the argument's provenance: the claim expression, plus the declaration of every identifier it
  reaches, may not contain the marker's own selector, its name, or any id on the marker or an
  ancestor of it. That id list is read off the rendered page rather than typed into the rule.
  Reading a DIFFERENT region stays legal and is how the good oracles here work: the partition test
  counts key buckets off the origin ledger and then requires one drawn link per bucket;
- two negative controls run last. One replays the three escapes above against the rules
  themselves; the other appends a raw unmarked banner the way a careless builder would, an
  unmarked byte count and a bare integer in a ledger, and markers no mutation covers in both
  families, and fails unless every detector fires.

`e2e/verdict-mutations.json` records, for each of the fifteen markers, the source mutation, the
test that killed it, and the verbatim failure — with the passing baseline from the same run,
because a mutation without its baseline is not evidence of anything. Twenty mutations are
recorded; every one of them was re-run for the current tree in an isolated `git archive` checkout
with its own port, an exactly-one-occurrence patcher, and the built bundle's content hash
recorded before and after, because a patch that never applied reports as a survivor.

Two of the twenty exist because a measurement can be unfalsifiable rather than wrong. `M19`
replaces the counted key-bucket total with a literal `2`: it survived everything while the
fixture could only ever run two clients, which is why the client-roster control exists and why
`e2e/claims.spec.ts` runs that fixture at two sizes. `M20` puts a wrong literal where the KAT
count is measured; it survived while the oracle compared the page only to itself.

The specs run as four Playwright projects, and `verdict-coverage` `dependencies:` on `claims`,
because rules about what other tests executed have to run after them. A dependency project runs
its whole file list even when the command line names one file, so the `verdict-coverage` CI job —
`npx playwright test e2e/verdicts.spec.ts` — still runs `claims.spec.ts` first and still has a
run to judge. `verdict-coverage` is its own CI job, and `deploy` and `dependabot-auto-merge` both
`needs:` it, so the check can block.

## Performance

P-384 hash-to-curve and scalar multiplication run on demand when an experiment button is pressed. No secrets or spent-token state are persisted beyond the current page session.

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Original Privacy Pass paper.** A. Davidson, I. Goldberg, N. Sullivan, G. Tankersley, F. Valsorda. Privacy Pass: Bypassing Internet Challenges Anonymously. Proceedings on Privacy Enhancing Technologies 2018(3), pp. 164-180, 2018. [doi:10.1515/popets-2018-0026](https://doi.org/10.1515/popets-2018-0026). Introduces Privacy Pass: a one-round-trip protocol built on an oblivious pseudorandom function that gives a client anonymous tokens for each challenge it solves, which it later redeems instead of solving another CAPTCHA; the lab runs the IETF version of this issuance and redemption.
- **Privacy Pass issuance.** S. Celi, A. Davidson, S. Valdez, C. A. Wood. Privacy Pass Issuance Protocols. RFC 9578, 2024. [doi:10.17487/RFC9578](https://doi.org/10.17487/RFC9578). The defining specification for the lab’s privately verifiable token-issuance profile.
- **VOPRF primitive.** A. Davidson, A. Faz-Hernandez, N. Sullivan, C. A. Wood. Oblivious Pseudorandom Functions (OPRFs) Using Prime-Order Groups. RFC 9497, 2023. [doi:10.17487/RFC9497](https://doi.org/10.17487/RFC9497). The prime-order-group OPRF and proof specification used by the token profile.
- **Security analysis of the standardized protocol.** K. Hanff, A. Lehmann, C. Özbay. Security Analysis of Privately Verifiable Privacy Pass. ACM SIGSAC Conference on Computer and Communications Security (CCS), pp. 2922-2936, 2025. [doi:10.1145/3719027.3765172](https://doi.org/10.1145/3719027.3765172). Analyzes the IETF privately verifiable Privacy Pass, the token type this lab runs, and proves that its generic VOPRF construction meets its security and privacy goals over the whole life of a token, including the redemption phase that refuses a spent token, which the lab’s replay button exercises.
- **Survey of oblivious pseudorandom functions.** S. Casacuberta, J. Hesse, A. Lehmann. SoK: Oblivious Pseudorandom Functions. IEEE European Symposium on Security and Privacy (EuroS&P), pp. 625-646, 2022. [doi:10.1109/eurosp53844.2022.00045](https://doi.org/10.1109/eurosp53844.2022.00045). Sorts OPRF constructions into four families by their underlying PRF, among them the hashed Diffie-Hellman family that RFC 9497 and this lab’s P-384 VOPRF belong to, and surveys how OPRFs are used to protect the privacy of internet users.
- **Hash-to-curve mapping.** A. Faz-Hernandez, S. Scott, N. Sullivan, R. S. Wahby, C. A. Wood. Hashing to Elliptic Curves. RFC 9380, RFC Editor, 2023. [doi:10.17487/RFC9380](https://doi.org/10.17487/RFC9380). The mapping specification used with the P-384 group implementation.
- **SHA-256 function specification.** National Institute of Standards and Technology (US). Secure Hash Standard (SHS). FIPS 180-4, NIST, 2015. [doi:10.6028/NIST.FIPS.180-4](https://doi.org/10.6028/NIST.FIPS.180-4). Defines SHA-384, used by the P-384/SHA-384 VOPRF profile. RFC 9497 specifies how the digest is incorporated into the protocol; the digest standard alone is not a token-issuance protocol.

<!-- END GENERATED FURTHER READING -->

The page and this list share `src/reading.json`. Run `npm run reading:write` in the application directory after editing it; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [Blind Sign](https://systemslibrarian.github.io/crypto-lab-blind-sign/)
- [OPAQUE Gate](https://systemslibrarian.github.io/crypto-lab-opaque-gate/)
- [RSA Forge](https://systemslibrarian.github.io/crypto-lab-rsa-forge/)
- [Credential Veil](https://systemslibrarian.github.io/crypto-lab-credential-veil/)
- [PSI Gate](https://systemslibrarian.github.io/crypto-lab-psi-gate/)

<!-- END GENERATED RELATED DEMOS -->
