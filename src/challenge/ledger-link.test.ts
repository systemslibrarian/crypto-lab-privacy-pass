import type { StudentGame } from 'crypto-lab-hidden-bit/experiments'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import fixtureText from '../../python/fixtures/ledger-link.json?raw'
import { hashToGroup, keyId, pointBytes, scalarFromBytes } from '../oprf/voprf.js'
import { Client, Issuer, Origin, issuerCanLink, serializeChallenge, serializeRequest, serializeToken, type Challenge } from '../pass/privacy-pass.js'
import {
  CLIENTS,
  LEDGER_LIMIT,
  MODES,
  POINT_LIMIT,
  TOKEN_INPUT_BYTES,
  createLedgerLinkChallenge,
  drawDeal,
  evaluateGuess,
  explainGuess,
  type Deal,
  type LinkExercise,
  type Mode,
} from './ledger-link.js'

interface FixtureVector { skI: string; pkI: string; token_challenge: string; nonce: string; blind: string; token_request: string; token: string; input_point: string }
interface FixtureGame {
  mode: Mode
  hidden_bit: 0 | 1
  clients: Pick<FixtureVector, 'skI' | 'token_challenge' | 'nonce' | 'blind'>[]
  issuer: { client: string; public_key: string; request: string }[]
  token: string
  input_point: string
  point_matches: boolean[]
  key_matches: boolean[]
}

/** RFC 9578 test vectors, and games computed from them with CIRCL. */
const fixture = JSON.parse(fixtureText) as { vectors: FixtureVector[]; games: FixtureGame[] }
const EXERCISES: readonly LinkExercise[] = ['broken-issuance', 'private-issuance']
const LONG = 60_000

/** Read a published TokenChallenge back into the three fields that the lab's client takes. */
function readChallenge(encoded: string): Challenge {
  const data = hexToBytes(encoded)
  const text = (from: number, to: number): string => new TextDecoder().decode(data.slice(from, to))
  const issuerEnd = 4 + data[3]!
  const contextEnd = issuerEnd + 1 + data[issuerEnd]!
  return { issuerName: text(4, issuerEnd), redemptionContext: data.slice(issuerEnd + 1, contextEnd), originInfo: text(contextEnd + 2, data.length) }
}

/** Run the lab's own issuance with the secret values of a fixture row. */
const issue = (row: FixtureGame['clients'][number]) => {
  const issuer = new Issuer(scalarFromBytes(hexToBytes(row.skI)))
  const issuance = new Client().issue(issuer, readChallenge(row.token_challenge), {
    nonce: hexToBytes(row.nonce), blindScalar: scalarFromBytes(hexToBytes(row.blind)),
  })
  return { issuer, issuance }
}

const deals = new Map<string, Deal>()
function fixtureDeal(mode: Mode, bit: 0 | 1): Deal {
  const known = deals.get(mode)
  if (known) return { ...known, bit }
  const [alice, bob] = fixture.games.find((game) => game.mode === mode)!.clients.map(issue)
  const deal: Deal = { mode, issuers: [alice!.issuer, bob!.issuer], issuances: [alice!.issuance, bob!.issuance], bit }
  deals.set(mode, deal)
  return deal
}
const exerciseOf = (mode: Mode): LinkExercise => mode === 'private' ? 'private-issuance' : 'broken-issuance'

type Sent = { mode: Mode; issuer: { client: string; public_key: Uint8Array; request: Uint8Array }[]; origin: { token: Uint8Array } }
const ask = async (game: StudentGame<0 | 1>, argument: unknown = null): Promise<Sent> => await game.oracles.ledgers!(argument as never) as unknown as Sent
const point = async (game: StudentGame<0 | 1>, argument: unknown): Promise<Uint8Array> => await game.oracles.hash_to_group!(argument as never) as Uint8Array
const same = (left: Uint8Array, right: Uint8Array): boolean => bytesToHex(left) === bytesToHex(right)

