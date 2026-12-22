import hashlib


def adversary(oracle) -> int:
    ledgers = oracle.ledgers()
    token = ledgers["origin"]["token"]

    # The first 98 bytes of the token are the token input. The client turned
    # them into a point before it wrote its request, so we do the same.
    input_point = oracle.hash_to_group(token[0:98])
    token_key_id = token[66:98]

    links = []
    for record in ledgers["issuer"]:
        # Without blinding, the request contains the input point itself.
        same_point = record["request"][3:52] == input_point
        # The token key id is the SHA-256 hash of the public key. When every
        # client has its own key, the id belongs to one client only.
        same_key = hashlib.sha256(record["public_key"]).digest() == token_key_id
        # True counts as 1 and False counts as 0.
        links.append(same_point + same_key)

    # The client who redeemed the token has one link more than the other client.
    return 1 if links[1] > links[0] else 0
