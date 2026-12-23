import hashlib


def adversary(oracle) -> int:
    ledgers = oracle.ledgers()
    alice, bob = ledgers["issuer"]
    token = ledgers["origin"]["token"]

    # The parts of the redeemed token, as RFC 9578 defines them (146 bytes together).
    token_type = token[0:2]
    nonce = token[2:34]
    challenge_digest = token[34:66]
    token_key_id = token[66:98]
    authenticator = token[98:146]

    print("mode:", ledgers["mode"])
    print("token key id:", token_key_id.hex())
    for record in (alice, bob):
        request = record["request"]
        print(record["client"], "sent the request point", request[3:52].hex())

    # TODO: find something that links the token to one of the two records.
    # hashlib.sha256(data).digest() returns the SHA-256 hash of some bytes.
    # oracle.hash_to_group(token_input) turns a token input (98 bytes) into its input point.
    # Return 0 for Alice or 1 for Bob. For now this always answers 0.
    return 0
