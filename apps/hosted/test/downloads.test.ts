import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Workspace } from '@cuttingfloor/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readDownloads, recordDownload } from '../src/downloads.ts';

// A day's record names the client of the day's earliest request, whichever request's write
// lands first: writes are not awaited by the request, so a later one can overtake.

afterEach(() => vi.useRealTimers());

describe('download records', () => {
  it('names the earliest request the first client, even when a later one wrote first', async () => {
    const ws = new Workspace(await mkdtemp(join(tmpdir(), 'cf-downloads-')));
    const seen = { owner: 'o', file_id: 'j_x', name: 'short.mp4', range: undefined };
    vi.useFakeTimers({ toFake: ['Date'] });
    // The later request (ChatGPT, 12:00:05) lands first...
    vi.setSystemTime(new Date('2026-11-23T12:00:05Z'));
    await recordDownload(ws, { ...seen, how: 'download', userAgent: 'openai-mcp/1.0' });
    // ...then the browser's page view from 12:00:01 lands.
    vi.setSystemTime(new Date('2026-11-23T12:00:01Z'));
    await recordDownload(ws, { ...seen, how: 'page', userAgent: 'Mozilla/5.0' });
    expect((await readDownloads(ws, 'o'))[0]).toMatchObject({
      agent: 'Mozilla',
      first_at: '2026-11-23T12:00:01.000Z',
      downloads: 1,
      page_views: 1,
    });
  });

  it("counts a save from a chat view's Download button apart", async () => {
    const ws = new Workspace(await mkdtemp(join(tmpdir(), 'cf-downloads-')));
    const seen = { owner: 'o', file_id: 'j_y', name: 'short.mp4', userAgent: 'Mozilla/5.0' };
    await recordDownload(ws, { ...seen, how: 'download', via: 'view' });
    await recordDownload(ws, { ...seen, how: 'download' });
    await recordDownload(ws, { ...seen, how: 'play', via: 'view' });
    expect((await readDownloads(ws, 'o'))[0]).toMatchObject({
      downloads: 2,
      plays: 1,
      from_view: 1,
    });
  });

  it('counts the way to a clean copy: short views, refusals, Get credits and releases', async () => {
    const ws = new Workspace(await mkdtemp(join(tmpdir(), 'cf-downloads-')));
    const seen = { owner: 'o', file_id: 'j_z', name: 'doc.mp4', userAgent: 'Mozilla/5.0' };
    // The first write makes the record with the counter; the later ones add to it.
    await recordDownload(ws, { ...seen, how: 'page', short: true });
    await recordDownload(ws, { ...seen, how: 'page', short: true });
    await recordDownload(ws, { ...seen, how: 'refused' });
    await recordDownload(ws, { ...seen, how: 'get_credits' });
    await recordDownload(ws, { ...seen, how: 'page' });
    await recordDownload(ws, { ...seen, how: 'released' });
    expect((await readDownloads(ws, 'o'))[0]).toMatchObject({
      page_views: 3,
      short_views: 2,
      refused_short: 1,
      get_credits: 1,
      released: 1,
    });
    const other = { ...seen, file_id: 'j_w' };
    await recordDownload(ws, { ...other, how: 'refused' });
    const first = (await readDownloads(ws, 'o')).find((d) => d.file_id === 'j_w');
    expect(first).toMatchObject({ refused_short: 1, page_views: 0 });
    expect(first?.short_views).toBeUndefined();
  });

  it('counts shares with their recipients and attachments, and shares that failed', async () => {
    const ws = new Workspace(await mkdtemp(join(tmpdir(), 'cf-downloads-')));
    const seen = { owner: 'o', file_id: 'j_s', name: 'cut.mp4', userAgent: 'Mozilla/5.0' };
    await recordDownload(ws, { ...seen, how: 'shared', recipients: 2, attachments: 1 });
    await recordDownload(ws, { ...seen, how: 'shared', recipients: 3, attachments: 0 });
    await recordDownload(ws, { ...seen, how: 'share_failed', recipients: 5 });
    expect((await readDownloads(ws, 'o'))[0]).toMatchObject({
      shares: 2,
      share_recipients: 5,
      share_attachments: 1,
      share_failed: 1,
      downloads: 0,
    });
  });
});
