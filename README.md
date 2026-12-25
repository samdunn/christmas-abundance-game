# Christmas Abundance

He's making a list. You're all on it. Play it at
[samdunn.org/santa](https://samdunn.org/santa), on a phone or a computer.

![Santa in his sleigh, with golden clouds of presents going up behind him](assets/ui/santa-preview.jpg)

Santa delivers Christmas cheer far too forcefully to everyone on the naughty
and nice list. Nice houses get a present and disappear under glitter. Naughty
houses get coal. Fly low, read the sign over each house, keep the streak going
and take the tour from suburbia to Paris, Tokyo, Santorini, Australia, Boston
and New York, then on to Hell, Heaven, the Moon and Elf Village.

It runs in the browser on [three.js](https://threejs.org) r187 and WebGL2, in
plain JavaScript modules with no framework. Streets, houses, snow, explosions,
music and sound effects are all made in code while the game loads and plays.

## Run it locally

Use Node 22.12 or newer.

```sh
npm install
npm run dev
```

Open <http://localhost:5320/>. There is no build step while you work: edit a
file and reload. The game itself needs no packages, so any static file server
works too. `npm install` is for the build and the test tools.

| | Computer | Phone |
|---|---|---|
| Steer | mouse, trackpad or arrow keys | the stick under your right thumb |
| Throw | click, D or F | the big button under your left thumb |
| Slow down | hold Space | keep the button pressed |
| The big one, when the meter is full | E or middle click | the big button |
| Pause | P or Escape | pause button |

Gamepads work as well.

Santa knows who gets a present and who gets coal. To pick for yourself, set
"Gift or coal" to "I pick" in the settings. Then D or a left click is a present,
F or a right click is coal, and phones get two buttons.

## Find your way around

| Folder | What is in it |
|---|---|
| `src/core` | input, quality levels, frame pacing, loading, background work |
| `src/game` | the run, steering, tossing, streaks, reindeer powers and every spoken line |
| `src/hero` | Santa, the reindeer, the sleighs and how it all swings about |
| `src/world` | street, houses, residents, props, sky and the places on the tour |
| `src/fx` | glitter, coal, flying objects and the final picture |
| `src/audio` | music, sound effects and voices |
| `src/ui` | everything flat: title, counters, medals, run report |
| `assets` | finished models, pictures, lettering and voices |
| `concept` | [concept art and references](concept/README.md) |
| `dev` | a test page for almost every part of the game |
| `tools` | build, screenshots, performance checks, voices, Blender scripts |
| `vendor` | three.js |

[DESIGN.md](DESIGN.md) is the working agreement the game was built to: the
rules, budgets and interfaces between parts. [STYLE.md](STYLE.md) says what
made it look and feel right, with numbers, and what did not work.

## Test and build

```sh
npm test          # frame pacing, resolution control and every line of dialogue
npm run build     # a finished copy in dist/plain, for any folder of any web server
```

`node tools/build.mjs --site` makes the version for samdunn.org/santa. Only
that one includes a visitor counter, so a copy you host yourself sends nothing.

The browser checks, such as `node tools/shot.mjs` and `node tools/perf.mjs`,
drive an installed Chrome while `npm run dev` is running. Set `CHROME` to the
path of another Chromium to use that. The first lines of each tool say what it
does. The film tools need ffmpeg. Making new voices needs Windows, Blender 5.1
and the Kokoro model.

## Make your own version

The code is MIT, so fork it and change what you like. Good places to start:

- **New jokes:** every line, name and reason is in `src/game/lines.js`.
  `npm test` checks the lengths and catches repeats.
- **A new place:** copy a file in `src/world/places/` and add it to `index.js`
  there.
- **A new sleigh:** see `src/hero/sleighs/`.
- **A new name:** it lives only in `src/core/name.js`.

You can use the art and voices too, with credit, as long as your version is
non-commercial. A commercial one needs its own art and voices. Either way, give
it its own name and logo. See [LICENSE-ART.md](LICENSE-ART.md).

## Credits

Made by [Sam Dunn](https://samdunn.org) with AI tools. The code was written
with Claude. The Santa models were made with OpenAI Codex, and so were the
shapes of the sleighs for Hell, Heaven, the Moon and Elf Village. The concept
art, logo sketches and reference sheets were made with OpenAI's image tools.

- [three.js](https://threejs.org), MIT, in `vendor/`
  ([license](vendor/THREE-LICENSE)). It includes the
  [meshoptimizer](https://github.com/zeux/meshoptimizer) decoder by Arseny
  Kapoulkine, also MIT.
- Voices made with
  [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), Apache 2.0. The
  model is not in this repository.
- The music is arranged in code from public-domain carols.

## License

- **Code:** [MIT](LICENSE).
- **Art and voices:** [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
  Share and remix them with credit, but not commercially.
- **The name "Christmas Abundance":** reserved.

[LICENSE-ART.md](LICENSE-ART.md) has the details.
