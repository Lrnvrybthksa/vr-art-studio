# Open Studio VR 🎨

A WebXR art studio for Meta Quest: paint, draw, spray murals from real scaffolding, sculpt clay, and learn real-world techniques.

**Play:** open the GitHub Pages link in the Quest browser and press **Enter VR**. It also runs on desktop (mouse) as a preview.

## Features
- **15 canvas sizes** — 20 cm mini up to a 25×10 m tower wall. Murals 7 m+ come with climbable scaffolding.
- **10 tools** — round, flat, bristle, watercolor, ink, pencil, charcoal/pastel (with paper grain), spray can, blend, eraser
- **🔥 Fire art (digital only)** — flamethrower that scorches and ignites, gunpowder you sprinkle on a canvas laid flat and light (sooty bursts and smoke stains), fuel lines that burn along the path you paint, flaming paintballs, and an ember pen for wood-burning on a new wood panel surface
- **Paintball gun** — shoot paintballs in any color (or random colors), full auto or single shot, with real splats, splatter and drips — made for murals
- **Paint mixing** that behaves like real pigment, 4 palettes (artist, grays, spray, drawing), saved custom paints
- **Sculpting** — add, carve, smooth, grab; turntable, symmetry, 8 clay types, undo, export .obj (Blender / 3D printing)
- **Reference photos** — load your own photos: a side board you can resize, move or grab, plus a see-through trace layer on the canvas (opacity, scale, move, flip, B&W, grid, mirror canvas)
- **Real charcoal** — vine, compressed, charcoal pencil, white charcoal, sanguine; tip or side; paper tooth that fills up; finger, stump, chamois, kneaded eraser; charcoal dust; fixative
- **Frames** — 8 frame styles + mats, shown on the canvas, in the Gallery Hall, studio photos and exports; save versions of a piece
- **Private photo & video gallery** — load your own photos and videos and watch them on a floating screen (flat or curved, 40 cm to 24 m), in a Movie Theater or a Backyard Cinema; play/pause, seek, volume, loop, slideshow, lights down
- **Library & private gallery** — save pieces on the headset, reopen and keep working, showcase up to 24 in the Gallery Hall
- **Export & share** — Instagram post 1:1 / 4:5, story 9:16, before/after, progress strip, full PNG, in-world studio photo
- **18 worlds** — studio, plaza, Paint the City (mini-game), gallery, rooftop, forest, beach, zen garden, neon city, underwater reef, moon base, floating islands, Santorini (Greece), Tuscany (Italy), Paris (France), Seville (Spain), movie theater, backyard cinema — plus lighting presets (daylight, warm lamp, overcast, golden hour, night), work lamp, "room light on canvas" preview
- **16 lessons** — grid method, mural scale, spray control, value, color mixing, watercolor, hatching, charcoal, sculpting and more
- **Sound** — synthesized brush, spray, charcoal and clay sounds, UI clicks, camera shutter, and room ambience
- **Settings** — volumes, move speed, snap turn, menu size, vibration, easel height/tilt, left-handed mode

## Controls (Quest)
- **Brush hand:** touch the canvas to paint (push in = pressure) · stick ↕ size · stick ↔ turn · grip = pick color · A redo · B laser paint · stick click = next brush
- **Menu hand:** point + trigger to click · stick = walk · grip = grab canvas/sculpture · X undo · Y hide menu · stick click = climb scaffold

## Desktop preview
Left-drag paint / sculpt / click menu · right-drag look · WASD move · Alt+click pick color · Shift = carve · Ctrl+Z undo · 1–9,0 brushes · [ ] size

## v6 — Glass, layers, social & more
- **Glass blowing**: bench, blowpipe and glory hole. Blow, Jacks, Paddle, Flare lip, Stretch; heat that cools (reheat!), 8 glass colors + swirl, Cool & finish into real-looking glass, display shelf, .obj export.
- **Glass sculpture**: 6 glass materials in the Sculpt tab.
- **Layers**: 3 layers with show/hide, opacity, merge down.
- **Painter's tape & stencils**: drag tape strips, 6 stencils (cut-out or shape), peel for crisp edges.
- **3D air painting**: ribbon or glowing strokes floating in space.
- **Timelapse export**: records as you paint; Story 9:16 or Square video (also saved to Media).
- **Daily challenges**: a new prompt each day, 5/10/20 min timer, streaks, auto-save.
- **Gallery visitors** who walk around and react to your starred pieces.
- **Paint with a friend (beta)**: 4-digit room codes, peer-to-peer.
- **Passthrough (AR)**: START AR button — paint on your real walls.

