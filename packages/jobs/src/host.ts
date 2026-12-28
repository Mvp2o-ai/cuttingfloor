import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { HostUse } from './pool.ts';

// The host a worker runs on, measured live: its CPUs and memory, and how much of them the host
// uses apart from the worker itself. Inside a container /proc/stat and /proc/meminfo are the
// host's, and the container's own cgroup (v2) is the worker's share: other = host − worker.
// Sandbox containers the worker starts are cgroups of their own, so they count as other use.

/** Takes one sample per call; CPU use is the average since the call before (none at the first). */
export type HostSampler = () => Promise<HostUse | undefined>;

interface Sample {
  wall: number;
  busy: number;
  total: number;
  /** The worker's CPU time, µs. */
  own: number;
}

const GB = 1024 ** 3;

export function hostSampler(paths: { proc?: string; cgroup?: string } = {}): HostSampler {
  const proc = paths.proc ?? '/proc';
  const cgroup = paths.cgroup ?? '/sys/fs/cgroup';
  let last: Sample | undefined;
  return async () => {
    const [stat, meminfo] = await Promise.all([
      readFile(join(proc, 'stat'), 'utf8').catch(() => undefined),
      readFile(join(proc, 'meminfo'), 'utf8').catch(() => undefined),
    ]);
    // Not Linux (a test on a Mac): unmeasured.
    if (!stat || !meminfo) return undefined;
    const [cpuStat, memStat] = await Promise.all([
      readFile(join(cgroup, 'cpu.stat'), 'utf8').catch(() => ''),
      readFile(join(cgroup, 'memory.stat'), 'utf8').catch(() => ''),
    ]);
    const lines = stat.split('\n');
    const cpus = lines.filter((l) => /^cpu\d+\s/.test(l)).length;
    const ticks = (lines[0] ?? '').trim().split(/\s+/).slice(1, 9).map(Number);
    const total = ticks.reduce((a, b) => a + b, 0);
    const idle = (ticks[3] ?? 0) + (ticks[4] ?? 0);
    const sample: Sample = {
      wall: Number(process.hrtime.bigint() / 1000n),
      busy: total - idle,
      total,
      own: field(cpuStat, 'usage_usec'),
    };
    const before = last;
    last = sample;
    if (!before || !(sample.total > before.total) || !cpus) return undefined;
    const usedCpus = ((sample.busy - before.busy) / (sample.total - before.total)) * cpus;
    const ownCpus = (sample.own - before.own) / Math.max(1, sample.wall - before.wall);
    const memTotal = field(meminfo, 'MemTotal:') * 1024;
    const memAvailable = field(meminfo, 'MemAvailable:') * 1024;
    const ownMemory = field(memStat, 'anon');
    return {
      cpus,
      memoryGb: round(memTotal / GB),
      otherCpus: round(Math.max(0, usedCpus - ownCpus)),
      otherMemoryGb: round(Math.max(0, memTotal - memAvailable - ownMemory) / GB),
      at: new Date().toISOString(),
    };
  };
}

/** The number after `name` at the start of a line ("usage_usec 123", "MemTotal: 456 kB"). */
function field(text: string, name: string): number {
  for (const line of text.split('\n')) {
    const [key, value] = line.trim().split(/\s+/);
    if (key === name) return Number(value) || 0;
  }
  return 0;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
