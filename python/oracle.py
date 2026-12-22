"""The Privacy Pass game: which client redeemed this token?

In every game, Alice and Bob each get one token from an issuer. A fair coin (the hidden bit)
decides who redeems a token at the origin. Your program sees what the issuer and the origin
stored, and returns 0 for Alice or 1 for Bob.

This file is a separate Python version of the game on the page. It uses only the Python
standard library. It leaves out one step of the page: the proof (DLEQ) that the issuer used
the key that it published. That proof is valid in every game and is not part of the ledgers.
"""

import hashlib
import secrets
from collections import namedtuple

from labkit import p384

EXERCISES = ("broken-issuance", "private-issuance")
MODES = {"broken-issuance": ("unblinded", "per-client-key"), "private-issuance": ("private",)}
CLIENTS = ("Alice", "Bob")
LEDGER_LIMIT = 1
POINT_LIMIT = 8

TOKEN_TYPE = b"\x00\x01"
TOKEN_INPUT_BYTES = 98  # token type (2 bytes), nonce (32), challenge digest (32) and token key id (32)
POINT_TAG = b"HashToGroup-OPRFV1-\x01-P384-SHA384"
ISSUER_NAME = b"issuer.privacy-pass.test"
ORIGIN_NAME = b"news.example"

Record = namedtuple("Record", "client public_key request")
Deal = namedtuple("Deal", "mode records tokens bit")
Result = namedtuple("Result", "won title detail")


def sized(data):
    """Two bytes for the length, then the data."""
    return len(data).to_bytes(2, "big") + data


# The challenge that the origin sends to both clients. The empty part has the length 0.
CHALLENGE = TOKEN_TYPE + sized(ISSUER_NAME) + b"\x00" + sized(ORIGIN_NAME)


def new_secret():
    """A random number from 1 to N - 1: a private key or a blind."""
    return 1 + secrets.randbelow(p384.N - 1)


def public_key(secret_key):
    return p384.encode(p384.multiply(secret_key, p384.G))


def key_id(key):
    return hashlib.sha256(key).digest()


def input_point(token_input):
    """The point that belongs to a token input, before any blinding."""
    return p384.hash_to_curve(token_input, POINT_TAG)


def finalize(token_input, point):
    """The authenticator: a hash of the token input and of the point under the issuer's key."""
    return hashlib.sha384(sized(token_input) + sized(p384.encode(point)) + b"Finalize").digest()


def issue(secret_key, nonce, blind, challenge=CHALLENGE):
    """One issuance. Returns the client's request and the finished token."""
    # The client builds the token input, turns it into a point and multiplies it by the blind.
    identifier = key_id(public_key(secret_key))
    token_input = TOKEN_TYPE + nonce + hashlib.sha256(challenge).digest() + identifier
    request_point = p384.multiply(blind, input_point(token_input))
    request = TOKEN_TYPE + identifier[-1:] + p384.encode(request_point)
    # The issuer multiplies the request point by its private key. It sees nothing else.
    answer = p384.multiply(secret_key, request_point)
    # The client divides the blind out again.
    unblinded = p384.multiply(pow(blind, -1, p384.N), answer)
    return request, token_input + finalize(token_input, unblinded)


def origin_accepts(token, secret_key):
    """The origin calculates the authenticator again with the issuer's private key."""
    token_input, authenticator = token[:TOKEN_INPUT_BYTES], token[TOKEN_INPUT_BYTES:]
    return finalize(token_input, p384.multiply(secret_key, input_point(token_input))) == authenticator


def draw_deal(exercise):
    """New keys, new nonces, new blinds, a new mode and a new hidden bit."""
    mode = secrets.choice(MODES[exercise])
    shared = new_secret()
    keys = (shared, new_secret() if mode == "per-client-key" else shared)
    records, tokens = [], []
    for client, key in zip(CLIENTS, keys):
        blind = 1 if mode == "unblinded" else new_secret()  # a blind of 1 changes nothing
        request, token = issue(key, secrets.token_bytes(32), blind)
        records.append(Record(client, public_key(key), request))
        tokens.append(token)
    bit = secrets.randbelow(2)
    if not origin_accepts(tokens[bit], keys[bit]):
        raise RuntimeError("the origin refused a genuine token, so this game does not count")
    return Deal(mode, tuple(records), tuple(tokens), bit)


class Game:
    """One fresh game. Your program receives this object as `oracle`."""

    def __init__(self, exercise, deal=None):
        if exercise not in EXERCISES:
            raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
        self._deal = deal or draw_deal(exercise)
        self._ledger_calls = 0
        self._point_calls = 0

    def ledgers(self, *arguments):
        """The two ledgers. You may call this once per game."""
        self._ledger_calls += 1
        if self._ledger_calls > LEDGER_LIMIT:
            raise RuntimeError(
                f"Over budget: this game allows {LEDGER_LIMIT} oracle call, "
                f"and your program made call number {self._ledger_calls} (oracle.ledgers)."
            )
        argument = arguments[0] if len(arguments) == 1 else list(arguments)
        if argument not in (None, [], ()):
            raise TypeError("Call oracle.ledgers() with nothing between the parentheses.")
        return {
            "mode": self._deal.mode,
            "issuer": [record._asdict() for record in self._deal.records],
            "origin": {"token": self._deal.tokens[self._deal.bit]},
        }

    def hash_to_group(self, *arguments):
        """The input point (49 bytes) of one token input (98 bytes). Free, up to 8 calls per game."""
        self._point_calls += 1
        if self._point_calls > POINT_LIMIT:
            raise RuntimeError(f"This game allows at most {POINT_LIMIT} calls to its public helper oracles.")
        if len(arguments) != 1 or not isinstance(arguments[0], bytes):
            raise TypeError(f"oracle.hash_to_group() needs one token input: a bytes value of exactly {TOKEN_INPUT_BYTES} bytes.")
        if len(arguments[0]) != TOKEN_INPUT_BYTES:
            raise ValueError(
                f"oracle.hash_to_group() needs one token input of exactly {TOKEN_INPUT_BYTES} bytes, "
                f"but your program sent {len(arguments[0])}."
            )
        return p384.encode(input_point(arguments[0]))

    def finish(self, answer):
        if answer is None:
            raise TypeError("adversary(oracle) finished without returning anything. End it with return 0 or return 1.")
        # As on the page, True counts as 1 and False counts as 0.
        if not isinstance(answer, int) or answer not in (0, 1):
            raise TypeError("adversary(oracle) must return the whole number 0 or 1: 0 for Alice, 1 for Bob.")
        guess, bit, mode = int(answer), self._deal.bit, self._deal.mode
        truth = f"{CLIENTS[bit]} redeemed the token (hidden bit {bit})"
        note = f"The mode of this game was {mode}."
        if mode == "private":
            note += " In this mode, the two ledgers fit both clients equally well."
        if guess == bit:
            return Result(True, "Right client", f"{truth}, and your program answered {guess}. {note}")
        return Result(False, "Wrong client", f"{truth}, but your program answered {guess}. {note}")


def create_game(exercise):
    return Game(exercise)
