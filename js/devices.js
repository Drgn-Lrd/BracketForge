/**
 * Preset devices. Sizes are in millimeters:
 *   w = width across the front, d = depth front to back, h = height.
 * Faces are named as you look at the front of the device sitting on a desk.
 *
 * Each feature marks a part of a face that the bracket must leave open:
 *   kind   ports | power | antenna | vent | screen | button
 *   from   start, as a percent of the face's width (left to right as you look at that face;
 *          for top and bottom, left to right as you look at the front)
 *   to     end, same scale
 * Spans are estimates from product photos unless the note says otherwise, so every preset
 * can be edited. `sizeSource` says where the outside size came from.
 */

/** @typedef {'front'|'back'|'left'|'right'|'top'|'bottom'} Face */
/** @typedef {'ports'|'power'|'antenna'|'vent'|'screen'|'button'} FeatureKind */

/**
 * @typedef {object} Feature
 * @property {Face} face
 * @property {FeatureKind} kind
 * @property {number} from percent
 * @property {number} to percent
 * @property {string} [label]
 * @property {number} [count] number of ports, for the preview model
 * @property {number} [length] antenna length in mm, for the preview model
 * @property {'back'|'front'|'left'|'right'|'top'|'bottom'} [hinge] which end of a folded antenna it swings up from (back by default)
 * @property {number} [width] a flat antenna's width in mm (round when left out)
 * @property {number} [thick] a flat antenna's thickness in mm
 * @property {number} [vfrom] top and bottom faces only: front-to-back start, percent (defaults to `from`)
 * @property {number} [vto] top and bottom faces only: front-to-back end, percent (defaults to `to`)
 */

/**
 * @typedef {object} Device
 * @property {string} id
 * @property {string} name
 * @property {'switch'|'router'|'minipc'|'hub'|'speaker'|'display'|'custom'} kind
 * @property {'sphere'|'puck'} [shape] round devices: a ball with a flat base, or a flat round puck (seen from above both are circles
 *   `size.w` across); the shelf's rim follows the circle instead of the box
 * @property {number} [plugRoom] with a wrap or snap: how far it stands off the plate on corner posts, for a plug in its back
 * @property {'wrap'|'snap'|'shelf'} [hold] how the bracket holds it unless you pick otherwise (wrap by default)
 * @property {'raised'|'folded'} [antennas] flat antennas kept raised (the bracket holds the sides under them) or folded flat (the sides stay open)
 * @property {{ w: number, d: number, h: number }} size
 * @property {string} sizeSource
 * @property {boolean} sizeConfirmed
 * @property {string} note
 * @property {Feature[]} features
 * @property {number[]} [vesa] VESA patterns the device has or ships a plate for
 * @property {number} [weight] kg
 * @property {Face} wallFace default face against the wall
 * @property {Face} downFace default face that points down
 * @property {import('./panels.js').Panel} [panel] connector layout for the preview
 */

import { withPanel } from './panels.js';

