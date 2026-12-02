# Security

## Threat model

PartyTable is a public-facing realtime server for casual games. Anyone who can reach it can open a socket and send arbitrary bytes.
There are no accounts and no persistent data; room codes are the only access control (4 letters, 331k combinations).
**Do not treat a room code as a secret**, and do not put anything sensitive in a game.

## What is defended

Payload and rate limits, per-IP connection caps, room and device caps, input whitelisting (no NaN/Infinity into physics), name sanitising,
path-traversal-safe static serving, a strict Content-Security-Policy and other security headers, owner-only commands, crash isolation
for game code. Each has a test in `test/robustness.test.js`.

## Known gaps

- Room codes can be guessed or enumerated by a determined attacker (rate limiting slows this; it does not stop it).
- A client can lie about its latency need and force a larger room-wide render delay (clamped to 300 ms).
- No origin check by default (`ALLOWED_ORIGINS` enables one).
- In LAN mode the host tab is authoritative and sees every peer's messages.
- The server has not had an external security review.

## Reporting

Please report vulnerabilities privately to the maintainers (open a private security advisory on the repository) rather than a public issue.
