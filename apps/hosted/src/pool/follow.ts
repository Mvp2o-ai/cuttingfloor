import { writeFile } from 'node:fs/promises';
import type { Records } from '@cuttingfloor/core';
import { POOL_RELEASE } from '@cuttingfloor/jobs';

/** An image of cuttingfloor's own repository: the only release a borrowed box is moved to. */
export const OUR_IMAGE =
  /^ghcr\.io\/mvp2o-ai\/cuttingfloor(:[A-Za-z0-9._-]+|@sha256:[0-9a-f]{64})$/;

/**
 * A borrowed box is not replaced at a deploy, as a rented server is. Once the API nodes serve
 * another release and this node runs nothing, it writes that release where the box's own update
 * unit reads it (deploy/hetzner/pool/borrowed) and says to stop. A node of an older release takes
 * no new work, so nothing starts in between. True when it wrote the file.
 */
export async function followRelease(o: {
  records: Records;
  release: string;
  running: () => number;
  file: string;
  log: (line: string) => void;
}): Promise<boolean> {
  const current = (await o.records.collection(POOL_RELEASE).get('current'))?.release;
  if (!current || current === o.release || o.running() > 0) return false;
  if (!OUR_IMAGE.test(current)) {
    o.log(`render node: release ${current} is not an image of ours; staying`);
    return false;
  }
  await writeFile(o.file, `${current}\n`);
  o.log(`render node: idle on an old release; moving to ${current}`);
  return true;
}
