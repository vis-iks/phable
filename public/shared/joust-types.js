// The shapes of Tiny Joust's data, as JSDoc typedefs. Nothing in here runs and no phone ever downloads this file:
// the other joust files only point at it from comments, like `@param {import('./joust-types.js').Genome} genome`,
// and `npm run typecheck` (tsc, no build) holds the code to them.

// ---------------------------------------------------------------- the mount

/**
 * The numeric genes of a mount, each 0..1.
 * The last four are the bionic ones: machine parts that only the lab escapees bring into the game.
 * @typedef {'legs' | 'neck' | 'bulk' | 'len' | 'horns' | 'hop' | 'shell' | 'wing' | 'ears' | 'nose' | 'tusk'
 *   | 'trunk' | 'antler' | 'spike' | 'claw' | 'jet' | 'wheel' | 'spring' | 'arm'} GeneKey
 */
/** @typedef {'beak' | 'snout' | 'muzzle' | 'wide' | 'stalk' | 'point' | 'jaw' | 'plain' | 'round'} HeadKind */
/** @typedef {'web' | 'hoof' | 'pad' | 'crab'} FeetKind */
/** @typedef {'feather' | 'curl' | 'puff' | 'stub' | 'none' | 'thick' | 'long'} TailKind */
/** @typedef {'round' | 'box' | 'cat' | 'deer' | 'bird' | 'low'} BuildKind */
/** @typedef {'plain' | 'belly' | 'spots' | 'patch' | 'stripe' | 'band' | 'bare'} CoatKind */

/**
 * The either/or genes of a mount. quad is 1 for an animal on four legs and 0 for one on two.
 * @typedef {Object} Parts
 * @property {HeadKind} head
 * @property {FeetKind} feet
 * @property {TailKind} tail
 * @property {number} quad
 * @property {BuildKind} build
 * @property {CoatKind} coat
 */
/** @typedef {keyof Parts} PartKey */

/**
 * One of the animals everybody starts from: every gene, every part, a name and two colours ("#rrggbb").
 * c1 is the coat, c2 the second colour (belly, patches, beak, shell).
 * @typedef {Record<GeneKey, number> & Parts & { name: string, c1: string, c2: string }} Species
 */
/**
 * A mount: a species or any child of any pairing. gen counts generations (1 for a starting animal).
 * The genes, parts and colours are what shows (the phenotype): the painter and the duel read only those.
 * dna is the genotype they follow from: two copies of every gene as one short string (see joust-genes.js).
 * @typedef {Species & { gen: number, dna: string }} Genome
 */

// ---------------------------------------------------------------- inheritance (joust-genes.js)

/** Everything a mount has two copies of: the genes, the parts and the two colours. @typedef {GeneKey | PartKey | 'c1' | 'c2'} LocusKey */
/**
 * One copy of a gene: a number 0..1 for a gene (0: the feature is not there), a value from PARTS for a part,
 * the name of a colour for c1 and c2.
 * @typedef {number | string} Allele
 */
/** A genotype: the two copies of every gene, one from each parent. @typedef {Record<LocusKey, [Allele, Allele]>} Alleles */
/**
 * A trait a mount carries without showing it.
 * @typedef {Object} Carried
 * @property {LocusKey} key  the gene
 * @property {'feature' | 'part' | 'colour'} kind
 * @property {string} label  a word or two for the fitting room: "wings", "stripes", "beak head"
 * @property {Allele} [value]  for a hidden part: the copy that does not show ('stripe', 'beak', 0 for two legs)
 * @property {string} [colour]  "#rrggbb", for a hidden colour
 */
/** The seeded random numbers of src/engine/rng.js. @typedef {ReturnType<typeof import('../../src/engine/rng.js').rng>} Random */

/**
 * The shape of a mount in art pixels (x forward from the middle, y up from the ground). See geom() in the model.
 * @typedef {Object} Geometry
 * @property {boolean} slug  no legs to speak of: it glides on its belly
 * @property {number} leg  leg length
 * @property {number} rb  body radius (half its height)
 * @property {number} hl  half the length of the straight part of the body
 * @property {number} cy  height of the middle of the body
 * @property {number} seatX  where the saddle sits: on the back, or on top of a spiral shell
 * @property {number} seatY
 * @property {number} nl  neck length
 * @property {number} nx  where the neck leaves the body
 * @property {number} ny
 * @property {number} hx  the middle of the head
 * @property {number} hy
 * @property {number} hr  head radius
 * @property {number} sit  how far a hopper sits up on its haunches
 * @property {number} top  the highest point: head plus horns and ears
 */

