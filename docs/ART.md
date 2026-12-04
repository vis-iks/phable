# Art direction

Small interactive toys made by creative people: playful, colourful, experimental. Charm, discovery and personality beat technical complexity and realism.
This is the brief for both the 2D (Phaser) and the 3D (Three.js) games; the rules at the bottom say how the code keeps to it.

## Principles
- Simple geometry, recognisable silhouettes. Chunky, exaggerated proportions. Minimal surface detail.
- Limited, harmonious palettes. Imperfect, organic shapes. Whimsical environments.
- Playful, slightly unusual characters with strong personality.

## 2D
Low-resolution pixel art, chunky sprites, limited palettes, simple tile-like environments, bouncy animation, handmade-looking UI.

## 3D
Low-poly, flat-shaded materials, soft lighting and shadows, simplified environments, miniature-diorama compositions, organic, slightly exaggerated animation.

## Shared by 2D and 3D
Palettes, character design principles, environmental themes, typography, UI elements, sound design, playful feedback on every interaction.

## How the code keeps to it
| Rule | Where |
| --- | --- |
| Everything dynamic is drawn small, then snapped to hard pixels with a 1px ink outline (no anti-aliasing, whole-number scaling) | `public/lib/pixelart.js` (`snapOutline`, `hardPixels`) |
| One palette for everything: plum ink, cream, a dozen dusty candy colours; shadows lean plum, lights lean cream | `public/shared/palette.js` (`P`, `PLAYER_COLORS`, `ACCENTS`, `WORLDS`), `public/lib/pixel.js` (`INK`, `patternTexture`) |
| All text is one pixel-ish glyph set, never system text objects | `public/lib/kit.js` `word()` |
| Characters are creatures: spine body, pattern, googly eyes, moods, walking legs, shadow, seeded from the player's name; with hats and a damped-spring jelly; nothing stands still | `public/lib/creature.js`, `public/lib/kit.js` `blob`, `poke`, `setFace`, `setHat` |
| Typography: DynaPuff for anything loud, Fredoka for reading; ink outline on light text, cream edge on dark text. Tiny Joust, being pixel art, is set in Pixelify Sans 700 with a thin square outline (`scene.kitFont`) | `public/fonts`, `kit.js` `word()`, `public/index.html` |
| Limbs are procedural: FABRIK + travelling wave, two-tone, tip-weighted shadow, eyes that follow | `public/shared/tentacle.js`, `public/lib/tentacle-view.js` |
| Every hit, tap and win gets a shout, a burst or a squash | `shout`, `burst`, `poke`, server `fx` channel |
| 3D: low-poly flat-shaded meshes, soft shadows, rendered at ~0.5 mm per pixel and scaled up unsmoothed; towers wear faces on top so they read as characters from straight above; the `Tentacle` maths drives a tube | `public/lib/stage3d.js`, `public/lib/tentacle-3d.js`, `public/games/td.stage3d.js` |

## Credits
The tentacle technique follows Smitner Studio's MIT-licensed `tentacle-arm-showcase`; the hard-pixel-plus-outline pass follows the creature drawer of Darwin Was Wrong.
