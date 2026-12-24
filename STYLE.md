# The look, written down

What made this game look and feel right, with the numbers that worked, so the next project can start here instead of
from zero. The short version of Sam's style: **stylized realism with a hand-painted touch.** Real light, real materials,
real shadows, on chunky shapes that are slightly too big, too round and too confident.

## 1. Light first

The picture is made by light, not by detail. Three sources, always the same roles:

| Role | Here | Why |
|---|---|---|
| Key | cold moon, `#dfe8ff`, about 2.5, from the side and a little behind | long shadows across the snow give every shape a second drawing |
| Fill | sky light, blue from above, warm violet from the ground, about .6 | stands in for bounce light: shadows stay blue and readable, never black |
| Accent | warm windows, string lights, blasts, a warm light that rides with the sleigh | orange against blue does all the storytelling: warm means home, reward, Santa |

- Windows and bulbs are not lamps. They are bright paint (1.5 to 6 times white) plus a soft glow sprite plus a warm pool painted on the
  snow in front of them. Real lamps are kept for the two newest explosions.
- Baked shading is painted into the vertex colours: darker in corners and under roofs, lighter and warmer on top. With one real
  moon shadow over it, the eye reads it as global illumination.
- Everything is computed in high range and only turned into screen colours at the very end: bloom from values above 1, film curve,
  a gentle orange and teal grade, a little vignette and grain. The grade gets stronger as the combo rises.
- Haze in the colour of the horizon separates near, middle and far. The world bends away over the horizon, which hides the end of the street.

## 2. Materials

- Physically based, but painted. Broad brush variation in colour and roughness, no photo textures, no fine noise.
- Every material has one thing it is known for: enamel shines, velvet has a soft edge light, snow sparkles only near the camera, brass
  picks up the sky. If two materials look alike at 15 metres, one of them is wrong.
- Bevel every edge that catches light. A hard edge without a highlight looks like plastic.
- Shapes are caricatured by proportion (huge chest, tiny legs, thick eaves, fat snow caps), never by outlines.

## 3. Snow

- Snow is blue. Lit about `#9db9ee`, in shadow about `#22336b`, warm only where something warm shines on it.
- Thick rounded caps on everything, tyre ruts and footprints in the ground, a wet road that stretches window light into long strokes.
- Falling snow: about 2,600 flakes on a desktop, 620 on a phone, stretched along their motion relative to the camera. A few big blurry
  ones close to the lens give depth.
- White saturates first. Snow right next to an explosion needs less light than anything else, or the picture turns to cream.

## 4. Flying: crisp steering, messy cargo

Sam's words: "balanced but just barely", "a little chaotic, but nothing falls", "connected in a physics-based way".

- Two layers. The control position answers within a tenth of a second and never wobbles. Everything you see hangs behind it on a chain of
  springs: team, reins, sleigh, sack, presents, then bells, lanterns and ribbons. Each link feels the acceleration of the one before it,
  so a turn travels through the whole sleigh.
- Each link is slower and less damped than the last. The sack arrives late and overshoots; the top present arrives last.
- A soft limiter (tanh) on every spring: big inputs look dramatic and nothing ever leaves the sleigh.
- Presents slide against a real friction limit, squeak, and settle back into their slot.
- The horizon rolls a few degrees with the turn, the view widens with speed, and it dips into hard corners.

## 5. Explosions made of joy

Every burst is a sequence. The order matters more than the amount:

1. **Suck in** (.1 s): the house takes a breath, windows glow, chimney inhales.
2. **Flash and shock ring** (.05 s): one bright frame, snow jumps off the roofs around it, trees bend, cars hop.
3. **Body**: a rolling cloud with a real shape, made of thousands of gold flakes. On big ones the shape is a Christmas tree.
4. **Payload**: confetti, ribbons, wrapping paper and presents with weight, in that order from light to heavy.
5. **Aftermath**: glitter hangs in the air, drifts pile up, the house stays stuffed, the residents blink.

- Coal is the opposite in every way: black, low, fast, short, with dust and planks instead of sparkle. The contrast makes both funnier.
- Keep the next target visible. Near the lens everything shrinks, thins and dissolves while flying (paper inside 15 m, glitter inside
  22 m, clouds inside 34 m). In the slow-motion hero shot nothing is held back.
- Fewer, bigger, better shaped pieces beat more pieces.

## 6. Combos and medals

- Anticipation, slam, a short hold, a fast exit. The word lands in 2 or 3 frames, the picture freezes for a moment, the sound hits on the
  same frame, and the first consonant of the announcer lands with it.
- Every tier gets louder through size, crop and timing: the top one is larger than the screen for a beat. It does not get more ornament.
- The timer is always visible as something running out (a burning fuse).

## 7. Lettering and interface

- One confident hand-painted brush, one flat colour, no outlines. No gold gradients, chrome, bubbly letters or glossy buttons: they
  read as a cheap mobile game.
- Punch comes from size contrast and motion. Legibility comes from weight and a soft wide shadow.
- Things from the world look real: the list is paper, the verdicts are rubber stamps, the ink is ink.
- Only what the player needs for the next two seconds may be on screen. The middle belongs to the picture.

## 8. Jokes

- Santa is completely sure of himself. Everything he does is generous in his own mind. The calmer the reaction, the funnier it is
  ("That was a house, dear. I'm only saying.").
- The joke is on Santa, the buildings and the weather, never on people or where they live.
- Residents are always fine. They stand in what is left, sooty, holding a present, and blink.

## 9. Phones and speed

- Decide the budget first. For a phone: about 250,000 triangles, 120 draw calls, one shadow, one explosion light, 0.75 million pixels
  before upscaling. For a desktop: 1.6 million triangles, 2.1 million pixels.
- Three versions of everything that repeats: full to 45 m, light to 110 m, blocks beyond. Small things disappear early, nobody notices.
- Shadows cost as much as the picture itself. Only near things cast them, using the light version.
- Build shaders for the exact target they will be drawn into, before the loading screen goes away. This alone removed a ten second freeze.
- Build everything in slices under 8 milliseconds, with something moving on screen from the first moment.
- Sounds, other places and the level select load after play has begun.
- A safety net: measure frames, lower the resolution first, the detail level second, and recover if the device drops the graphics card.

## 10. What did not work

- **Drawing a mood picture and building towards it for too long.** Judging real pictures from the running game was faster and better.
- **More glitter.** On a phone it hid the street. Shape and timing did more than amount.
- **Chrome and gold lettering**, sticker outlines and ornament on medals: impressive alone, cheap in the game.
- **Several test windows at once.** Five copies of the game hung the graphics card and restarted the PC. One at a time, in a queue.
- **Shader formulas with a power of a value that can dip below zero** (`pow(1.0 - uv.y, 1.6)`): small black dashes at the edges of
  effects on many cards. Always clamp first.
- **Everything ready at the start.** Eighteen seconds of loading. Load what the first ten seconds need, then the rest.
