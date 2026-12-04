// The game's rules and state, with no drawing and no browser in it: the ship,
// the star's pull and corona, scanning, harvesting, docking and trade, shields,
// warp jumps, solar flares, and winning or losing. step() advances one fixed
// step and returns what happened as bit flags, so the caller can react without
// the world knowing about screens or sound.
import {
  ANOMALIES_TO_WIN, ASTEROID, COMET, DOCK, ECONOMY, FLARE, FUEL, HULL,
  SCAN, SHIELD, SHIP, STAR, STEP, STRANDED_SECONDS, WARP, WORLD,
} from './config.js';
import { createGalaxy } from './galaxy.js';

export const EVENT_HIT = 1;
export const EVENT_SCAN = 2;
export const EVENT_DISCOVER = 4;
export const EVENT_OVER = 8;
export const EVENT_WIN = 16;
export const EVENT_WARP = 32;
export const EVENT_DOCK = 64;
export const EVENT_FLARE = 128;
export const EVENT_HARVEST = 256;

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function clampSpeed(ship) {
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }
}

export function createWorld(random) {
  const galaxy = createGalaxy(random);
  const ship = {
    x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2,
    fuel: FUEL.max, hull: HULL.max, warp: 0,
    shieldCooldown: 0, shieldTime: 0, invulnerable: 0, thrusting: false,
  };
  const state = {
    ship, galaxy,
    time: 0, score: 0, credits: 0, earned: 0,
    cargo: { ferrite: 0, ice: 0, xenocrystal: 0, data: 0 },
    charted: 0, worldsScanned: 0,
    log: [], flarePhase: 'calm', flareTimer: FLARE.everySeconds, flarePhaseTimer: 0,
    strandedTimer: 0, stranded: false, destroyed: false,
    docked: null, scan: null, harvest: null,
    stats: { scans: 0, harvests: 0, warps: 0, docks: 0 },
  };

  function log(text, tone) {
    state.log.push({ t: Math.floor(state.time), text, tone: tone ?? 'info' });
    if (state.log.length > 40) state.log.shift();
  }

  function reset() {
    const home = galaxy.stations[0];
    ship.x = home.x;
    ship.y = home.y + 240;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.fuel = FUEL.max;
    ship.hull = HULL.max;
    ship.warp = 0;
    ship.shieldCooldown = 0;
    ship.shieldTime = 0;
    ship.invulnerable = 0;
    ship.thrusting = false;
    for (const planet of galaxy.planets) planet.scanned = false;
    for (const anomaly of galaxy.anomalies) anomaly.scanned = false;
    for (const rock of galaxy.asteroids) rock.depleted = false;
    state.time = 0;
    state.score = 0;
    state.credits = 0;
    state.earned = 0;
    state.cargo = { ferrite: 0, ice: 0, xenocrystal: 0, data: 0 };
    state.charted = 0;
    state.worldsScanned = 0;
    state.log = [];
    state.flarePhase = 'calm';
    state.flareTimer = FLARE.everySeconds;
    state.flarePhaseTimer = 0;
    state.strandedTimer = 0;
    state.stranded = false;
    state.destroyed = false;
    state.docked = null;
    state.scan = null;
    state.harvest = null;
    state.stats = { scans: 0, harvests: 0, warps: 0, docks: 0 };
    log('Launch from Haven Ring. Survey the sector: chart 12 anomalies.', 'info');
    log('Harvest rock and ice, sell at a station, keep the tanks full.', 'info');
  }

  /** The nearest unscanned anomaly or world inside scan range, or null. */
  function scanTargetInRange() {
    let best = null;
    let bestDist = SCAN.range;
    for (const anomaly of galaxy.anomalies) {
      if (anomaly.scanned) continue;
      const d = distance(ship.x, ship.y, anomaly.x, anomaly.y);
      if (d < bestDist) { bestDist = d; best = { kind: 'anomaly', target: anomaly, dist: d }; }
    }
    for (const planet of galaxy.planets) {
      if (planet.scanned) continue;
      const d = distance(ship.x, ship.y, planet.x, planet.y) - planet.radius;
      if (d < bestDist) { bestDist = d; best = { kind: 'planet', target: planet, dist: d }; }
    }
    return best;
  }

  function nearestStationInRange() {
    for (const station of galaxy.stations) {
      if (distance(ship.x, ship.y, station.x, station.y) < DOCK.range + station.radius) return station;
    }
    return null;
  }

  function nearestRockInRange() {
    let best = null;
    let bestDist = DOCK.range;
    for (const rock of galaxy.asteroids) {
      if (rock.depleted) continue;
      const d = distance(ship.x, ship.y, rock.x, rock.y) - rock.radius;
      if (d < bestDist) { bestDist = d; best = rock; }
    }
    return best;
  }

  function nearestUnscannedAnomaly() {
    let best = null;
    let bestDist = Infinity;
    for (const anomaly of galaxy.anomalies) {
      if (anomaly.scanned) continue;
      const d = distance(ship.x, ship.y, anomaly.x, anomaly.y);
      if (d < bestDist) { bestDist = d; best = anomaly; }
    }
    return best;
  }

  function completeScan(found) {
    const { kind, target } = found;
    if (kind === 'anomaly') {
      target.scanned = true;
      state.charted += 1;
      state.cargo.xenocrystal += 1;
      state.score += ECONOMY.anomalyScore;
      log(`Charted ${target.name} — ${target.blurb} (+1 xenocrystal)`, 'good');
    } else {
      target.scanned = true;
      state.worldsScanned += 1;
      state.cargo.data += 1;
      state.score += ECONOMY.planetScore;
      log(`Surveyed ${target.name} — ${target.blurb} (+1 survey data)`, 'good');
    }
    ship.warp = Math.min(WARP.max, ship.warp + WARP.scanGrant);
    state.stats.scans += 1;
    state.scan = null;
    if (state.charted >= ANOMALIES_TO_WIN) return EVENT_WIN;
    return 0;
  }

  function stepOrbits(dt) {
    for (const planet of galaxy.planets) {
      planet.angle += planet.speed * dt;
      planet.x = galaxy.star.x + Math.cos(planet.angle) * planet.orbit;
      planet.y = galaxy.star.y + Math.sin(planet.angle) * planet.orbit;
    }
    for (const station of galaxy.stations) {
      station.angle += station.speed * dt;
      station.x = galaxy.star.x + Math.cos(station.angle) * station.orbit;
      station.y = galaxy.star.y + Math.sin(station.angle) * station.orbit;
    }
    for (const rock of galaxy.asteroids) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      if (rock.x < 60 || rock.x > WORLD.width - 60) rock.vx *= -1;
      if (rock.y < 60 || rock.y > WORLD.height - 60) rock.vy *= -1;
      rock.x = Math.min(WORLD.width - 60, Math.max(60, rock.x));
      rock.y = Math.min(WORLD.height - 60, Math.max(60, rock.y));
    }
  }

  /**
   * One fixed step. `held` is { turn (-1|0|1), thrust, scan, interact };
   * `pressed` is one-shot { interact, warp, shield } for this step only.
   */
  function step(dt, held, pressed) {
    let events = 0;
    state.time += dt;
    stepOrbits(dt);

    // The flare cycle: calm, then a warning, then the burn.
    if (state.flarePhase === 'calm') {
      state.flareTimer -= dt;
      if (state.flareTimer <= 0) {
        state.flarePhase = 'warn';
        state.flarePhaseTimer = FLARE.warnSeconds;
        log('WARNING: solar flare inbound — dock or shield up.', 'warn');
        events |= EVENT_FLARE;
      }
    } else {
      state.flarePhaseTimer -= dt;
      if (state.flarePhaseTimer <= 0) {
        if (state.flarePhase === 'warn') {
          state.flarePhase = 'active';
          state.flarePhaseTimer = FLARE.duration;
          log('Solar flare burning the sector.', 'warn');
        } else {
          state.flarePhase = 'calm';
          state.flareTimer = FLARE.everySeconds;
          log('Flare passed. The sector is quiet again.', 'info');
        }
      }
    }

    // Docked: the ship sits in the bay while the player trades; the sim waits.
    if (state.docked) return events;

    if (ship.shieldCooldown > 0) ship.shieldCooldown = Math.max(0, ship.shieldCooldown - dt);
    if (ship.shieldTime > 0) ship.shieldTime = Math.max(0, ship.shieldTime - dt);
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

    // Steering and thrust.
    ship.angle += held.turn * SHIP.turn * dt;
    ship.thrusting = held.thrust && ship.fuel > 0;
    if (ship.thrusting) {
      ship.vx += Math.cos(ship.angle) * SHIP.thrust * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.thrust * dt;
      ship.fuel = Math.max(0, ship.fuel - FUEL.thrustDrain * dt);
    }
    const damp = Math.max(0, 1 - SHIP.drag * dt);
    ship.vx *= damp;
    ship.vy *= damp;
    clampSpeed(ship);

    // The star pulls, feeds the warp drive in the sling band, and burns in the corona.
    const star = galaxy.star;
    const toStar = distance(ship.x, ship.y, star.x, star.y);
    if (toStar < STAR.gravityRadius && toStar > 1) {
      const pull = STAR.gravityPull * (1 - toStar / STAR.gravityRadius);
      ship.vx += ((star.x - ship.x) / toStar) * pull * dt;
      ship.vy += ((star.y - ship.y) / toStar) * pull * dt;
    }
    if (toStar < star.radius + STAR.slingOuter) {
      ship.warp = Math.min(WARP.max, ship.warp + WARP.slingRate * dt);
    }
    if (toStar < star.radius + STAR.corona && ship.shieldTime === 0) {
      ship.hull -= STAR.coronaDps * dt;
      if (ship.hull <= 0) {
        ship.hull = 0;
        state.destroyed = true;
        return events | EVENT_OVER;
      }
    }

    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < 40) { ship.x = 40; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > WORLD.width - 40) { ship.x = WORLD.width - 40; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < 40) { ship.y = 40; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > WORLD.height - 40) { ship.y = WORLD.height - 40; ship.vy = -Math.abs(ship.vy) * 0.5; }

    // The flare burns an exposed hull.
    if (state.flarePhase === 'active' && ship.shieldTime === 0) {
      ship.hull -= FLARE.dps * dt;
      if (ship.hull <= 0) {
        ship.hull = 0;
        state.destroyed = true;
        return events | EVENT_OVER;
      }
    }

    // Rocks and comets: a hit costs hull and a bruise; a shielded hull bounces them off.
    for (const rock of galaxy.asteroids) {
      if (rock.depleted) continue;
      const d = distance(ship.x, ship.y, rock.x, rock.y);
      if (d >= rock.radius + SHIP.radius) continue;
      const away = Math.max(1, d);
      const nx = (ship.x - rock.x) / away;
      const ny = (ship.y - rock.y) / away;
      if (ship.shieldTime > 0 || ship.invulnerable > 0) {
        rock.vx -= nx * 60;
        rock.vy -= ny * 60;
        continue;
      }
      ship.hull -= ASTEROID.damage;
      ship.invulnerable = 1.5;
      ship.vx += nx * 140;
      ship.vy += ny * 140;
      rock.vx -= nx * 60;
      rock.vy -= ny * 60;
      events |= EVENT_HIT;
      log(`Hull hit — asteroid strike, −${ASTEROID.damage} hull.`, 'warn');
      if (ship.hull <= 0) {
        ship.hull = 0;
        state.destroyed = true;
        return events | EVENT_OVER;
      }
    }

    // Worlds and stations are solid: the ship slides around them, undamaged.
    for (const body of [...galaxy.planets, ...galaxy.stations]) {
      const d = distance(ship.x, ship.y, body.x, body.y);
      const min = body.radius + SHIP.radius;
      if (d < min && d > 0.01) {
        const nx = (ship.x - body.x) / d;
        const ny = (ship.y - body.y) / d;
        ship.x = body.x + nx * min;
        ship.y = body.y + ny * min;
        const into = ship.vx * nx + ship.vy * ny;
        if (into < 0) {
          ship.vx -= into * nx;
          ship.vy -= into * ny;
        }
      }
    }

    // Scanning: hold Q near an uncharted anomaly or world for SCAN.seconds.
    const found = scanTargetInRange();
    if (held.scan && found) {
      if (state.scan && state.scan.target === found.target) state.scan.progress += dt / SCAN.seconds;
      else state.scan = { target: found.target, kind: found.kind, progress: dt / SCAN.seconds };
      if (state.scan.progress >= 1) events |= completeScan(state.scan);
    } else if (state.scan) {
      state.scan = null;
    }

    // Harvesting: hold E beside a rock or comet to crack it open.
    const rock = nearestRockInRange();
    if (held.interact && rock && !state.docked) {
      if (state.harvest && state.harvest.rock === rock) state.harvest.progress += dt / DOCK.harvestSeconds;
      else state.harvest = { rock, progress: dt / DOCK.harvestSeconds };
      if (state.harvest.progress >= 1) {
        rock.depleted = true;
        const kind = rock.kind === 'ice' ? 'ice' : 'ferrite';
        state.cargo[kind] += rock.amount;
        state.stats.harvests += 1;
        state.harvest = null;
        events |= EVENT_HARVEST;
        log(`Harvested ${rock.amount} ${kind} from a ${rock.kind === 'ice' ? 'comet' : 'asteroid'}.`, 'good');
      }
    } else if (state.harvest) {
      state.harvest = null;
    }

    // Docking: one press of E beside a station opens its bay.
    if (pressed.interact) {
      const station = nearestStationInRange();
      if (station) {
        state.docked = station;
        state.stats.docks += 1;
        events |= EVENT_DOCK;
        log(`Docked at ${station.name}. Trade while the bay doors hold.`, 'info');
      }
    }

    // Warp jump: a full drive throws the ship to the nearest uncharted anomaly.
    if (pressed.warp && ship.warp >= WARP.jumpCost) {
      const target = nearestUnscannedAnomaly() ?? galaxy.stations[1] ?? galaxy.stations[0];
      const angle = Math.atan2(ship.y - target.y, ship.x - target.x);
      ship.x = target.x + Math.cos(angle) * 240;
      ship.y = target.y + Math.sin(angle) * 240;
      ship.vx = 0;
      ship.vy = 0;
      ship.warp = 0;
      ship.invulnerable = 2;
      state.stats.warps += 1;
      events |= EVENT_WARP;
      log(`Warp jump — arrived near ${target.name}.`, 'good');
    }

    // Shield pulse: credits buy a burst that clears nearby rocks and holds the flare off.
    if (pressed.shield && ship.shieldCooldown <= 0 && state.credits >= SHIELD.cost) {
      state.credits -= SHIELD.cost;
      ship.shieldCooldown = SHIELD.cooldown;
      ship.shieldTime = SHIELD.protectSeconds;
      let cleared = 0;
      for (const other of galaxy.asteroids) {
        if (other.depleted) continue;
        if (distance(ship.x, ship.y, other.x, other.y) > SHIELD.clearRadius) continue;
        other.depleted = true;
        state.cargo[other.kind === 'ice' ? 'ice' : 'ferrite'] += 1;
        cleared += 1;
      }
      log(`Shield pulse — cleared ${cleared} rocks, hull safe for ${SHIELD.protectSeconds}s.`, 'good');
    }

    // Stranded: no fuel, no warp, no drift — the survey ends here.
    const speed = Math.hypot(ship.vx, ship.vy);
    if (ship.fuel <= 0 && ship.warp < WARP.jumpCost && speed < 20) {
      state.strandedTimer += dt;
      if (state.strandedTimer >= STRANDED_SECONDS) {
        state.stranded = true;
        return events | EVENT_OVER;
      }
    } else {
      state.strandedTimer = 0;
    }

    return events;
  }

  function refuel() {
    if (!state.docked || state.credits < FUEL.refillCost || ship.fuel >= FUEL.max) return false;
    state.credits -= FUEL.refillCost;
    ship.fuel = FUEL.max;
    log('Tanks refilled.', 'good');
    return true;
  }

  function repair() {
    if (!state.docked || ship.hull >= HULL.max) return false;
    const missing = Math.ceil(HULL.max - ship.hull);
    const affordable = Math.floor(state.credits / HULL.repairCostPerPoint);
    const points = Math.min(missing, affordable);
    if (points <= 0) return false;
    state.credits -= points * HULL.repairCostPerPoint;
    ship.hull = Math.min(HULL.max, ship.hull + points);
    log(`Hull patched +${points}.`, 'good');
    return true;
  }

  function sellCargo() {
    if (!state.docked) return 0;
    const prices = ECONOMY.prices;
    const total =
      state.cargo.ferrite * prices.ferrite +
      state.cargo.ice * prices.ice +
      state.cargo.xenocrystal * prices.xenocrystal +
      state.cargo.data * prices.data;
    if (total <= 0) return 0;
    state.credits += total;
    state.earned += total;
    state.score += total;
    log(`Sold cargo for ${total} credits.`, 'good');
    state.cargo = { ferrite: 0, ice: 0, xenocrystal: 0, data: 0 };
    return total;
  }

  function undock() {
    if (!state.docked) return;
    log(`Undocked from ${state.docked.name}.`, 'info');
    state.docked = null;
  }

  reset();
  return {
    state, reset, step, refuel, repair, sellCargo, undock,
    scanTargetInRange, nearestStationInRange, nearestRockInRange,
  };
}
