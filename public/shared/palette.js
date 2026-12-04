// One palette for everything: lobby, players, creatures, backgrounds. Dusty candy colours on a warm plum ink, in the spirit of
// Sokpop Collective's small games: few colours, flat, loud, a little off. Add a colour here before using a new hex anywhere else.
export const P = {
  ink: '#2e1f3e', plum: '#5a3a6e', cream: '#fff3dc', paper: '#f6e3c0', white: '#ffffff',
  pink: '#ff7aa8', rose: '#f25c6e', coral: '#ff8a5c', orange: '#ffa53c', yellow: '#ffd84d',
  lime: '#b9e769', green: '#58c98b', teal: '#2fbfae', sky: '#6ccdf2', blue: '#5a86f2',
  violet: '#9b7bf0', lilac: '#d3a8f5', brown: '#b0704c',
};
/** Player colours, in join order: as far apart as eight colours on one table can be. */
export const PLAYER_COLORS = [P.yellow, P.pink, P.sky, P.lime, P.coral, P.violet, P.teal, P.rose];
/** Second colours for creature patterns, tails and antennae. */
export const ACCENTS = [P.rose, P.coral, P.orange, P.yellow, P.lime, P.green, P.teal, P.sky, P.blue, P.violet, P.lilac, P.pink, P.brown, P.cream];
/** Background per game or scene: two neighbouring tones and a pattern (see patternTexture in lib/pixel.js). */
export const WORLDS = {
  race: { kind: 'confetti', a: '#ffb347', b: '#ff9a3c', speed: 0.008 },
  toss: { kind: 'waves', a: '#6ccdf2', b: '#58bde6', speed: 0.006 },
  hockey: { kind: 'grain', a: '#ff9cc0', b: '#ff86b1', speed: 0 },
  bumper: { kind: 'stripes', a: '#ff8a5c', b: '#f9774a', speed: 0.004 },
  curling: { kind: 'waves', a: '#d4eefb', b: '#bfe3f6', speed: 0 },
  td: { kind: 'tufts', a: '#9bdc7a', b: '#84cc66', speed: 0 },
  joust: { kind: 'tufts', a: '#b9e769', b: '#a3d858', speed: 0 },
  battle: { kind: 'tufts', a: '#c9e87c', b: '#b3d968', speed: 0 },
  course: { kind: 'grain', a: '#f6e3c0', b: '#ecd4a8', speed: 0 },
  tug: { kind: 'stripes', a: '#ff7aa8', b: '#ff8fb6', speed: 0.012 },
  reflex: { kind: 'confetti', a: '#9b7bf0', b: '#8a69e6', speed: 0.006 },
  whack: { kind: 'dots', a: '#ffd84d', b: '#ffc233', speed: 0.01 },
  done: { kind: 'confetti', a: '#58c98b', b: '#49bb7c', speed: 0.015 },
};