/**
 * What a genome does on the track. See stats() in the model.
 * @typedef {Object} Stats
 * @property {number} h  saddle height, track units
 * @property {number} head  head height, track units
 * @property {number} vmax  top speed, track units per second
 * @property {number} acc  acceleration
 * @property {number} mass
 * @property {number} stab  how well the rider stays on
 * @property {number} hop  bounce
 * @property {number} guard  how much of a lance the neck, antlers and trunk take
 * @property {number} gore  horn strength
 * @property {number} trip  claws and spikes that go for the legs
 * @property {number} armour  shell and spikes against horns
 */
/**
 * Stats on the track: plus the phase of the hop, and, inside a duel, what the knight's armour does
 * (shield and plate are factors on the blow received, 1 without the gear).
 * @typedef {Stats & { phase: number, shield?: number, plate?: number }} Kit
 */

// ---------------------------------------------------------------- the knight

/** @typedef {'helm' | 'plate' | 'shield' | 'plume' | 'cape' | 'banner'} GearKey */
/**
 * One thing in the shop.
 * @typedef {Object} GearItem
 * @property {string} name
 * @property {number} cost  coins
 * @property {'armour' | 'flair'} kind
 * @property {string} blurb
 */
/** @typedef {'helm' | 'visor' | 'crest' | 'coat' | 'build' | 'metal'} LookKey */
/**
 * How a knight looks: for each part, an index into its list of shapes in LOOK.
 * @typedef {Record<LookKey, number>} Look
 */

// ---------------------------------------------------------------- the duel

/** @typedef {'a' | 'b'} Side */
/**
 * How a duel ended: 'a' or 'b' unseated the other, 'tie' both fell, 'clashA' or 'clashB' nobody fell and
 * that side struck harder, 'pass' nothing landed. 'practice': a run at the quintain, on a bye.
 * @typedef {'a' | 'b' | 'tie' | 'clashA' | 'clashB' | 'pass' | 'practice'} Outcome
 */
/**
 * A touch of the player during the charge: [server time in ms, 1 for a finger coming down or 0 for it lifting].
 * @typedef {[number, number]} HoldEvent
 */
/**
 * How good a strike was: set in time ('perfect', 'good'), set so early that the arm tired ('early'), still
 * swinging at the meet ('late'), the same for a player who never touched the phone ('auto'), or no timing in
 * it at all ('plain': tests and the balance survey).
 * @typedef {'perfect' | 'good' | 'early' | 'late' | 'auto' | 'plain'} StrikeQuality
 */
/**
 * A knight's strike as the duel reads it. See strikeOf() in the model.
 * @typedef {Object} Strike
 * @property {StrikeQuality} q
 * @property {number} c  how far the lance was lowered at the meet, 0..1
 * @property {number} power  factor on the power of the lance
 * @property {number} wobble  factor on how far its point wanders
 * @property {boolean} hit  whether the lance was low enough to hit at all
 */
/**
 * Where a lance is at one moment. See couchAt() in the model.
 * @typedef {Object} Couch
 * @property {number} c  how far it is lowered, 0 (upright) to 1 (set)
 * @property {boolean} down  it is being lowered or held down
 * @property {boolean} auto  the knight lowered it by himself: his player was not holding in time
 * @property {boolean} touched  the player has touched the phone
 * @property {number} setFor  ms it has been set for; negative: how long it still needs
 */
/**
 * How a knight leaves the saddle: launch speed and spin, track units per second.
 * @typedef {{ vx: number, vy: number, spin: number }} Launch
 */
/**
 * One side of a resolved duel.
 * @typedef {Object} DuelSide
 * @property {number} aim  degrees the lance was tipped
 * @property {boolean} hit  whether the lance landed
 * @property {number} dh  how far off centre the lance point was
 * @property {boolean} gored  whether horns, claws or spikes connected
 * @property {number} power  the whole blow this side dealt
 * @property {number} stab  how much this side could take
 * @property {boolean} falls
 * @property {Launch | null} fly  set when this side falls
 * @property {StrikeQuality} [q]  how well the lance was set
 */
