// Starlight Drift — every tuning number in one place, so a balance change never
// means hunting through the physics by hand. Distances are world pixels; the
// sector is WORLD wide and the camera follows the ship through it.
export const STEP = 1 / 60;

export const WORLD = { width: 5200, height: 5200 };

export const SHIP = { radius: 14, turn: 3.4, thrust: 260, drag: 0.35, maxSpeed: 430 };

export const FUEL = { max: 100, thrustDrain: 2.6, refillCost: 12 };

export const HULL = { max: 100, repairCostPerPoint: 2 };

export const WARP = { max: 100, slingRate: 26, scanGrant: 34, jumpCost: 100 };

export const SCAN = { range: 340, seconds: 2.5 };

export const STAR = {
  radius: 110,
  slingOuter: 300,
  corona: 150,
  coronaDps: 14,
  gravityRadius: 900,
  gravityPull: 150,
};

export const DOCK = { range: 110, harvestSeconds: 1.6 };

export const SHIELD = { cost: 8, cooldown: 6, clearRadius: 420, protectSeconds: 3 };

export const ASTEROID = { damage: 9, count: 26 };

export const COMET = { count: 6 };

export const FLARE = { everySeconds: 75, warnSeconds: 8, duration: 14, dps: 10 };

export const ECONOMY = {
  prices: { ferrite: 6, ice: 8, xenocrystal: 25, data: 10 },
  anomalyScore: 100,
  planetScore: 50,
};

export const ANOMALIES_TO_WIN = 12;

export const STRANDED_SECONDS = 10;

export const PALETTE = {
  backdrop: '#05070f',
  starCore: '#ffd76a',
  starGlow: '#ff9d3c',
  text: '#eef1f5',
  muted: '#9aa5b8',
  dim: '#5c6478',
  fuel: '#4fc3f7',
  hull: '#7ee081',
  warp: '#c792ea',
  credit: '#f2c94c',
  danger: '#e5534b',
  panel: 'rgba(12, 18, 34, 0.88)',
  panelEdge: '#2a3550',
  logGood: '#8be9a4',
  logInfo: '#a8c8f0',
  logWarn: '#ffb454',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-drift.best';

/** The line under the title: only what the game really has. */
export const STAT_BANNER = '6 WORLDS · 2 STATIONS · 12 ANOMALIES · 4 CARGO TYPES';
