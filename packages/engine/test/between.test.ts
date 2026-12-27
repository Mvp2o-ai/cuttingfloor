import { execFile } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { betweenPicture } from '../src/sourcepass.ts';

// The copy of a clip's stretch of source with in-between frames: it covers the whole stretch,
// a frame for every moment at the rate asked, laid out at the sequence rate. FFmpeg only.

const exec = promisify(execFile);
const ffmpeg = await exec('ffmpeg', ['-version']).then(
  () => true,
  () => false,
);
if (!ffmpeg && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) {
  throw new Error('CUTTINGFLOOR_REQUIRE_ENGINES is set but ffmpeg is missing');
}

describe.skipIf(!ffmpeg)('in-between frames copy', () => {
  it('covers the whole stretch of source it was made for, from mid-file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cf-between-'));
    const source = join(dir, 'clock.mp4');
    await exec('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=160x90:rate=10',
      '-t',
      '8',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      source,
    ]);
    for (const mode of ['blend', 'motion'] as const) {
      // A clip at 0.25x in a 30 fps sequence over source 3 to 6 s: 120 frames a source second.
      const made = await betweenPicture(
        source,
        join(dir, 'between'),
        { mode, fps: 120, sequence: 30, from: 3, to: 6 },
        { source: { num: 10, den: 1 }, purpose: 'preview', alpha: false },
      );
      expect(made.offset).toBeCloseTo(3, 6);
      expect(made.stretch).toBe(4);
      const { stdout } = await exec('ffprobe', [
        '-v',
        'error',
        '-count_frames',
        '-show_entries',
        'stream=nb_read_frames,r_frame_rate',
        '-of',
        'json',
        made.path,
      ]);
      const stream = (
        JSON.parse(stdout) as { streams: Array<{ nb_read_frames: string; r_frame_rate: string }> }
      ).streams[0];
      expect(stream?.r_frame_rate).toBe('30/1');
      // Three source seconds at 120 a second, short only of the last source frame or two (the
      // span has a second to spare past the clip); before, it stopped after a quarter of them.
      expect(Number(stream?.nb_read_frames)).toBeGreaterThanOrEqual(2.75 * 120);
      expect(Number(stream?.nb_read_frames)).toBeLessThanOrEqual(3 * 120 + 1);
    }
  }, 300_000);

  it('blends at a rate that does not divide a 90 kHz time base', async () => {
    // Camera files time frames in 1/90000 s; 29.97 fps at 0.55 asks for 54.491 fps, which
    // FFmpeg's framerate filter could not time there: it made an empty copy.
    const dir = await mkdtemp(join(tmpdir(), 'cf-between-'));
    const source = join(dir, 'camera.mp4');
    await exec('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=160x90:rate=30000/1001',
      '-t',
      '4',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-video_track_timescale',
      '90000',
      source,
    ]);
    const made = await betweenPicture(
      source,
      join(dir, 'between'),
      { mode: 'blend', fps: 54.491, sequence: 30000 / 1001, from: 1, to: 3 },
      { source: { num: 30000, den: 1001 }, purpose: 'preview', alpha: false },
    );
    const { stdout } = await exec('ffprobe', [
      '-v',
      'error',
      '-count_frames',
      '-show_entries',
      'stream=nb_read_frames',
      '-of',
      'csv=p=0',
      made.path,
    ]);
    // About two source seconds at 54.491 a second.
    expect(Number(stdout.trim())).toBeGreaterThan(100);
  }, 300_000);
});