/**
 * What is fixed about a duel the moment the charge starts. impactT is seconds after the start; phases are
 * the hop phases of both mounts, aims the angles the lances are lowered to.
 * @typedef {Object} Approach
 * @property {number} impactT
 * @property {number} seed
 * @property {{ a: number, b: number }} phases
 * @property {{ a: number, b: number }} aims
 */
/**
 * A resolved duel: the approach and how it ended.
 * @typedef {Approach & { a: DuelSide, b: DuelSide, outcome: Outcome }} DuelResult
 */
/**
 * A duel as the server sends it. From the start of the charge: both mounts (gb is null for a practice run
 * at the quintain), the server time the charge starts, the approach, and every touch of both players so
 * far. Once the knights have met the server adds how it ended (a, b, outcome), and for a practice run the
 * coins it earned.
 * @typedef {Approach & Partial<Pick<DuelResult, 'a' | 'b' | 'outcome'>> & {
 *   ga: Genome,
 *   gb: Genome | null,
 *   t0: number,
 *   holds: { a: HoldEvent[], b: HoldEvent[] },
 *   coins?: number,
 * }} Duel
 */
/**
 * Two players paired for a round. b is null for a bye.
 * @typedef {{ a: string, b: string | null }} Pairing
 */

// ---------------------------------------------------------------- the game state

/**
 * A player as the engine lists them in the state. gain is what they scored in the round just played.
 * @typedef {Object} JoustPlayer
 * @property {string} id
 * @property {string} name
 * @property {string} color
 * @property {number} score
 * @property {number} [gain]
 * @property {number} [coin]  the coins the round just played brought in
 * @property {boolean} [bot]  a knight without a phone (see src/games/joust.js)
 */
/**
 * One lane of the table. la and lb say whether each side has locked in; duel is set once they charge.
 * a can be null for a moment while a player is leaving.
 * @typedef {Object} Lane
 * @property {string | null} a
 * @property {string | null} b
 * @property {boolean} la
 * @property {boolean} lb
 * @property {Duel} [duel]
 */
/**
 * The public state of a game of Tiny Joust, the same on the server and on every phone.
 * @typedef {Object} JoustState
 * @property {string} phase  'howto' | 'intro' | 'setup' | 'vs' | 'charge' | 'result' | 'done'
 * @property {number} endsAt  server time the phase ends, ms (0 for none)
 * @property {JoustPlayer[]} players
 * @property {number} round
 * @property {number} rounds
 * @property {number} seed  this round's seed for hands and children
 * @property {Lane[]} lanes
 * @property {Record<string, Genome>} mounts  by player id
 * @property {Record<string, string>} picks  by player id: the key of the chosen option
 * @property {Genome[]} wild  the wild partners on offer this round
 * @property {Record<string, number>} coins
 * @property {Record<string, GearKey[]>} gear
 * @property {Record<string, Look>} looks
 * @property {number} need  how high a lane has to be for this round's mounts, track units (laneNeed)
 * @property {number[][]} marks  what every duel so far has left on the field (duelMark in the model)
 * @property {string[]} skipped  who has tapped the how-to away
 * @property {string[]} again  who has asked for another game after the ceremony
 * @property {string[]} [winners]  player ids, once the game is done
 * @property {string[]} [podium]  the top three, best first, once the game is done
 */
/**
 * The part of the state that options() and chosen() read. Tests and previews pass just this.
 * @typedef {Object} ChoiceState
 * @property {number} round
 * @property {number} seed
 * @property {{ id: string, name: string, color?: string }[]} players
 * @property {Record<string, Genome>} mounts
 * @property {Genome[]} [wild]
 */
/**
 * Something a player can pick in the fitting room. g is the partner (null for "keep"), child what they would
 * ride, key what goes over the wire.
 * @typedef {Object} Option
 * @property {string} key
 * @property {string} label
 * @property {Genome | null} g
 * @property {Genome} child
 * @property {string} [color]  the owner's colour, for another player's mount
 */

// ---------------------------------------------------------------- playback on the phone