/** @type {Device[]} */
const RAW = [
  {
    id: 'ugreen-cm953',
    name: 'UGREEN CM953 (5-port 2.5Gb switch)',
    kind: 'switch',
    size: { w: 167.6, d: 106.7, h: 30.5 },
    sizeSource: 'UGREEN’s own product photos (6.6 × 4.2 × 1.2 in)',
    sizeConfirmed: true,
    note: 'All five ports and the 12 V jack are on the back; LEDs on top near the front right; vents on the bottom and both ends. Spans are measured off UGREEN’s photos.',
    weight: 0.36,
    features: [
      { face: 'back', kind: 'ports', from: 11, to: 56, label: '5 × 2.5Gb RJ45', count: 5 },
      { face: 'back', kind: 'power', from: 78, to: 90, label: '12 V DC power' },
      { face: 'top', kind: 'screen', from: 68, to: 96, vfrom: 3, vto: 22, label: 'LEDs' },
      { face: 'left', kind: 'vent', from: 8, to: 92, label: 'Vents' },
      { face: 'right', kind: 'vent', from: 8, to: 92, label: 'Vents' },
      { face: 'bottom', kind: 'vent', from: 10, to: 90, vfrom: 12, vto: 88, label: 'Vents' },
    ],
    wallFace: 'bottom',
    downFace: 'back',
  },
  {
    id: 'netgear-gs308',
    name: 'Netgear GS308 (8-port switch)',
    kind: 'switch',
    size: { w: 158, d: 101, h: 29 },
    sizeSource: 'Netgear’s GS308 datasheet',
    sizeConfirmed: true,
    note: 'Port spans are estimated from photos.',
    weight: 0.39,
    features: [
      { face: 'front', kind: 'ports', from: 6, to: 94, label: '8 × RJ45 + LEDs', count: 8 },
      { face: 'back', kind: 'power', from: 75, to: 92, label: '12 V DC power' },
    ],
    wallFace: 'bottom',
    downFace: 'front',
  },
  {
    id: 'netgear-gs305',
    name: 'Netgear GS305 (5-port switch)',
    kind: 'switch',
    size: { w: 101, d: 94, h: 29 },
    sizeSource: 'Netgear’s 300 Series datasheet',
    sizeConfirmed: true,
    note: 'Port spans are estimated from photos.',
    weight: 0.25,
    features: [
      { face: 'front', kind: 'ports', from: 8, to: 92, label: '5 × RJ45', count: 5 },
      { face: 'back', kind: 'power', from: 70, to: 90, label: '5 V DC power' },
    ],
    wallFace: 'bottom',
    downFace: 'front',
  },
  {
    id: 'tplink-tl-sg108',
    name: 'TP-Link TL-SG108 (8-port switch)',
    kind: 'switch',
    size: { w: 158, d: 101, h: 25 },
    sizeSource: 'common listings; TP-Link’s datasheet figure couldn’t be read',
    sizeConfirmed: false,
    note: 'Ports and power are on the back on recent versions; check yours.',
    weight: 0.38,
    features: [
      { face: 'back', kind: 'ports', from: 5, to: 95, label: '8 × RJ45 + power', count: 8 },
      { face: 'front', kind: 'screen', from: 10, to: 90, label: 'LEDs' },
    ],
    wallFace: 'bottom',
    downFace: 'back',
  },
  {
    id: 'glinet-slate7',
    name: 'GL.iNet Slate 7 (GL-BE3600)',
    kind: 'router',
    antennas: 'raised',
    size: { w: 130, d: 91, h: 34 },
    sizeSource: 'GL.iNet’s product page',
    sizeConfirmed: true,
    note: 'From your photos: USB-C power (PD), LAN and WAN 2.5G and USB 3.0 on the back; the touchscreen on the front; a vent grille on the bottom and on both sides, with a slide switch and a button on the left side. The two antennas are flat paddles that hinge at the front corners, fold back flat against the sides, and stand straight up when raised.',
    weight: 0.295,
    features: [
      { face: 'back', kind: 'ports', from: 5, to: 95, label: 'USB-C power, LAN, WAN, USB 3.0', count: 4 },
      { face: 'bottom', kind: 'vent', from: 8, to: 92, vfrom: 10, vto: 85, label: 'Vents' },
      { face: 'left', kind: 'vent', from: 2, to: 68, label: 'Vents' },
      { face: 'right', kind: 'vent', from: 34, to: 98, label: 'Vents' },
      { face: 'left', kind: 'antenna', from: 0, to: 100, label: 'Antenna', length: 88, width: 24, thick: 7, hinge: 'front' },
      { face: 'right', kind: 'antenna', from: 0, to: 100, label: 'Antenna', length: 88, width: 24, thick: 7, hinge: 'front' },
      { face: 'front', kind: 'screen', from: 20, to: 80, label: 'Touchscreen' },
    ],
    wallFace: 'bottom',
    downFace: 'back',
  },
  {
    id: 'hue-bridge',
    name: 'Philips Hue Bridge (square, 2nd gen)',
    kind: 'hub',
    size: { w: 90.6, d: 90.9, h: 26 },
    sizeSource: 'Philips’s product sheet (90.6 × 90.9 × 26 mm)',
    sizeConfirmed: true,
    note: 'The Ethernet and power jacks are on the back; the round link button and the four lights are on top. Spans are estimated from photos.',
    weight: 0.28,
    features: [
      { face: 'back', kind: 'ports', from: 20, to: 80, label: 'Ethernet, 5 V power', count: 2 },
      { face: 'top', kind: 'button', from: 30, to: 70, vfrom: 30, vto: 70, label: 'Link button and lights' },
    ],
    wallFace: 'bottom',
    downFace: 'back',
  },
  {
    id: 'hue-bridge-pro',
    name: 'Philips Hue Bridge Pro (round)',
    kind: 'hub',
    shape: 'puck',
    size: { w: 94, d: 94, h: 27 },
    sizeSource: 'Philips’s product page (3-11/16 in across, 1-1/16 in high)',
    sizeConfirmed: true,
    note: 'Round. Its underside goes flat against the wall in a round cradle, with the Ethernet and USB-C power at the back edge pointing down through a gap in the ring (where on the edge is estimated; check yours).',
    weight: 0.21,
    features: [
      { face: 'back', kind: 'ports', from: 30, to: 70, label: 'Ethernet, USB-C power', count: 2 },
      { face: 'top', kind: 'button', from: 35, to: 65, vfrom: 35, vto: 65, label: 'Button and light' },
    ],
    wallFace: 'bottom',
    downFace: 'back',
  },
  {
    id: 'echo-dot-2',
    name: 'Amazon Echo Dot (2nd gen, puck)',
    kind: 'speaker',
    shape: 'puck',
    size: { w: 84, d: 84, h: 32 },
    sizeSource: 'Amazon’s listed size (3.3 × 3.3 × 1.3 in), from memory; check yours',
    sizeConfirmed: false,
    note: 'The hockey puck. Its underside goes flat against the wall in a round cradle, with the micro-USB power and 3.5 mm jack on the back edge pointing down through a gap in the ring; the buttons and the light ring round the top face the room; the lips reach over the lower half of its edge only.',
    features: [
      { face: 'back', kind: 'ports', from: 30, to: 70, label: 'Micro-USB power, 3.5 mm audio', count: 2 },
      { face: 'top', kind: 'button', from: 25, to: 75, vfrom: 25, vto: 75, label: 'Buttons' },
    ],
    wallFace: 'bottom',
    downFace: 'back',
  },
  {
    id: 'echo-dot-5',
    name: 'Amazon Echo Dot (5th gen)',
    kind: 'speaker',
    shape: 'sphere',
    hold: 'shelf',
    size: { w: 100, d: 100, h: 89 },
    sizeSource: 'Amazon’s listed size (100 × 100 × 89 mm)',
    sizeConfirmed: true,
    note: 'A ball with a flat base. The power jack is low on the back, so it sits on a shelf with room behind for the plug; the light ring round the base stays in view over the low rim.',
    weight: 0.304,
    features: [
      { face: 'back', kind: 'power', from: 42, to: 58, label: 'Power jack' },
      { face: 'top', kind: 'button', from: 25, to: 75, vfrom: 25, vto: 75, label: 'Buttons' },
    ],
    wallFace: 'back',
    downFace: 'bottom',
  },
  {
    id: 'echo-dot-max',
    name: 'Amazon Echo Dot Max (2025)',
    kind: 'speaker',
    shape: 'sphere',
    hold: 'shelf',
    size: { w: 108.7, d: 99.2, h: 108.6 },
    sizeSource: 'Currys’s spec sheet (108.6 × 108.7 × 99.2 mm, H × W × D)',
    sizeConfirmed: true,
    note: 'Rounded all over. The power jack is on the back (its spot is estimated), so it sits on a shelf with room behind for the plug.',
    weight: 0.505,
    features: [
      { face: 'back', kind: 'power', from: 42, to: 58, label: 'Power jack' },
      { face: 'top', kind: 'button', from: 25, to: 75, vfrom: 25, vto: 75, label: 'Buttons' },
    ],
    wallFace: 'back',
    downFace: 'bottom',
  },
  {
    id: 'echo-4',
    name: 'Amazon Echo (4th gen)',
    kind: 'speaker',
    shape: 'sphere',
    hold: 'shelf',
    size: { w: 144, d: 144, h: 133 },
    sizeSource: 'Amazon’s listed size (5.7 × 5.7 × 5.2 in), from memory; check yours',
    sizeConfirmed: false,
    note: 'A ball with a flat base. Power and the 3.5 mm audio jack are low on the back, so it sits on a shelf with room behind for the plugs.',
    features: [
      { face: 'back', kind: 'ports', from: 38, to: 62, label: 'Power, 3.5 mm audio', count: 2 },
      { face: 'top', kind: 'button', from: 25, to: 75, vfrom: 25, vto: 75, label: 'Buttons' },
    ],
    wallFace: 'back',
    downFace: 'bottom',
  },
  {
    id: 'echo-studio-2025',
    name: 'Amazon Echo Studio (2025)',
    kind: 'speaker',
    shape: 'sphere',
    hold: 'shelf',
    size: { w: 155, d: 142.2, h: 147.3 },
    sizeSource: 'Currys’s spec sheet (147.3 × 155 × 142.2 mm, H × W × D)',
    sizeConfirmed: true,
    note: 'A ball with the light ring on the front, 1.63 kg, so screw it up with all four screws into anchors or a stud. Power is on the back (its spot is estimated).',
    weight: 1.63,
    features: [
      { face: 'back', kind: 'power', from: 42, to: 58, label: 'Power' },
      { face: 'front', kind: 'screen', from: 30, to: 70, label: 'Light ring' },
    ],
    wallFace: 'back',
    downFace: 'bottom',
  },
  {
    id: 'echo-pop',
    name: 'Amazon Echo Pop',
    kind: 'speaker',
    shape: 'sphere',
    hold: 'shelf',
    size: { w: 99, d: 83, h: 91 },
    sizeSource: 'Amazon’s listed size (3.9 × 3.3 × 3.6 in), from memory; check yours',
    sizeConfirmed: false,
    note: 'Half a ball with a flat, tilted front. Power is low on the back, so it sits on a shelf with room behind for the plug.',
    features: [
      { face: 'back', kind: 'power', from: 42, to: 58, label: 'Power jack' },
      { face: 'front', kind: 'screen', from: 20, to: 80, label: 'Light bar' },
    ],
    wallFace: 'back',
    downFace: 'bottom',
  },
  {
    id: 'echo-spot-2024',
    name: 'Amazon Echo Spot (2024)',
    kind: 'speaker',
    shape: 'sphere',
    hold: 'shelf',
    size: { w: 113, d: 103, h: 110 },
    sizeSource: 'Amazon’s listed size (4.4 × 4.1 × 4.3 in), from memory; check yours',
    sizeConfirmed: false,
    note: 'Half a ball with a flat front and the round screen in its top half. Power is on the back, so it sits on a shelf with room behind for the plug.',
    features: [
      { face: 'back', kind: 'power', from: 42, to: 58, label: 'Power jack' },
      { face: 'front', kind: 'screen', from: 20, to: 80, label: 'Screen' },
      { face: 'top', kind: 'button', from: 30, to: 70, vfrom: 30, vto: 70, label: 'Buttons' },
    ],
    wallFace: 'back',
    downFace: 'bottom',
  },
  {
    id: 'echo-show-5-3',
    name: 'Amazon Echo Show 5 (3rd gen)',
    kind: 'display',
    hold: 'shelf',
    size: { w: 147, d: 91, h: 82 },
    sizeSource: 'Amazon’s listed size (147 × 91 × 82 mm)',
    sizeConfirmed: true,
    note: 'A wedge with the screen tilted back, so it sits on a shelf with a rim and corner stops in front. Power is on the back (its spot is estimated); buttons on top.',
    weight: 0.456,
    features: [
      { face: 'back', kind: 'power', from: 70, to: 85, label: 'Power' },
      { face: 'front', kind: 'screen', from: 5, to: 95, label: 'Screen' },
      { face: 'top', kind: 'button', from: 60, to: 90, vfrom: 0, vto: 40, label: 'Buttons' },
    ],
    wallFace: 'back',
    downFace: 'bottom',
  },
  {
    id: 'echo-show-8-3',
    name: 'Amazon Echo Show 8 (3rd gen)',
    kind: 'display',
    hold: 'shelf',
    size: { w: 200, d: 106, h: 139 },
    sizeSource: 'Amazon’s listed size (7.9 × 5.4 × 4.2 in), from memory; check yours',
    sizeConfirmed: false,
    note: 'A wedge with the screen tilted back, so it sits on a shelf with a rim and corner stops in front. Power is on the back (its spot is estimated); buttons on top.',
    features: [
      { face: 'back', kind: 'power', from: 75, to: 88, label: 'Power' },
      { face: 'front', kind: 'screen', from: 5, to: 95, label: 'Screen' },
      { face: 'top', kind: 'button', from: 65, to: 92, vfrom: 0, vto: 40, label: 'Buttons' },
    ],
    wallFace: 'back',
    downFace: 'bottom',
  },
  {
    id: 'echo-hub',
    name: 'Amazon Echo Hub',
    kind: 'display',
    size: { w: 202, d: 15, h: 137 },
    sizeSource: 'Amazon’s listed size (8.0 × 5.4 × 0.6 in), from memory; check yours',
    sizeConfirmed: false,
    note: 'A flat panel made for the wall. The bracket wraps its edges with the screen open; power comes in at the back (its spot is estimated), so it stands just off the plate on short corner posts, like its own bracket, with a notch in the bottom wall to lay the USB-C cord into, or the cord can leave out the side.',
    plugRoom: 6,
    features: [
      { face: 'front', kind: 'screen', from: 4, to: 96, label: 'Screen' },
      { face: 'back', kind: 'power', from: 44, to: 56, label: 'Power' },
    ],
    wallFace: 'back',
    downFace: 'bottom',
  },
  {
    id: 'beelink-eqi12',
    name: 'Beelink EQi12',
    kind: 'minipc',
    size: { w: 126, d: 126, h: 44.2 },
    sizeSource: 'Liliputing and StarryHope spec listings',
    sizeConfirmed: true,
    note: 'Built-in power supply, so the AC cord goes in the back.',
    weight: 0.52,
    features: [
      { face: 'front', kind: 'ports', from: 10, to: 90, label: 'USB, USB-C, audio, power button', count: 3 },
      { face: 'back', kind: 'ports', from: 5, to: 95, label: 'HDMI × 2, LAN × 2, USB, AC power', count: 4 },
      { face: 'left', kind: 'vent', from: 10, to: 90, label: 'Vents' },
      { face: 'right', kind: 'vent', from: 10, to: 90, label: 'Vents' },
    ],
    vesa: [75, 100],
    wallFace: 'bottom',
    downFace: 'back',
  },
  {
    id: 'minisforum-m1-pro',
    name: 'Minisforum M1 Pro (Core Ultra 9 285H)',
    kind: 'minipc',
    size: { w: 128, d: 126, h: 52 },
    sizeSource: 'Minisforum’s product page',
    sizeConfirmed: true,
    note: 'Ports and front layout from Minisforum and its photos. Power comes from a 120 W brick into the DC jack at the back. Ships with a VESA bracket.',
    weight: 0.6,
    features: [
      { face: 'front', kind: 'ports', from: 8, to: 62, label: 'Power button, USB-A × 2, USB4, audio', count: 4 },
      { face: 'back', kind: 'ports', from: 5, to: 95, label: 'HDMI, DP, USB4, 2.5GbE, OCuLink, USB 2.0, DC in', count: 7 },
      { face: 'left', kind: 'vent', from: 8, to: 92, label: 'Vents' },
      { face: 'right', kind: 'vent', from: 8, to: 92, label: 'Vents' },
    ],
    vesa: [75, 100],
    wallFace: 'bottom',
    downFace: 'back',
  },
  {
    id: 'beelink-ser8',
    name: 'Beelink SER8',
    kind: 'minipc',
    size: { w: 134.87, d: 134.87, h: 44.7 },
    sizeSource: 'StarryHope spec listing',
    sizeConfirmed: true,
    note: 'Port spans are estimated from photos.',
    features: [
      { face: 'front', kind: 'ports', from: 15, to: 85, label: 'USB, USB-C, audio', count: 3 },
      { face: 'back', kind: 'ports', from: 5, to: 95, label: 'HDMI, DP, LAN, USB, power', count: 5 },
      { face: 'bottom', kind: 'vent', from: 15, to: 85, label: 'Air intake' },
    ],
    vesa: [75, 100],
    wallFace: 'bottom',
    downFace: 'back',
  },
];

/** Presets, with their connector panels applied. */
export const PRESETS = RAW.map(withPanel);

/** @returns {Device} */
export function customDevice() {
  return {
    id: 'custom',
    name: 'My own measurements',
    kind: 'custom',
    size: { w: 120, d: 80, h: 30 },
    sizeSource: 'your measurements',
    sizeConfirmed: true,
    note: '',
    features: [{ face: 'front', kind: 'ports', from: 10, to: 90, label: 'Ports', count: 4 }],
    wallFace: 'bottom',
    downFace: 'front',
  };
}

/** @param {Device} d @returns {Device} */
export function cloneDevice(d) {
  return JSON.parse(JSON.stringify(d));
}

export const FACES = /** @type {Face[]} */ (['front', 'back', 'left', 'right', 'top', 'bottom']);
export const KINDS = /** @type {FeatureKind[]} */ (['ports', 'power', 'antenna', 'vent', 'screen', 'button']);
export const KIND_LABEL = { ports: 'Ports', power: 'Power', antenna: 'Antenna', vent: 'Vents', screen: 'Screen or LEDs', button: 'Button' };
