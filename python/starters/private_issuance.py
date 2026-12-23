import hashlib


def adversary(oracle) -> int:
    ledgers = oracle.ledgers()
    alice, bob = ledgers["issuer"]
    token = ledgers["origin"]["token"]

    print("mode:", ledgers["mode"])
    print("Both clients have the same public key:", alice["public_key"] == bob["public_key"])

    # TODO: run your program from the first exercise here, without changing it.
    # First predict how often it wins when nothing is broken.
    # Return 0 for Alice or 1 for Bob. For now this always answers 0.
    return 0