/**
 * Where a knight or a lance is drawn: track units, y up from the ground.
 * @typedef {{ x: number, y: number, rot: number, down: boolean }} RiderPose
 */
/** @typedef {{ x: number, y: number, ang: number, len: number, broken: boolean }} LancePose */
/**
 * Everything on screen for one side of a duel at one moment. See pose() in joust.ui.js.
 * @typedef {Object} Pose
 * @property {number} x  where the mount is on the track
 * @property {number} meetX  where it is when the knights meet
 * @property {Genome} g  the mount
 * @property {Kit} [k]  its stats (absent while standing at the start)
 * @property {number} dir  1 riding right, -1 riding left
 * @property {boolean} impact  the knights have met
 * @property {boolean} stopped  they have met and are holding still (the hit stop, or no outcome yet)
 * @property {number} couch  how far the lance is lowered, 0..1
 * @property {number} t  seconds since the charge started
 * @property {boolean} hit  this side's lance landed
 * @property {number} hop  how high the hop lifts the saddle right now
 * @property {boolean} running
 * @property {RiderPose} rider
 * @property {LancePose} lance
 */
/** @typedef {{ x: number, y: number, w: number, h: number }} Rect */
/** The three tabs of the fitting room. @typedef {'mount' | 'knight' | 'shop'} Tab */
/**
 * Where everything in the fitting room is, in the phone's own screen mm. See panel() in joust.ui.js. The
 * lists that belong to another tab are empty.
 * @typedef {Object} Panel
 * @property {Rect} timer  the bar that shrinks as the time runs out
 * @property {Rect} stage  the carousel: one big animal (or the knight)
 * @property {number} floor  the height of the ground the animal stands on
 * @property {Rect} prev  the arrow to the slide before
 * @property {Rect} next  the arrow to the slide after
 * @property {Rect} strip  the two parents of the child on show, small
 * @property {{ x: number, y: number }} name  the middle of the name under the animal
 * @property {number} dotsY  the height of the row of dots that says which slide this is
 * @property {Rect} info  the space between the carousel and the tabs
 * @property {Rect[]} stats  the six bars (mount tab)
 * @property {Rect} carries  the row of hidden traits (mount tab)
 * @property {Rect[]} parts  one button per part of the knight's look (knight tab)
 * @property {(Rect & { k: GearKey })[]} shop  one card per piece of gear (shop tab)
 * @property {(Rect & { k: Tab })[]} tabs
 * @property {Rect} lock  the ride button
 */
/**
 * What a touch in the fitting room is on. See hit() in joust.ui.js.
 * @typedef {{ kind: 'tab', k: Tab } | { kind: 'prev' | 'next' | 'lock' | 'stage' } | { kind: 'part', i: number } | { kind: 'gear', k: GearKey }} Hit
 */
/**
 * One of the six bars of the fitting room: what the mount on show has, and what my mount has now.
 * @typedef {{ key: string, value: number, was: number | null }} StatChange
 */
/**
 * A hidden trait as the fitting room shows it: an icon, or a dot of a hidden colour.
 * @typedef {{ icon?: string, colour?: string, label: string }} CarriedChip
 */
/**
 * What the phone sends: k is the kind ('b' breed pick, 'g' gear, 'r' knight look, 'l' lock in, 's' skip the
 * how-to, 'h' a finger down or up during the charge, 'a' another game), ph the payload. A hold carries
 * down or up and t, the phone's synced clock in ms.
 * @typedef {{ k: string, ph?: string, down?: boolean, up?: boolean, t?: number }} JoustInput
 */
/**
 * The phone's view of its own slice of the table, in mm.
 * @typedef {{ dw: number, dh: number }} View
 */
/**
 * What the client hands a game every frame (see lib/stage.js): the state, who I am, the server clock and
 * where this phone lies.
 * @typedef {Object} Frame
 * @property {JoustState} state
 * @property {string} me  my player id
 * @property {number} now  server time, ms
 * @property {{ w: number, h: number }} world  the whole table, mm
 * @property {{ view?: View | null, screen: (ctx: CanvasRenderingContext2D, draw: (dev: { w: number, h: number }) => void) => void }} [surface]
 * @property {{ sendInput?: (message: JoustInput) => void }} [client]
 */

// ---------------------------------------------------------------- the painter