/** The worked solution, with a switch for each of its two tests. */
async function attack(game: StudentGame<0 | 1>, tests: { point: boolean; key: boolean } = { point: true, key: true }): Promise<{ sent: Sent; answer: 0 | 1; links: number[] }> {
  const sent = await ask(game)
  const { token } = sent.origin
  const inputPoint = await point(game, token.slice(0, 98))
  const links = sent.issuer.map(({ public_key, request }) =>
    Number(tests.point && same(request.slice(3), inputPoint)) + Number(tests.key && same(sha256(public_key), token.slice(66, 98))))
  return { sent, links, answer: links[1]! > links[0]! ? 1 : 0 }
}

afterEach(() => { vi.restoreAllMocks() })

describe('Ledger link Challenge', () => {
  it('pins the modes, the limits and everything that the two ledgers disclose', async () => {
    expect(MODES).toEqual({ 'broken-issuance': ['unblinded', 'per-client-key'], 'private-issuance': ['private'] })
    expect(CLIENTS).toEqual(['Alice', 'Bob'])
    expect([LEDGER_LIMIT, POINT_LIMIT, TOKEN_INPUT_BYTES]).toEqual([1, 8, 98])
    for (const row of fixture.games) {
      const game = createLedgerLinkChallenge(exerciseOf(row.mode), { deal: fixtureDeal(row.mode, row.hidden_bit) })
      const sent = await ask(game)
      // toEqual on the whole answer: one value more or less than this would fail.
      expect(sent).toEqual({
        mode: row.mode,
        issuer: row.issuer.map(({ client, public_key, request }) => ({ client, public_key: hexToBytes(public_key), request: hexToBytes(request) })),
        origin: { token: hexToBytes(row.token) },
      })
      expect(bytesToHex(await point(game, sent.origin.token.slice(0, 98)))).toBe(row.input_point)
    }
  }, LONG)

  it('agrees with the RFC 9578 test vectors and with the values from CIRCL', () => {
    expect(fixture.vectors).toHaveLength(5)
    for (const vector of fixture.vectors) {
      expect(bytesToHex(serializeChallenge(readChallenge(vector.token_challenge)))).toBe(vector.token_challenge)
      const { issuer, issuance } = issue(vector)
      expect(bytesToHex(pointBytes(issuer.publicKey))).toBe(vector.pkI)
      expect(bytesToHex(serializeRequest(issuance.request))).toBe(vector.token_request)
      expect(bytesToHex(serializeToken(issuance.token))).toBe(vector.token)
      expect(bytesToHex(pointBytes(hashToGroup(hexToBytes(vector.token).slice(0, 98))))).toBe(vector.input_point)
    }
    expect(fixture.games.map(({ mode, hidden_bit }) => `${mode} ${hidden_bit}`)).toEqual([
      'private 0', 'private 1', 'unblinded 0', 'unblinded 1', 'per-client-key 0', 'per-client-key 1',
    ])
  }, LONG)

  it('counts an answer as a win exactly when it equals the hidden bit', async () => {
    for (const { mode, hidden_bit: bit } of fixture.games) {
      const deal = fixtureDeal(mode, bit)
      for (const guess of [0, 1] as const) {
        expect(evaluateGuess(guess, deal)).toEqual({ bit, guess, won: guess === bit })
        const outcome = await createLedgerLinkChallenge(exerciseOf(mode), { deal }).finish(guess)
        expect(outcome).toMatchObject({ won: guess === bit, distinguishing: { bit, guess } })
        expect(outcome.record).toEqual({
          exercise: exerciseOf(mode), mode, hidden_bit: bit, redeemed_by: ['Alice', 'Bob'][bit], answer: guess,
          request_point_is_input_point: mode === 'unblinded', clients_have_different_keys: mode === 'per-client-key',
        })
      }
    }
  }, LONG)

  it('says who redeemed the token, what the program answered and which mode was used', () => {
    expect(explainGuess({ bit: 0, guess: 0, won: true }, 'unblinded')).toEqual({
      title: 'Right client',
      detail: 'Alice redeemed the token (hidden bit 0), and your program answered 0. The mode of this game was unblinded.',
    })
    expect(explainGuess({ bit: 1, guess: 0, won: false }, 'per-client-key')).toEqual({
      title: 'Wrong client',
      detail: 'Bob redeemed the token (hidden bit 1), but your program answered 0. The mode of this game was per-client-key.',
    })
    for (const guess of [0, 1] as const) {
      expect(explainGuess({ bit: 1, guess, won: guess === 1 }, 'private').detail)
        .toContain('The mode of this game was private. In this mode, the two ledgers fit both clients equally well.')
    }
  })

  it('finds a link with one test in each broken mode and with no test in private issuance', async () => {
    for (const row of fixture.games) {
      const deal = fixtureDeal(row.mode, row.hidden_bit)
      const play = (tests: { point: boolean; key: boolean }) => attack(createLedgerLinkChallenge(exerciseOf(row.mode), { deal }), tests)
      expect((await play({ point: true, key: false })).links).toEqual(row.point_matches.map(Number))
      expect((await play({ point: false, key: true })).links).toEqual(row.key_matches.map(Number))
      expect((await play({ point: true, key: true })).answer).toBe(row.mode === 'private' ? 0 : row.hidden_bit)
    }
  }, LONG)

  it('makes new keys, new nonces, new blinds and new tokens for every game', async () => {
    const [first, second] = [drawDeal('private-issuance'), drawDeal('private-issuance')]
    const parts = ({ issuers, issuances }: Deal): string[] => [
      bytesToHex(pointBytes(issuers[0].publicKey)),
      ...issuances.flatMap(({ request, token }) => [bytesToHex(pointBytes(request.blinded)), bytesToHex(token.nonce), bytesToHex(token.authenticator)]),
    ]
    const values = [...parts(first), ...parts(second)]
    expect(new Set(values).size).toBe(14)
    for (const { mode, issuers, issuances } of [first, second]) {
      expect(mode).toBe('private')
      expect(issuers[0]).toBe(issuers[1])
      expect(issuances.map(issuerCanLink)).toEqual([false, false])
      // Token type, challenge digest and token key id say nothing: they are the same in both tokens.
      const [alice, bob] = issuances.map(({ token }) => serializeToken(token))
      expect([...alice!.slice(0, 2), ...alice!.slice(34, 98)]).toEqual([...bob!.slice(0, 2), ...bob!.slice(34, 98)])
    }
    // The game never chooses a nonce, and it chooses a blind only when it removes the blinding.
    const issued = vi.spyOn(Client.prototype, 'issue')
    const modes = [drawDeal('private-issuance'), drawDeal('broken-issuance'), drawDeal('broken-issuance')].flatMap(({ mode }) => [mode, mode])
    expect(issued.mock.calls.map(([, , options]) => options)).toEqual(modes.map((mode) => mode === 'unblinded' ? { blindScalar: 1n } : {}))
    // Then the lab's client draws a new blind each time: with one key and one nonce, the requests still differ.
    const fixed = { nonce: new Uint8Array(32) }
    const requests = [1, 2].map(() => new Client().issue(first.issuers[0], readChallenge(fixture.vectors[0]!.token_challenge), fixed).request)
    expect(bytesToHex(serializeRequest(requests[0]!))).not.toBe(bytesToHex(serializeRequest(requests[1]!)))
    // Two games as the page makes them are different too.
    const [one, two] = [await ask(createLedgerLinkChallenge('private-issuance')), await ask(createLedgerLinkChallenge('private-issuance'))]
    expect(same(one.origin.token, two.origin.token)).toBe(false)
  }, LONG)

  it('takes the mode and the hidden bit from two separate random bytes', () => {
    const real = crypto.getRandomValues.bind(crypto)
    const ownKeys: string[] = []
    for (const [bytes, mode, bit] of [
      [[0, 0], 'unblinded', 0], [[254, 255], 'unblinded', 1], [[1, 2], 'per-client-key', 0], [[3, 7], 'per-client-key', 1],
    ] as const) {
      const queue: number[] = [...bytes]
      vi.spyOn(crypto, 'getRandomValues').mockImplementation(((array: Uint8Array<ArrayBuffer>) =>
        array.length === 1 ? array.fill(queue.shift()!) : real(array)) as typeof real)
      const deal = drawDeal('broken-issuance')
      vi.restoreAllMocks()
      expect(queue).toEqual([])
      expect([deal.mode, deal.bit]).toEqual([mode, bit])
      // Without blinding both requests are linkable, and with a key per client neither is.
      expect(deal.issuances.map(issuerCanLink)).toEqual(mode === 'unblinded' ? [true, true] : [false, false])
      const [alice, bob] = deal.issuers.map(({ publicKey }) => bytesToHex(keyId(publicKey)))
      expect(alice === bob).toBe(mode === 'unblinded')
      if (mode === 'per-client-key') ownKeys.push(alice!, bob!)
    }
    // Two games with one key per client: four different keys.
    expect(ownKeys).toHaveLength(4)
    expect(new Set(ownKeys).size).toBe(4)
  }, LONG)

  it('refuses a game when the origin does not accept the token', () => {
    vi.spyOn(Origin.prototype, 'redeem').mockReturnValueOnce({ ok: false, reason: 'Authenticator did not verify' })
    expect(() => createLedgerLinkChallenge('private-issuance')).toThrow(/does not count: Authenticator did not verify/)
    vi.restoreAllMocks()
    // The origin sees the token that the ledgers disclose, under the key of the client who redeemed.
    const watched = vi.spyOn(Origin.prototype, 'redeem')
    const deal = drawDeal('broken-issuance')
    expect(watched).toHaveBeenCalledExactlyOnceWith(serializeToken(deal.issuances[deal.bit].token), expect.anything(), deal.issuers[deal.bit])
    expect(watched).toHaveReturnedWith({ ok: true, reason: expect.stringContaining('Authenticator verified') as string })
  }, LONG)

  it('is always won in the broken modes, and the same program always answers 0 in private issuance', async () => {
    for (let round = 0; round < 3; round += 1) {
      for (const exercise of EXERCISES) {
        const game = createLedgerLinkChallenge(exercise)
        const { sent, answer } = await attack(game)
        expect(MODES[exercise]).toContain(sent.mode)
        const outcome = await game.finish(game.parseResult(answer))
        if (exercise === 'broken-issuance') expect(outcome).toMatchObject({ won: true, title: 'Right client' })
        else expect([answer, outcome.won]).toEqual([0, outcome.distinguishing!.bit === 0])
      }
    }
  }, LONG)

  it('stops the game on another answer, an argument to ledgers() or a second call', async () => {
    const deal = fixtureDeal('private', 0)
    const start = () => createLedgerLinkChallenge('private-issuance', { deal })
    const game = start()
    for (const wrong of [2, -1, 0.5, '0', '1', null, undefined, true, [0], new Uint8Array(1)]) {
      expect(() => game.parseResult(wrong), String(wrong)).toThrow(/must return the whole number 0 or 1: 0 for Alice, 1 for Bob/)
    }
    expect([game.parseResult(0), game.parseResult(1)]).toEqual([0, 1])
    for (const wrong of [0, 'private', [1], {}, new Uint8Array(0)]) {
      await expect(ask(start(), wrong), String(wrong)).rejects.toThrow(/oracle\.ledgers\(\) with nothing between/)
    }
    expect((await ask(start(), [])).mode).toBe('private')
    await ask(game)
    await expect(ask(game)).rejects.toThrow(/allows 1 oracle call/)
    await expect(point(game, new Uint8Array(98))).rejects.toThrow(/ended/)
  }, LONG)

  it('stops the game on a wrong token input or a ninth call to hash_to_group()', async () => {
    const start = () => createLedgerLinkChallenge('private-issuance', { deal: fixtureDeal('private', 0) })
    for (const length of [0, 97, 99, 146]) {
      await expect(point(start(), new Uint8Array(length))).rejects.toThrow(new RegExp(`exactly 98 bytes, but your program sent ${length}\\.`))
    }
    for (const wrong of [null, [], 98, 'x'.repeat(98), Array.from({ length: 98 }, () => 0), [new Uint8Array(98), new Uint8Array(98)], {}]) {
      await expect(point(start(), wrong)).rejects.toThrow(/a bytes value of exactly 98 bytes/)
    }
    const busy = start()
    for (let call = 0; call < POINT_LIMIT; call += 1) expect(await point(busy, new Uint8Array(98))).toHaveLength(49)
    await expect(point(busy, new Uint8Array(98))).rejects.toThrow(/at most 8 calls/)
  }, LONG)
})
