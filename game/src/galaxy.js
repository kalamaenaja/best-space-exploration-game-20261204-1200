// The sector itself: one star, six worlds on orbits, two stations, twelve
// anomalies to chart, and the rocks and comets worth harvesting. Nothing here
// knows about screens or input; it only deals a fixed layout from a seed, and
// the world advances the orbits.
import { ASTEROID, COMET, WORLD } from './config.js';

const CENTRE = { x: WORLD.width / 2, y: WORLD.height / 2 };

const PLANET_DEFS = [
  { name: 'Cinder', color: '#e2603f', radius: 52, orbit: 760, speed: 0.020, blurb: 'A scorched foundry-world, its foundries cold for a century.' },
  { name: 'Pelagia', color: '#3f8fd2', radius: 64, orbit: 1120, speed: 0.015, blurb: 'One ocean, no land. Something sings under the ice caps.' },
  { name: 'Thistledown', color: '#7ec850', radius: 48, orbit: 1480, speed: 0.011, blurb: 'Meadows to the horizon. The grass grows in perfect rows.' },
  { name: 'Karesh', color: '#d8a24a', radius: 92, orbit: 1890, speed: 0.008, blurb: 'A banded giant. Its storms have outlived three crews.' },
  { name: 'Vesper', color: '#a9c6de', radius: 56, orbit: 2240, speed: 0.006, blurb: 'An ice world that keeps its craters like a ledger.' },
  { name: 'Meridian', color: '#c98f5f', radius: 60, orbit: 2520, speed: 0.005, blurb: 'Dune seas and a dead relay that still answers roll call.' },
];

const STATION_DEFS = [
  { name: 'Haven Ring', orbit: 940, speed: 0.017, radius: 46 },
  { name: 'Wayfarer Dock', orbit: 2050, speed: 0.007, radius: 46 },
];

const ANOMALY_DEFS = [
  { name: 'The Quiet Choir', kind: 'Signal', blurb: 'Twelve voices, one harmony, no source. The log records it anyway.' },
  { name: 'Derelict KS-9', kind: 'Derelict', blurb: 'A hauler with its holds full and its crew gone. No distress call on file.' },
  { name: 'The Pale Monolith', kind: 'Monolith', blurb: 'Black stone, warm to the scan. It was not here on the old charts.' },
  { name: 'Bloom Nebula', kind: 'Nebula', blurb: 'Gas that fluoresces in patterns. The patterns repeat every 41 seconds.' },
  { name: 'The Cartographer', kind: 'Derelict', blurb: 'A survey drone still mapping a system that no longer exists.' },
  { name: 'Hollow Signal', kind: 'Signal', blurb: 'A beacon counting down from a number nobody set.' },
  { name: 'Glass Reef', kind: 'Nebula', blurb: 'Crystalline dust that chimes when the solar wind moves through it.' },
  { name: 'The Long Table', kind: 'Monolith', blurb: 'A slab the size of a runway, engraved with a star map of somewhere else.' },
  { name: 'Widow’s Lantern', kind: 'Signal', blurb: 'A light that blinks in prime numbers. It blinks back when hailed.' },
  { name: 'The Drowned Bell', kind: 'Derelict', blurb: 'A chapel ship, bell intact, ringing once a year by its own clock.' },
  { name: 'Salt Garden', kind: 'Nebula', blurb: 'Mineral blooms in hard vacuum, growing a millimetre a decade.' },
  { name: 'The Second Sun', kind: 'Monolith', blurb: 'A mirror that shows the star as it looked a thousand years ago.' },
];

/** A point on a ring around the star, at a given angle. */
function onRing(orbit, angle) {
  return { x: CENTRE.x + Math.cos(angle) * orbit, y: CENTRE.y + Math.sin(angle) * orbit };
}

function farFromCentre(random, min, max) {
  const angle = random.range(0, Math.PI * 2);
  const dist = random.range(min, max);
  return { x: CENTRE.x + Math.cos(angle) * dist, y: CENTRE.y + Math.sin(angle) * dist };
}

export function createGalaxy(random) {
  const star = { x: CENTRE.x, y: CENTRE.y, radius: 110, name: 'Aurel' };

  const planets = PLANET_DEFS.map((def, index) => {
    const angle = random.range(0, Math.PI * 2);
    const pos = onRing(def.orbit, angle);
    return {
      name: def.name, color: def.color, radius: def.radius, orbit: def.orbit,
      angle, speed: def.speed, blurb: def.blurb, scanned: false,
      x: pos.x, y: pos.y, index,
    };
  });

  const stations = STATION_DEFS.map((def) => {
    const angle = random.range(0, Math.PI * 2);
    const pos = onRing(def.orbit, angle);
    return { name: def.name, orbit: def.orbit, angle, speed: def.speed, radius: def.radius, x: pos.x, y: pos.y };
  });

  const anomalies = ANOMALY_DEFS.map((def) => {
    const pos = farFromCentre(random, 500, 2450);
    return { name: def.name, kind: def.kind, blurb: def.blurb, scanned: false, x: pos.x, y: pos.y };
  });

  const asteroids = [];
  for (let index = 0; index < ASTEROID.count; index += 1) {
    // Most rocks ride the belt between Thistledown and Karesh; a few drift anywhere.
    const inBelt = random.next() < 0.7;
    const pos = inBelt
      ? onRing(random.range(1560, 1820), random.range(0, Math.PI * 2))
      : farFromCentre(random, 600, 2450);
    asteroids.push({
      kind: 'rock', x: pos.x, y: pos.y,
      radius: random.range(14, 26),
      vx: random.range(-9, 9), vy: random.range(-9, 9),
      amount: random.int(1, 2), depleted: false,
    });
  }
  for (let index = 0; index < COMET.count; index += 1) {
    const pos = farFromCentre(random, 700, 2400);
    asteroids.push({
      kind: 'ice', x: pos.x, y: pos.y,
      radius: random.range(12, 18),
      vx: random.range(-14, 14), vy: random.range(-14, 14),
      amount: random.int(1, 2), depleted: false,
    });
  }

  // A fixed starfield, dealt once per sector, so the sky never pops between frames.
  const stars = [];
  for (let index = 0; index < 650; index += 1) {
    stars.push({
      x: random.range(0, WORLD.width), y: random.range(0, WORLD.height),
      size: random.pick([1, 1, 1, 2, 2, 3]),
      twinkle: random.range(0, Math.PI * 2),
      color: random.pick(['#ffffff', '#ffffff', '#cfe4ff', '#ffe9c4']),
    });
  }
  const nebulae = [];
  for (let index = 0; index < 9; index += 1) {
    const pos = farFromCentre(random, 300, 2400);
    nebulae.push({
      x: pos.x, y: pos.y, radius: random.range(320, 620),
      color: random.pick(['rgba(80, 60, 160, 0.10)', 'rgba(30, 110, 130, 0.10)', 'rgba(150, 60, 90, 0.09)']),
    });
  }

  return { star, planets, stations, anomalies, asteroids, stars, nebulae };
}
