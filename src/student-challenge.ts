/**
 * The words and settings of the Challenge panel. The panel itself is a shared component.
 * The game and its rules are in challenge/ledger-link.ts.
 */

import 'crypto-lab-hidden-bit/experiments/style.css'
import { mountStudentWorkspace, type StudentExercise, type StudentWorkspace } from 'crypto-lab-hidden-bit/experiments'

import brokenIssuanceSolution from '../python/solutions/broken_issuance.py?raw'
import privateIssuanceSolution from '../python/solutions/private_issuance.py?raw'
import brokenIssuanceStarter from '../python/starters/broken_issuance.py?raw'
import privateIssuanceStarter from '../python/starters/private_issuance.py?raw'
import { POINT_LIMIT, TOKEN_INPUT_BYTES, createLedgerLinkChallenge } from './challenge/ledger-link.js'

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = 'async function attack() { return 0; }'

/** One line for each part of the answer. gold.css keeps the line breaks. */
const API_HINT = [
  'def adversary(oracle) -> int',
  'oracle.ledgers() returns a dictionary. Write nothing between the parentheses.',
  '"mode" is a text: "unblinded", "per-client-key" or "private".',
  '"issuer" is a list with one record for Alice and one for Bob, in this order. Each record has "client" (the name), "public_key" (49 bytes: the issuer key that this client was given) and "request" (52 bytes: [0:2] token type, [2:3] last byte of the token key id, [3:52] request point).',
  '"origin" is a dictionary with "token" (146 bytes: [0:2] token type, [2:34] nonce, [34:66] challenge digest, [66:98] token key id, [98:146] authenticator).',
  `oracle.hash_to_group(token_input) takes the token input, which is the first ${TOKEN_INPUT_BYTES} bytes of a token, and returns its input point (49 bytes).`,
  'The keys, requests, tokens and points have the Python type bytes.',
].join('\n')

const INPUT_HINT = 'Return the whole number 0 if you think that Alice redeemed the token, or 1 for Bob.'

const EXPLANATION =
  'Success is the share of games in which your answer names the client who redeemed the token. A fair coin picks this client, so a program that only guesses wins about half of the games. The signed advantage is 2 × success − 1. It is 1 for a program that is always right, about 0 for a program that only guesses, and −1 for a program that is always wrong. The result describes what these two ledgers give away to your program. It is not a security proof.'

const BUDGET = `You may call oracle.ledgers() once per game and oracle.hash_to_group() up to ${POINT_LIMIT} times. You give one answer per game.`

const LAYOUT_LINK = { href: 'https://doi.org/10.17487/RFC9578', label: 'RFC 9578, sections 5.1 and 5.3: the parts of a request and of a token' }

export const brokenIssuance: StudentExercise<0 | 1> = {
  id: 'privacy-pass-broken-issuance',
  label: 'Broken issuance: who redeemed the token?',
  description:
    'Every game uses one of two broken modes from the experiment at the top of this page: “remove blinding” or “per-client published key”. A fair coin picks the mode, and your program can read it.',
  inputHint: INPUT_HINT,
  apiHint: API_HINT,
  metric: { kind: 'distinguishing', explanation: EXPLANATION },
  card: {
    construction:
      'A client chooses a random nonce and builds the token input: token type, nonce, challenge digest and token key id. The lab turns this input into a point on the curve P-384, the input point. The client should multiply the input point by a secret random number, the blind. It sends only the result, the request point, to the issuer. In the mode “unblinded”, the blind is always 1, so it changes nothing. In the mode “per-client-key”, the blinds are random, but the issuer gives each client a different public key.',
    game:
      'Alice and Bob each get one token. A fair coin decides which of them redeems a token at the origin. The issuer’s ledger has one record for each client. The origin’s ledger has the redeemed token, but no name.',
    budget: BUDGET,
    predict:
      'Before you run anything, look at the parts of the token. Which part could also be found, or calculated again, from one of the issuer’s records? Is it the same part in both modes?',
    links: [
      LAYOUT_LINK,
      { href: 'https://doi.org/10.17487/RFC9497', label: 'RFC 9497: the blinded function (VOPRF) that this token type uses' },
    ],
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: brokenIssuanceStarter, apiHint: API_HINT },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: brokenIssuanceSolution,
    title: 'Look for a value that connects the two ledgers',
    prediction: 'Every fresh game is won: 100% success, signed advantage 1.',
    explanation:
      `In each broken mode, one value connects the token to one record.\n\nWithout blinding, the request contains the input point itself. Anyone can calculate that point again from the first ${TOKEN_INPUT_BYTES} bytes of the token, because the function that turns bytes into a point has no secret.\n\nWith one key per client, the blinding works, but the token contains the token key id, which is the SHA-256 hash of the public key. This id now belongs to one client only.\n\nThe program tests both values, so it does not need to read the mode. A program with only one of the two tests wins every game in one mode and half of the games in the other mode, which is about 75% together.\n\nThe attack never finds the issuer’s private key. Each client also checked a proof (DLEQ) that the issuer used the key that it had given to this client. All of these proofs are valid. They do not show that both clients got the same key.`,
  },
  createGame: () => createLedgerLinkChallenge('broken-issuance'),
}

