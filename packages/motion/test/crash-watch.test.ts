import { setImmediate as tick } from 'node:timers/promises';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { CrashWatch } from '../src/render.ts';

// A render guards every frame against the page crashing. The guard must not keep the frames: a
// 30 s 1080p render captures 750 of them, and held to the end they took a sandbox past 4 GB. On
// Node 24 a Promise.race against a promise that never settles keeps every result it returned.

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;

/** How many of the frames are still in memory once the render has let go of them. */
async function kept(guard: (work: Promise<Buffer>) => Promise<Buffer>): Promise<number> {
  const refs: WeakRef<Buffer>[] = [];
  for (let i = 0; i < 20; i++) {
    const frame = await guard((async () => Buffer.alloc(64 * 1024, i))());
    refs.push(new WeakRef(frame));
  }
  await tick();
  gc();
  await tick();
  gc();
  return refs.filter((r) => r.deref()).length;
}

describe('the crash guard', () => {
  it('keeps no frame once the render has let go of it', async () => {
    const watch = new CrashWatch();
    // At most the last, which this test itself may still hold; the old race kept all 20.
    expect(await kept((work) => watch.guard(work))).toBeLessThanOrEqual(1);
  });

  it('fails work in flight when the page crashes, and any work after', async () => {
    const watch = new CrashWatch();
    const pending = watch.guard(new Promise<never>(() => undefined));
    watch.crash(new Error('The page crashed: Aw, Snap'));
    await expect(pending).rejects.toThrow('The page crashed: Aw, Snap');
    await expect(watch.guard(Promise.resolve(1))).rejects.toThrow('The page crashed');
  });

  it('passes on what the work resolves to, and its own failure', async () => {
    const watch = new CrashWatch();
    expect(await watch.guard(Promise.resolve('frame'))).toBe('frame');
    await expect(watch.guard(Promise.reject(new Error('timeout')))).rejects.toThrow('timeout');
  });
});
