// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between five screens: title, play, paused,
// game over and victory, with the station trade bay as an overlay on play.
//
// ?seed=N fixes the sector. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld, EVENT_DISCOVER, EVENT_DOCK, EVENT_FLARE, EVENT_HARVEST,
  EVENT_HIT, EVENT_OVER, EVENT_SCAN, EVENT_WARP, EVENT_WIN,
} from './world.js';
import {
  ACTION_CONFIRM, ACTION_INTERACT, ACTION_PAUSE, ACTION_SHIELD, ACTION_WARP,
  createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';
import { createSound } from './sound.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Chart 12 anomalies.');
  }

  function endGame(won) {
    screen = won ? SCREEN_WIN : SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(won
      ? `Sector charted. Score ${world.state.score}. Best ${best}.`
      : `Game over. Score ${world.state.score}. Best ${best}.`);
  }

  function clickIn(rect, click) {
    return rect && click && click.x >= rect.x && click.x <= rect.x + rect.width && click.y >= rect.y && click.y <= rect.y + rect.height;
  }

  function handleShopClick(click) {
    if (!click) return false;
    for (const button of renderer.buttons.shop) {
      if (!clickIn(button, click)) continue;
      sound.click();
      if (button.id === 'refuel') world.refuel();
      else if (button.id === 'repair') world.repair();
      else if (button.id === 'sell') world.sellCargo();
      else if (button.id === 'undock') world.undock();
      return true;
    }
    return false;
  }

  /**
   * Screen transitions and the trade bay, from this frame's actions and click.
   * Returns the actions it consumed, so the world's step never sees them twice
   * (an E that undocks must not re-dock in the same frame).
   */
  function handleActions(actions, click) {
    if (click) sound.unlock();
    if (actions & ACTION_CONFIRM) sound.unlock();
    let consumed = 0;

    if (screen === SCREEN_TITLE) {
      if (clickIn(renderer.buttons.launch, click) || (actions & ACTION_CONFIRM)) {
        sound.click();
        startGame();
        consumed |= ACTION_CONFIRM;
      }
      return consumed;
    }
    if (screen === SCREEN_OVER || screen === SCREEN_WIN) {
      if (clickIn(renderer.buttons.again, click) || (actions & ACTION_CONFIRM)) {
        sound.click();
        startGame();
        consumed |= ACTION_CONFIRM;
      }
      return consumed;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      if (world.state.docked) {
        world.undock();
        announce('Undocked.');
      } else {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      }
      consumed |= ACTION_PAUSE;
      return consumed;
    }
    if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
      consumed |= ACTION_PAUSE | ACTION_CONFIRM;
      return consumed;
    }
    if (screen !== SCREEN_PLAY) return consumed;

    // In the trade bay, clicks work the shop; E undocks (and is consumed).
    if (world.state.docked) {
      if (click) handleShopClick(click);
      if (actions & ACTION_INTERACT) {
        world.undock();
        consumed |= ACTION_INTERACT;
      }
      return consumed;
    }
    if (click) sound.click();
    return consumed;
  }

  function step(liveActions) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { turn: 0, thrust: false, scan: false, interact: false }, { interact: false, warp: false, shield: false });
      return;
    }
    const held = input.held();
    const pressed = {
      interact: Boolean(liveActions & ACTION_INTERACT),
      warp: Boolean(liveActions & ACTION_WARP),
      shield: Boolean(liveActions & ACTION_SHIELD),
    };
    const events = world.step(STEP, held, pressed);
    if (events & EVENT_HIT) {
      sound.hit();
      announce(world.state.ship.hull <= 25 ? `Hull critical: ${Math.ceil(world.state.ship.hull)}.` : `Hull hit: ${Math.ceil(world.state.ship.hull)} left.`);
    }
    if (events & EVENT_SCAN) sound.scan();
    if (events & EVENT_DISCOVER) sound.discover();
    if (events & EVENT_HARVEST) sound.harvest();
    if (events & EVENT_WARP) sound.warp();
    if (events & EVENT_DOCK) {
      sound.dock();
      announce(`Docked at ${world.state.docked.name}. Trade bay open.`);
    }
    if (events & EVENT_FLARE) sound.flare();
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_OVER) endGame(false);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    const click = input.takeClick();
    const consumed = handleActions(actions, click);
    // One-shot presses reach the world's first step of this frame only.
    let live = actions & ~consumed;
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(live);
        live = 0;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the flare burn unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY && !world.state.docked) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyM' && !event.repeat) {
      sound.setMuted(!sound.isMuted());
      announce(sound.isMuted() ? 'Muted.' : 'Sound on.');
    }
    // Trade-bay number keys: 1 refuel, 2 repair, 3 sell.
    if (world.state.docked && screen === SCREEN_PLAY && !event.repeat) {
      if (event.code === 'Digit1') world.refuel();
      else if (event.code === 'Digit2') world.repair();
      else if (event.code === 'Digit3') world.sellCargo();
    }
  });

  // For playtests: the live world, screen and best score.
  window.__game = { world, get screen() { return screen; }, get best() { return best; } };

  announce('Starlight Drift. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
