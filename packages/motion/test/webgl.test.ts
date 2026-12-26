import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { CHROMIUM, renderStill } from '../src/render.ts';

// create.motion promises WebGL (three.js is bundled under lib/), and the renderer's Chromium has
// no GPU, so WebGL must come from its software renderer. A page that clears a WebGL canvas to red
// has to come out red, with no page errors. Chromium and FFmpeg only (the image's test stage).

const exec = promisify(execFile);
const ffmpeg = await exec('ffmpeg', ['-version']).then(
  () => true,
  () => false,
);
const engines = ffmpeg && existsSync(CHROMIUM);
if (!engines && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) {
  throw new Error('CUTTINGFLOOR_REQUIRE_ENGINES is set but Chromium or ffmpeg is missing');
}

const PAGE = `<!doctype html><html><body style="margin:0"><canvas id="c" width="64" height="64"></canvas>
<script>
const gl = document.getElementById('c').getContext('webgl');
if (!gl) throw new Error('no WebGL context');
gl.clearColor(1, 0, 0, 1);
gl.clear(gl.COLOR_BUFFER_BIT);
</script></body></html>`;

describe.skipIf(!engines)('WebGL in the renderer', () => {
  it('draws a WebGL canvas, with no page error', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cf-webgl-test-'));
    await writeFile(join(dir, 'index.html'), PAGE);
    const { file, warnings } = await renderStill(
      dir,
      { kind: 'still', width: 64, height: 64, fps: 30, duration: 0, transparent: false },
      () => {},
    );
    // The page's own errors (no context, a throw); Chromium's GL driver notes may sit beside them.
    expect(warnings.filter((w) => w.startsWith('Uncaught'))).toEqual([]);
    // The centre pixel, as RGB.
    const { stdout } = await exec(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        file,
        '-vf',
        'crop=1:1:32:32',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        '-',
      ],
      { encoding: 'buffer' },
    );
    const [r, g, b] = stdout as unknown as Buffer;
    expect([r, g, b]).toEqual([255, 0, 0]);
  });
});
