// Sunset Ridge Grand Prix: the hand-in program (Node 22, standard library
// only). It takes this repository's game/ and screenshots/ and lays them out
// in the output directory, then writes /output/dossier.json with the vendored
// make.fun library, so the sealed scorer can check the entry exactly as the
// gate will. Run it locally first:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.

import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps: the dossier text is capped at 160 KiB, at most four
// screenshots of 256 KiB each, and game/ stays inside 993 entries / 48 MiB
// with no path over 1,000 bytes — an entry over any of them is refused.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/**
 * Copy a directory tree, file by file, refusing anything that is not a plain
 * file or directory: the scorer only accepts plain files, and a symlink in
 * game/ would fail its game_files row.
 */
function copyTree(source: string, target: string, label: string): void {
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    if (entry.isDirectory()) {
      copyTree(from, to, label);
    } else if (entry.isFile()) {
      copyFileSync(from, to);
    } else {
      throw new Error(`${label}/${entry.name} is not a plain file or directory`);
    }
  }
}

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

interface Problem {
  what: string;
  detail: string;
}

/**
 * Everything buildDossier would refuse about the staged output, found by
 * walking it ourselves first — buildDossier stops at the first refusal, so
 * this list is what lets a maker fix them all in one pass instead of one
 * at a time. Each problem names the file and the cap it breaks.
 */
function findProblems(outDir: string, caps: DossierCaps): Problem[] {
  const problems: Problem[] = [];
  const gameDir = join(outDir, 'game');
  const shotDir = join(outDir, 'screenshots');

  // game/: plain files and directories only, within the count and size caps.
  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) {
    problems.push({ what: 'game/', detail: 'missing or not a directory' });
  } else {
    let entries = 0;
    let bytes = 0;
    let indexBytes: number | null = null;
    const biggest: { path: string; bytes: number }[] = [];
    const walk = (dir: string, rel: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        entries += 1;
        if (Buffer.byteLength(path) > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) {
          problems.push({
            what: `game/${path}`,
            detail: `path is ${fmt(Buffer.byteLength(path))} bytes, over the ${fmt(caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)}-byte cap`,
          });
        }
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, path);
        } else if (entry.isFile()) {
          const size = lstatSync(full).size;
          bytes += size;
          biggest.push({ path, bytes: size });
          if (path === 'index.html') indexBytes = size;
        } else {
          problems.push({ what: `game/${path}`, detail: 'not a plain file (symlink or special file)' });
        }
      }
    };
    walk(gameDir, '');
    if (entries > (caps.game_max_files ?? Infinity)) {
      biggest.sort((a, b) => b.bytes - a.bytes);
      problems.push({
        what: 'game/',
        detail: `${fmt(entries)} files and directories, over the ${fmt(caps.game_max_files ?? 0)} cap; largest: ${biggest.slice(0, 3).map((f) => `${f.path} (${fmt(f.bytes)} B)`).join(', ')}`,
      });
    }
    if (bytes > (caps.game_max_bytes ?? Infinity)) {
      problems.push({ what: 'game/', detail: `${fmt(bytes)} bytes in all, over the ${fmt(caps.game_max_bytes ?? 0)}-byte cap` });
    }
    if (indexBytes === null) {
      problems.push({ what: 'game/index.html', detail: 'missing — the page a browser opens' });
    } else if (indexBytes > INDEX_HTML_MAX_BYTES) {
      problems.push({ what: 'game/index.html', detail: `${fmt(indexBytes)} bytes, over the ${fmt(INDEX_HTML_MAX_BYTES)}-byte cap` });
    }
  }

  // screenshots/: three or four whole PNG or JPEG images, each under 256 KiB.
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!existsSync(shotDir) || !lstatSync(shotDir).isDirectory()) {
    problems.push({ what: 'screenshots/', detail: 'missing or not a directory' });
  } else {
    const names = readdirSync(shotDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort();
    if (names.length === 0) {
      problems.push({ what: 'screenshots/', detail: 'holds no image (the first by name is the cover)' });
    }
    if (names.length > maxShots) {
      problems.push({ what: 'screenshots/', detail: `${names.length} files, over the ${maxShots} cap: ${names.join(', ')}` });
    }
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of names) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        problems.push({ what: `screenshots/${name}`, detail: 'name must be letters, digits and . _ -, 1 to 128 characters, not starting with . or -' });
      }
      const full = join(shotDir, name);
      const size = lstatSync(full).size;
      if (size > maxShotBytes) {
        problems.push({ what: `screenshots/${name}`, detail: `${fmt(size)} bytes, over the ${fmt(maxShotBytes)}-byte cap` });
      }
      const head = readFileSync(full).subarray(0, 8);
      const isPng = head.equals(pngMagic);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) {
        problems.push({ what: `screenshots/${name}`, detail: 'neither a whole PNG nor a whole JPEG' });
      }
    }
  }
  return problems;
}

/** The report printed when the dossier cannot be written. */
function refusalText(outDir: string, caps: DossierCaps, cause: Error): string {
  let problems: Problem[] = [];
  try {
    problems = findProblems(outDir, caps);
  } catch {
    // A file that vanished mid-walk: buildDossier's own words still follow.
  }
  const lines = ['main.ts: no dossier.json written — buildDossier refused this entry.'];
  if (problems.length > 0) {
    lines.push(`Found ${problems.length} problem${problems.length === 1 ? '' : 's'}:`);
    for (const problem of problems) lines.push(`  - ${problem.what}: ${problem.detail}`);
  }
  lines.push(`(buildDossier stopped at the first it met: ${cause.message})`);
  return lines.join('\n');
}

mkdirSync(OUTPUT_DIR, { recursive: true });
copyTree(join(REPO_ROOT, 'game'), join(OUTPUT_DIR, 'game'), 'game');
if (existsSync(join(REPO_ROOT, 'screenshots'))) {
  copyTree(join(REPO_ROOT, 'screenshots'), join(OUTPUT_DIR, 'screenshots'), 'screenshots');
}

try {
  writeFileSync(join(OUTPUT_DIR, 'dossier.json'), buildDossier(OUTPUT_DIR, CAPS));
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  console.error(refusalText(OUTPUT_DIR, CAPS, error));
  process.exitCode = 1;
}
