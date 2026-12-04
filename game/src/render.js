// Drawing only: the sector and the current screen in, pixels out. The camera
// follows the ship through the 5200x5200 sector; the HUD, minimap, log and panels
// are drawn in screen space. Clickable panel buttons are recorded on the
// renderer as `buttons`, in client pixels, for the loop to hit-test.
import { ANOMALIES_TO_WIN, ECONOMY, FONT, FUEL, PALETTE, WORLD } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

const BAR_W = 180;
const BAR_H = 13;

/** A stable 0..1 hash from a rock's position, so its craters never move. */
function hash01(x, y, salt) {
  let h = (Math.floor(x) * 73856093) ^ (Math.floor(y) * 19349663) ^ (salt * 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 0.85, cx: 0, cy: 0, w: 0, h: 0, dpr: 1 };
  const fonts = new Map();
  const buttons = { launch: null, again: null, shop: [] };

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    view.dpr = dpr;
    view.w = w;
    view.h = h;
    view.scale = Math.min(1.0, Math.max(0.5, Math.min(w / 1500, h / 950)));
  }

  function font(size, weight) {
    const key = `${weight ?? ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, weight) {
    context.font = font(size, weight);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function bar(x, y, label, value, max, color) {
    text(label, x, y + 11, 12, PALETTE.muted, 'left', '700');
    context.fillStyle = '#131a2a';
    context.fillRect(x + 52, y, BAR_W, BAR_H);
    context.fillStyle = color;
    context.fillRect(x + 52, y, BAR_W * Math.max(0, Math.min(1, value / max)), BAR_H);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(x + 52, y, BAR_W, BAR_H);
    text(`${Math.ceil(value)}`, x + 52 + BAR_W + 8, y + 11, 12, PALETTE.text, 'left');
  }

  function drawStarfield(state, cam) {
    for (const nebula of state.galaxy.nebulae) {
      const sx = (nebula.x - cam.x) * cam.scale + view.w / 2;
      const sy = (nebula.y - cam.y) * cam.scale + view.h / 2;
      const r = nebula.radius * cam.scale;
      if (sx < -r || sx > view.w + r || sy < -r || sy > view.h + r) continue;
      const grad = context.createRadialGradient(sx, sy, 0, sx, sy, r);
      grad.addColorStop(0, nebula.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = grad;
      context.beginPath();
      context.arc(sx, sy, r, 0, Math.PI * 2);
      context.fill();
    }
    for (const star of state.galaxy.stars) {
      const sx = (star.x - cam.x) * cam.scale + view.w / 2;
      const sy = (star.y - cam.y) * cam.scale + view.h / 2;
      if (sx < 0 || sx > view.w || sy < 0 || sy > view.h) continue;
      const tw = 0.55 + 0.45 * Math.sin(state.time * 1.5 + star.twinkle);
      context.globalAlpha = tw;
      context.fillStyle = star.color;
      context.fillRect(sx, sy, star.size, star.size);
    }
    context.globalAlpha = 1;
  }

  function drawStar(state, cam) {
    const star = state.galaxy.star;
    const sx = (star.x - cam.x) * cam.scale + view.w / 2;
    const sy = (star.y - cam.y) * cam.scale + view.h / 2;
    const r = star.radius * cam.scale;
    const pulse = 1 + 0.03 * Math.sin(state.time * 2);
    const glow = context.createRadialGradient(sx, sy, r * 0.4, sx, sy, r * 3.2);
    glow.addColorStop(0, 'rgba(255, 157, 60, 0.55)');
    glow.addColorStop(0.4, 'rgba(255, 120, 40, 0.18)');
    glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(sx, sy, r * 3.2, 0, Math.PI * 2);
    context.fill();
    const core = context.createRadialGradient(sx - r * 0.25, sy - r * 0.25, 0, sx, sy, r * pulse);
    core.addColorStop(0, '#fff3c4');
    core.addColorStop(0.55, PALETTE.starCore);
    core.addColorStop(1, PALETTE.starGlow);
    context.fillStyle = core;
    context.beginPath();
    context.arc(sx, sy, r * pulse, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(255, 120, 60, 0.35)';
    context.setLineDash([6, 10]);
    context.beginPath();
    context.arc(sx, sy, (star.radius + 150) * cam.scale, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    text('AUREL', sx, sy - r - 12, 13, '#ffb454', 'center', '700');
  }

  function drawPlanet(planet, cam) {
    const sx = (planet.x - cam.x) * cam.scale + view.w / 2;
    const sy = (planet.y - cam.y) * cam.scale + view.h / 2;
    const r = planet.radius * cam.scale;
    if (sx < -r - 80 || sx > view.w + r + 80 || sy < -r - 80 || sy > view.h + r + 80) return;
    context.strokeStyle = 'rgba(150, 170, 210, 0.12)';
    context.beginPath();
    context.arc((stateGalaxyStarX - cam.x) * cam.scale + view.w / 2, (stateGalaxyStarY - cam.y) * cam.scale + view.h / 2, planet.orbit * cam.scale, 0, Math.PI * 2);
    context.stroke();
    const grad = context.createRadialGradient(sx - r * 0.35, sy - r * 0.35, r * 0.1, sx, sy, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.25, planet.color);
    grad.addColorStop(1, '#0a0d18');
    context.fillStyle = grad;
    context.beginPath();
    context.arc(sx, sy, r, 0, Math.PI * 2);
    context.fill();
    if (planet.radius >= 80) {
      context.strokeStyle = 'rgba(216, 162, 74, 0.55)';
      context.lineWidth = 3;
      context.beginPath();
      context.ellipse(sx, sy, r * 1.5, r * 0.32, -0.35, 0, Math.PI * 2);
      context.stroke();
      context.lineWidth = 1;
    }
    const label = planet.scanned ? `${planet.name} ✓` : planet.name;
    text(label, sx, sy - r - 10, 13, planet.scanned ? PALETTE.logGood : PALETTE.text, 'center', '700');
  }

  // Set per frame before drawing planets (their orbit circles need the star's screen spot).
  let stateGalaxyStarX = 0;
  let stateGalaxyStarY = 0;

  function drawStation(station, cam, time) {
    const sx = (station.x - cam.x) * cam.scale + view.w / 2;
    const sy = (station.y - cam.y) * cam.scale + view.h / 2;
    const r = station.radius * cam.scale;
    if (sx < -r - 90 || sx > view.w + r + 90 || sy < -r - 90 || sy > view.h + r + 90) return;
    context.strokeStyle = 'rgba(79, 195, 247, 0.8)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(sx, sy, r, 0, Math.PI * 2);
    context.stroke();
    context.save();
    context.translate(sx, sy);
    context.rotate(time * 0.4);
    context.strokeStyle = '#4fc3f7';
    for (let i = 0; i < 4; i += 1) {
      context.rotate(Math.PI / 2);
      context.beginPath();
      context.moveTo(r * 0.55, 0);
      context.lineTo(r, 0);
      context.stroke();
    }
    context.restore();
    context.lineWidth = 1;
    context.fillStyle = '#0e2233';
    context.beginPath();
    context.arc(sx, sy, r * 0.45, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#4fc3f7';
    context.beginPath();
    context.arc(sx, sy, r * 0.18, 0, Math.PI * 2);
    context.fill();
    text(station.name, sx, sy - r - 10, 13, '#4fc3f7', 'center', '700');
  }

  function drawAnomaly(anomaly, cam, time) {
    const sx = (anomaly.x - cam.x) * cam.scale + view.w / 2;
    const sy = (anomaly.y - cam.y) * cam.scale + view.h / 2;
    if (sx < -60 || sx > view.w + 60 || sy < -60 || sy > view.h + 60) return;
    const pulse = anomaly.scanned ? 1 : 1 + 0.25 * Math.sin(time * 3);
    const size = 13 * pulse;
    context.save();
    context.translate(sx, sy);
    context.rotate(Math.PI / 4);
    context.fillStyle = anomaly.scanned ? 'rgba(126, 224, 129, 0.9)' : 'rgba(199, 146, 234, 0.9)';
    context.fillRect(-size / 2, -size / 2, size, size);
    context.restore();
    if (!anomaly.scanned) {
      context.strokeStyle = 'rgba(199, 146, 234, 0.4)';
      context.beginPath();
      context.arc(sx, sy, 22 + 6 * Math.sin(time * 3), 0, Math.PI * 2);
      context.stroke();
      text('?', sx, sy + 5, 13, '#0a0d18', 'center', '700');
    } else {
      text('✓', sx, sy + 5, 13, '#0a0d18', 'center', '700');
    }
    text(anomaly.name, sx, sy - 26, 12, anomaly.scanned ? PALETTE.logGood : '#c792ea', 'center');
  }

  function drawRock(rock, cam) {
    const sx = (rock.x - cam.x) * cam.scale + view.w / 2;
    const sy = (rock.y - cam.y) * cam.scale + view.h / 2;
    const r = rock.radius * cam.scale;
    if (sx < -r - 20 || sx > view.w + r + 20 || sy < -r - 20 || sy > view.h + r + 20) return;
    if (rock.depleted) {
      context.strokeStyle = 'rgba(140, 150, 170, 0.35)';
      context.setLineDash([3, 5]);
      context.beginPath();
      context.arc(sx, sy, r * 0.7, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
      return;
    }
    context.fillStyle = rock.kind === 'ice' ? '#9fd4e8' : '#8a7a68';
    context.beginPath();
    context.arc(sx, sy, r, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = rock.kind === 'ice' ? '#6fa8bd' : '#5f5346';
    context.beginPath();
    context.arc(sx - r * 0.3, sy - r * 0.2, r * 0.28, 0, Math.PI * 2);
    context.arc(sx + r * 0.35, sy + r * 0.3, r * 0.2, 0, Math.PI * 2);
    context.fill();
    if (rock.kind === 'ice') {
      context.strokeStyle = 'rgba(159, 212, 232, 0.5)';
      context.beginPath();
      context.moveTo(sx, sy);
      context.lineTo(sx - rock.vx * 2.2, sy - rock.vy * 2.2);
      context.stroke();
    }
  }

  function drawShip(state, cam) {
    const ship = state.ship;
    const sx = (ship.x - cam.x) * cam.scale + view.w / 2;
    const sy = (ship.y - cam.y) * cam.scale + view.h / 2;
    const r = 14 * cam.scale;
    const blink = ship.invulnerable > 0 && Math.floor(ship.invulnerable * 10) % 2 === 0;
    if (ship.shieldTime > 0) {
      context.strokeStyle = 'rgba(79, 195, 247, 0.7)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(sx, sy, r * 2.6 + 3 * Math.sin(state.time * 6), 0, Math.PI * 2);
      context.stroke();
      context.lineWidth = 1;
    }
    if (!blink) {
      context.save();
      context.translate(sx, sy);
      context.rotate(ship.angle);
      if (ship.thrusting) {
        const flick = 0.8 + 0.4 * Math.sin(state.time * 40);
        context.fillStyle = '#ff9d3c';
        context.beginPath();
        context.moveTo(-r * 0.9, -r * 0.45);
        context.lineTo(-r * (1.9 * flick), 0);
        context.lineTo(-r * 0.9, r * 0.45);
        context.closePath();
        context.fill();
      }
      context.fillStyle = '#eef1f5';
      context.beginPath();
      context.moveTo(r * 1.5, 0);
      context.lineTo(-r * 0.9, -r * 0.95);
      context.lineTo(-r * 0.45, 0);
      context.lineTo(-r * 0.9, r * 0.95);
      context.closePath();
      context.fill();
      context.fillStyle = '#4fc3f7';
      context.beginPath();
      context.arc(r * 0.35, 0, r * 0.3, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    // Scan / harvest progress ring around the target.
    if (state.scan) {
      const t = state.scan.target;
      const tx = (t.x - cam.x) * cam.scale + view.w / 2;
      const ty = (t.y - cam.y) * cam.scale + view.h / 2;
      const tr = ((t.radius ?? 20) + 26) * cam.scale;
      context.strokeStyle = '#c792ea';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(tx, ty, tr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * state.scan.progress);
      context.stroke();
      context.lineWidth = 1;
    }
    if (state.harvest) {
      const t = state.harvest.rock;
      const tx = (t.x - cam.x) * cam.scale + view.w / 2;
      const ty = (t.y - cam.y) * cam.scale + view.h / 2;
      const tr = (t.radius + 22) * cam.scale;
      context.strokeStyle = '#f2c94c';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(tx, ty, tr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * state.harvest.progress);
      context.stroke();
      context.lineWidth = 1;
    }
  }

  function drawHud(state) {
    const ship = state.ship;
    bar(16, 16, 'FUEL', ship.fuel, 100, PALETTE.fuel);
    bar(16, 36, 'HULL', ship.hull, 100, PALETTE.hull);
    bar(16, 56, 'WARP', ship.warp, 100, PALETTE.warp);
    if (ship.warp >= 100) {
      const flash = 0.6 + 0.4 * Math.sin(state.time * 6);
      context.globalAlpha = flash;
      text('F — WARP READY', 16, 96, 14, PALETTE.warp, 'left', '700');
      context.globalAlpha = 1;
    }
    if (ship.shieldCooldown > 0) {
      text(`Shield ${Math.ceil(ship.shieldCooldown)}s`, 16, 116, 13, PALETTE.muted, 'left');
    }
    text(`CHART ${state.charted}/${ANOMALIES_TO_WIN} ANOMALIES  ·  ${state.worldsScanned}/6 WORLDS`, view.w / 2, 28, 15, PALETTE.text, 'center', '700');
    text(`T+${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, '0')}`, view.w / 2, 48, 13, PALETTE.muted, 'center');
    if (state.flarePhase === 'warn') {
      const flash = 0.6 + 0.4 * Math.sin(state.time * 8);
      context.globalAlpha = flash;
      text(`⚠ SOLAR FLARE IN ${Math.ceil(state.flarePhaseTimer)}s — DOCK OR SHIELD UP`, view.w / 2, 72, 15, '#ffb454', 'center', '700');
      context.globalAlpha = 1;
    } else if (state.flarePhase === 'active') {
      text('☀ SOLAR FLARE BURNING — HULL TAKING DAMAGE', view.w / 2, 72, 15, PALETTE.danger, 'center', '700');
    }
    if (state.strandedTimer > 0) {
      const flash = 0.6 + 0.4 * Math.sin(state.time * 8);
      context.globalAlpha = flash;
      text(`STRANDED — ${Math.ceil(10 - state.strandedTimer)}s TO DRIFT FOREVER`, view.w / 2, 96, 15, PALETTE.danger, 'center', '700');
      context.globalAlpha = 1;
    }
  }

  function drawMinimap(state) {
    const size = 200;
    const x0 = view.w - size - 16;
    const y0 = 16;
    const scale = size / WORLD.width;
    context.fillStyle = 'rgba(8, 12, 24, 0.85)';
    context.fillRect(x0, y0, size, size);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(x0, y0, size, size);
    const px = (x) => x0 + x * scale;
    const py = (y) => y0 + y * scale;
    context.fillStyle = '#ffd76a';
    context.beginPath();
    context.arc(px(state.galaxy.star.x), py(state.galaxy.star.y), 4, 0, Math.PI * 2);
    context.fill();
    for (const planet of state.galaxy.planets) {
      context.fillStyle = planet.color;
      context.beginPath();
      context.arc(px(planet.x), py(planet.y), 3, 0, Math.PI * 2);
      context.fill();
    }
    for (const station of state.galaxy.stations) {
      context.fillStyle = '#4fc3f7';
      context.fillRect(px(station.x) - 3, py(station.y) - 3, 6, 6);
    }
    for (const anomaly of state.galaxy.anomalies) {
      context.fillStyle = anomaly.scanned ? '#7ee081' : '#c792ea';
      context.beginPath();
      context.arc(px(anomaly.x), py(anomaly.y), 2.5, 0, Math.PI * 2);
      context.fill();
    }
    const ship = state.ship;
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(px(ship.x), py(ship.y), 3.5, 0, Math.PI * 2);
    context.fill();
    context.save();
    context.beginPath();
    context.rect(x0, y0, size, size);
    context.clip();
    const vw = (view.w / view.scale) * scale;
    const vh = (view.h / view.scale) * scale;
    context.strokeStyle = 'rgba(238, 241, 245, 0.35)';
    context.strokeRect(px(ship.x) - vw / 2, py(ship.y) - vh / 2, vw, vh);
    context.restore();
    text('SECTOR MAP', x0 + size / 2, y0 + size + 16, 11, PALETTE.muted, 'center', '700');
  }

  function drawLog(state) {
    const entries = state.log.slice(-5);
    const x = 16;
    const lineH = 19;
    const w = 640;
    const h = entries.length * lineH + 14;
    const y = view.h - h - 16;
    context.fillStyle = 'rgba(8, 12, 24, 0.72)';
    context.fillRect(x, y, w, h);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(x, y, w, h);
    text('SHIP’S LOG', x + 12, y + 18, 11, PALETTE.muted, 'left', '700');
    context.font = font(13);
    entries.forEach((entry, index) => {
      const color = entry.tone === 'good' ? PALETTE.logGood : entry.tone === 'warn' ? PALETTE.logWarn : PALETTE.logInfo;
      const minutes = Math.floor(entry.t / 60);
      const seconds = String(entry.t % 60).padStart(2, '0');
      let line = `T+${minutes}:${seconds}  ${entry.text}`;
      if (context.measureText(line).width > w - 24) {
        // Trim the middle (the blurb) but keep a trailing "(+1 …)" reward visible.
        const suffix = line.match(/ \(\+1 [^)]+\)$/);
        const tail = suffix ? suffix[0] : '';
        let head = line.slice(0, line.length - tail.length);
        while (head.length > 4 && context.measureText(`${head}…${tail}`).width > w - 24) head = head.slice(0, -2);
        line = `${head}…${tail}`;
      }
      text(line, x + 12, y + 18 + (index + 1) * lineH, 13, color, 'left');
    });
  }

  function drawCargo(state) {
    const c = state.cargo;
    const line = `⬡ ${state.credits} CR   ·   Ferrite ${c.ferrite} (${ECONOMY.prices.ferrite}¢)   ·   Ice ${c.ice} (${ECONOMY.prices.ice}¢)   ·   Xeno ${c.xenocrystal} (${ECONOMY.prices.xenocrystal}¢)   ·   Data ${c.data} (${ECONOMY.prices.data}¢)`;
    text(line, view.w - 16, view.h - 44, 14, PALETTE.credit, 'right', '700');
    text('W thrust · A/D steer · Q scan · E interact · F warp · Shift shield · P pause · M mute', view.w - 16, view.h - 20, 12, PALETTE.dim, 'right');
  }

  function drawPrompt(state, world) {
    let prompt = null;
    if (state.docked) return;
    const station = world.nearestStationInRange();
    if (station) prompt = `E — Dock at ${station.name}`;
    else if (state.scan) prompt = `Scanning ${state.scan.target.name}… ${Math.floor(state.scan.progress * 100)}% — hold Q`;
    else if (state.harvest) prompt = `Harvesting… ${Math.floor(state.harvest.progress * 100)}% — hold E`;
    else {
      const target = world.scanTargetInRange();
      if (target) prompt = `Q — Scan ${target.target.name} (${target.kind === 'anomaly' ? 'anomaly' : 'world'})`;
      else {
        const rock = world.nearestRockInRange();
        if (rock) prompt = `E — Hold to harvest ${rock.kind === 'ice' ? 'comet ice' : 'asteroid ferrite'}`;
      }
    }
    if (prompt) {
      context.font = font(15, '700');
      const width = context.measureText(prompt).width + 28;
      const x = (view.w - width) / 2;
      const y = view.h - 162;
      context.fillStyle = 'rgba(8, 12, 24, 0.85)';
      context.fillRect(x, y, width, 32);
      context.strokeStyle = PALETTE.panelEdge;
      context.strokeRect(x, y, width, 32);
      text(prompt, view.w / 2, y + 21, 15, PALETTE.text, 'center', '700');
    }
  }

  function drawPanel(title, lines, prompt, accent, centerY) {
    const width = 640;
    const height = 150 + lines.length * 30;
    const x = (view.w - width) / 2;
    const y = (centerY ?? view.h / 2) - height / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.lineWidth = 1;
    text(title, view.w / 2, y + 62, 40, accent ?? PALETTE.text, 'center', '800');
    lines.forEach((line, index) => {
      text(line, view.w / 2, y + 108 + index * 30, 17, PALETTE.muted, 'center');
    });
    if (prompt) text(prompt, view.w / 2, y + height - 28, 17, PALETTE.credit, 'center', '700');
    return { x, y, width, height };
  }

  function drawTitle(state, best) {
    const panel = drawPanel('STARLIGHT DRIFT', [
      'Chart 12 anomalies. Slingshot the star. Sell what you crack open.',
      '6 worlds · 2 stations · one small ship with a full tank and a long list.',
    ], null, undefined, view.h * 0.34);
    text('6 WORLDS · 2 STATIONS · 12 ANOMALIES · 4 CARGO TYPES', view.w / 2, panel.y + panel.height + 30, 13, PALETTE.muted, 'center', '700');
    const lines = [
      'W / ↑  thrust          A / D  steer          Q  scan (hold near a target)',
      'E  dock / harvest     F  warp jump (full drive)     Shift  shield pulse (8 cr)',
      'P  pause     M  mute',
    ];
    lines.forEach((line, index) => {
      text(line, view.w / 2, panel.y + panel.height + 58 + index * 24, 15, PALETTE.text, 'center');
    });
    if (best > 0) text(`Best score ${best}`, view.w / 2, panel.y + panel.height + 58 + lines.length * 24 + 8, 14, PALETTE.credit, 'center', '700');
    const bw = 260;
    const bh = 52;
    const bx = (view.w - bw) / 2;
    const by = panel.y + panel.height + 58 + lines.length * 24 + (best > 0 ? 34 : 10);
    context.fillStyle = '#f2c94c';
    context.fillRect(bx, by, bw, bh);
    text('LAUNCH  ▶', view.w / 2, by + 34, 20, '#0a0d18', 'center', '800');
    buttons.launch = { x: bx, y: by, width: bw, height: bh };
  }

  function drawShop(state, world) {
    const station = state.docked;
    const c = state.cargo;
    const prices = ECONOMY.prices;
    const sellValue = c.ferrite * prices.ferrite + c.ice * prices.ice + c.xenocrystal * prices.xenocrystal + c.data * prices.data;
    const width = 620;
    const height = 380;
    const x = (view.w - width) / 2;
    const y = (view.h - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = '#4fc3f7';
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.lineWidth = 1;
    text(`${station.name.toUpperCase()} — TRADE BAY`, view.w / 2, y + 48, 26, '#4fc3f7', 'center', '800');
    text(`Credits: ${state.credits}   ·   Hull ${Math.ceil(state.ship.hull)}/100   ·   Fuel ${Math.ceil(state.ship.fuel)}/100`, view.w / 2, y + 78, 15, PALETTE.text, 'center');
    text(`Cargo: Ferrite ${c.ferrite} · Ice ${c.ice} · Xenocrystal ${c.xenocrystal} · Survey data ${c.data}`, view.w / 2, y + 102, 15, PALETTE.muted, 'center');
    const rows = [
      { id: 'refuel', label: '1 — Refuel tanks', detail: `${FUEL.refillCost} credits`, enabled: state.credits >= FUEL.refillCost && state.ship.fuel < FUEL.max },
      { id: 'repair', label: '2 — Repair hull', detail: '2 credits per point', enabled: state.credits >= 2 && state.ship.hull < 100 },
      { id: 'sell', label: '3 — Sell all cargo', detail: sellValue > 0 ? `+${sellValue} credits` : 'hold is empty', enabled: sellValue > 0 },
      { id: 'undock', label: 'E — Undock and fly', detail: 'back to the sector', enabled: true },
    ];
    buttons.shop = [];
    rows.forEach((row, index) => {
      const ry = y + 130 + index * 52;
      const rw = width - 80;
      const rx = x + 40;
      context.fillStyle = row.enabled ? '#16233d' : '#10141f';
      context.fillRect(rx, ry, rw, 42);
      context.strokeStyle = row.enabled ? PALETTE.panelEdge : '#1c2436';
      context.strokeRect(rx, ry, rw, 42);
      text(row.label, rx + 16, ry + 27, 16, row.enabled ? PALETTE.text : PALETTE.dim, 'left', '700');
      text(row.detail, rx + rw - 16, ry + 27, 14, row.enabled ? PALETTE.credit : PALETTE.dim, 'right');
      buttons.shop.push({ id: row.id, x: rx, y: ry, width: rw, height: 42 });
    });
    text('Docked ships are safe from flares and the corona.', view.w / 2, y + height - 18, 13, PALETTE.muted, 'center');
  }

  function drawOver(state, best, won) {
    const title = won ? 'SECTOR CHARTED' : state.stranded ? 'LOST TO THE DRIFT' : 'SHIP LOST';
    const lines = won
      ? [`All ${ANOMALIES_TO_WIN} anomalies charted. The survey is complete.`, `Time ${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, '0')}  ·  Scans ${state.stats.scans}  ·  Harvests ${state.stats.harvests}  ·  Warps ${state.stats.warps}  ·  Dockings ${state.stats.docks}`]
      : state.stranded
        ? ['Out of fuel, out of warp, out of drift. The sector keeps your ship.', `Anomalies charted ${state.charted}/${ANOMALIES_TO_WIN}  ·  Credits earned ${state.earned}`]
        : ['Hull at zero. The rescue crews will find the black box.', `Anomalies charted ${state.charted}/${ANOMALIES_TO_WIN}  ·  Credits earned ${state.earned}`];
    const panel = drawPanel(title, [...lines, `Score ${state.score}`, `Best ${Math.max(best, state.score)}`], 'Press Space or click to fly again', won ? PALETTE.logGood : PALETTE.danger);
    const bw = 260;
    const bh = 48;
    const bx = (view.w - bw) / 2;
    const by = panel.y + panel.height + 18;
    context.fillStyle = '#f2c94c';
    context.fillRect(bx, by, bw, bh);
    text('FLY AGAIN  ▶', view.w / 2, by + 31, 18, '#0a0d18', 'center', '800');
    buttons.again = { x: bx, y: by, width: bw, height: bh };
  }

  /** Paint one frame: the sector, then the HUD or a panel for the screen the game is on. */
  function draw(world, screen, best) {
    const state = world.state;
    buttons.launch = null;
    buttons.again = null;
    buttons.shop = [];
    context.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, view.w, view.h);
    const cam = { x: state.ship.x, y: state.ship.y, scale: view.scale };
    // On the title screen the camera sits low, so the ship shows clear below the panel.
    if (screen === SCREEN_TITLE) cam.y -= 220 / view.scale;
    stateGalaxyStarX = state.galaxy.star.x;
    stateGalaxyStarY = state.galaxy.star.y;
    drawStarfield(state, cam);
    drawStar(state, cam);
    for (const planet of state.galaxy.planets) drawPlanet(planet, cam);
    for (const station of state.galaxy.stations) drawStation(station, cam, state.time);
    for (const anomaly of state.galaxy.anomalies) drawAnomaly(anomaly, cam, state.time);
    for (const rock of state.galaxy.asteroids) drawRock(rock, cam);
    drawShip(state, cam);
    if (screen === SCREEN_TITLE) {
      // Dim the live sector so the title text reads, while the ship stays visible below the panel.
      context.fillStyle = 'rgba(5, 7, 15, 0.45)';
      context.fillRect(0, 0, view.w, view.h);
      drawHud(state);
      drawTitle(state, best);
      return;
    }
    drawHud(state);
    drawMinimap(state);
    drawLog(state);
    drawCargo(state);
    if (screen === SCREEN_PLAY) drawPrompt(state, world);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The sector waits. The star does not.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      drawOver(state, best, false);
    } else if (screen === SCREEN_WIN) {
      drawOver(state, best, true);
    } else if (state.docked) {
      drawShop(state, world);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, buttons };
}
