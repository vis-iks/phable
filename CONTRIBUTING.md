# Contributing

```
git clone … && cd partytable
npm install          # also copies browser vendor files (scripts/vendor.mjs)
npm run dev          # restarts the server on change
npm run check        # lint + all tests: run before every commit
```

## Ground rules

- **Server code stays isomorphic.** `src/room.js`, `src/layout.js`, `src/physics.js` and `src/games/*` must run in Node *and* the browser
  (LAN mode hosts the room in a tab). No `fs`, `process`, `Buffer` in them. Server-only code lives in `src/server/`.
- **Never trust the client.** New message fields go through validation (`cleanInput` for game input). Add a case to `test/robustness.test.js`.
- **Physics in mm, time from `room.now()`.** Games must be testable with a fake clock.
- **Every behaviour change needs a test.** Realtime claims need a measurement, not an adjective.
- Keep numbers honest: say whether a measurement is simulated, headless, or on real devices.

## Adding a game

See `docs/WRITING-A-GAME.md`. Checklist: server module, client module, registered in `src/games/index.js`, a test in
`test/games.test.js`, a row in the README games table, and a line in the lobby `blurb`/`needs`.

## Commits and PRs

Small, focused commits with the reason in the message. A PR should describe what changed, how you tested it, and what you could *not* test
(for example "not tried on iOS Safari").
