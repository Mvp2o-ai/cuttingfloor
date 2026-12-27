// Audio-only exports (WAV, MP3) render the sound tracks alone: melt is handed a project with no
// producer that reads a picture, and the sound is the same, sample for sample, as the sound of
// the full render (a ProRes export, whose PCM goes through the whole graph). Engines only
// (Docker test target).
import { execFile } from 'node:child_process';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { BIN } from '@cuttingfloor/engine';
import type { Client } from '@modelcontextprotocol/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { connect, ok, settled, type TestEnv, testRuntime } from './helpers.ts';

const exec = promisify(execFile);
const engines = await Promise.all([exec('melt', ['--version']), exec('ffmpeg', ['-version'])]).then(
  () => true,
  () => false,
);
if (!engines && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) {
  throw new Error('CUTTINGFLOOR_REQUIRE_ENGINES is set but melt or ffmpeg is missing');
}

let env: TestEnv;
let client: Client;
let timelineId: string;

/** Exports the timeline and returns the file, waiting for the job. */
async function exported(preset: string, filename: string): Promise<string> {
  const started = await ok<{ job_id: string }>(client, 'export.video', {
    timeline_id: timelineId,
    preset,
    filename,
  });
  const done = await settled<{ result?: { mime_type?: string } }>(client, started.job_id, 180_000);
  expect(done.status, JSON.stringify(done)).toBe('completed');
  return join(env.exportsDir, `${filename}.${preset === 'wav' ? 'wav' : 'mov'}`);
}

/** The first sound stream as raw 24-bit samples. */
async function pcm(file: string): Promise<Buffer> {
  const { stdout } = await exec(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-map', '0:a:0', '-c:a', 'pcm_s24le', '-f', 's24le', '-'],
    { encoding: 'buffer', maxBuffer: 256 * 1024 ** 2 },
  );
  return stdout;
}

describe.skipIf(!engines)('audio-only exports', () => {
  beforeAll(async () => {
    env = await testRuntime();
    client = await connect(env.runtime);
    const file = join(env.mediaDir, 'tone.mp4');
    await exec('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=25:d=3',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:sample_rate=48000:d=3',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'pcm_s16le',
      '-f',
      'mov',
      file,
    ]);
    const imported = await ok<{ job_id: string; media_id: string }>(client, 'media.import', {
      source: { path: file },
    });
    await settled(client, imported.job_id, 120_000);
    const media = imported.media_id;

    // A nested timeline of the same shape: its picture and its sound are separate uses.
    const inner = await ok<{ timeline_id: string }>(client, 'timeline.create', {
      name: 'inner',
      sequence: { width: 640, height: 360, fps: { num: 25, den: 1 } },
    });
    const innerMade = await ok<{ timeline_id: string }>(client, 'clip.add', {
      timeline_id: inner.timeline_id,
      track_id: 't1',
      media_id: media,
      source_in_seconds: 1,
      source_out_seconds: 2,
      preview: 'none',
    });
    const outer = await ok<{ timeline_id: string }>(client, 'timeline.create', {
      name: 'outer',
      sequence: { width: 640, height: 360, fps: { num: 25, den: 1 } },
      tracks: { video: 2, audio: 2 },
    });
    const made = await ok<{ timeline_id: string }>(client, 'edit.batch', {
      timeline_id: outer.timeline_id,
      preview: 'none',
      ops: [
        {
          tool: 'clip.add',
          args: { track_id: 't1', media_id: media, source_in_seconds: 0, source_out_seconds: 2 },
        },
        {
          tool: 'clip.add',
          args: {
            track_id: 't1',
            nested_timeline_id: innerMade.timeline_id,
            at_seconds: 2,
            source_in_seconds: 0,
            source_out_seconds: 1,
          },
        },
        {
          tool: 'title.add',
          args: { track_id: 't2', text: 'Over the picture', duration_seconds: 3 },
        },
        // A second, quieter sound under the first, so the mix is a real mix.
        {
          tool: 'clip.add',
          args: {
            track_id: 't4',
            media_id: media,
            av: 'audio',
            at_seconds: 0.5,
            source_in_seconds: 0,
            source_out_seconds: 2,
          },
        },
        { tool: 'audio.set_gain', args: { clip_id: { $ref: 'ops[3].clip_id' }, gain_db: -9 } },
      ],
    });
    timelineId = made.timeline_id;
  }, 300_000);

  it('opens no picture, and the sound matches the full render sample for sample', async () => {
    // melt through a stand-in that keeps a copy of the project it was given.
    const real = BIN.melt;
    const seen = join(env.dir, 'seen.mlt');
    const wrapper = join(env.dir, 'melt-keep');
    await writeFile(wrapper, `#!/bin/sh\ncp timeline.mlt '${seen}'\nexec '${real}' "$@"\n`);
    await chmod(wrapper, 0o755);
    BIN.melt = wrapper;
    let wav: string;
    let project: string;
    try {
      wav = await exported('wav', 'sound');
      project = await readFile(seen, 'utf8');
    } finally {
      BIN.melt = real;
    }
    // Every file melt opens is read for its sound alone, and nothing is drawn or composited.
    const producers = [...project.matchAll(/<producer id="[^"]*">(.*?)<\/producer>/g)].map(
      (m) => m[1] as string,
    );
    const files = producers.filter((p) => p.includes('<property name="mlt_service">avformat'));
    expect(files.length).toBeGreaterThan(0);
    for (const p of files) expect(p).toContain('<property name="video_index">-1</property>');
    expect(project).not.toMatch(/pixbuf|qtblend|avfilter\.ass|_v"/);

    const full = await exported('mov_prores_422hq', 'picture-and-sound');
    const sound = await pcm(wav);
    const reference = await pcm(full);
    expect(sound.length).toBe(3 * 48_000 * 2 * 3);
    expect(sound.equals(reference)).toBe(true);
    // Not silence: the tone is there.
    let peak = 0;
    for (let i = 0; i < sound.length; i += 3)
      peak = Math.max(peak, Math.abs(sound.readIntLE(i, 3)));
    expect(peak).toBeGreaterThan(2 ** 18);
  }, 600_000);
});
