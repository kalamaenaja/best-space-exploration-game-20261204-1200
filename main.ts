// Starlight Drift — hand-in courier.
//
// The game itself lives in game/ next to this file: plain static files (game/index.html plus its
// ES modules) that a desktop browser opens offline, no libraries, no network. This program's only
// job is to carry that folder to the grader: copy game/ and screenshots/ into the output directory
// and write the dossier.json summary the judge reads, using the vendored make.fun library. It does
// not play the game and it does not grade it, it just packs it — and when the pack breaks a scorer
// cap it says so, listing every broken rule, instead of handing in a dossier the scorer would
// refuse.
//
// To see what the grader would receive:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// The game itself is served locally with `node serve.ts`, then http://localhost:8080.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// The entry point runs at the bottom of this file, after every definition it uses.

/** Copy game/ and screenshots/ from the entry into the hand-in directory. */
function stageStaticFiles(source: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(path.join(source, 'game'), path.join(dest, 'game'), { recursive: true });
  fs.mkdirSync(path.join(dest, 'screenshots'), { recursive: true });
  if (fs.existsSync(path.join(source, 'screenshots'))) {
    fs.cpSync(path.join(source, 'screenshots'), path.join(dest, 'screenshots'), { recursive: true });
  }
}

/**
 * The scorer's own caps (reference/gate.json): only text_max_bytes shapes the dossier's bytes; the
 * rest refuse an entry the scorer would refuse — more than 4 screenshots or one over 256 KiB, more
 * than 993 files in game/ or 48 MiB of game files in all, or a path under game/ over 1000 bytes.
 */
function scorerLimits(): DossierCaps {
  return {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  };
}

/** Write dossier.json for the staged hand-in, or print every refusal and exit 1. */
function handInDossier(dest: string, limits: DossierCaps): void {
  try {
    fs.writeFileSync(path.join(dest, 'dossier.json'), buildDossier(dest, limits));
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // buildDossier stops at its first refusal; the audit below finds every one, each path with the
    // cap it is over, so a local run (above) is where you read this before you submit.
    console.error(formatRefusals(dest, 'game', limits, err));
    process.exitCode = 1;
  }
}

/** One file the audit found while walking a tree, with its size. */
interface TreeFile {
  path: string;
  bytes: number;
}

/**
 * An audit of one hand-in directory: every rule the staged entry breaks, one line each, in the
 * order the kit's own dossier builder would meet them. It reads only directory listings and each
 * screenshot's first 8 bytes.
 */
class EntryAudit {
  private readonly lines: string[] = [];
  private readonly dest: string;
  private readonly root: 'game' | 'app';
  private readonly limits: DossierCaps;

  constructor(dest: string, root: 'game' | 'app', limits: DossierCaps) {
    this.dest = dest;
    this.root = root;
    this.limits = limits;
  }

  /** Every refusal line, tree first, then screenshots. */
  run(): string[] {
    this.auditTree();
    this.auditShots();
    return this.lines;
  }

  private grouped(v: number): string {
    return v.toLocaleString('en-US');
  }

