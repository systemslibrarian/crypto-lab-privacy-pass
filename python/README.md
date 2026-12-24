# Privacy Pass Python kit

This kit plays the same games as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-privacy-pass/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

## Start here

1. Open `starters/broken_issuance.py` and read it. It already cuts the token into its parts.
2. Run it. It always answers 0, so it wins about half of the games.

   ```sh
   python3 run_game.py starters/broken_issuance.py
   ```

3. Change the program until it wins every game.
4. Put the same attack into `starters/private_issuance.py`. Predict the result before you run it.

On Windows, type `py` instead of `python3`.

## The two exercises

| File | What the lab does | A correct attack wins |
| --- | --- | --- |
| `broken_issuance.py` | a fair coin picks one of two broken modes | every game |
| `private_issuance.py` | every request has a new random blind, and both clients have the same public key | about half of the games, because the attack learns nothing |

In every game, Alice and Bob each get one token. A fair coin (the hidden bit) decides who redeems a
token at the origin. Return 0 if you think that it was Alice, or 1 for Bob. You win a game when your
answer equals the hidden bit.

Your program may call `oracle.ledgers()` once per game. The result is a dictionary:

- `mode`: the text `unblinded`, `per-client-key` or `private`.
- `issuer`: a list with one record for Alice and one for Bob. Each record has `client` (the name),
  `public_key` (49 bytes, the issuer key that this client was given) and `request` (52 bytes).
- `origin`: a dictionary with `token` (146 bytes).

| Bytes of a request | Part |
| --- | --- |
| `request[0:2]` | token type |
| `request[2:3]` | last byte of the token key id |
| `request[3:52]` | request point |

| Bytes of a token | Part |
| --- | --- |
| `token[0:2]` | token type |
| `token[2:34]` | nonce |
| `token[34:66]` | challenge digest |
| `token[66:98]` | token key id |
| `token[98:146]` | authenticator |

The first 98 bytes of a token are the token input. `oracle.hash_to_group(token_input)` returns its input
point (49 bytes). This is the point before the client multiplied it by the blind. You may call it 8
times per game.

A Python exception, more calls than allowed, or an answer other than 0 or 1 stops the run with an
error. An error is never counted as a win or a loss.

In the mode `unblinded`, the blind is always 1, so it changes nothing. In the mode `per-client-key`,
the blinds are random, but the issuer gives each client a different public key.

`run_game.py` prints what happened in each game, then your success rate with a 95% interval.
Add `--trials 20` to play more games.

As on the page, your program runs in its own Python process and gets only the methods of the oracle.
The secret values stay in the other process. Your program may use 4 seconds for each game. An error, a
broken rule or more time than that ends the whole run, and the stopped game is not a win and not a loss.

## What is in the kit

- `starters/`: programs for you to finish.
- `solutions/`: one worked answer for each exercise. Try it yourself first.
- `oracle.py`: issuing, redeeming and the rules of the game.
- `run_game.py`: plays the games and counts the wins.
- `labkit/separate_process.py`: runs your program in its own process.
- `labkit/`: small helper functions and the curve arithmetic. You do not need them for these exercises.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`.

This is a small teaching program. Real software should use a maintained and reviewed library.
