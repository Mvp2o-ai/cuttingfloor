// Where render nodes come from: a cloud that makes, lists and deletes servers. The scaler
// (scaler.ts) decides when; a provider only does what it is told, and only to its own servers.

/** A server of the pool, as the provider reports it. */
export interface PoolServer {
  id: string;
  /** The node's name: its record's id and its CUTTINGFLOOR_NODE. */
  name: string;
  type: string;
  ip: string;
  /** When the provider made it: billed hours count from here. */
  createdAt: string;
}

export interface PoolProvider {
  /** Written on each node's record (`provider`). */
  readonly name: string;
  /** Makes a server and starts it with the user data. Throws `PoolProviderError`. */
  create(server: { name: string; type: string; userData: string }): Promise<PoolServer>;
  /** Every server of the pool, and no other. */
  list(): Promise<PoolServer[]>;
  /** Deletes a server of the pool; one already gone is not an error. Never touches another. */
  delete(id: string): Promise<void>;
}

/**
 * Why a server could not be made: `unavailable` (none of this type here now; another type may
 * do), `limit` (the account's limits: no type will do), `address` (no reserved address is free),
 * `other` (anything else).
 */
export type PoolProviderErrorCode = 'unavailable' | 'limit' | 'address' | 'other';

export class PoolProviderError extends Error {
  readonly code: PoolProviderErrorCode;
  constructor(code: PoolProviderErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