export const privateIssuance: StudentExercise<0 | 1> = {
  id: 'privacy-pass-private-issuance',
  label: 'Private issuance: run the same attack again',
  description:
    'Now both parts are repaired. Every request has a new random blind, and both clients have the same public key. This is the mode “Private issuance” of the experiment at the top of this page.',
  inputHint: `${INPUT_HINT} Use the program from the first exercise without changes. Your code stays in the editor when you choose another exercise.`,
  apiHint: API_HINT,
  metric: { kind: 'distinguishing', explanation: EXPLANATION },
  card: {
    construction:
      'The token, the request and the two ledgers have the same form as in the first exercise. The client multiplies its input point by a new random blind before it sends the request. After the issuer has answered, the client removes the blind again. So the blind does not appear in the token.',
    game:
      'Alice and Bob each get one token, and a fair coin decides who redeems one. Your program sees the same kinds of values as before. The mode is always “private”.',
    budget: BUDGET,
    predict:
      'Before you run anything, predict the success rate of your program from the first exercise. What will each of its tests find now?',
    links: [
      { href: 'https://doi.org/10.17487/RFC9497', label: 'RFC 9497, section 7.1: what the server can learn from a blinded request' },
      LAYOUT_LINK,
    ],
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: privateIssuanceStarter, apiHint: API_HINT },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: privateIssuanceSolution,
    title: 'The same tests find no difference',
    prediction: 'Half of the games are won: 50% success, signed advantage 0. One run of 20 games usually shows between 5 and 15 wins.',
    explanation:
      'The point test finds no match, because each request point was multiplied by a secret random blind. The key test matches both clients, because they have the same public key. So this program always answers 0, and that is right only when Alice redeemed the token.\n\nHere, a better program does not help. For every token and every request point, there is exactly one blind that connects them. All blinds are equally likely, so the two ledgers fit Alice and Bob equally well. This holds even for a program with unlimited computing time.\n\nBut it holds only for these two ledgers. In a real system, the time of a request or a network address can still connect a client to a token. And clients still need a way to check that they all got the same public key.',
  },
  createGame: () => createLedgerLinkChallenge('private-issuance'),
}

export function mountPrivacyPassChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace')
  return mountStudentWorkspace(panel, {
    exercises: [brokenIssuance, privateIssuance],
    kind: 'Distinguish',
    level: 'Advanced',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Use the ledgers of the issuer and the origin to find out which client redeemed an anonymous token.',
    intro:
      'In the experiment at the top of this page, the button “Try to link ledgers” compared two ledgers: the lists of what the issuer and the origin had stored. Now you write this comparison in Python and measure how often it names the right client. First you attack two broken modes. Then you run the same program against private issuance, where nothing is broken.',
    rules:
      'Every game makes new issuer keys, new nonces and two new tokens. The lab flips a fair coin to choose the hidden bit. Alice redeems her token when the bit is 0, and Bob redeems his when the bit is 1. You win a game when your answer equals the hidden bit. A Python exception, more calls than allowed, an answer other than 0 or 1, or a timeout stops the run as an error. An error is never counted as a win or a loss.',
    worlds: [
      { label: 'HIDDEN BIT 0', title: 'Alice redeemed the token', description: 'The right answer is 0.' },
      { label: 'HIDDEN BIT 1', title: 'Bob redeemed the token', description: 'The right answer is 1.' },
    ],
    worldsLabel: 'The two possible cases in every game',
    runtimeHint:
      'Every game starts your program again from the beginning, with new keys and new tokens. Your Python runs inside this page, separate from the lab’s own code, so it cannot read the hidden bit. A program that needs more than 4 seconds for one game is stopped, and the next run starts clean.',
    traceHint:
      'This shows what your program asked for and received, with bytes written as hexadecimal text, and which client redeemed the token. The issuer’s private keys and the blinds are never shown to your program.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Run the starter without changing it. It always answers 0. Compare its wins with the number of games in which Alice redeemed the token, and explain what you see.',
        'Write an attack for the mode “unblinded” only. Predict its success rate over both modes, then measure it.',
        'Add the attack for the mode “per-client-key” and measure again. Explain why the random blinds did not protect the clients in this mode.',
        'Predict what the unchanged program does in the second exercise. Run it, and explain the result of each test.',
        'Name two facts that a real issuer and a real origin could also store, and that could connect a client to a token even when issuance is private.',
      ],
      handIn: 'Hand in your program, the results of both exercises (use the button “Export experiment JSON” after each run) and your answers to the last two steps.',
    },
    defaultTrials: 20,
    maxTrials: 50,
    pythonKit: { href: 'privacy-pass-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'privacy-pass-challenge.json',
  })
}
