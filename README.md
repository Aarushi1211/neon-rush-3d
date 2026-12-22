# NEON RUSH 3D

A futuristic neon endless runner built with HTML5, CSS3, JavaScript and Three.js.
You steer a glowing ball down an endless neon track, dodging obstacles, collecting coins
and surviving as the speed keeps climbing.

---

## 1. How to run it (no coding needed)

### Option A: just double-click (easiest)
1. Unzip `neon-rush-3d.zip` anywhere (for example your Desktop).
2. Open the `neon-rush-3d` folder.
3. Double-click **`index.html`**. It opens in your default browser and the game loads.

Everything is bundled locally (the 3D engine, fonts and code), so the game works **offline**
and needs **no installation, no server and no internet connection**.

> Works in current Chrome, Edge, Firefox, Safari, Brave and Opera.
> If your browser opens the file but shows a WebGL error, see *Troubleshooting* below.

### Option B: local web server (optional, useful for phones)
If Python is installed you can serve the folder:
- **Windows:** double-click `play-with-local-server.bat`
- **macOS / Linux:** run `./play-with-local-server.sh`

Then open `http://localhost:8080` on the same computer.

### Playing on your phone
- **Same Wi-Fi:** start Option B on your computer, find the computer's local IP address
  (for example `192.168.1.20`) and open `http://192.168.1.20:8080` on your phone.
- **Online (free):** drag the unzipped `neon-rush-3d` folder onto **https://app.netlify.com/drop**,
  or upload it to GitHub Pages. You get a public link that works on any phone.
- Tip: in landscape or portrait, both are supported. "Add to Home Screen" makes it full-screen.

---

## 2. Controls

| Action | Keyboard | Touch |
|---|---|---|
| Move left / right | `←` `→` or `A` `D` | Swipe left / right |
| Jump | `↑`, `W` or `Space` | Swipe up or tap |
| Slide (on ground) / slam down (in air) | `↓` or `S` | Swipe down |
| Pause / resume | `P` or `Esc` | Pause button (top right) |
| Mute sound | `M` | Speaker button (top right) |
| Start / play again | `Enter` | PLAY button |

## 3. Gameplay

| Obstacle | Colour | How to pass |
|---|---|---|
| Barrier | Magenta, striped | Jump over it (or change lane) |
| Laser gate | Cyan beams | Slide under it (or change lane) |
| Wall | Red, tall | Change lane, it cannot be jumped |
| Drone | Orange, sweeps across lanes | Jump over it |

| Power-up | Effect |
|---|---|
| Shield (blue orb) | Survive one crash |
| Magnet (red ring) | Pulls nearby coins to you for 9 s |
| x2 (green diamond) | Double score for 10 s |

- Score = distance travelled + 10 points per coin (doubled while x2 is active).
- Speed increases smoothly the further you go; lasers unlock after about 220 m and drones
  after about 520 m, and rows get denser over time.
- Every row is generated so at least one lane is always passable.
- High score, total coins and sound settings are saved in the browser automatically.

---

## 4. How to test the game (checklist)

1. **Loading:** open `index.html`. A progress bar appears, then the start screen with the title,
   PLAY button, best score and sound/music toggles.
2. **Start:** click PLAY (or press Enter). The HUD shows score, distance, coins and a speed bar.
3. **Lanes:** press `←` / `→` (or swipe). The ball glides between the three lanes.
4. **Jump:** press `Space` near a magenta barrier and you clear it.
5. **Slide:** press `↓` before a cyan laser gate and the ball flattens and passes underneath.
6. **Coins:** run through a coin line and the coin counter goes up with a chime.
7. **Power-ups:** keep playing past about 150 m and you'll see a glowing orb. Collect it and its
   timer appears at the bottom of the screen.
8. **Pause:** press `P` or tap the pause button. Then Resume runs a 3-2-1 countdown.
   Switching tabs also auto-pauses.
9. **Sound:** press `M` or tap the speaker icon; the music and effects mute and the setting is remembered.
10. **Game over:** hit a wall. You see an explosion, then the Game Over screen with score, distance,
    coins, best score and "NEW HIGH SCORE!" when beaten.