## v7 — Hands, walls & smoother painting
- **Hand tracking**: put the controllers down — paint with your index finger, pinch to click and spray; pinch your menu hand in empty space to bring the menu back.
- **Canvas on a real wall** (START AR): uses the walls from your Quest room setup, or touch the wall with the tip and pull the trigger.
- **Autosave**: every layer is saved to the device about every 30 s and when you take the headset off, and comes back next time.
- **Much bigger undo**: only the changed area of each stroke is stored, so even the biggest murals get up to 60 steps (was 3).
- **Stroke smoothing**, **mirror painting** (left↔right, top↕bottom, 4-way) and **recent colors**.
- **VR & MR tab**: passthrough toggle, edge detail (foveated rendering), render resolution, autosave.
- **Faster**: GPU memory no longer grows when switching worlds, far fewer draw calls in busy worlds (e.g. Italy 135 → 23), three.js r188.
- **Faster glass**: glass is see-through with a shine instead of real refraction, which made the whole scene render twice per eye. Turn on **Realistic refraction** in the Glass tab for the old look.
- **No autosave stutter**: images are encoded on a background thread, and only layers you painted are saved again.
- **Faster sculpting**: only the clay around the brush is relit each frame (was the whole lump, ~9,000 points).
- **Air painting scales**: older air strokes are packed into a few shared meshes (100 strokes: 146 → 42 draw calls); the last 20 can still be undone one by one.
- **No freeze entering glass mode**: the furnace reuses the fire light instead of adding a new one (which recompiled every material).
- **Smoother world changes**: shaders for a new world compile in the background before it appears (no more half-second freeze where the headset supports it), and the debug shader check is off (`?debug` turns it back on).
- **Smoother glass shaping**: the piece is updated in place instead of rebuilt every frame.
- **Less memory**: reference photos are kept at most 2048 px (a 12 MP photo: 48 → 12.6 MB), and gallery pictures are freed when you leave the gallery or un-star a piece (up to ~130 MB of GPU memory).
- **Performance meter** (VR & MR tab): frame rate, frame time, draw calls and missed frames, shown above the menu in the headset.
- **Auto quality** (VR & MR tab, on by default): when frames run late it softens the edges of the view, then drops to the next lower refresh rate; it goes back to your settings when there's room again.
- **Works offline**: after the first visit the app is kept on the headset, so it opens without Wi-Fi.
- **Fewer draw calls**: reef seaweed (58 → 38 draws in the reef) and gallery visitors (17 → 13) are drawn in batches; the neon street's 3 lights became cheap glow patches.
- **Leaner undo**: older undo steps are squeezed (lossless) in the background, so up to 100 steps fit; fixed merging layers making undo forget all but one step.
- **Faster fire**: only the area around the flames is simulated (3× faster for a fire in one spot, same result).
- **Refresh rate** choice in the VR & MR tab (72 / 90 / 120 Hz where the headset allows).
- **Smoother painting**: changed areas upload straight from the canvas (no per-frame copies for the garbage collector), fire skips cold cells, idle fire particles and gallery visitors cost fewer draw calls.

## v12 — Create, comfort & voice
- **Create tab**:
  - **Lasso** — circle part of your painting, then move, resize (stick ↕ or `[` `]`), turn, flip, copy or delete it. Only the paint moves, not the paper.
  - **Text** — titles and signatures in 5 styles, typed on the menu keyboard (or a real one on desktop). Color, size and words stay editable while it's selected.
  - **Color picker** — hold to preview, let go to take the color; works on the canvas and on your reference photo, also with hands. (The grip button still picks instantly.)
  - **Trace my photo** — photo see-through on top while you draw on your own layer. **Put my photo in the painting** places it on the layer, ready to move and resize.
  - **Save 3D (.glb)** — air paintings and sculptures with their colors, for Blender, 3D viewers and games.
- **Paint your sculptures**: the new Paint tool in the Sculpt tab uses your current color.
- **Vibration you can feel**: stronger when you press harder or move faster; charcoal is rough, ink is smooth. Strength slider in the Comfort tab.
- **Comfort tab**: seated mode, smooth or snap turning, darker edges while moving.
- **Voice chat** (Social tab): your mic is off until you turn it on, and it turns off when your friend leaves. Turn it on once before entering VR so the browser can ask.
- **Welcome tour** on the first visit (replay it from the Comfort tab).
- **Fixed**: "🔥 Light it" could go out right after lighting.

## v13 — Smoother
- **Lighter menu**: pointing at a button redraws just that button, and a hidden menu costs nothing.
- **Cheaper world lighting**: sky and sun light are worked out per corner instead of per pixel; the fire tool's light only costs something while it burns. Looks the same.
- **Lasso on murals**: a big piece hovers as its own picture while you drag it (about 50 → 10 ms per frame in a desktop test).
- **New murals**: the paper is prepared a little per frame and sent to the graphics chip in strips, so the view no longer freezes for as long.
- **Neon City**: signs, puddles and glows are combined and the rain is animated by the graphics chip (45 → 19 draw calls).

## v14 — Paint the City (mini-game)
- **City tab → Go to the city** (or pick it in Worlds): a gray neighborhood with five glowing walls. Walk up to one and paint right on it.
- **Finish a wall** and the street around it gets its colors, trees and lights.
- **Challenges**: 3 colors or fewer, cover half of a huge wall, 3 different tools, finish within 5 minutes, spray can only. Each one earns a ★.
- **Your art stays**: walls are saved on the device, and your own canvas is put aside and comes back when you leave the city.

