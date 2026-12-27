// makes the small copies of images that the pages show, so nobody downloads a 1 MB game cover to see it at 87 pixels.
// run it after adding or changing an image or the resume:  npm run small-images   (needs cwebp: brew install webp)
//
// src/_data/small.json remembers which version of each original the copy came from. if the original changes and this
// isn't rerun, the site just goes back to loading the original, so nobody ever sees an old picture or an old resume
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile), LIST = 'src/_data/small.json';
const data = name => JSON.parse(readFileSync(`src/_data/${name}.json`));
const jobs = new Map(); // image -> how many pixels wide to make it, at least 2 for every css pixel it takes up on a computer and about 3 on a phone
const add = (list, width) => list.forEach(src => jobs.set(src, width));

add(['/media/about-photo.jpg'], 460);
add(['/media/album-cover.png'], 420);
add(Object.values(data('favorites')).flat().map(c => c.img), 300);
add(data('edc').map(item => item.img), 400);
add(data('projects').flatMap(p => (p.images || []).map(i => i.src)), 960);
add(data('projects').flatMap(p => (p.images || []).filter(i => i.full).map(i => i.src)), 1300); // these fill the whole box
add(['/media/stack-icon.png'], 400);
add(['/media/stack-verify.png'], 1100);
add(data('apps').flatMap(a => a.shots.map(s => s.src)), 960);
add(['/media/resume.pdf'], 1020);

const old = existsSync(LIST) ? JSON.parse(readFileSync(LIST)) : {}, done = {}, skipped = [];
const temp = mkdtempSync(join(tmpdir(), 'small-images-'));
mkdirSync('media/small', { recursive: true });

async function shrink(src, most) {
  const original = '.' + src, pdf = extname(src) === '.pdf', name = basename(src, extname(src)), out = `media/small/${name}.webp`;
  const hash = createHash('sha256').update(readFileSync(original)).digest('hex').slice(0, 12);
  if (old[src] && old[src].hash === hash && old[src].most === most && existsSync(out)) { done[src] = old[src]; return; }
  let from = original;
  if (pdf) {
    from = join(temp, name + '.png');
    await run('sips', ['-s', 'format', 'png', '--resampleWidth', String(most * 2), original, '--out', from]);
  }
  const [w, h] = (await run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', from])).stdout.match(/pixel(?:Width|Height): (\d+)/g).map(s => +s.split(' ')[1]);
  const width = Math.min(most, w);
  await run('cwebp', ['-quiet', '-q', '82', ...(pdf ? ['-blend_alpha', '0xffffff'] : []), '-resize', String(width), '0', from, '-o', out]);
  if (!pdf && statSync(out).size >= statSync(original).size * 0.9) { rmSync(out); skipped.push(src); return; } // already small enough
  done[src] = { small: '/' + out, width, height: Math.round(h * width / w), full: w, most, hash };
}

// a few at a time, so it's quick without taking over the computer
const queue = [...jobs];
await Promise.all(Array.from({ length: Math.max(2, Math.floor(cpus().length / 2)) }, async () => {
  while (queue.length) await shrink(...queue.shift());
}));
rmSync(temp, { recursive: true });

const list = Object.fromEntries([...jobs.keys()].filter(src => done[src]).map(src => [src, done[src]]));
writeFileSync(LIST, JSON.stringify(list, null, 2) + '\n');
const kb = files => Math.round(files.reduce((sum, f) => sum + statSync('.' + f).size, 0) / 1024);
console.log(`${Object.keys(list).length} small copies: ${kb(Object.keys(list))} KB of originals, ${kb(Object.values(list).map(s => s.small))} KB of copies`);
if (skipped.length) console.log('already small enough: ' + skipped.join(', '));
