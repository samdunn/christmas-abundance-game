# CHRISTMAS ABUNDANCE — shared contract for everyone building it

The name lives only in `src/core/name.js` (`GAME.name`, `GAME.words`, `GAME.slug`, `GAME.tag`, `GAME.logo`). Never type it anywhere else. The game had an older name; it must never show on screen, in a voice line, in a file the player sees or in the end card.

A browser game (three.js r187, WebGL2, plain ES modules, **no build step in dev**, no network requests, no downloads).
Santa is an over-the-top action hero who delivers Christmas cheer far too forcefully, to the whole naughty and nice list. Chase view from behind the sleigh.
He tosses **GIFTS** at nice houses and **COAL** at naughty ones. Nice houses are buried in a comically overwhelming,
Michael-Bay-scale explosion of glitter, confetti, presents, string lights and joy. Naughty houses are flat-out wrecked by
coal, and Santa does not care. He is completely sure everyone loves it. Residents are always fine: stunned, sooty, blinking,
in pajamas, knee-deep in presents. It must be **funny, enormous, beautiful, and worth screenshotting**.

## Loop
- The sleigh flies forward forever and gets faster. Player steers (mouse / WASD / touch) and tosses ahead at houses.
- Left click / J / Space = GIFT. Right click / K / Shift = COAL. The lead reindeer's red nose is the targeting laser: it
  soft-locks the chimney nearest the aim point, and the lock bracket shows who lives there and why they are on the list.
- Right payload = cheer or wreck + points x combo + seconds on the clock. Wrong payload = funny, breaks the combo, costs time.
- The clock is sunrise. Hits push the sun back down. When the sun comes up the run ends and a shareable end card appears.
- Spirit meter fills with hits. Full = "THE BIG ONE" (E / middle click / both buttons): a house-sized present, the whole
  street goes up in a Christmas-tree-shaped mushroom cloud, slow motion hero shot, Santa does not look back.
- Mrs. Claus and the elves radio in ("Santa has new information" flips a house between naughty and nice mid-run).
- The route travels the world: suburbia first, then other places. No tutorial popups. Teach through the HUD.

