# Open Studio VR 🎨

A WebXR art studio for Meta Quest: paint, draw, spray murals from real scaffolding, sculpt clay, and learn real-world techniques.

**Play:** open the GitHub Pages link in the Quest browser and press **Enter VR**, or **Enter Mixed Reality** to paint in your real room (Quest 3/3S). It also runs on desktop (mouse) as a preview.

## Features
- **Mixed reality** — passthrough shows your real room; put the canvas on a real wall (uses walls from your Quest room setup, or touch the wall and pull the trigger)
- **Hand tracking** — put the controllers down: paint with your index finger, pinch to click and spray
- **Autosave** — your canvas is saved to the device every ~30 s and when you take the headset off, and comes back next time
- **Layers** — a see-through sketch layer above the painting: show/hide, opacity, clear, merge
- **Stroke smoothing** and **mirror painting** (left↔right, top↕bottom, 4-way), **recent colors**
- **Bigger undo history** — only the changed area of each stroke is stored, so even huge murals get dozens of steps
- **Timelapse video** — records your progress and exports an MP4/WebM for Reels, TikTok or Stories
- **Headset settings** — edge detail (foveated rendering) and render resolution
- **15 canvas sizes** — 20 cm mini up to a 25×10 m tower wall. Murals 7 m+ come with climbable scaffolding.
- **10 tools** — round, flat, bristle, watercolor, ink, pencil, charcoal/pastel (with paper grain), spray can, blend, eraser
- **Paintball gun** — shoot paintballs in any color (or random colors), full auto or single shot, with real splats, splatter and drips — made for murals
- **Paint mixing** that behaves like real pigment, 4 palettes (artist, grays, spray, drawing), saved custom paints
- **Sculpting** — add, carve, smooth, grab; turntable, symmetry, 8 clay types, undo, export .obj (Blender / 3D printing)
- **Reference photos** — load your own photos: a side board you can resize, move or grab, plus a see-through trace layer on the canvas (opacity, scale, move, flip, B&W, grid, mirror canvas)
- **Real charcoal** — vine, compressed, charcoal pencil, white charcoal, sanguine; tip or side; paper tooth that fills up; finger, stump, chamois, kneaded eraser; charcoal dust; fixative
- **Frames** — 8 frame styles + mats, shown on the canvas, in the Gallery Hall, studio photos and exports; save versions of a piece
- **Private photo & video gallery** — load your own photos and videos and watch them on a floating screen (flat or curved, 40 cm to 24 m), in a Movie Theater or a Backyard Cinema; play/pause, seek, volume, loop, slideshow, lights down
- **Library & private gallery** — save pieces on the headset, reopen and keep working, showcase up to 24 in the Gallery Hall
- **Export & share** — Instagram post 1:1 / 4:5, story 9:16, before/after, progress strip, full PNG, in-world studio photo
- **17 worlds** — studio, plaza, gallery, rooftop, forest, beach, zen garden, neon city, underwater reef, moon base, floating islands, Santorini (Greece), Tuscany (Italy), Paris (France), Seville (Spain), movie theater, backyard cinema — plus lighting presets (daylight, warm lamp, overcast, golden hour, night), work lamp, "room light on canvas" preview
- **16 lessons** — grid method, mural scale, spray control, value, color mixing, watercolor, hatching, charcoal, sculpting and more
- **Sound** — synthesized brush, spray, charcoal and clay sounds, UI clicks, camera shutter, and room ambience
- **Settings** — volumes, move speed, snap turn, menu size, vibration, easel height/tilt, left-handed mode

## Controls (Quest)
- **Brush hand:** touch the canvas to paint (push in = pressure) · stick ↕ size · stick ↔ turn · grip = pick color · A redo · B laser paint · stick click = next brush
- **Hands:** index fingertip paints · pinch = trigger · menu-hand pinch in empty space brings the menu back
- **Menu hand:** point + trigger to click · stick = walk · grip = grab canvas/sculpture · X undo · Y hide menu · stick click = climb scaffold

## Desktop preview
Left-drag paint / sculpt / click menu · right-drag look · WASD move · Alt+click pick color · Shift = carve · Ctrl+Z undo · 1–9,0 brushes · [ ] size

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
| `js/sculpt.js` | clay sculpting and .obj export |
| `js/library.js` | saving pieces on the device and the Gallery Hall |
| `js/export.js` | social exports and the studio photo |
| `js/panel.js` | the hand menu: drawing each tab and handling clicks |
| `js/lessons.js` | Learn tab lessons |
| `js/worlds.js` | the worlds, lighting, and static mesh merging |
| `js/xr.js` | VR controllers |
| `js/desktop.js` | mouse/keyboard preview, entering and leaving VR |
| `js/xrsession.js` | Enter VR / Mixed Reality buttons, passthrough, canvas on a real wall, VR & MR tab |
| `js/media.js` | private photo & video screen |
| `js/photos.js` | loading reference photos |
| `js/timelapse.js` | recording progress frames and making the timelapse video |
| `js/autosave.js` | saving the canvas to the device and restoring it on launch |
| `js/main.js` | startup and the per-frame loop |

**After changing any file in `js/`, bump `VERSION` in `index.html`** so the Quest browser doesn't keep an old cached copy.
