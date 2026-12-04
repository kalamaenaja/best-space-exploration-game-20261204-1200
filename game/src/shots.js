// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules
// forward from a fresh world, steered by a simple autopilot (aim at the nearest
// uncharted anomaly, hold still to scan, warp when the drive is full, dock to
// refuel when the tanks run low, steer clear of rocks and the corona), so the
// frame is what a real game looks like and the same seed always gives the same frame.
import { ANOMALIES_TO_WIN, STEP } from './config.js';
import { EVENT_OVER, EVENT_WIN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 60;
const END_LIMIT_SECONDS = 900;

function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

/** One autopilot decision for this step: held keys and one-shot presses. */
function autopilot(world) {
  const state = world.state;
  const ship = state.ship;
  const held = { turn: 0, thrust: false, scan: false, interact: false };
  const pressed = { interact: false, warp: false, shield: false };
  const speed = Math.hypot(ship.vx, ship.vy);

  // Docked: trade, then leave. The shop calls are the same ones the player uses.
  if (state.docked) {
    world.sellCargo();
    world.refuel();
    world.repair();
    world.undock();
    return { held, pressed };
  }

  // Tanks low: make for the nearest station.
  let target = null;
  let targetKind = 'anomaly';
  if (ship.fuel < 30) {
    let bestDist = Infinity;
    for (const station of state.galaxy.stations) {
      const d = Math.hypot(station.x - ship.x, station.y - ship.y);
      if (d < bestDist) { bestDist = d; target = station; }
    }
    targetKind = 'station';
    if (target && bestDist < 200) {
      pressed.interact = true;
      return { held, pressed };
    }
  }

  // Otherwise: the nearest uncharted anomaly (a world, if the anomalies are done).
  if (!target) {
    let bestDist = Infinity;
    for (const anomaly of state.galaxy.anomalies) {
      if (anomaly.scanned) continue;
      const d = Math.hypot(anomaly.x - ship.x, anomaly.y - ship.y);
      if (d < bestDist) { bestDist = d; target = anomaly; }
    }
    if (!target) {
      for (const planet of state.galaxy.planets) {
        if (planet.scanned) continue;
        const d = Math.hypot(planet.x - ship.x, planet.y - ship.y);
        if (d < bestDist) { bestDist = d; target = planet; }
      }
      targetKind = 'planet';
    }
  }
  if (!target) return { held, pressed };

  // Warp when the drive is full and the target is far away.
  const distToTarget = Math.hypot(target.x - ship.x, target.y - ship.y);
  if (ship.warp >= 100 && distToTarget > 1200) {
    pressed.warp = true;
    return { held, pressed };
  }

  // Scanning: hold still beside the target and hold Q.
  const inScanRange = world.scanTargetInRange();
  if (inScanRange && inScanRange.target === target) {
    held.scan = true;
    return { held, pressed };
  }

  // Steer at the target, keeping clear of the star's corona and of close rocks.
  let desired = Math.atan2(target.y - ship.y, target.x - ship.x);
  const toStar = Math.hypot(ship.x - state.galaxy.star.x, ship.y - state.galaxy.star.y);
  if (toStar < 520) {
    desired = Math.atan2(ship.y - state.galaxy.star.y, ship.x - state.galaxy.star.x);
  }
  for (const rock of state.galaxy.asteroids) {
    if (rock.depleted) continue;
    const d = Math.hypot(rock.x - ship.x, rock.y - ship.y);
    if (d < 130) {
      desired = Math.atan2(ship.y - rock.y, ship.x - rock.x);
      break;
    }
  }
  const diff = wrapAngle(desired - ship.angle);
  held.turn = diff > 0.15 ? 1 : diff < -0.15 ? -1 : 0;
  const closing = targetKind === 'station' ? distToTarget > 120 : distToTarget > 160;
  held.thrust = Math.abs(diff) < 0.7 && (closing || speed < 90);
  return { held, pressed };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { turn: 0, thrust: false, scan: false, interact: false }, { interact: false, warp: false, shield: false });
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  let outcome = 0;
  for (let index = 0; index < limit / STEP; index += 1) {
    const { held, pressed } = autopilot(world);
    outcome = world.step(STEP, held, pressed);
    if (outcome & EVENT_WIN) return { screen: SCREEN_WIN, best: world.state.score };
    if (outcome & EVENT_OVER) return { screen: SCREEN_OVER, best: world.state.score };
    if (name === 'play' && world.state.charted >= 3 && world.state.time > 25) break;
  }
  return { screen: SCREEN_PLAY, best: world.state.score };
}
