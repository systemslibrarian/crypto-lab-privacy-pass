/**
 * Challenge game: the issuer and the origin pool their ledgers, and the student's program says
 * which of two clients redeemed a token.
 *
 * One game issues one token to Alice and one to Bob with the lab's own Client and Issuer, lets
 * one of them redeem it at the lab's own Origin, and hands out what the two services stored.
 * The mode decides what is broken: the same two broken modes as on the page, or nothing.
 * Nothing here re-implements the protocol.
 */

import {
  createBudgetedGame,
  type KitJudgement,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments'

import { equal, hashToGroup, pointBytes, scalar } from '../oprf/voprf.js'
import { Client, Issuer, Origin, issuerCanLink, serializeRequest, serializeToken, type Challenge, type Issuance } from '../pass/privacy-pass.js'

export type LinkExercise = 'broken-issuance' | 'private-issuance'
export type Mode = 'private' | 'unblinded' | 'per-client-key'

/** The modes that each exercise uses. With two modes, a fair coin picks one in every game. */
export const MODES: Readonly<Record<LinkExercise, readonly Mode[]>> = {
  'broken-issuance': ['unblinded', 'per-client-key'],
  'private-issuance': ['private'],
}
/** The clients in the order of the issuer's records. The answer is the number of the client. */
export const CLIENTS = ['Alice', 'Bob'] as const
/** `oracle.ledgers()` may be called once per game. */
export const LEDGER_LIMIT = 1
/** `oracle.hash_to_group()` is free, up to this many calls per game. */
export const POINT_LIMIT = 8
/** Token type, nonce, challenge digest and token key id: 2 + 32 + 32 + 32 bytes. */
export const TOKEN_INPUT_BYTES = 98
/** Both clients ask for a token for the same origin, as on the page. */
const CHALLENGE: Challenge = { issuerName: 'issuer.privacy-pass.test', originInfo: 'news.example', redemptionContext: new Uint8Array() }

/** Two issuances and the client who redeems. Position 0 is Alice and position 1 is Bob. */
export interface Deal {
  readonly mode: Mode
  readonly issuers: readonly [Issuer, Issuer]
  readonly issuances: readonly [Issuance, Issuance]
  /** The hidden bit: 0 when Alice redeemed, 1 when Bob redeemed. */
  readonly bit: 0 | 1
}

function coin(): 0 | 1 {
  return globalThis.crypto.getRandomValues(new Uint8Array(1))[0]! % 2 === 0 ? 0 : 1
}

/** New keys, new nonces, new blinds, a new mode and a new hidden bit. */
export function drawDeal(exercise: LinkExercise): Deal {
  const modes = MODES[exercise]
  const mode = modes[coin() % modes.length]!
  const shared = new Issuer(scalar())
  const issuers = [shared, mode === 'per-client-key' ? new Issuer(scalar()) : shared] as const
  // A blind of 1 changes nothing. This is how the page removes the blinding too.
  const options = mode === 'unblinded' ? { blindScalar: 1n } : {}
  const issuances = [new Client().issue(issuers[0], CHALLENGE, options), new Client().issue(issuers[1], CHALLENGE, options)] as const
  const bit = coin()
  const redemption = new Origin().redeem(serializeToken(issuances[bit].token), CHALLENGE, issuers[bit])
  if (!redemption.ok) throw new Error(`The origin refused a genuine token, so this game does not count: ${redemption.reason}.`)
  return { mode, issuers, issuances, bit }
}

/** What the two services stored: two issuance records and one redeemed token. */
function pooledLedgers({ mode, issuers, issuances, bit }: Deal): WireValue {
  return {
    mode,
    issuer: CLIENTS.map((client, index) => ({
      client,
      public_key: pointBytes(issuers[index]!.publicKey),
      request: serializeRequest(issuances[index]!.request),
    })),
    origin: { token: serializeToken(issuances[bit].token) },
  }
}

export interface GuessEvaluation {
  readonly bit: 0 | 1
  readonly guess: 0 | 1
  /** The only win condition: the answer equals the hidden bit. */
  readonly won: boolean
}

export function evaluateGuess(guess: 0 | 1, deal: Deal): GuessEvaluation {
  return { bit: deal.bit, guess, won: guess === deal.bit }
}

/** Say in plain words who redeemed the token and what the program answered. */
export function explainGuess(result: GuessEvaluation, mode: Mode): { readonly title: string; readonly detail: string } {
  const truth = `${CLIENTS[result.bit]} redeemed the token (hidden bit ${result.bit})`
  const note = `The mode of this game was ${mode}.${mode === 'private' ? ' In this mode, the two ledgers fit both clients equally well.' : ''}`
  return result.won
    ? { title: 'Right client', detail: `${truth}, and your program answered ${result.guess}. ${note}` }
    : { title: 'Wrong client', detail: `${truth}, but your program answered ${result.guess}. ${note}` }
}

function readBit(raw: unknown): 0 | 1 {
  if (raw === 0 || raw === 1) return raw
  throw new Error('adversary(oracle) must return the whole number 0 or 1: 0 for Alice, 1 for Bob.')
}

function readTokenInput(argument: unknown): Uint8Array {
  if (!(argument instanceof Uint8Array)) {
    throw new Error(`oracle.hash_to_group() needs one token input: a bytes value of exactly ${TOKEN_INPUT_BYTES} bytes.`)
  }
  if (argument.length !== TOKEN_INPUT_BYTES) {
    throw new Error(`oracle.hash_to_group() needs one token input of exactly ${TOKEN_INPUT_BYTES} bytes, but your program sent ${argument.length}.`)
  }
  return argument
}

export interface LedgerLinkOptions {
  /** A fixed deal for tests. Real games always draw a new one. */
  readonly deal?: Deal
}

/** One fresh game for the browser Challenge. */
export function createLedgerLinkChallenge(exercise: LinkExercise, options: LedgerLinkOptions = {}): StudentGame<0 | 1> {
  const deal = options.deal ?? drawDeal(exercise)

  return createBudgetedGame<0 | 1>({
    budget: LEDGER_LIMIT,
    publicLimit: POINT_LIMIT,
    methods: {
      ledgers: {
        counted: true,
        run(argument: unknown): WireValue {
          const empty = argument === null || argument === undefined || (Array.isArray(argument) && argument.length === 0)
          if (!empty) throw new Error('Call oracle.ledgers() with nothing between the parentheses.')
          return pooledLedgers(deal)
        },
      },
      hash_to_group: {
        counted: false,
        run: (argument: unknown): WireValue => pointBytes(hashToGroup(readTokenInput(argument))),
      },
    },
    parseResult: readBit,
    judge(guess: 0 | 1): KitJudgement {
      const result = evaluateGuess(guess, deal)
      return {
        won: result.won,
        ...explainGuess(result, deal.mode),
        distinguishing: { bit: result.bit, guess: result.guess },
        record: {
          exercise,
          mode: deal.mode,
          hidden_bit: result.bit,
          redeemed_by: CLIENTS[result.bit],
          answer: result.guess,
          // The page's own ledger comparison, and whether the two clients were given different keys.
          request_point_is_input_point: issuerCanLink(deal.issuances[deal.bit]),
          clients_have_different_keys: !equal(pointBytes(deal.issuers[0].publicKey), pointBytes(deal.issuers[1].publicKey)),
        },
      }
    },
  })
}