/** @typedef {CanvasRenderingContext2D} Layer  a small canvas being drawn on, one canvas pixel per art pixel */
/**
 * The little the painter needs of a Phaser scene: somewhere to keep finished sprite sheets by key.
 * @typedef {Object} TextureHost
 * @property {{ exists(key: string): boolean, addCanvas(key: string, canvas: HTMLCanvasElement): SheetTexture | null }} textures
 */
/**
 * @typedef {Object} SheetTexture
 * @property {(name: number, sourceIndex: number, x: number, y: number, width: number, height: number) => unknown} add
 */
/**
 * How an animal of one build carries itself. See POSTURE in games/joust-art/posture.js.
 * @typedef {Object} Posture
 * @property {number} slope  how much the shoulders stand above the hips
 * @property {number} wither  the bump over the shoulders
 * @property {number} dip  the hollow of the loin
 * @property {number} chest  how far the underside hangs below the midline at the front, in body radii
 * @property {number} waist  the same at the back
 * @property {number} fall  how round the front end is
 * @property {number} rump  how round the back end is
 * @property {number} hip  where the near hind leg stands along the body
 * @property {number} sho  where the near foreleg stands
 * @property {number} out  how far the head pokes out in front of the chest, in head sizes
 */
/**
 * What kind of animal is being painted, worked out once from the genome.
 * @typedef {Object} MountKind
 * @property {boolean} hopper  sits up and jumps (frog, kangaroo, rabbit)
 * @property {boolean} slug  no legs: it glides on its belly, whatever else its genes say
 * @property {boolean} bird  walks on two legs
 * @property {boolean} column  the box build: legs like pillars (pig, rhino, elephant)
 * @property {boolean} deer
 * @property {boolean} cat
 * @property {boolean} low  the low build: sprawling legs (tortoise, croc, crab)
 * @property {boolean} elephant  a trunk that hangs is drawn: it carries the head like an elephant
 * @property {boolean} bat  a skin wing instead of a feathered one
 */
/**
 * The colours of one animal.
 * @typedef {Object} MountColours
 * @property {string} coat  the body
 * @property {string} shade  a little darker: tails, near crab legs, eye stalks
 * @property {string} dark  much darker: spots, far ears, far crab legs
 * @property {string} head  head and neck (the second colour on a bare-necked animal)
 * @property {string} limb  near legs
 * @property {string} limbFar  far legs
 */
/**
 * Where the head is and how big.
 * @typedef {Object} HeadPlan
 * @property {number} x  the middle of the head
 * @property {number} y
 * @property {number} size  its radius; head outlines are given in this unit
 * @property {boolean} big  big enough for a two-pixel eye
 * @property {number} nod  how far it is pushed forward by the run right now
 * @property {number} cos  cosine and sine of the pitch (a hoofed animal carries its nose down)
 * @property {number} sin
 * @property {number} tipX  the tip of the nose: where trunk, tusk and nose horn grow
 * @property {number} tipY
 */
/**
 * A joint of a leg: [how far down the line from hip to foot (0..1), how far out sideways (forward is
 * positive), width].
 * @typedef {[number, number, number]} Joint
 */
/**
 * Everything about the walking legs that does not change between the near and the far side.
 * @typedef {Object} LegPlan
 * @property {number} top  width at the hip
 * @property {number} bottom  width at the foot
 * @property {number} hipX  where the near hind leg leaves the body
 * @property {number} hipY
 * @property {number} shoulderX  where the near foreleg leaves the body
 * @property {number} shoulderY
 * @property {number} stride  how far a foot travels along the ground in one cycle
 * @property {number} toe  how far the foot sticks out in front
 * @property {boolean} columnFoot  a wide flat foot with toenails
 * @property {string} nail  toenail colour
 * @property {Joint[]} hind
 * @property {Joint[]} fore
 */
