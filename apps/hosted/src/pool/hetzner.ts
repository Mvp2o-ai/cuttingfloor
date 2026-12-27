import { type PoolProvider, PoolProviderError, type PoolServer } from './provider.ts';

// Render nodes on Hetzner Cloud, through its REST API (https://docs.hetzner.cloud). Every server
// and address of the pool carries the label `cuttingfloor-pool`; nothing without it is listed,
// given an address or deleted. Each node takes one of the reserved primary IPv4s (labelled the
// same), so a database that lets in only known addresses lets it in, and there are never more
// nodes than addresses.

/** The label every server and reserved address of the pool carries. */
export const POOL_LABEL = 'cuttingfloor-pool';

export interface HetznerOptions {
  /** The API token of the project the pool lives in. */
  token: string;
  /** The project's SSH key the servers get (by name): without one Hetzner mails a root password. */
  sshKey: string;
  location: string;
  /** The API's address; Hetzner's own unless a test serves one. */
  baseUrl?: string;
}

interface HetznerServer {
  id: number;
  name: string;
  created: string;
  labels: Record<string, string>;
  server_type: { name: string };
  public_net: { ipv4: { ip: string } | null };
}

interface HetznerPrimaryIp {
  id: number;
  ip: string;
  type: string;
  assignee_id: number | null;
  labels: Record<string, string>;
}

/** Hetzner's error codes that another server type may get past. */
const UNAVAILABLE = new Set(['resource_unavailable', 'placement_error']);

export class HetznerProvider implements PoolProvider {
  readonly name = 'hetzner';
  readonly #o: HetznerOptions;
  readonly #base: string;

  constructor(options: HetznerOptions) {
    this.#o = options;
    this.#base = (options.baseUrl ?? 'https://api.hetzner.cloud/v1').replace(/\/$/, '');
  }

  async create(server: { name: string; type: string; userData: string }): Promise<PoolServer> {
    const free = (await this.#all<HetznerPrimaryIp>('primary_ips', 'primary_ips')).find(
      (ip) => ip.type === 'ipv4' && ip.assignee_id === null,
    );
    if (!free) throw new PoolProviderError('address', 'every reserved address is in use');
    const made = await this.#call<{ server: HetznerServer }>('POST', '/servers', {
      name: server.name,
      server_type: server.type,
      image: 'debian-13',
      location: this.#o.location,
      ssh_keys: [this.#o.sshKey],
      user_data: server.userData,
      labels: { [POOL_LABEL]: 'node' },
      public_net: { enable_ipv4: true, enable_ipv6: false, ipv4: free.id },
      start_after_create: true,
    });
    return { ...serverOf(made.server), ip: made.server.public_net.ipv4?.ip ?? free.ip };
  }

  async list(): Promise<PoolServer[]> {
    return (await this.#all<HetznerServer>('servers', 'servers'))
      .filter((s) => POOL_LABEL in s.labels)
      .map(serverOf);
  }

  async delete(id: string): Promise<void> {
    if (!/^\d+$/.test(id)) throw new Error(`not a Hetzner server id: ${id}`);
    // Read first: a server without the pool's label is never deleted, whatever id is asked for.
    const found = await this.#call<{ server: HetznerServer }>('GET', `/servers/${id}`).catch(
      (error: unknown) => {
        if (error instanceof HetznerError && error.status === 404) return undefined;
        throw error;
      },
    );
    if (!found) return;
    if (!(POOL_LABEL in found.server.labels))
      throw new Error(`server ${id} is not a pool server; not deleted`);
    await this.#call('DELETE', `/servers/${id}`).catch((error: unknown) => {
      if (!(error instanceof HetznerError && error.status === 404)) throw error;
    });
  }

  /** Every page of a listing of the pool's resources. */
  async #all<T>(path: string, key: string): Promise<T[]> {
    const all: T[] = [];
    for (let page = 1; page; ) {
      const query = new URLSearchParams({
        label_selector: POOL_LABEL,
        per_page: '50',
        page: String(page),
      });
      const body = await this.#call<Record<string, unknown> & PageMeta>('GET', `/${path}?${query}`);
      all.push(...((body[key] as T[] | undefined) ?? []));
      page = body.meta?.pagination?.next_page ?? 0;
    }
    return all;
  }

  async #call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.#base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.#o.token}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    const parsed = text ? (JSON.parse(text) as unknown) : {};
    if (res.ok) return parsed as T;
    const error = (parsed as { error?: { code?: string; message?: string } }).error;
    const code = error?.code ?? `http_${res.status}`;
    const message = `Hetzner ${method} ${path.split('?')[0]}: ${code} (${error?.message ?? res.status})`;
    if (method === 'POST' && UNAVAILABLE.has(code))
      throw new PoolProviderError('unavailable', message);
    if (method === 'POST' && code === 'resource_limit_exceeded')
      throw new PoolProviderError('limit', message);
    throw new HetznerError(res.status, code, message);
  }
}

interface PageMeta {
  meta?: { pagination?: { next_page?: number | null } };
}

class HetznerError extends PoolProviderError {
  readonly status: number;
  readonly hetznerCode: string;
  constructor(status: number, code: string, message: string) {
    super('other', message);
    this.status = status;
    this.hetznerCode = code;
  }
}

function serverOf(s: HetznerServer): PoolServer {
  return {
    id: String(s.id),
    name: s.name,
    type: s.server_type.name,
    ip: s.public_net.ipv4?.ip ?? '',
    createdAt: s.created,
  };
}
