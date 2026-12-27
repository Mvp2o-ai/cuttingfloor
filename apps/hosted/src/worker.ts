import { LocalCredentialStore } from '@cuttingfloor/credentials';
import { configFromEnv, Runtime } from '@cuttingfloor/server';
import { toolDeps } from './http.ts';
import { followRelease } from './pool/follow.ts';
import { poolReplay } from './pool-replay.ts';

// `cuttingfloor render-worker`: a render node of the pool. It takes no requests: it claims jobs
// API nodes queued, makes each one's tool call again here (which runs its work), and tells the
// pool what it does. It is given only its records and files, under the worker's own MongoDB user
// and bucket key (WORKER_ENV): no link-signing key (the links it writes are signed by API nodes
// as they are read), no account, payment or mail keys, so it runs no account checks, sweeps,
// email or watermark gate.
const config = configFromEnv();
if (config.pool?.role !== 'node') {
  process.stderr.write('render-worker needs CUTTINGFLOOR_POOL_ROLE=node\n');
  process.exit(1);
}

const runtime = new Runtime(config);
// API nodes sweep and reap; a render node only works.
await runtime.start({ sweep: false });
runtime.replay = poolReplay(
  toolDeps({ runtime, credentials: new LocalCredentialStore({}, false) }),
);
await runtime.jobs.startPool();
process.stderr.write(
  `cuttingfloor render node ${config.node} (release ${config.pool.release}, ${config.pool.slots} slots)\n`,
);

function shutdown(): void {
  // Its jobs are queued again by the API nodes once its heartbeats stop.
  runtime.stop();
  void runtime.close(1000).then(
    () => process.exit(0),
    () => process.exit(0),
  );
  setTimeout(() => process.exit(0), 5000).unref();
}
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, shutdown);

// A borrowed box follows the release the API nodes serve (follow.ts); a rented one is replaced.
const releaseFile = process.env.CUTTINGFLOOR_RELEASE_FILE;
if (releaseFile)
  setInterval(
    () =>
      void followRelease({
        records: runtime.ws.records,
        release: config.pool?.release ?? '',
        running: () => runtime.jobs.poolRunning,
        file: releaseFile,
        log: (line) => process.stderr.write(`${line}\n`),
      }).then(
        (moving) => moving && shutdown(),
        () => undefined,
      ),
    15_000,
  ).unref();