  private cap(kind: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined {
    return (this.limits as unknown as Record<string, number | undefined>)[`${this.root}_${kind}`];
  }

  private isDir(p: string): boolean {
    try {
      return fs.lstatSync(p).isDirectory();
    } catch {
      return false;
    }
  }

  private readDir(p: string, shown: string): fs.Dirent[] {
    try {
      return fs.readdirSync(p, { withFileTypes: true });
    } catch {
      this.lines.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  }

  private auditTree(): void {
    const treeDir = path.join(this.dest, this.root);
    const maxEntries = this.cap('max_files') ?? Infinity;
    const maxTreeBytes = this.cap('max_bytes') ?? Infinity;
    const maxPathBytes = this.cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
    if (!this.isDir(treeDir)) {
      this.lines.push(`dossier: ${this.root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
      return;
    }
    const files: TreeFile[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    const under = new Map<string, number>();
    let entries = 0;
    const pending = [''];
    while (pending.length > 0) {
      const rel = pending.pop()!;
      for (const e of this.readDir(rel === '' ? treeDir : path.join(treeDir, rel), rel === '' ? `${this.root}/` : `${this.root}/${rel}/`)) {
        const relPath = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(relPath);
        if (pathBytes > maxPathBytes) {
          longPaths.push(`dossier cap: ${this.root}/${relPath} is a path of ${this.grouped(pathBytes)} bytes (max ${this.grouped(maxPathBytes)})`);
        }
        entries++;
        const top = relPath.split('/')[0]!;
        const st = fs.lstatSync(path.join(treeDir, relPath));
        if (st.isDirectory()) {
          directories.push(relPath);
          pending.push(relPath);
        } else if (st.isFile()) {
          files.push({ path: relPath, bytes: st.size });
        } else {
          this.lines.push(`dossier: ${this.root}/${relPath} is a symbolic link or special file (${this.root}/ holds plain files and directories only)`);
        }
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    this.lines.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) {
      this.lines.push(`dossier cap: ... and ${this.grouped(longPaths.length - 5)} more paths under ${this.root}/ over ${this.grouped(maxPathBytes)} bytes`);
    }
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `${this.root}/${top}/ (${this.grouped(count)})`);
      this.lines.push(`dossier cap: ${this.root}/ has ${this.grouped(entries)} files and directories (max ${this.grouped(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `${this.root}/${f.path} (${this.grouped(f.bytes)} bytes)`);
      this.lines.push(`dossier cap: ${this.root}/'s files come to ${this.grouped(total)} bytes (max ${this.grouped(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) {
      this.lines.push(`dossier: ${this.root}/index.html is a directory, not the page`);
    } else if (index === undefined) {
      this.lines.push(`dossier: ${this.root}/index.html is missing (the page a browser opens, at ${this.root}/'s root)`);
    } else if (index.bytes > INDEX_HTML_MAX_BYTES) {
      this.lines.push(`dossier cap: ${this.root}/index.html is ${this.grouped(index.bytes)} bytes (max ${this.grouped(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  private auditShots(): void {
    const shotsDir = path.join(this.dest, 'screenshots');
    const maxShots = Math.min(this.limits.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
    const maxShotBytes = Math.min(this.limits.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
    if (!this.isDir(shotsDir)) {
      this.lines.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
      return;
    }
    const shots = this.readDir(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) {
      this.lines.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    }
    if (shots.length > maxShots) {
      this.lines.push(`dossier cap: screenshots/ has ${this.grouped(shots.length)} files (max ${this.grouped(maxShots)}): ${shots.join(', ')}`);
    }
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const shotPath = path.join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        this.lines.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      }
      const bytes = fs.lstatSync(shotPath).size;
      if (bytes > maxShotBytes) {
        this.lines.push(`dossier cap: screenshots/${name} is ${this.grouped(bytes)} bytes (max ${this.grouped(maxShotBytes)})`);
      }
      const head = Buffer.alloc(8);
      const fd = fs.openSync(shotPath, 'r');
      try {
        fs.readSync(fd, head, 0, 8, 0);
      } finally {
        fs.closeSync(fd);
      }
      if (!head.equals(pngMagic) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        this.lines.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
}

/** What this file prints on stderr when buildDossier refuses: every refusal the audit finds, then buildDossier's own words. */
function formatRefusals(dest: string, root: 'game' | 'app', limits: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = new EntryAudit(dest, root, limits).run();
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}

// ---- run: pack the entry, then hand in its dossier ----

/** Folder holding this file — the entry's root, with game/ and screenshots/ beside it. */
const entryRoot = path.dirname(fileURLToPath(import.meta.url));

/** Where the hand-in goes: the grader's /output, or MAKEFUN_OUTPUT_DIR for a local run. */
const handInRoot = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

stageStaticFiles(entryRoot, handInRoot);
handInDossier(handInRoot, scorerLimits());