## Look
Stylized realism with a small hand-painted touch. Chunky, appealing, slightly exaggerated shapes with bevelled edges;
painted value gradients (lighter warm tops, darker cooler bottoms, baked AO), broad brush variation, never noisy photo
texture, never flat plastic, no outlines. Christmas-Eve night: moonlit blue snow (lit ~#9db9ee, shadow ~#22336b), warm amber
windows (#ffb648), hot red (#d8232a), gold glitter (#ffd36b), spruce green (#1f6b4a), string lights in red/green/gold/cyan/magenta.
Cool world against warm explosions = the Bay orange-and-teal. Silhouettes must read at 40-90 m from a moving camera.

**Lettering and interface (Sam's call): one confident hand-painted brush, one flat colour, no outlines, no gold gradients, no chrome, no bubbly letters, no glossy buttons.** Those feel like a cheap mobile game. Everything uses the logo's own hand: `assets/ui/logo.svg`, `lettering.svg`, the font `AbundanceBrush`. Colours: paint white #fff3dc, hot red #e3202b, warm gold #ffc64a. Punch comes from size, timing and motion, not from decoration. Real things stay real: paper list, ink, rubber stamps, painted portraits.

## Conventions
- Metres, Y up. The sleigh travels toward **-Z** forever. Street centre is x = 0, road x in [-4.5, 4.5], kerb/sidewalk to 6.5.
- Target houses stand in rows at x = ±15 and ±33 (front faces the street). Sleigh altitude ~15 m, x in [-19, 19]. Camera ~13 m behind, ~6 m above it, FOV ~58.
- A house's local space: origin at ground centre, **front faces +Z**, footprint at most 11 wide x 10 deep, ridge 7-9.5 high, chimney mouth 8.5-11 high.
- **The world is bent** (rolls away over the horizon). `src/core/bend.js` patches three's `project_vertex`, so every built-in
  material bends by itself. Custom `ShaderMaterial`s MUST `#include <bend_pars>` and project with
  `vec4 mvPosition = viewMatrix * vec4(bendWorld(worldPos), 1.0); gl_Position = projectionMatrix * mvPosition;`.
  Game logic is unbent. JS helper: `bendPoint(v, camera)`. Set `frustumCulled = false` on big or instanced meshes.
- HDR pipeline: the scene renders to half-float linear, bloom picks up values above ~1.0, tone mapping happens in post. Do not set tone
  mapping on the renderer. Emissive strengths: windows 1.5-3, bulbs 3-6, glitter 3-8, laser 6+.
- Fog is `THREE.FogExp2` on the scene. Custom shaders should fog themselves (`#include <fog_*>` chunks or the same formula).
- Performance budget for the whole game at 1080p-1440p, 60 fps on a laptop GPU: ~600 draw calls, ~1.2 M triangles, 120k particles. Share
  geometries and materials, use InstancedMesh for anything that repeats, no per-frame allocations in update loops.
- Deterministic randomness from `ctx.rng` (or `makeRng(seed)`), never `Math.random()` for layout.
- No real PointLights for decoration (they are expensive): fake light with emissive + additive glow sprites/decals.
- No copyrighted characters, songs or logos. Public-domain carols only. The lead reindeer is never called by the famous name; he is "the Nose".
- Keep it cartoonish: nobody hurt, no gore, no real-world weapons, no politics or religion jokes.

## ctx (what every module gets)
```js
ctx = { THREE, scene, camera, renderer, bus, rng, time /*seconds, scaled*/, realTime, dt, realDt, timeScale,
        run /*game state*/, quality /*0..2*/, fx, audio, hud, hero, route, props, residents, post, sky, assets, debug }
```
`ctx.assets.load('assets/x.glb') -> Promise<gltf>` (cached). Modules must tolerate other modules being stubs.

## Events (`ctx.bus.emit(name, payload)` / `.on(name, fn)`)
| event | payload |
|---|---|
| `run:start` / `run:end` | `{}` / `{summary}` |
| `toss` | `{kind:'gift'\|'coal'\|'big', from:V3, to:V3, house\|null, T /*flight s*/}` |
| `hit` | `{house, kind, verdict:'cheer'\|'wreck'\|'wrongGift'\|'wrongCoal', pos:V3 /*chimney, world*/, points, combo, power}` |
| `splat` | `{kind, pos, what:'street'\|'yard'\|'snowman'\|'car'\|'tree'\|...}` a toss that hit no chimney |
| `shock` | `{pos, radius, strength 0..3, kind:'cheer'\|'coal'\|'big'}` props, trees, cars, residents react to this |
| `combo` / `combo:lost` | `{n, label}` / `{n, why}` |
| `spirit:full` / `big:start` / `big:boom` / `big:end` | `{}` / `{target}` / `{pos}` / `{}` |
| `lock` | `{house\|null}` |
| `list:flip` | `{house, naughty}` |
| `place` | `{place}` arriving somewhere new |
| `say` | `{who:'santa'\|'mrs'\|'elf', text, tone, pri}` spoken/captioned line |
| `hero:shot` | `{on:boolean, why}` |

## run (state, owned by src/game/run.js; everyone else reads)
`{active, score, best, combo, comboT /*1..0*/, bestCombo, timeLeft, dawn /*0 night..1 sunrise*/, speed, distance, cheered, wrecked, wrong,
 presents, spirit /*0..1*/, place, placeName, clockLabel, lock /*house|null*/, sleigh:{pos:V3, vel:V3, bank, pitch}, aim:{x,y /*px*/}, input:{...}}`

## House interface (`src/world/houseBase.js` runs the choreography, archetypes supply the parts)
```js
house = { group, info:{name, reason, naughty}, served:false, chimney:V3 /*world mouth*/, radius,
  setNaughty(b, animate), incoming(kind, T), hit(verdict, power), shock(evt), update(dt, t), dispose() }
parts = { root, body, roof /*pivot at eave height, centre*/, chimney, chimneyTop:V3 /*local*/, doors:[{node,pos,dir}], windows:[{node,pos,dir,w,h}],
  glass /*emissive material(s) for the windows*/, nice:Object3D /*lights, wreath, deco*/, naughty:Object3D /*grumpy deco*/, snow:Object3D /*roof cap*/,
  stuffed:Object3D /*hidden: presents+confetti heaps that end up bulging out*/, wreck:Object3D /*hidden: broken state*/ }
```

## Files and owners (edit ONLY your own files; ask the lead for contract changes)
| path | what |
|---|---|
| `src/main.js`, `src/core/*`, `src/game/{run,sleigh,toss,camera}.js`, `src/world/route.js`, `src/world/houseBase.js`, `index.html`, `dev/harness.js`, `tools/*.mjs` | lead |
| `src/game/lines.js` | every spoken/captioned line, resident names, naughty/nice reasons |
| `src/hero/santa.js` + `assets/santa.glb` | Santa |
| `src/hero/sleigh-model.js`, `src/hero/hero.js` + `assets/sleigh.glb`, `assets/reindeer.glb` | sleigh, reindeer, assembly + animation |
| `src/world/houses.js` + `assets/houses*.glb` | suburbia house archetypes |
| `src/world/residents.js` + `assets/residents.glb` | stunned people in pajamas |
| `src/world/props.js` + `assets/props*.glb` | trees, snowmen, cars, lamps, fences, inflatables, mailboxes… |
| `src/world/sky.js`, `src/world/ground.js`, `src/fx/post.js` | light, sky, snow, ground, post-processing |
| `src/fx/cheer.js` | glitter, confetti, ribbons, jets, tree-shaped mushroom cloud, shockwaves |
| `src/fx/coal.js`, `src/fx/bodies.js` | coal blasts, smoke, soot, debris; tumbling physics bodies (presents, planks, ornaments) |
| `src/audio/{audio,music,sfx,voice}.js` | everything you hear |
| `src/ui/{hud,title,endcard}.js`, `src/ui/ui.css` | everything 2D |
| `src/world/places/*.js` + `assets/places-*.glb` | the rest of the world |

## Working rules
- Dev server: `npm run dev`, then `http://localhost:5320/`. Make your own test page `dev/<yours>.html` using `dev/harness.js`.
- Look at your work: `node tools/shot.mjs "http://localhost:5320/dev/<yours>.html" shots/<yours>.png --wait 1500`, then open the picture. It
  prints console errors too. Judge it hard against the Look section, fix, repeat. Close anything you start.
- One test browser at a time (the tools queue by themselves) and one Blender or image job at a time. Several at once can hang a graphics card.
- Blender 5.1 headless is encouraged for soft or detailed shapes: `blender -b --factory-startup -P tools/blender/<yours>.py`.
  Export GLB (Y up, applied modifiers, vertex colours for painted gradients + AO).
- Never leave your module broken on disk: write to a temp name and move it over, or make small safe edits.
- Commit every working state, only your own paths.
- No external URLs at runtime, and no runtime packages. three.js is in `vendor/`.
- Folders and programs that only exist on one machine go into `tools/local.json` (see `tools/local.mjs`), never into the code.

## Look targets
`concept/a/concept.png` (gameplay mood, Santa, sleigh, team, cheer blast) and `concept/e/concept.png` (nice street against naughty street, coal, residents). Open both
before you make anything. The game should feel like flying through those pictures. Sam's direction: stylized realism with hand-painted charm, free to caricature (Santa
most of all: huge chest, tiny legs, action-hero jaw under the beard), clearer textures, PBR materials, baked AO / bounce light, good shadow maps, "really stunning", but it must
not melt an ordinary laptop. The sleigh, Santa and the reindeer fill the frame the whole time, so they deserve the most detail.
Flight feel, in Sam's words: "balanced but just barely", "a little chaotic, but nothing falls", everything "connected in a physics-based way", "AAA driving quality". Steering is
always crisp; the chaos is secondary motion.

## Module exports (exact)
```js
// src/hero/santa.js
export async function createSanta(ctx) -> { group /*origin at hips, faces -Z*/, handL, handR, head /*Object3Ds*/, play(name), update(dt, s) }
//   s = { lean:-1..1, pitch:-1..1, speed01, brace:0..1, look:{yaw,pitch}, reins:0..1 }
//   play: 'tossGift','tossCoal','grabBag','thumbsUp','checkList','shades','armsWide','laugh','point','dustHands','noLook'
// src/hero/reindeer.js
export async function createTeam(ctx) -> { group, nose(outV3) /*world*/, bits:[Object3D] /*rein anchors*/, hitch:Object3D, update(dt) , flare(power) }
// src/hero/hero.js   (assembly: sleigh, bag, presents, Santa, team, reins; all secondary physics)
export async function createHero(ctx) -> { group, update(dt), nose(outV3), muzzle(kind, outV3), toss(kind, toV3), play(name), santa, team, near(kind, strength) }
//   reads ctx.run.sleigh = { pos, vel, acc /*V3s*/, bank, pitch, yaw, boost }, never writes it
// src/world/houseBase.js
export class House  // choreography described in "House interface"; constructor(ctx, parts, info)
// src/world/houses.js
export async function createHouses(ctx) -> { make({seed, naughty, info, style?}) -> House, styles:[...] }
// src/world/residents.js
export async function createResidents(ctx) -> { update(dt) }        // listens to 'hit','shock','splat'
// src/world/props.js
export async function createProps(ctx) -> { dress(chunk), undress(chunk), hitTest(posV3, r) -> prop|null, smash(prop, kind, velV3), update(dt) }
//   chunk = { id, z0, z1 /*z1 < z0*/, place, rng, lots:[{x, z, side:-1|1, row:0|1, house|null}] }
// src/world/sky.js      export async function createSky(ctx)    -> { update(dt, ctx), setPlace(place), sun /*shadow light*/ }   // reads ctx.run.dawn
// src/world/ground.js   export function createGround(ctx)       -> { update(dt), setPlace(place) }
// src/fx/post.js        export function createPost(ctx)         -> { render(dt), setSize(w, h, dpr), kick({shake, flash, chroma, punch}), mood({bay, dawn, slow}) }
// src/fx/cheer.js       export function createCheer(ctx)        -> { cheerBurst(pos,{power,dir,floorY}), glitterJet(pos,dir,{power,dur,parent}), treeCloud(pos,{scale}), shockwave(pos,{radius,color,power}),
//                                                                  sparkle(pos,{n}), trail(kind) -> {move(pos), end()}, flash(pos,{power,color}), snowPuff(pos,{radius,power}), update(dt) }
// src/fx/coal.js        export function createCoal(ctx)         -> { coalBlast(pos,{power,floorY}), smoke(pos,{size,dur,rate}), embers(pos,{n}), sootDecal(pos,{r}), sootPuff(pos), update(dt) }
// src/fx/bodies.js      export function createBodies(ctx)       -> { spawn(type, pos, vel, opts), burst(type, pos, {n, speed, dir, spread}), blast(pos, radius, strength), update(dt) }
//   types: 'present','bigPresent','ornament','candyCane','coalChunk','plank','shingle','brick','snowball','hat','toy'
// src/audio/audio.js    export function createAudio(ctx)        -> { unlock(), sfx(name, {pos, power, pitch}), music({intensity, mode}), say(line), duck(amount, dur), mute(b), update(dt) }
// src/audio/voice.js    export async function createVoice(ctx, graph) -> { say({who, text, tone}) -> seconds, stop() }
// src/ui/hud.js         export function createHud(ctx)          -> { update(dt), show(b) }
// src/ui/title.js       export function createTitle(ctx, {onStart}) -> { show(), hide(), update(dt) }
// src/ui/endcard.js     export function createEndcard(ctx, {onAgain}) -> { show(summary), hide(), capture(weight, caption) }
// src/game/lines.js     export function makePerson(rng, naughty) -> { name, reason, naughty }; export function line(event, rng, data) -> { who, text, tone }
// src/world/places/index.js  export const PLACES = [{ id, name, sub, clock, palette, houses: async(ctx) => ({make}), props, sky, landmark }]
```

## Phones first (Sam: more than half of players start on a phone)
- Design for portrait 390x844 with one thumb first, then landscape and desktop. The sleigh flies itself; dragging anywhere steers; two big buttons toss gifts and coal.
- `ctx.quality`: 0 = phone, 1 = laptop, 2 = desktop GPU. It can change at runtime. Quality 0 must still look gorgeous: few large transparent billboards (overdraw is the enemy),
  opaque confetti, baked atlases instead of per-pixel noise loops, 1024 shadow map, <= 250 draw calls, <= 350k triangles, no per-frame allocations.
- First download small: JS + first place + hero <= ~6 MB, everything else lazy. Textures are painted in code or are small WebP/JPG.
- Sound is off until a tap, so the captions carry every joke.
- Portrait camera: vertical FOV ~72, slightly higher and steeper, so the street ahead fills the tall frame and the sleigh sits in the lower third above the buttons.

## Medals (Sam: like multi-kill callouts in an arena shooter, each step bigger, with an over-the-top announcer; our own voice, art and sounds)
Ladder in `src/game/medals.js`: SILENT NIGHT (3 in a row), MANDATORY CHEER (6), CHRISTMAS ABUNDANCE (10), then UNREASONABLY MERRY, FESTIVE EMERGENCY, MERRY BEYOND REPAIR,
CHRISTMAS IS PERMANENT NOW. Bus event `medal` `{tier 1..7, text, n}`. HUD: a struck medal per tier slams in centre-top with the words, bigger every tier. Audio: a sting per
tier. Voice: speaker `announcer` (deep, echoing, absurdly serious arena announcer) says exactly the medal text. The tone in Sam's words: "CHRISTMAS ABUNDANCE. MANDATORY CHEER."