11. **Restart:** click PLAY AGAIN (or press Enter). A fresh run starts instantly.
12. **Persistence:** reload the page; your best score is still shown on the start screen.
13. **Mobile:** open the game on a phone (see section 1) and swipe to play; rotate the phone
    and the view adapts.

**Performance overlay:** add `?debug=1` to the address, for example
`index.html?debug=1`, to see FPS, draw calls and object counts in the bottom-left corner.

---

## 5. Project structure

```
neon-rush-3d/
├── index.html                  Page layout: canvas, HUD and all screens
├── README.md                   This file
├── play-with-local-server.bat  Optional local server (Windows)
├── play-with-local-server.sh   Optional local server (macOS / Linux)
├── css/
│   └── style.css               Neon UI styling, responsive layout, animations
├── assets/fonts/               Orbitron font (SIL Open Font License)
└── js/
    ├── lib/three.min.js        Three.js r188 (MIT), bundled locally
    ├── config.js               All tuning values: speeds, physics, colours, unlocks
    ├── utils.js                Helpers, device checks, safe save/load
    ├── shaders.js              Procedural GLSL materials (neon boxes, floor, sky, sun, coins, particles)
    ├── audio.js                Procedural sound effects and synthwave music (Web Audio, no audio files)
    ├── input.js                Keyboard, swipe and tap controls
    ├── effects.js              Pooled particle system (trail, sparks, explosions)
    ├── world.js                Sky, sun, mountains, track, scrolling city and arches
    ├── player.js               The ball: lanes, jump, slide, squash & stretch, shield/magnet visuals
    ├── obstacles.js            Obstacle pools, collision tests and the fair row spawner
    ├── collectibles.js         Instanced coins and power-up pickups
    ├── ui.js                   Screens, HUD, toasts, countdown
    ├── game.js                 Renderer, state machine, gameplay loop, camera, quality scaling
    └── main.js                 Startup checks, loading progress, error screen
```

## 6. Performance and reliability notes

- **No external downloads:** every asset is local or generated in code (no image or audio files),
  so nothing can fail to load from the internet.
- **Few draw calls:** the city, arches and coins use GPU instancing; all particles share one draw call.
- **No memory growth:** obstacles, coins and particles are pooled and reused; nothing is created or
  destroyed during a run, and per-frame code avoids allocations.
- **Mobile tuning:** lower pixel ratio, fewer buildings/particles on phones, and automatic
  resolution reduction if the frame rate drops below about 45 FPS.
- **Fair collisions:** physics sub-steps at high speed so the ball never passes through obstacles;
  hitboxes are slightly forgiving.
- **Error handling:** missing files, missing WebGL, startup failures and WebGL context loss each
  show a clear on-screen message instead of a blank page.

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| "WebGL is not supported" | Turn on *hardware acceleration* in your browser settings (Chrome: Settings → System), update the browser or graphics driver, or try another browser. |
| "These files could not be loaded" | The zip was not fully extracted. Unzip the whole folder and keep `css/`, `js/` and `assets/` next to `index.html`. |
| No sound | Browsers only allow audio after you click or tap once. Also check the in-game sound toggle and your device's silent switch. |
| Game feels slow | Close other heavy tabs. The game also lowers its resolution automatically on slow devices. |
| Best score not saved | Private/incognito windows may clear saved data when closed. |

## 8. Customising (optional)

All gameplay numbers live in `js/config.js` (start/max speed, jump height, colours, when obstacles
unlock, power-up durations). Change a value, save and reload the page.

## Credits & licences

- Game code and design: original, created for this project.
- [Three.js](https://threejs.org) r188, MIT licence (`js/lib/THREE-LICENSE.txt`).
- [Orbitron](https://fonts.google.com/specimen/Orbitron) font by Matt McInerney, SIL Open Font Licence 1.1 (`assets/fonts/OFL-LICENSE.txt`).
- All 3D models, textures, sounds and music are generated procedurally in code.
