import hashlib


def adversary(oracle) -> int:
    ledgers = oracle.ledgers()
    token = ledgers["origin"]["token"]
    input_point = oracle.hash_to_group(token[0:98])
    token_key_id = token[66:98]

    links = []
    for record in ledgers["issuer"]:
        # Each client multiplied its input point by a secret random blind,
        # so this is never true.
        same_point = record["request"][3:52] == input_point
        # Both clients use the same public key, so this is true for both.
        same_key = hashlib.sha256(record["public_key"]).digest() == token_key_id
        # True counts as 1 and False counts as 0.
        links.append(same_point + same_key)

    # This is the attack from the first exercise. Now both clients have the
    # same number of links in every game. The answer is always 0, and it is
    # right only when Alice redeemed the token: in half of the games.
    return 1 if links[1] > links[0] else 0
