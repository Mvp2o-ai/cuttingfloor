import { execFile } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import type { Candidate } from '@cuttingfloor/jobs';

// `cuttingfloor pool …`: registering a box the render pool may borrow (plans/render-pool/
// CAPACITY.md). Run by a person, from a machine that can SSH to the box, with an admin key; it
// reaches the records only through the API node's /pool/admin routes.
//   discover [--host <ssh-target>]…  every server of every hcloud context here, and each host
//                                    given, probed read-only and ranked by the room it has to
//                                    spare; it registers nothing
//   probe <ssh-target>               reads the box (read-only) and recommends its candidate
//   register <ssh-target> --name …   writes the candidate a person confirmed, then starts the
//                                    box's render node, which fetches its own environment once
//   unregister <name> --host …       it takes nothing new, finishes what it runs, then stops
//   list                             the candidates and their nodes
// A registered box's node keeps the environment it fetched once (the worker keys: its records
// user and bucket key): after either is rotated, unregister and register it again.

const BORROWED = new URL('../../../../deploy/hetzner/pool/borrowed/', import.meta.url);
const GB = 1024 ** 2; // kB in a GB

/** What probe.sh printed. */
export interface ProbeFacts {
  cpus: number;
  memoryGb: number;
  availableGb: number;
  diskFreeGb: number;
  docker: string;
  compose: string;
  runsc: boolean;
  os: string;
  load: string;
  containers: string[];
  /** CPUs busy over the sample, the box's own use (nothing of the pool's runs there yet). */
  busyCpus: number;
  sampleSeconds: number;
}

export function parseProbe(text: string): ProbeFacts {
  const kv = new Map<string, string>();
  for (const line of text.split('\n')) {
    const at = line.indexOf('=');
    if (at > 0) kv.set(line.slice(0, at), line.slice(at + 1).trim());
  }
  const num = (k: string) => Number(kv.get(k) ?? 0) || 0;
  return {
    cpus: num('cpus'),
    memoryGb: round(num('mem_kb') / GB),
    availableGb: round(num('avail_kb') / GB),
    diskFreeGb: round(num('disk_free_kb') / GB),
    docker: kv.get('docker') ?? 'none',
    compose: kv.get('compose') ?? 'none',
    runsc: kv.get('runsc') === 'yes',
    os: kv.get('os') ?? 'unknown',
    load: kv.get('load') ?? '',
    containers: (kv.get('containers') ?? '').split(' ').filter(Boolean),
    busyCpus: num('busy_cpus'),
    sampleSeconds: num('sample_seconds'),
  };
}

/**
 * A recommended candidate for a box, with the reason for each number; a person confirms or edits
 * it. The owner's use is the larger of the probe's sample and what they say their peak is (a
 * minute is one moment; their own history is better). Twice that use is left to them, plus a
 * quarter of the box as headroom; a job slot per 4 CPUs of what is left, as rented servers have.
 */
export function recommend(
  facts: ProbeFacts,
  options: { far?: boolean; peakCpus?: number; peakMemoryGb?: number; priority?: number } = {},
): { candidate: Candidate; reasons: string[]; blockers: string[] } {
  const usedCpus = Math.max(facts.busyCpus, options.peakCpus ?? 0);
  const usedMemory = Math.max(facts.memoryGb - facts.availableGb, options.peakMemoryGb ?? 0);
  const headroom = {
    cpus: Math.max(2, Math.ceil(facts.cpus / 4)),
    memoryGb: Math.max(4, Math.ceil(facts.memoryGb / 4)),
  };
  const cpus = Math.max(0, Math.floor(facts.cpus - headroom.cpus - 2 * usedCpus));
  const memoryGb = Math.max(0, Math.floor(facts.memoryGb - headroom.memoryGb - 2 * usedMemory));
  const slots = Math.floor(cpus / 4);
  const candidate: Candidate = {
    kind: 'borrowed',
    priority: options.priority ?? (options.far ? 20 : 10),
    enabled: true,
    takes: { lanes: ['engine', 'heavy'], sizes: options.far ? ['long'] : ['short', 'long'] },
    caps: { cpus, memoryGb, slots },
    headroom,
  };
  const reasons = [
    `owner's use: ${usedCpus} CPUs and ${round(usedMemory)} GB (${options.peakCpus !== undefined || options.peakMemoryGb !== undefined ? 'the peak given, or ' : ''}a ${facts.sampleSeconds} s sample, whichever is more)`,
    `headroom: ${headroom.cpus} CPUs and ${headroom.memoryGb} GB, a quarter of the box (at least 2 and 4), always left free for the owner`,
    `caps: ${cpus} CPUs and ${memoryGb} GB: the box less the headroom and twice the owner's use`,
    `slots: ${slots}, one per 4 CPUs of the caps`,
    "lanes: engine and heavy; never sandbox on a shared box (its containers run outside the worker's caps)",
    options.far
      ? 'sizes: long only: the box is far from the data, so short work would wait on the distance'
      : 'sizes: short and long',
    `priority: ${candidate.priority}: after the API node (0), before rented servers (100)`,
  ];
  const blockers: string[] = [];
  if (facts.docker === 'none') blockers.push('No Docker on the box: registering installs none');
  if (facts.compose === 'none') blockers.push('No docker compose on the box');
  if (slots < 1) blockers.push(`Caps of ${cpus} CPUs leave no 4-CPU job slot`);
  return { candidate, reasons, blockers };
}

