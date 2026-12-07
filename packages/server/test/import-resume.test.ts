import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { connect, ok, settled, testRuntime } from './helpers.ts';

// An import a restart interrupted leaves its media holding its file but processing, with no job
// to finish it. Importing it again, by its upload or by the same file sent again, starts its
// processing again. Real FFmpeg probes the file; skips without it, unless
// CUTTINGFLOOR_REQUIRE_ENGINES says it must be there.

const exec = promisify(execFile);
const ffmpeg = await exec('ffmpeg', ['-version']).then(
  () => true,
  () => false,
);
if (!ffmpeg && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) throw new Error('FFmpeg is required');

const dir = await mkdtemp(join(tmpdir(), 'cf-resume-'));
afterAll(() => rm(dir, { recursive: true, force: true }));

describe.skipIf(!ffmpeg)('an interrupted import', () => {
  it('starts again by its upload or the same file', async () => {
    const file = join(dir, 'tone.wav');
    await exec('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1',
      file,
    ]);
    const bytes = await readFile(file);
    const { runtime } = await testRuntime();
    const client = await connect(runtime);
    const first = await runtime.uploads.put('local', 'tone.wav', bytes);
    const started = await ok<{ job_id: string; media_id: string }>(client, 'media.import', {
      source: { upload_id: first },
    });
    expect((await settled(client, started.job_id)).status).toBe('completed');
    /** As a restart leaves it: still processing, its job ended interrupted. */
    const interrupt = async () => {
      const record = await runtime.media.find('local', started.media_id);
      if (!record) throw new Error('no media');
      const job = await runtime.jobs.store.create({ owner: 'local', tool: 'media.import' });
      await runtime.media.save('local', { ...record, status: 'processing', job_id: job.id });
      await runtime.jobs.recover();
    };
    for (const source of [
      { upload_id: first },
      { upload_id: await runtime.uploads.put('local', 'again.wav', bytes) },
    ]) {
      await interrupt();
      const again = await ok<{ job_id: string; media_id: string }>(client, 'media.import', {
        source,
      });
      expect({ source, media_id: again.media_id }).toEqual({ source, media_id: started.media_id });
      expect((await settled(client, again.job_id)).status).toBe('completed');
      expect(await runtime.media.find('local', started.media_id)).toMatchObject({
        status: 'ready',
        job_id: again.job_id,
      });
    }
  });
});
