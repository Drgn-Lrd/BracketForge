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
 * @property {'switch'|'router'|'minipc'|'custom'} kind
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
