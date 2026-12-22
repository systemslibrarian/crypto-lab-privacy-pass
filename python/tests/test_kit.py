"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import hashlib
import json
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402
from labkit import p384  # noqa: E402

FIXTURE = json.loads((ROOT / "fixtures" / "ledger-link.json").read_text(encoding="utf-8"))
FILES = {"broken-issuance": "broken_issuance.py", "private-issuance": "private_issuance.py"}


def exercise_of(mode):
    return "private-issuance" if mode == "private" else "broken-issuance"


def fixture_deal(game):
    """The published ledgers of one fixture game. Only the redeemed token is in the fixture."""
    records = tuple(
        oracle.Record(row["client"], bytes.fromhex(row["public_key"]), bytes.fromhex(row["request"]))
        for row in game["issuer"]
    )
    token = bytes.fromhex(game["token"])
    return oracle.Deal(game["mode"], records, (token, token), game["hidden_bit"])


def fixture_game(game):
    return oracle.Game(exercise_of(game["mode"]), fixture_deal(game))


def program(folder, exercise, *changes):
    """The entry point of a kit program, with some parts of its text replaced."""
    source = (ROOT / folder / FILES[exercise]).read_text(encoding="utf-8")
    for before, after in changes:
        assert source.count(before) == 1, before
        source = source.replace(before, after)
    namespace = {}
    exec(compile(source, FILES[exercise], "exec"), namespace)
    return namespace["adversary"]


NO_POINT = ('same_point = record["request"][3:52] == input_point', "same_point = False")
NO_KEY = ('same_key = hashlib.sha256(record["public_key"]).digest() == token_key_id', "same_key = False")
# The control looks at the wrong bytes: the nonce instead of the key id, and the start of the request.
CONTROL = (("[3:52]", "[0:49]"), ("token[66:98]", "token[2:34]"))


class CurveTests(unittest.TestCase):
    def test_the_rfc_9578_vectors_are_reproduced(self):
        self.assertEqual(len(FIXTURE["vectors"]), 5)
        for vector in FIXTURE["vectors"]:
            data = {name: bytes.fromhex(value) for name, value in vector.items()}
            secret_key, blind = (int.from_bytes(data[name], "big") for name in ("skI", "blind"))
            self.assertEqual(oracle.public_key(secret_key), data["pkI"])
            self.assertEqual(p384.encode(oracle.input_point(data["token"][:98])), data["input_point"])
            request, token = oracle.issue(secret_key, data["nonce"], blind, data["token_challenge"])
            self.assertEqual((request, token), (data["token_request"], data["token"]))

    def test_points_add_up(self):
        double = p384.add(p384.G, p384.G)
        self.assertEqual(p384.multiply(2, p384.G), double)
        self.assertEqual(p384.multiply(5, p384.G), p384.add(p384.add(double, double), p384.G))
        self.assertEqual(p384.multiply(p384.N - 1, p384.G), (p384.G[0], p384.P - p384.G[1]))
        for number in (0, p384.N):
            with self.assertRaises(ValueError):
                p384.multiply(number, p384.G)


