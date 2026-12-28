# BracketForge

BracketForge makes 3D-printable wall brackets for network switches, routers and mini PCs. Pick a device
or type in its size, choose which face goes against the wall and which way the cables point, and it builds
a bracket that leaves every port, antenna and vent open. Save it as a 3MF for your slicer.
It runs entirely in your browser: nothing is uploaded.

## What works now (milestones 1 and 2)

- **Presets:** UGREEN CM953, Netgear GS308 and GS305, TP-Link TL-SG108, GL.iNet Slate 7, Beelink EQi12 and SER8,
  Minisforum M1 Pro, Philips Hue Bridge and Hue Bridge Pro, and Amazon Echo Dot (2nd and 5th gen), Echo Dot Max, Echo (4th gen),
  Echo Studio (2025), Echo Pop, Echo Spot (2024), Echo Show 5 and 8, and Echo Hub. Each one says where its size came from. Every number can be edited,
  or start from your own measurements.
- **Ports, antennas and vents:** each is a stretch of a face the bracket keeps open. Walls and lips are cut away
  there, so a bracket can't block a cable, an antenna or the air flow. Vents on the face against the wall get a
  window in the plate.
- **On the wall:** any face against the wall, any side pointing down.
- **Round and flat:** a round device lying flat on the wall (Hue Bridge Pro, Echo Dot 2nd gen) gets a round cradle: a
  ring round its lower half with a lip over the edge, so it slides down in from the top, or with snap-in a flexing arm at
  the top. Cables on its edge get a gap through the ring.
- **On a shelf:** round speakers and the Echo Show wedges sit on a shelf with a low rim (round
  ones get a rim that follows the circle with a 45° point at the front; boxy ones get 45° stops at the front corners),
  braces underneath, room behind for the plug (30 mm by default) and a slot in the shelf for the cord. Their screws
  go above the shelf. A flat panel with a plug in its back (Echo Hub) stands just off the plate on short corner posts instead, with a hole in the bottom wall just bigger than a USB-C plug's end. The posts stay in the corners and the screws under it move in to clear them.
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
- **Any number of devices:** add devices beside one on the wall (to the right, left, above or below) or stacked in
  front of one. Every wall device sits on one printed back plate that carries the wall screws; empty corners stay
  open. Stacked devices on the same wall device share one clip-on part, so a bigger device can carry several smaller
  ones. Each added device lines up with the one it's next to (bottoms, centers or tops; left sides, centers or right
  sides), or with the device it stacks on, and can be shifted from there. A gap slider leaves room for plugs, and the
  page warns when ports or antennas face a neighbour too closely, or when devices overlap.
- **Stacked parts:** each prints on its own, rests on the wall bracket, and thin clips beside the bracket's walls snap
  over it: no posts and no screws, and the wall screws carry everything. Clips never stand at a wall device's top
  end, so it still slides in and out with the stacked part on. Where a stacked part reaches past the wall bracket,
  the clips come up through slots in its plate into shallow pockets below its devices. A VESA 75/100 plate (for a
  mini PC's own VESA bracket, with M4 nut pockets) can be stacked the same way.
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
| Philips Hue Bridge | 90.6 × 90.9 × 26 | Philips product sheet |
| Philips Hue Bridge Pro | 94 round × 27 | Philips product page |
| Amazon Echo Dot (2nd gen) | 84 round × 32 | not confirmed |
| Amazon Echo Dot (5th gen) | 100 × 100 × 89 | Amazon |
| Amazon Echo Dot Max (2025) | 108.7 × 99.2 × 108.6 | Currys spec sheet |
| Amazon Echo (4th gen) | 144 × 144 × 133 | not confirmed |
| Amazon Echo Studio (2025) | 155 × 142.2 × 147.3 | Currys spec sheet |
| Amazon Echo Pop | 99 × 83 × 91 | not confirmed |
| Amazon Echo Spot (2024) | 113 × 103 × 110 | not confirmed |
| Amazon Echo Show 5 (3rd gen) | 147 × 91 × 82 | Amazon |
| Amazon Echo Show 8 (3rd gen) | 200 × 106 × 139 | not confirmed |
| Amazon Echo Hub | 202 × 15 × 137 | not confirmed |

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

## Shared code and working locally

BracketForge doesn't keep its own copy of [mesh-kit](https://github.com/Drgn-Lrd/mesh-kit). It loads the frozen
v0.7.1 release from the same site, at `drgn-lrd.github.io/mesh-kit/v0.7.1/`, by relative path
(`../../mesh-kit/v0.7.1/...` from `js/`), and the shared menu and colors from `mesh-kit/site/`. To move to a newer
release, change `v0.7.1` in those paths and run the tests.

To run the tests or try it locally, clone mesh-kit next to this repo (`some-folder/mesh-kit` and
`some-folder/BracketForge`), then run `node tests/run.mjs` here, or serve `some-folder/` and open `/BracketForge/`.