## v15 — Plan a real mural
Open it from the **Learn** or **City** tab. Prices are starting guesses to replace with local ones.
- **Budget**: wall size (or your canvas size), wall type, detail and your hourly rate → paint, primer, spray cans, ladder/scaffold/lift, hours, price and deposit.
- **Timeline**: every step from pitch to last payment with dates, permit time and weather days.
- **Pitch it**: five steps, and a one-minute practice with cards that use your own price and dates.
- **Checklist**: permission, permit, contract, copyright, insurance, safety…
- **Save proposal**: one page with your painting, the price and the dates, ready to print or send.

## v16 — From painting to real wall
- **Mockup** (planner): load a photo of a real wall, drag four corners onto it, and your painting appears at the right angle with the wall's own light and shadow. It also goes into the proposal.
- **Paints** (planner): finds the main colors in your painting and how much of each to buy, with a printable list.
- **Grid** (planner): your painting in numbered squares to copy onto the wall by hand; tap a square to see it big.
- **Night District**: paint all 5 city walls to open a second neighborhood with 5 new walls, new challenges and 5 stencils to unlock.
- **Backup** (Save & Share): all your art in one file. Loading it only adds; it never replaces what you have.

## v17 — Smoother murals
- **Blend and smudge** pick up only the paint under the brush instead of duplicating the whole mural for every dab.
- **Starting a stroke** copies only the parts you painted on since the last one for Undo, so there is no hitch on big walls.

## Code layout
`index.html` loads three.js, then runs the files in `js/` in this order. They share one global scope, so a function in one file can call a function or use a variable from another.

| File | What's in it |
|---|---|
| `js/core.js` | helpers, data tables (palettes, sizes, worlds list), app state `S`, renderer, scene, camera |
| `js/audio.js` | all sounds, synthesized with Web Audio |
| `js/surface.js` | the paint canvas, every brush, the paintball gun |
| `js/stand.js` | easel, wall posts, scaffolding, 3D frames, placing the canvas |
| `js/reference.js` | reference board and canvas overlays (grid, thirds, value check, trace layer) |
| `js/tools.js` | the 3D tools in your hand |
| `js/fire.js` | fire art: flamethrower, gunpowder, fuel lines, particles |
| `js/sculpt.js` | clay sculpting and .obj export |
| `js/library.js` | saving pieces on the device and the Gallery Hall |
| `js/export.js` | social exports and the studio photo |
| `js/panel.js` | the hand menu: drawing each tab and handling clicks |
| `js/lessons.js` | Learn tab lessons |
| `js/city.js` | the Paint the City mini-game: walls, challenges, the neighborhood |
| `js/planner.js` | the real-mural planner: budget, timeline, pitch, checklist, proposal page |
| `js/mockup.js` | your painting on a photo of a real wall |
| `js/transfer.js` | paint shopping list and wall grid |
| `js/backup.js` | saving and loading everything as one file |
| `js/upload.js` | sending pictures to the graphics chip in small pieces |
| `js/fastlight.js` | cheaper lighting for the worlds |
| `js/worlds.js` | the worlds, lighting, and static mesh merging |
| `js/xr.js` | VR controllers |
| `js/desktop.js` | mouse/keyboard preview, entering and leaving VR |
| `js/media.js` | private photo & video screen |
| `js/layers.js` | paint layers, painter's tape and stencils |
| `js/air.js` | 3D air painting |
| `js/timelapse.js` | recording progress and making the timelapse video |
| `js/social.js` | daily challenges and gallery visitors |
| `js/xrsession.js` | ENTER VR / START AR buttons, passthrough, canvas on a real wall, VR & MR tab |
| `js/multiplayer.js` | paint with a friend (peer-to-peer) |
| `js/glass.js` | glass blowing |
| `js/moretabs.js` | the Layers, Social and Glass menu tabs |
| `js/photos.js` | loading reference photos |
| `js/autosave.js` | saving the canvas to the device and restoring it on launch |
| `js/perf.js` | performance meter and automatic quality |
| `js/select.js` | lasso, text, placing photos, color picker |
| `js/create.js` | the Create menu tab and its keyboard |
| `js/export3d.js` | saving .glb files |
| `js/voice.js` | voice chat |
| `js/comfort.js` | seated mode, turning, dark edges, brush vibration, the Comfort tab |
| `js/tour.js` | the welcome tour |
| `sw.js` | offline support: keeps the app on the device after the first visit |
| `js/main.js` | startup and the per-frame loop |

**After changing any file in `js/`, bump `VERSION` in `index.html`** so the Quest browser doesn't keep an old cached copy.

## Tests
The tests open the app in an invisible browser and use it like a person would (including a pretend Quest 3), then check the result.

```
npm install                        # once
npx playwright install chromium    # once
npm test                           # run everything
npm run format                     # tidy the code before committing
```

GitHub also runs them on every push: look for the ✓ or ✗ next to the commit, or open the **Actions** tab.
