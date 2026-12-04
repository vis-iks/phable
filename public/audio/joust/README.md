# Tiny Joust: sounds

Tiny Joust plays named sound events. Every event has a voice made by the synth in `public/lib/sfx.js`, so
the game sounds without any file in this folder. To replace a voice with a recording:

1. Put the file in this folder (`public/audio/joust/`). Any format the phones' browsers decode: `.mp3`,
   `.m4a`, `.ogg`, `.wav`. Mono, short, normalised; keep a file under about 200 kB (music loops under 1 MB).
2. List it in `manifest.json` under the name of its event:

   ```json
   { "files": { "hit_perfect": "hit_perfect.mp3", "music_room": "music_room.ogg" } }
   ```

3. Reload the phones. Files are fetched and decoded with Web Audio after the first touch; an event whose
   file is missing, broken or still loading plays its synth voice.

The map from events to voices is `SOUNDS` in `public/games/joust.sound.js`; what fires them is `playBeats`
in `public/games/joust.hud.js` and the fitting room (`public/games/joust.room.js`).

## Events

Scope says which phones play the event. `own`: only the phone it concerns, at full volume. `duel`: only the
two phones whose knights are in that duel. `table`: every phone, each at 1 / sqrt(phones) of the volume, so
that eight phones together are about as loud as one.

| event | scope | when | suggested file |
| --- | --- | --- | --- |
| `step` | own | the carousel moves one slide | `step.mp3` |
| `pick` | own | a tab or a part of the knight is chosen | `pick.mp3` |
| `buy` | own | gear bought | `buy.mp3` |
| `deny` | own | tried to buy what the purse does not allow | `deny.mp3` |
| `ride` | own | RIDE pressed | `ride.mp3` |
| `vs` | table | the two knights are shown before the charge | `vs.mp3` |
| `tick` | table | countdown 3, 2, 1 | `tick.mp3` |
| `go` | table | the charge starts | `go.mp3` |
| `gallop_hooves` | duel | one step of a mount on legs (repeats faster with speed) | `gallop_hooves.mp3` |
| `gallop_wheels` | duel | one beat of a mount on wheels | `gallop_wheels.mp3` |
| `gallop_wings` | duel | one beat of a winged mount | `gallop_wings.mp3` |
| `gallop_hop` | duel | one hop of a hopping mount | `gallop_hop.mp3` |
| `trumpet` | duel | a mount with a trunk charges | `trumpet.mp3` |
| `jet` | duel | a mount with a jet charges | `jet.mp3` |
| `lance_down` | duel | my lance starts to come down | `lance_down.mp3` |
| `thud` | duel | the knights meet (the hit stop starts) | `thud.mp3` |
| `hit_glance` | duel | a late or glancing hit | `hit_glance.mp3` |
| `hit_clean` | duel | a good hit | `hit_clean.mp3` |
| `hit_perfect` | duel | a perfect hit | `hit_perfect.mp3` |
| `miss` | duel | the lance misses | `miss.mp3` |
| `lance_break` | duel | a lance breaks on a hit | `lance_break.mp3` |
| `splat` | duel | blood lands on the field | `splat.mp3` |
| `fall` | duel | a knight hits the ground | `fall.mp3` |
| `crowd_cheer` | table | somebody was unhorsed, and at the ceremony | `crowd_cheer.mp3` |
| `crowd_gasp` | table | both knights hit and nobody fell | `crowd_gasp.mp3` |
| `win` | own | I won my duel | `win.mp3` |
| `lose` | own | I lost my duel | `lose.mp3` |
| `coins` | own | points and coins fly to my score | `coins.mp3` |
| `fanfare` | table | the ceremony after the last round | `fanfare.mp3` |
| `music_room` | one phone | loop for the fitting room | `music_room.ogg` |
| `music_track` | one phone | loop for the charge and the result | `music_track.ogg` |

The gallop is not one long loop: the game plays one step at a time, at the pace and pitch of the mount, so
a gallop file should be a single step (about 0.1 s).

Music plays on one phone only (the first player's, the "band" phone), at about a third of the volume of
the effects. A music file should loop cleanly; without one the game plays a small generated tune.

## Rules the code keeps

- No audio context and no audio node before the first touch on a phone (`sfx.unlock()` in `public/app.js`).
- The speaker button at the top of the screen mutes this phone; the choice is remembered on the phone.
- `soundLog` in `joust.sound.js` counts the events asked for and played, for checking a play-through
  without ears: `(await import('/games/joust.sound.js')).soundLog` in the console.
