# BracketForge

BracketForge makes 3D-printable wall brackets for network switches, routers and mini PCs. Pick a device
or type in its size, choose which face goes against the wall and which way the cables point, and it builds
a bracket that leaves every port, antenna and vent open. Save it as a 3MF for your slicer.
It runs entirely in your browser: nothing is uploaded.

## What works now (milestones 1 and 2)

- **Presets:** UGREEN CM953, Netgear GS308 and GS305, TP-Link TL-SG108, GL.iNet Slate 7, Beelink EQi12 and SER8,
  and Minisforum M1 Pro. Each one says where its size came from. Every number can be edited,
  or start from your own measurements.
- **Ports, antennas and vents:** each is a stretch of a face the bracket keeps open. Walls and lips are cut away
  there, so a bracket can't block a cable, an antenna or the air flow. Vents on the face against the wall get a
  window in the plate.
- **On the wall:** any face against the wall, any side pointing down.
- **Screws (4 in every style):** hidden under the device on an open frame with two solid bars joining the screw
  holes; round mouse-ear pads inside, under the device, on an open frame; small round ears outside at the corners; or a solid plate that reaches past the device, with slotted
  holes for leveling. Ears and the plate go top and bottom by default, or left and right, or top only (2 screws).
  The plate stays solid under vents unless you choose to open it. Countersunk holes
  for #6, #8 or #10 flat heads (M3.5, M4, M5), or plain holes for pan heads.
- **Holding:** full wrap (the device slides in from the top under the side lips) or snap in (hook the bottom edge
  under rigid hooks, then press the top until flexing arms click). Clips only go where an edge is free of ports,
  antennas and vents.
- **Panel models:** each preset's real connectors (RJ45, USB-A, USB-C, HDMI, DisplayPort, OCuLink, DC and AC power,
  audio, buttons, LEDs) drawn at their real size and in order on the front and back, and the bracket's openings
  follow them. The CM953's back is measured off UGREEN's photos and the M1 Pro's front off Minisforum's; the rest
  use the makers' port lists, with spots estimated.
- **Preview:** the bracket on the wall with a model of the device, arrows for which way the cables go,
  the antennas shown raised, and a view of the bracket as it lies on the bed. Colors are picked to stay apart for
  color-blind eyes (neon green bracket, light blue vents and air flow, magenta cables, white antennas), and each
  entry in the legend shows or hides that kind.
- **Second level:** another device in front of the first (like a travel router in front of a switch), turned its own
  way, or a VESA 75/100 plate for a mini PC's own VESA bracket, with M4 nut pockets on the back. The second level
  prints as its own part. When it fits across the wall bracket, it presses on and thin clips beside the bracket's
  walls snap over its edges: no posts and no screws, and the four wall screws carry everything. Clips never
  stand at the top end, so the first device still slides in and out with the top part on. When the second level
  reaches past the wall bracket, it still rests on it, and the clips come up through slots in its plate into
  shallow pockets below its device. It can be shifted left, right, up or down.
- **Side by side on one plate:** two devices flat on the wall, to the left, right, above or below each other, each
  in its own cradle on one printed back plate with 4 wall screws. A gap slider leaves room for plugs between them.
- **VESA plate on the wall:** a plain wall plate with 75/100 holes, M4 nut pockets and countersunk wall screws.
- **3MF export:** every part laid flat on a 270 mm bed (Snapmaker U1 size), wall side down, so it prints without
  supports. Parts that don't share one bed are saved as separate files.

## Plan

1. Presets and measurements, preview, screw and holding styles, 3MF (done)
2. Stacking (one device on another, each turned its own way) and VESA 75/100 plates (done)
3. Keyhole screw slots, cable combs and a small fit-test print
4. Panel models (done for the presets), more presets, and share links for a setup

## Sizes used for the presets

| Device | Size (W × D × H mm) | Source |
|---|---|---|
| UGREEN CM953 (5-port 2.5Gb switch) | 167.6 × 106.7 × 30.5 | UGREEN product photos (6.6 × 4.2 × 1.2 in) |
| Netgear GS308 | 158 × 101 × 29 | Netgear datasheet |
| Netgear GS305 | 101 × 94 × 29 | Netgear datasheet |
| TP-Link TL-SG108 | 158 × 101 × 25 | common listings, not confirmed |
| GL.iNet Slate 7 (GL-BE3600) | 130 × 91 × 34 | GL.iNet |
| Beelink EQi12 | 126 × 126 × 44.2 | spec listings |
| Beelink SER8 | 134.87 × 134.87 × 44.7 | spec listing |
| Minisforum M1 Pro | 128 × 126 × 52 | Minisforum |

Where ports sit along each face is estimated from photos, so check a preset against your device.

## Running it

It's a static site; GitHub Pages serves it as is. To run it on your own computer, serve the folder with any local
web server (browsers block JavaScript modules opened straight from a file). `node tests/run.mjs` runs the checks
that don't need a browser: every preset in every style builds a solid part that fits the bed, leaves the device's
space empty, and keeps every port, antenna and vent clear.

## Credits

Geometry by [Manifold](https://github.com/elalish/manifold) (Apache-2.0), preview by [three.js](https://threejs.org)
(MIT), ZIP by [fflate](https://github.com/101arrowz/fflate) (MIT), all through mesh-kit, the shared library behind
PrintOptimizer and MeshPainter. BracketForge is GPL-3.0.