export interface PoolDeps {
  /** Runs a shell script on the box as root over SSH (stdin), and returns what it printed. */
  ssh: (target: string, script: string) => Promise<string>;
  fetch: typeof fetch;
  confirm: (question: string) => Promise<boolean>;
  print: (line: string) => void;
  /** The API node (CUTTINGFLOOR_URL) and an admin's key (CUTTINGFLOOR_ADMIN_KEY). */
  url: string;
  adminKey: string;
}

async function admin(deps: PoolDeps, method: string, path: string, body?: unknown) {
  const res = await deps.fetch(`${deps.url}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${deps.adminKey}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const error = json.error as { message?: string } | undefined;
    throw new Error(`${method} ${path}: ${res.status} ${error?.message ?? ''}`.trim());
  }
  return json;
}

/** What discover reads from Hetzner (the hcloud CLI's contexts on this machine). */
export interface DiscoverDeps {
  /** Runs hcloud with these arguments and returns what it printed. */
  hcloud: (args: string[]) => Promise<string>;
  /** The addresses a host name resolves to. */
  resolve: (host: string) => Promise<string[]>;
}

/** One place discover found, probed, with what it could give the pool. */
export interface Discovered {
  name: string;
  /** The hcloud context it was listed in, or `host` for one given with --host. */
  source: string;
  target: string;
  ip: string;
  type: string | null;
  /** Hetzner's network zone (eu-central, us-east…), when it is a Hetzner server. */
  zone: string | null;
  /** Far from the pool's data (S3 and records in eu-central): long work only. */
  far: boolean;
  /** The owner's CPU use: Hetzner's 7-day p99, where the context can read it; else the sample. */
  ownerCpus: number | null;
  ownerCpusFrom: string;
  facts: ProbeFacts | null;
  candidate: Candidate | null;
  reasons: string[];
  blockers: string[];
}

/** The data's network zone: records and files are in Frankfurt / Falkenstein. */
const DATA_ZONE = 'eu-central';
const DAY_MS = 86_400_000;

interface HcloudServer {
  id: number;
  name: string;
  status: string;
  labels: Record<string, string>;
  server_type: { name: string };
  public_net: { ipv4?: { ip: string } | null };
  location: { name: string; network_zone: string };
}

/** The p99 of a server's CPU over the last 7 days, in cores (Hetzner reports % of one core). */
async function ownerP99(hcloud: DiscoverDeps['hcloud'], context: string, id: number) {
  const now = Date.now();
  const out = await hcloud([
    '--context',
    context,
    'server',
    'metrics',
    '--type',
    'cpu',
    '--start',
    new Date(now - 7 * DAY_MS).toISOString().replace(/\.\d+Z$/, 'Z'),
    '--end',
    new Date(now).toISOString().replace(/\.\d+Z$/, 'Z'),
    '-o',
    'json',
    String(id),
  ]);
  const series = (
    JSON.parse(out) as {
      metrics: { step: number; time_series: { cpu?: { values: [number, string][] } } };
    }
  ).metrics;
  const values = (series.time_series.cpu?.values ?? [])
    .map((v) => Number(v[1]))
    .sort((a, b) => a - b);
  if (!values.length) return undefined;
  const p99 = values[Math.min(values.length - 1, Math.floor(values.length * 0.99))] as number;
  return { cores: round(p99 / 100), step: series.step };
}

/**
 * Capacity search: every server of every hcloud context on this machine, and each host given,
 * probed read-only and ranked by the job slots it could give. Skipped: the pool's own rented
 * servers (labelled `cuttingfloor-pool`), the API node (the address the API's host name
 * resolves to) and servers not running. It registers nothing.
 */
export async function discover(
  deps: PoolDeps & DiscoverDeps,
  options: { hosts?: string[]; sample?: number } = {},
): Promise<Discovered[]> {
  const api = new Set(await deps.resolve(new URL(deps.url).hostname).catch(() => []));
  const places: Array<
    Omit<
      Discovered,
      'facts' | 'candidate' | 'reasons' | 'blockers' | 'ownerCpus' | 'ownerCpusFrom'
    > & { id?: number }
  > = [];
  const contexts = (await deps.hcloud(['context', 'list', '-o', 'noheader', '-o', 'columns=name']))
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const skipped: string[] = [];
  for (const context of contexts) {
    const servers = JSON.parse(
      await deps.hcloud(['--context', context, 'server', 'list', '-o', 'json']),
    ) as HcloudServer[];
    for (const server of servers) {
      const ip = server.public_net.ipv4?.ip ?? '';
      if ('cuttingfloor-pool' in server.labels)
        skipped.push(`${server.name}: a rented node of the pool`);
      else if (api.has(ip)) skipped.push(`${server.name}: the API node`);
      else if (server.status !== 'running') skipped.push(`${server.name}: ${server.status}`);
      else if (!ip) skipped.push(`${server.name}: no public IPv4`);
      else
        places.push({
          id: server.id,
          name: server.name,
          source: context,
          target: `root@${ip}`,
          ip,
          type: server.server_type.name,
          zone: server.location.network_zone,
          far: server.location.network_zone !== DATA_ZONE,
        });
    }
  }
  for (const host of options.hosts ?? []) {
    const name = host.replace(/^.*@/, '');
    const [ip] = /^\d+\.\d+\.\d+\.\d+$/.test(name)
      ? [name]
      : await deps.resolve(name).catch(() => ['']);
    if (ip && api.has(ip)) {
      skipped.push(`${host}: the API node`);
      continue;
    }
    places.push({
      name,
      source: 'host',
      target: host,
      ip: ip ?? '',
      type: null,
      zone: null,
      far: false,
    });
  }
  for (const line of skipped) deps.print(`skipped ${line}`);

  const found: Discovered[] = [];
  for (const place of places) {
    let metric: { cores: number; step: number } | undefined;
    if (place.id !== undefined)
      metric = await ownerP99(deps.hcloud, place.source, place.id).catch(() => undefined);
    const { id: _, ...row } = place;
    try {
      const probed = await probe(deps, place.target, {
        far: place.far,
        sample: options.sample ?? 30,
        ...(metric ? { peakCpus: metric.cores } : {}),
      });
      const fromMetric = metric !== undefined && metric.cores >= probed.facts.busyCpus;
      found.push({
        ...row,
        ownerCpus: Math.max(metric?.cores ?? 0, probed.facts.busyCpus),
        ownerCpusFrom: fromMetric
          ? `Hetzner 7-day p99 (${Math.round((metric?.step ?? 0) / 60)}-min averages)`
          : `a ${probed.facts.sampleSeconds} s sample${metric ? ' (more than the 7-day p99)' : ''}`,
        facts: probed.facts,
        candidate: probed.candidate,
        reasons: [
          ...probed.reasons,
          ...(place.zone === null
            ? [
                'zone: unknown (not a server of a context here): say --far if it is far from eu-central',
              ]
            : []),
          "memory: the sample only (Hetzner keeps no memory metric): give the owner's peak with --peak-memory-gb at registration",
        ],
        blockers: probed.blockers,
      });
    } catch (error) {
      found.push({
        ...row,
        ownerCpus: metric?.cores ?? null,
        ownerCpusFrom: metric ? 'Hetzner 7-day p99' : 'unknown',
        facts: null,
        candidate: null,
        reasons: [],
        blockers: [`Not probed: ${(error as Error).message.split('\n')[0]}`],
      });
    }
  }
  // As placement would take them: near before far (far takes long work only, after), then most
  // slots, then spare CPUs; a blocked one last.
  return found.sort(
    (a, b) =>
      Number(a.blockers.length > 0) - Number(b.blockers.length > 0) ||
      Number(a.far) - Number(b.far) ||
      (b.candidate?.caps?.slots ?? 0) - (a.candidate?.caps?.slots ?? 0) ||
      (b.candidate?.caps?.cpus ?? 0) - (a.candidate?.caps?.cpus ?? 0),
  );
}

/** discover's answer as a table, one place a line. */
export function discoverTable(rows: Discovered[]): string[] {
  const head = [
    'name',
    'source',
    'zone',
    'cpus',
    'mem GB',
    'owner cpus',
    'caps cpus',
    'caps GB',
    'slots',
    'takes',
    'blockers',
  ];
  const body = rows.map((r) => [
    r.name,
    r.source,
    r.zone ?? '?',
    String(r.facts?.cpus ?? '?'),
    String(r.facts?.memoryGb ?? '?'),
    r.ownerCpus === null
      ? '?'
      : `${r.ownerCpus} (${r.ownerCpusFrom.startsWith('Hetzner') ? 'p99' : 'sample'})`,
    String(r.candidate?.caps?.cpus ?? '-'),
    String(r.candidate?.caps?.memoryGb ?? '-'),
    String(r.candidate?.caps?.slots ?? '-'),
    r.candidate ? `${r.candidate.takes.lanes.join('+')} ${r.candidate.takes.sizes.join('+')}` : '-',
    r.blockers.join('; ') || '-',
  ]);
  const widths = head.map((h, i) =>
    Math.max(h.length, ...body.map((row) => (row[i] ?? '').length)),
  );
  return [head, ...body].map((row) =>
    row
      .map((c, i) => c.padEnd(widths[i] ?? 0))
      .join('  ')
      .trimEnd(),
  );
}

export async function probe(
  deps: PoolDeps,
  target: string,
  options: Parameters<typeof recommend>[1] & { sample?: number } = {},
) {
  const script = await readFile(new URL('probe.sh', BORROWED), 'utf8');
  const facts = parseProbe(await deps.ssh(target, `SAMPLE=${options.sample ?? 60}\n${script}`));
  return { facts, ...recommend(facts, options) };
}

export async function register(
  deps: PoolDeps,
  target: string,
  options: {
    name: string;
    /** The box's address as the API node sees it (its egress IPv4). */
    ip: string;
    owner: string;
    consentBy: string;
    consentNote?: string;
    /** Who decided this box may hold production keys (asked for with its own yes). */
    trustedBy: string;
    /** A candidate a person wrote or edited (`probe` prints one), in place of the recommendation. */
    candidate?: Candidate;
  } & Parameters<typeof probe>[2],
): Promise<{ name: string; release: string }> {
  const probed = await probe(deps, target, options);
  for (const line of probed.reasons) deps.print(`  ${line}`);
  const candidate: Candidate = {
    ...(options.candidate ?? probed.candidate),
    owner: options.owner,
    consent: {
      by: options.consentBy,
      at: new Date().toISOString(),
      ...(options.consentNote ? { note: options.consentNote } : {}),
    },
    trusted_with_prod_keys: { by: options.trustedBy, at: new Date().toISOString() },
    probe: { at: new Date().toISOString(), facts: { ...probed.facts } },
  };
  if (!options.candidate && probed.blockers.length)
    throw new Error(`Not registered: ${probed.blockers.join('; ')}`);
  deps.print(JSON.stringify({ name: options.name, ...candidate, probe: undefined }, null, 2));
  if (
    !(await deps.confirm(
      `${target}'s render node will hold the worker keys (a records user and bucket key that reach every account's media, jobs and files) until it is unregistered, and keep them across key rotations until it is registered again. ${options.trustedBy} decided it may: is that so?`,
    ))
  )
    throw new Error('Not registered: production keys not confirmed');
  if (!(await deps.confirm(`Register ${target} as ${options.name}, and start its render node?`)))
    throw new Error('Not registered: not confirmed');
  await admin(deps, 'PUT', `/pool/admin/candidates/${options.name}`, candidate);
  const node = (await admin(deps, 'POST', `/pool/admin/nodes/${options.name}`, {
    candidate: options.name,
    ip: options.ip,
  })) as { name: string; release: string; token: string };
  const join = await readFile(new URL('join.sh', BORROWED), 'utf8');
  // The token goes on stdin with the script, never in an argument or a message.
  const vars = [
    `TOKEN='${node.token}'`,
    `ENV_URL='${deps.url}/pool/env'`,
    `IMAGE='${node.release}'`,
  ].join('\n');
  deps.print(await deps.ssh(target, `${vars}\n${join}`));
  return { name: node.name, release: node.release };
}

export async function unregister(
  deps: PoolDeps,
  name: string,
  options: { host: string; now?: boolean; waitMs?: number; pollMs?: number },
): Promise<void> {
  const list = (await admin(deps, 'GET', '/pool/admin/candidates')) as {
    candidates: Array<Candidate & { name: string }>;
    nodes: Array<{ name: string; running: number; candidate: string | null }>;
  };
  const candidate = list.candidates.find((c) => c.name === name);
  if (candidate) {
    const { name: _, ...value } = candidate;
    await admin(deps, 'PUT', `/pool/admin/candidates/${name}`, { ...value, enabled: false });
  }
  if (list.nodes.some((n) => n.name === name)) {
    await admin(deps, 'POST', `/pool/admin/nodes/${name}/drain`);
    // It finishes what it runs: a job stopped here would start again from the beginning.
    const end = Date.now() + (options.waitMs ?? 6 * 3_600_000);
    while (!options.now) {
      const now = (await admin(deps, 'GET', '/pool/admin/candidates')) as typeof list;
      const running = now.nodes.find((n) => n.name === name)?.running ?? 0;
      if (running === 0) break;
      if (Date.now() > end) throw new Error(`${name} still runs ${running} job(s); --now stops it`);
      deps.print(`${name}: ${running} job(s) still running`);
      await new Promise((r) => setTimeout(r, options.pollMs ?? 30_000));
    }
  }
  deps.print(
    await deps.ssh(
      options.host,
      // Compose as the box has it: Docker's plugin, else the standalone docker-compose.
      'cd /opt/cuttingfloor-pool && { docker compose version >/dev/null 2>&1 && docker compose -p cuttingfloor-pool down || docker-compose -p cuttingfloor-pool down; } && systemctl disable --now cuttingfloor-pool-update.path && echo stopped',
    ),
  );
  await admin(deps, 'POST', `/pool/admin/nodes/${name}/gone`).catch(() => undefined);
}

export async function list(deps: PoolDeps) {
  return admin(deps, 'GET', '/pool/admin/candidates');
}

/** hcloud(1) with an argument list (its contexts live in ~/.config/hcloud/cli.toml), and DNS. */
export function discoverDeps(): DiscoverDeps {
  return {
    hcloud: (args) =>
      new Promise((resolve, reject) =>
        execFile('hcloud', args, { maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
          error
            ? reject(new Error(`hcloud ${args.join(' ')}: ${stderr || error.message}`))
            : resolve(stdout),
        ),
      ),
    resolve: async (host) => (await lookup(host, { all: true, family: 4 })).map((a) => a.address),
  };
}

/** The real deps: ssh(1) with an argument list, the terminal for a yes. */
export function cliDeps(env: NodeJS.ProcessEnv): PoolDeps {
  const url = env.CUTTINGFLOOR_URL ?? 'https://api.cuttingfloor.ai';
  const adminKey = env.CUTTINGFLOOR_ADMIN_KEY ?? '';
  if (!adminKey) throw new Error('Set CUTTINGFLOOR_ADMIN_KEY to an admin key (cfa_…)');
  return {
    url: url.replace(/\/$/, ''),
    adminKey,
    fetch,
    print: (line) => process.stdout.write(`${line}\n`),
    ssh: (target, script) =>
      new Promise((resolve, reject) => {
        const child = execFile(
          'ssh',
          ['-o', 'BatchMode=yes', target, 'sh', '-s'],
          { maxBuffer: 4 * 1024 * 1024 },
          (error, stdout, stderr) =>
            error
              ? reject(new Error(`ssh ${target}: ${stderr || error.message}`))
              : resolve(stdout),
        );
        child.stdin?.end(script);
      }),
    confirm: async (question) => {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const answer = await rl.question(`${question} [y/N] `);
      rl.close();
      return /^y(es)?$/i.test(answer.trim());
    },
  };
}

const USAGE =
  'usage: cuttingfloor pool discover [--host <ssh-target>]… [--sample S] [--json]\n' +
  '       cuttingfloor pool probe <ssh-target> [--far] [--peak-cpus N] [--peak-memory-gb N]\n' +
  '       cuttingfloor pool register <ssh-target> --name N --ip A --owner O --consent-by B --trusted-with-prod-keys-by P [--consent-note T] [--candidate file.json]\n' +
  '       (a box keeps the keys it fetched: after a key rotation, unregister and register it again)\n' +
  '       cuttingfloor pool unregister <name> --host <ssh-target> [--now]\n' +
  '       cuttingfloor pool list';

/** `cuttingfloor pool <command> …` */
export async function poolCommand(args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  const [command, first, ...rest] = args;
  const flags = new Map<string, string>();
  const hosts: string[] = [];
  const words = [first, ...rest].filter((w): w is string => w !== undefined);
  for (let i = 0; i < words.length; i++) {
    const w = words[i] as string;
    if (!w.startsWith('--')) continue;
    const next = words[i + 1];
    if (next === undefined || next.startsWith('--')) flags.set(w.slice(2), 'true');
    else {
      if (w === '--host') hosts.push(next);
      flags.set(w.slice(2), next);
      i++;
    }
  }
  const target = first && !first.startsWith('--') ? first : undefined;
  const numberFlag = (k: string) => (flags.has(k) ? Number(flags.get(k)) : undefined);
  const recommendOptions = {
    far: flags.has('far'),
    ...(numberFlag('peak-cpus') !== undefined
      ? { peakCpus: numberFlag('peak-cpus') as number }
      : {}),
    ...(numberFlag('peak-memory-gb') !== undefined
      ? { peakMemoryGb: numberFlag('peak-memory-gb') as number }
      : {}),
    ...(numberFlag('priority') !== undefined ? { priority: numberFlag('priority') as number } : {}),
    ...(numberFlag('sample') !== undefined ? { sample: numberFlag('sample') as number } : {}),
  };
  const need = (k: string) => {
    const v = flags.get(k);
    if (!v || v === 'true') throw new Error(`--${k} is needed`);
    return v;
  };
  if (command === 'discover') {
    const deps = { ...cliDeps({ CUTTINGFLOOR_ADMIN_KEY: 'unused', ...env }), ...discoverDeps() };
    const sample = numberFlag('sample');
    const rows = await discover(deps, { hosts, ...(sample !== undefined ? { sample } : {}) });
    if (flags.has('json')) deps.print(JSON.stringify(rows, null, 2));
    else for (const line of discoverTable(rows)) deps.print(line);
    return;
  }
  if (command === 'probe' && target) {
    const deps = { ...cliDeps({ CUTTINGFLOOR_ADMIN_KEY: 'unused', ...env }) };
    const out = await probe(deps, target, recommendOptions);
    deps.print(JSON.stringify(out, null, 2));
    return;
  }
  const known = (command === 'register' || command === 'unregister') && target;
  if (!known && command !== 'list') throw new Error(USAGE);
  const deps = cliDeps(env);
  if (command === 'register' && target) {
    const file = flags.get('candidate');
    const done = await register(deps, target, {
      ...recommendOptions,
      name: need('name'),
      ip: need('ip'),
      owner: need('owner'),
      consentBy: need('consent-by'),
      trustedBy: need('trusted-with-prod-keys-by'),
      ...(flags.get('consent-note') ? { consentNote: flags.get('consent-note') as string } : {}),
      ...(file ? { candidate: JSON.parse(await readFile(file, 'utf8')) as Candidate } : {}),
    });
    deps.print(`registered ${done.name} on ${done.release}`);
    return;
  }
  if (command === 'unregister' && target) {
    await unregister(deps, target, { host: need('host'), now: flags.has('now') });
    deps.print(`unregistered ${target}`);
    return;
  }
  if (command === 'list') {
    deps.print(JSON.stringify(await list(deps), null, 2));
    return;
  }
  throw new Error(USAGE);
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
