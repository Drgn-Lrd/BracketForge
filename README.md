# BracketForge

BracketForge makes 3D-printable wall brackets for network switches, routers and mini PCs. Pick a device
or type in its size, choose which face goes against the wall and which way the cables point, and it builds
a bracket that leaves every port, antenna and vent open. Save it as a 3MF for your slicer.
It runs entirely in your browser: nothing is uploaded.

## What works now (milestone 1)

- **Presets:** UGREEN CM953, Netgear GS308 and GS305, TP-Link TL-SG108, GL.iNet Slate 7, Beelink EQi12 and SER8,
  Minisforum AI X1 Pro and Apple Mac mini (M4). Each one says where its size came from. Every number can be edited,
  or start from your own measurements.
- **Ports, antennas and vents:** each is a stretch of a face the bracket keeps open. Walls and lips are cut away
  there, so a bracket can't block a cable, an antenna or the air flow. Vents on the face against the wall get a
  window in the plate.
- **On the wall:** any face against the wall, any side pointing down.
- **Screws:** hidden under the device, ears outside, or a full plate with screws inside and out. Countersunk holes
  for #6, #8 or #10 flat heads (M3.5, M4, M5), or plain holes for pan heads.
- **Holding:** full wrap (the device slides in from the top under the side lips) or snap in (hook the bottom edge
  under rigid hooks, then press the top until flexing arms click). Clips only go where an edge is free of ports,
  antennas and vents.
- **Preview:** the bracket on the wall with a model of the device, arrows for which way the cables go,
  the antennas shown raised, and a view of the bracket as it lies on the bed.
- **3MF export:** laid flat on a 270 mm bed (Snapmaker U1 size), wall side down, so it prints without supports.

## Plan

1. Presets and measurements, preview, screw and holding styles, 3MF (done)
2. Stacking (one device on another, each turned its own way) and VESA 75/100 plates on the bracket for mini PCs
3. Keyhole screw slots, cable combs and a small fit-test print
4. More detailed device models, more presets, and share links for a setup

## Sizes used for the presets

| Device | Size (W × D × H mm) | Source |
|---|---|---|
| UGREEN CM953 (5-port 2.5Gb switch) | 100.6 × 61 × 33 | store listing, not confirmed |
| Netgear GS308 | 158 × 101 × 29 | Netgear datasheet |
| Netgear GS305 | 101 × 94 × 29 | Netgear datasheet |
| TP-Link TL-SG108 | 158 × 101 × 25 | common listings, not confirmed |
| GL.iNet Slate 7 (GL-BE3600) | 130 × 91 × 34 | GL.iNet |
| Beelink EQi12 | 126 × 126 × 44.2 | spec listings |
| Beelink SER8 | 134.87 × 134.87 × 44.7 | spec listing |
| Minisforum AI X1 Pro | 195 × 195 × 47.5 | PCWorld review |
| Apple Mac mini (M4) | 127 × 127 × 50 | Apple |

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