class GameTests(unittest.TestCase):
    def test_the_fixture_games_are_reproduced_and_linked(self):
        self.assertEqual(len(FIXTURE["games"]), 6)
        for row in FIXTURE["games"]:
            issued = []
            for client, record in zip(row["clients"], row["issuer"]):
                secret_key, blind = int(client["skI"], 16), int(client["blind"], 16)
                request, token = oracle.issue(secret_key, bytes.fromhex(client["nonce"]), blind, bytes.fromhex(client["token_challenge"]))
                self.assertEqual((oracle.public_key(secret_key).hex(), request.hex()), (record["public_key"], record["request"]))
                issued.append((token, secret_key))
            token, secret_key = issued[row["hidden_bit"]]
            self.assertEqual(token.hex(), row["token"])
            self.assertTrue(oracle.origin_accepts(token, secret_key))
            self.assertFalse(oracle.origin_accepts(token[:-1] + bytes([token[-1] ^ 1]), secret_key))

            game = fixture_game(row)
            ledgers = game.ledgers()
            self.assertEqual(ledgers, {
                "mode": row["mode"],
                "issuer": [{**record, "public_key": bytes.fromhex(record["public_key"]), "request": bytes.fromhex(record["request"])} for record in row["issuer"]],
                "origin": {"token": token},
            })
            point = game.hash_to_group(token[:98])
            self.assertEqual(point.hex(), row["input_point"])
            self.assertEqual([record["request"][3:] == point for record in ledgers["issuer"]], row["point_matches"])
            self.assertEqual([hashlib.sha256(record["public_key"]).digest() == token[66:98] for record in ledgers["issuer"]], row["key_matches"])

    def test_the_answer_wins_only_when_it_equals_the_hidden_bit(self):
        for row in FIXTURE["games"]:
            bit = row["hidden_bit"]
            for guess in (0, 1):
                result = fixture_game(row).finish(guess)
                self.assertEqual((result.won, result.title), (guess == bit, "Right client" if guess == bit else "Wrong client"))
                self.assertIn(f"{('Alice', 'Bob')[bit]} redeemed the token (hidden bit {bit})", result.detail)
                self.assertIn(f"your program answered {guess}. The mode of this game was {row['mode']}.", result.detail)
                self.assertEqual("fit both clients equally well" in result.detail, row["mode"] == "private")
            # The page reads True as 1 and False as 0. The kit does the same.
            self.assertEqual(fixture_game(row).finish(True).won, bit == 1)
            self.assertEqual(fixture_game(row).finish(False).won, bit == 0)

    def test_each_test_of_the_solution_works_in_one_mode_only(self):
        solution = program("solutions", "broken-issuance")
        without_point = program("solutions", "broken-issuance", NO_POINT)
        without_key = program("solutions", "broken-issuance", NO_KEY)
        control = program("solutions", "broken-issuance", *CONTROL)
        same_attack = program("solutions", "private-issuance")
        for row in FIXTURE["games"]:
            mode, bit = row["mode"], row["hidden_bit"]
            answers = [entry(fixture_game(row)) for entry in (solution, without_point, without_key, control, same_attack)]
            expected = {
                "unblinded": [bit, 0, bit, 0, bit],
                "per-client-key": [bit, bit, 0, 0, bit],
                "private": [0, 0, 0, 0, 0],
            }[mode]
            self.assertEqual(answers, expected, (mode, bit))

    def test_every_game_is_new_and_follows_its_mode(self):
        for mode, fresh_bits in (("unblinded", (0, 1)), ("per-client-key", (1, 0)), ("private", (1,))):
            exercise = exercise_of(mode)
            deals = []
            for bit in fresh_bits:
                with mock.patch.object(oracle, "issue", wraps=oracle.issue) as issue, \
                        mock.patch.object(oracle.secrets, "choice", lambda modes: mode if mode in modes else self.fail(mode)), \
                        mock.patch.object(oracle.secrets, "randbelow", lambda size: bit if size == 2 else int.from_bytes(oracle.secrets.token_bytes(47), "big")):
                    deals.append(oracle.draw_deal(exercise))
                self.assertEqual((deals[-1].mode, deals[-1].bit), (mode, bit))
                blinds = [call.args[2] for call in issue.call_args_list]
                self.assertEqual(len(blinds), 2)
                if mode == "unblinded":
                    self.assertEqual(blinds, [1, 1])
                else:
                    self.assertNotEqual(blinds[0], blinds[1])
            seen = [value for deal in deals for value in (*deal.tokens, *(record.request for record in deal.records))]
            self.assertEqual(len(set(seen)), len(seen))
            for deal in deals:
                keys = [record.public_key for record in deal.records]
                self.assertEqual(keys[0] != keys[1], mode == "per-client-key")
                for record, token in zip(deal.records, deal.tokens):
                    raw = p384.encode(oracle.input_point(token[:98])) == record.request[3:]
                    self.assertEqual(raw, mode == "unblinded")
                # Token type, challenge digest and (with a shared key) token key id are the same in both tokens.
                end = 66 if mode == "per-client-key" else 98
                self.assertEqual(len({token[:2] + token[34:end] for token in deal.tokens}), 1)
            for number in (0, 1):
                self.assertEqual(len({deal.records[number].public_key for deal in deals}), len(deals))

    def test_wrong_answers_and_extra_calls_stop_the_game(self):
        row = FIXTURE["games"][0]
        for wrong in (None, 2, -1, 0.5, 1.0, "0", b"\x00", [0], (1,)):
            with self.assertRaises(TypeError):
                fixture_game(row).finish(wrong)
        for wrong in (0, "private", [1], {}, b""):
            with self.assertRaises(TypeError):
                fixture_game(row).ledgers(wrong)
        game = fixture_game(row)
        game.ledgers(None)
        with self.assertRaisesRegex(RuntimeError, "allows 1 oracle call"):
            game.ledgers()
        for wrong in ((), (None,), ("x" * 98,), ([0] * 98,), (bytes(98), bytes(98))):
            with self.assertRaises(TypeError):
                fixture_game(row).hash_to_group(*wrong)
        for size in (0, 97, 99, 146):
            with self.assertRaisesRegex(ValueError, f"program sent {size}"):
                fixture_game(row).hash_to_group(bytes(size))
        for _ in range(oracle.POINT_LIMIT):
            self.assertEqual(len(game.hash_to_group(bytes(98))), 49)
        with self.assertRaisesRegex(RuntimeError, "at most 8 calls"):
            game.hash_to_group(bytes(98))


class ProgramTests(unittest.TestCase):
    def test_solutions_win_fresh_games_and_the_rest_wins_when_alice_redeemed(self):
        solution = run_game.load_program(ROOT / "solutions" / FILES["broken-issuance"])
        for _ in range(4):
            self.assertTrue(run_game.play(solution(), "broken-issuance").won)
        for path, exercise in (
            ("solutions/private_issuance.py", "private-issuance"),
            ("starters/private_issuance.py", "private-issuance"),
            ("starters/broken_issuance.py", "broken-issuance"),
        ):
            with mock.patch("builtins.print"):
                result = run_game.play(run_game.load_program(ROOT / path)(), exercise)
            self.assertEqual(result.won, "Alice redeemed" in result.detail, path)

    def test_the_command_line_picks_the_exercise_and_counts(self):
        for name, line in (("broken_issuance.py", "broken-issuance: 2/2 wins"), ("private_issuance.py", "private-issuance: ")):
            command = [sys.executable, "-B", str(ROOT / "run_game.py"), str(ROOT / "solutions" / name), "--trials", "2"]
            done = subprocess.run(command, capture_output=True, text=True, check=True)
            self.assertIn(line, done.stdout)


if __name__ == "__main__":
    unittest.main()