/**
 * The painter's context for the body of one frame of one mount: what is being painted and in which pose.
 * @typedef {Object} MountBody
 * @property {Genome} genome
 * @property {Geometry} geo
 * @property {boolean} running
 * @property {number} phase  how far through the run cycle, 0..1
 * @property {number} sway  sine of the run cycle, -1..1: what tails, trunks and wings swing with
 * @property {number} kick  0..1: how far a hopper's hind legs are stretched
 * @property {number} bob  how far the body is lifted in this frame
 * @property {number} cy  height of the middle of the body, bob included
 * @property {number} halfLength  half the body from rump to chest
 * @property {BuildKind} build
 * @property {MountKind} is
 * @property {Posture} posture
 * @property {{ angle: number, cos: number, sin: number }} tilt  how far a hopper sits up
 * @property {MountColours} colours
 * @property {import('../games/joust-art/places.js').Shown} shown  what of the animal is drawn, after
 *   thresholds and places: the painter sizes every feature from this, never from the gene itself
 * @property {ReturnType<typeof import('../games/joust-art/places.js').riderSpace>} space  the knight's space
 */
/**
 * One frame of one mount, planned but not painted: the body, where the head is and how the legs stand. The
 * shapes of the parts are worked out from this, for the painter and for the live layer alike.
 * @typedef {MountBody & { head: HeadPlan, legs: LegPlan }} MountPlan
 */
/**
 * The whole context that every paint step of a mount receives.
 * g is the frame itself. Thin parts (legs, tails, horns) are drawn a second time on `thin`, so that the
 * finishing pass can leave them without a rim and the daylight between them stays open. With `live` the parts
 * that are alive on the track (see LivePart) are left out: the live layer draws them every frame.
 * @typedef {MountPlan & { g: Layer, thin: Layer, live: boolean }} MountPaint
 */

// ---------------------------------------------------------------- the live parts

/**
 * A point in mount canvas pixels (x to the right, y down), the animal facing right. In a shape it is an
 * offset from the part's anchor.
 * @typedef {[number, number]} Pixel
 */
/**
 * What every live part says about itself. A part behind the body only shows where the body is not; a thin
 * part (a horn, a tail) has no rim, like in the baked picture.
 * @typedef {Object} PartBase
 * @property {Pixel[]} anchors  where it is attached, in each frame of the sprite sheet
 * @property {boolean} behind
 * @property {boolean} rim
 */
/** @typedef {'trunk' | 'tail' | 'catTail' | 'thickTail' | 'arm'} ChainKind */
/**
 * A part that hangs and reaches: a chain with physics (lib/dangle.js), drawn as a tapering line.
 * @typedef {PartBase & {
 *   model: 'chain',
 *   kind: ChainKind,
 *   len: number,
 *   w0: number,
 *   w1: number,
 *   colour: string,
 *   tuft?: string,
 *   tuftSize?: number,
 *   stub?: Pixel,
 *   claw?: number,
 *   edge?: boolean,
 * }} ChainSpec
 * w0 and w1 are the widths at the root and at the tip; tuft is the colour of a tuft of tuftSize on the tip;
 * stub is where a stiff first piece starts, as an offset from the anchor (a tail leaves the rump before it
 * hangs); claw is the length of the claw on the end of an arm; with edge the rim is also drawn where the
 * part lies over the body, so a trunk stands out against the leg behind it.
 */
/**
 * One shape of a springy part: a filled polygon, or with `width` a line (one point: a dot).
 * @typedef {{ points: Pixel[], colour: string, width?: number }} FlexShape
 */
/** @typedef {'horn' | 'antler' | 'ear' | 'flapEar' | 'wing' | 'batWing' | 'puff' | 'antenna'} FlexKind */
/**
 * A part that keeps its shape and turns or bends about its anchor: horns, antlers, ears, wings. `len` is how
 * far its tip is from the anchor.
 * @typedef {PartBase & { model: 'flex', kind: FlexKind, len: number, shapes: FlexShape[] }} FlexSpec
 */
/**
 * The flame of a booster: it points backward from its anchor and is up to `size` pixels long.
 * @typedef {PartBase & { model: 'flame', kind: 'flame', size: number }} FlameSpec
 */
/** @typedef {ChainSpec | FlexSpec | FlameSpec} PartSpec */
/**
 * A mount ready for the live layer: the sprite sheet without the live parts, the parts, and for each frame of
 * the sheet which pixels the body covers (1) so that parts behind it can be cut to fit.
 * @typedef {Object} LiveMount
 * @property {string} key  texture key of the sheet
 * @property {PartSpec[]} parts  back to front
 * @property {Uint8Array[]} masks
 */

export {};
