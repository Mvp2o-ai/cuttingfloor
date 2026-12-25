import { randomUUID } from 'node:crypto';
import { type BlobKey, defineCollection, floorChanged, OUTPUTS } from '@cuttingfloor/core';
import { burnMark, type MediaRecord } from '@cuttingfloor/engine';
import type { Job } from '@cuttingfloor/jobs';

export { REVIEW_CARDS } from '@cuttingfloor/engine';

import { MARK_VERSION } from '@cuttingfloor/engine';

import { cleanCopyCredits, cleanCopyMinutes, GATE_FROM } from '@cuttingfloor/plans';
import { CfError } from '@cuttingfloor/schema';
import type { Runtime } from './runtime.ts';

// The download gate (hosted): every picture that leaves through a signed link (an export's file,
// a created or exported media's file, full-size frames) has a cuttingfloor watermark until its
// owner removes it, once, for cleanCopyCredits of its finished length. The mark is
// burned in at the door, never in the timeline: the server keeps working from the clean file,
// and the watermarked copy is made the first time it is asked for, then kept beside it. Audio, text
// and project files, uploads and URL imports, files made before GATE_FROM and accounts on a
// given plan never carry it. The mark is a still "Cutting Floor AI" in the top-right corner, and a
// watermarked video ends on the end plate (REVIEW_CARDS.end seconds) with a QR code to its page
// (watchPage). Locally there is no gate.

/** A release: one per export (or created media, or frame set), id the thing released. */
export interface Release {
  id: string;
  released_at: string;
  credits: number;
  /** Finished minutes it was priced at (cleanCopyMinutes). */
  minutes: number;
  via: ReleaseVia;
}

/**
 * The result `_meta` key a release through Kazi states its price under, in credits (Kazi's and
 * ours are the same unit): Kazi adds it to what the person's turn costs.
 */
export const KAZI_CREDITS = 'ai.apifunnel/credits';

/**
 * How a release was asked for; `kazi` is paid in Kazi's credits, never from this account's;
 * `skill` was earned by a skill a reviewer accepted (skills.propose) and spends nothing.
 */
export type ReleaseVia = 'tool' | 'rest' | 'page' | 'kazi' | 'skill';

/**
 * One request from Kazi (contract v1.4): the person's spendable Kazi credits as its token states
 * them (undefined: Kazi doesn't meter them), less what this request has released so far, and what
 * it released, which Kazi charges from the result's `_meta[KAZI_CREDITS]`.
 */
export interface KaziPay {
  left: number | undefined;
  charged: number;
}

/** The job meta a Kazi caller's export or create.* job carries: Kazi pays for its file. */
export const KAZI_MADE = { payer: 'kazi' } as const;

export const RELEASES = defineCollection<Release>({
  name: 'export_releases',
  scope: 'owner',
  fs: { dir: 'releases' },
});

/**
 * Files Kazi made that were first handed over as the review copy (the person's Kazi credits were
 * short): they stay the review copy until export.release, so a later read never charges.
 */
export const KAZI_REVIEW_COPIES = defineCollection<{ id: string; handed_at: string }>({
  name: 'kazi_review_copies',
  scope: 'owner',
  fs: { dir: 'kazi-review-copies' },
});

/** What the hosting app answers for the gate: plans and credits live there. */
export interface GateHooks {
  /** True for an account on a given plan (staff, lifetime, enterprise): never marked. */
  exempt(owner: string): Promise<boolean>;
  /** Credits left, or null for no cap. */
  balance(owner: string): Promise<number | null>;
  /** Spends credits once under `ref` however often it is sent; the balance after. */
  spend(
    owner: string,
    ref: string,
    credits: number,
    tool: string,
  ): Promise<{ balance: number | null }>;
  /** Burns the mark into a local file; the engine's burnMark unless a test stands in. */
  mark?: (input: string, output: string, seed: string, qr?: string) => Promise<void>;
  /**
   * The page where the owner signs in and releases a file, by its id: what the QR code on a
   * review copy's cards opens. Without it the cards carry no code.
   */
  releasePage?: (id: string) => string;
  /**
   * The page a watermarked file is watched and shared on, by its release id (Kazi's page for the
   * video). While the file is watermarked, results give it as page_url and no link to the file.
   */
  watchPage?: (releaseId: string) => string;
  /**
   * A watermarked file was handed out with its page: the hosting app tells the page's host
   * (Kazi registers the video, idempotently) with a fresh /marked/ link, which only ever serves
   * the watermarked copy.
   * Called at most once a day per file on this server; a failure is only logged.
   */
  /**
   * The origins a view's share sends attachments to (the page's host and its storage), for the
   * view's connectDomains.
   */
  pageOrigins?: string[];
  watched?: (
    owner: string,
    file: { release: string; id: string; name: string; sourceUrl: string },
  ) => Promise<void>;
}

/** Whether a file has the watermark now, and what removing the watermark costs. */
export interface MarkState {
  watermarked: boolean;
  release_credits?: number;
}

/** A file's state for the one result that answers for it, with what to offer, in words. */
export type Described = MarkState & {
  final_url?: string;
  credits_left?: number | null;
  watermark_note?: string;
};

/** A gated file: what releases it and what it costs. */
interface Gated {
  /** The id a release is kept under: an export's or create.* job's id, else the file's own. */
  releaseId: string;
  credits: number;
  minutes: number;
  createdAt: string;
}

const PICTURE = /^(?:video|image)\//;
/** The export preset for watching a cut: through Kazi it is the free review copy. */
const QUICK = 'mp4_h264_fast';
const MARKED_PREFIX = 'cf-marked--';
/** Marked copies of this mark and end plate (and voice); older ones are made again. */
const CARDS_VERSION = `${MARK_VERSION}--`;

export class DownloadGate {
  readonly #rt: Runtime;
  readonly #hooks: GateHooks;
  /** Marked copies being made on this server, by blob key: concurrent downloads share one. */
  readonly #making = new Map<string, Promise<BlobKey>>();

  /** Files made before this are never watermarked. */
  readonly #from: number;

  constructor(rt: Runtime, hooks: GateHooks, options: { from?: string } = {}) {
    this.#rt = rt;
    this.#hooks = hooks;
    this.#from = Date.parse(options.from ?? GATE_FROM);
  }

  /**
   * What gates a signed file (`j_…`, `f_…` or `m_…`): undefined for one that never carries the
   * mark (audio, text, an upload or URL import, made before the gate).
   */
  async #gated(owner: string, id: string): Promise<Gated | undefined> {
    const rt = this.#rt;
    if (id.startsWith('m_')) {
      const record = await rt.media.find(owner, id);
      return record ? this.#gatedMedia(record) : undefined;
    }
    const output = await rt.ws.records.collection(OUTPUTS, { owner }).get(id);
    if (id.startsWith('f_')) {
      if (output?.kind !== 'frames' || !this.#after(output.created_at)) return undefined;
      return {
        releaseId: id,
        credits: cleanCopyCredits(null),
        minutes: 0,
        createdAt: output.created_at,
      };
    }
    if (!id.startsWith('j_')) return undefined;
    const job = await rt.jobs.store.get(id, owner);
    if (output?.kind === 'export') return job ? this.#gatedExport(job, output) : undefined;
    // A create.* job: its file is the media it made.
    const result = job?.result?.structuredContent as { media_id?: string } | undefined;
    if (result?.media_id) {
      const record = await rt.media.find(owner, result.media_id);
      return record ? this.#gatedMedia(record) : undefined;
    }
    return undefined;
  }

  /** Whether the owner's plan is given; when that can't be told just now, it is not. */
  async #exempt(owner: string): Promise<boolean> {
    return this.#hooks.exempt(owner).catch(() => false);
  }

  /** Whether the owner's plan is given (staff, lifetime, enterprise, a maintenance key): it pays nothing. */
  async given(owner: string): Promise<boolean> {
    return this.#exempt(owner);
  }

  /**
   * Spends credits once under `ref` for something other than a release (a paid voice), with the
   * hosting app's emails and automatic top-up: the balance after.
   */
  spend(owner: string, ref: string, credits: number, tool: string) {
    return this.#hooks.spend(owner, ref, credits, tool);
  }

  async #released(owner: string, releaseId: string): Promise<Release | undefined> {
    return this.#rt.ws.records.collection(RELEASES, { owner }).get(releaseId);
  }

  /** Whether the file behind a signed link has the watermark now, and what removing it costs. */
  async state(owner: string, id: string): Promise<MarkState> {
    const gated = await this.#gated(owner, id);
    if (!gated) return { watermarked: false };
    // Kazi's own plans say who pays for what Kazi made, so this account's plan plays no part.
    if (!(await this.#kaziMade(owner, gated)) && (await this.#exempt(owner)))
      return { watermarked: false };
    if (await this.#released(owner, gated.releaseId)) return { watermarked: false };
    return { watermarked: true, release_credits: gated.credits };
  }

  /**
   * The release id of the file a signed link names while it has the watermark, undefined while
   * it is clean: what a result hands out in its place (watchPage).
   */
  async markedRelease(owner: string, id: string): Promise<string | undefined> {
    const gated = await this.#gated(owner, id);
    if (!gated) return undefined;
    if (!(await this.#kaziMade(owner, gated)) && (await this.#exempt(owner))) return undefined;
    if (await this.#released(owner, gated.releaseId)) return undefined;
    return gated.releaseId;
  }

  /** When each release was last told to the page's host (watched), on this server. */
  readonly #told = new Map<string, number>();

  /**
   * Tells the hosting app a watermarked file was handed out with its page (GateHooks.watched),
   * at most once a day per release here, in the background: the result never waits on it.
   */
  watched(owner: string, release: string, id: string, name: string): void {
    const hook = this.#hooks.watched;
    const at = this.#told.get(release) ?? 0;
    if (!hook || Date.now() - at < 24 * 3_600_000) return;
    this.#told.set(release, Date.now());
    void (async () => {
      const url = await this.#rt.signMarked(owner, id, name);
      await hook(owner, { release, id, name, sourceUrl: url });
    })().catch((error: Error) => {
      this.#told.delete(release);
      process.stderr.write(`gate: telling ${release}'s page: ${error.message}\n`);
    });
  }

  /** Where a view's share sends attachments (GateHooks.pageOrigins). */
  get pageOrigins(): string[] {
    return this.#hooks.pageOrigins ?? [];
  }

  /** The page a watermarked file is watched and shared on; undefined where there is none. */
  watchPage(releaseId: string): string | undefined {
    return this.#hooks.watchPage?.(releaseId);
  }

  /**
   * The way to download a watermarked file through Kazi (the site's /r/<id>/kazi hand-off: it signs
   * them in and opens Kazi on this video); undefined where there is no page or no site.
   */
  kaziPage(releaseId: string): string | undefined {
    const page = this.#hooks.releasePage;
    return page && this.#hooks.watchPage ? `${page(releaseId)}/kazi` : undefined;
  }

  /** Whether a gated file is an export of the quick preview preset. */
  async #quickPreview(owner: string, releaseId: string): Promise<boolean> {
    if (!releaseId.startsWith('j_')) return false;
    const job = await this.#rt.jobs.store.get(releaseId, owner);
    return (job?.result?.structuredContent as { preset?: string } | undefined)?.preset === QUICK;
  }

  /** Whether a Kazi caller started the job that made a gated file. */
  async #kaziMade(owner: string, gated: Gated): Promise<boolean> {
    if (!gated.releaseId.startsWith('j_')) return false;
    const job = await this.#rt.jobs.store.get(gated.releaseId, owner);
    return job?.meta?.payer === KAZI_MADE.payer;
  }

  /**
   * A file as a Kazi caller is handed it. One Kazi made is released as it is first handed over, at
   * its price, which Kazi charges (`pay.charged`); with fewer Kazi credits than that it is the
   * review copy, and stays one on every later read until export.release, so credits bought later
   * are never spent without being asked. Any other (made through another way in) reads as it is,
   * without this account's credits or final link.
   */
  async deliver(owner: string, id: string, pay: KaziPay): Promise<Described> {
    const gated = await this.#gated(owner, id);
    if (!gated || (await this.#released(owner, gated.releaseId))) return { watermarked: false };
    if (!(await this.#kaziMade(owner, gated)))
      return this.described(owner, id, async () => undefined);
    const reviewCopies = this.#rt.ws.records.collection(KAZI_REVIEW_COPIES, { owner });
    const review = {
      watermarked: true,
      release_credits: gated.credits,
      watermark_note: kaziReviewNote(gated.credits),
    };
    if (await reviewCopies.get(gated.releaseId)) return review;
    // A quick preview is for watching the cut: it stays the free review copy until released.
    if (await this.#quickPreview(owner, gated.releaseId)) {
      await reviewCopies.insertOnce(gated.releaseId, {
        id: gated.releaseId,
        handed_at: new Date().toISOString(),
      });
      return review;
    }
    if (pay.left === undefined || pay.left >= gated.credits) {
      if ((await this.#record(owner, gated, 'kazi')).stood) charge(pay, gated.credits);
      return { watermarked: false };
    }
    await reviewCopies.insertOnce(gated.releaseId, {
      id: gated.releaseId,
      handed_at: new Date().toISOString(),
    });
    return { ...review, watermark_note: kaziShortNote(gated.credits, pay.left) };
  }

  /**
   * Records a release once. Of releases at the same moment one record stands: `stood` says
   * whether it was this one, and `released_at` is the one that stood.
   */
  async #record(
    owner: string,
    gated: Gated,
    via: ReleaseVia,
  ): Promise<{ stood: boolean; released_at: string }> {
    const record: Release = {
      id: gated.releaseId,
      released_at: new Date().toISOString(),
      // One earned with a skill was not paid for.
      credits: via === 'skill' ? 0 : gated.credits,
      minutes: gated.minutes,
      via,
    };
    const releases = this.#rt.ws.records.collection(RELEASES, { owner });
    const stood = await releases.insertOnce(gated.releaseId, record);
    const first = stood ? record : await releases.get(gated.releaseId);
    await floorChanged(this.#rt.ws, owner);
    return { stood, released_at: first?.released_at ?? record.released_at };
  }

  /**
   * The state of many of the owner's files at once, from records the caller already read (its
   * media, its export jobs): the plan, releases and exports are read once for all of them, and
   * nothing counts as a use, so reading the states keeps no file longer.
   */
  async statesOf(
    owner: string,
    files: ReadonlyArray<{ media: MediaRecord } | { export: Job }>,
  ): Promise<MarkState[]> {
    if (!files.length) return [];
    const records = this.#rt.ws.records;
    const [exempt, released, outputs] = await Promise.all([
      this.#exempt(owner),
      records.collection(RELEASES, { owner }).find(),
      files.some((f) => 'export' in f)
        ? records.collection(OUTPUTS, { owner }).find()
        : Promise.resolve([]),
    ]);
    if (exempt) return files.map(() => ({ watermarked: false }));
    const releases = new Set(released.map(({ value }) => value.id));
    const exports = new Map(outputs.map(({ value }) => [value.id, value]));
    return files.map((file) => {
      let gated: Gated | undefined;
      if ('media' in file) gated = this.#gatedMedia(file.media);
      else {
        const output = exports.get(file.export.id);
        gated = output?.kind === 'export' ? this.#gatedExport(file.export, output) : undefined;
      }
      if (!gated || releases.has(gated.releaseId)) return { watermarked: false };
      return { watermarked: true, release_credits: gated.credits };
    });
  }

  /** Credits the owner has now (null: no cap), or undefined when that can't be told just now. */
  async credits(owner: string): Promise<number | null | undefined> {
    return this.#hooks.balance(owner).catch(() => undefined);
  }

  /**
   * A file's state for the one result that answers for it (an export, media.get): while it is
   * watermarked, also the owner's credits and the same in words, so the agent can offer the
   * removal. `readCredits` is read once per result and shared by every file in it.
   */
  async described(
    owner: string,
    id: string,
    readCredits?: () => Promise<number | null | undefined>,
    url?: string,
  ): Promise<Described> {
    const state = await this.state(owner, id);
    if (!state.watermarked || state.release_credits === undefined) return state;
    const left = await (readCredits ?? (() => this.credits(owner)))();
    const final = url ? finalLink(url) : undefined;
    return {
      ...state,
      ...(final ? { final_url: final } : {}),
      ...(left !== undefined ? { credits_left: left } : {}),
      watermark_note: watermarkNote(state.release_credits, left, Boolean(final)),
    };
  }

  /**
   * The blob a signed link serves: the file itself, or its watermarked copy (made now if this is its
   * first download). `marked` says which, so a redirect to the watermarked copy isn't cached past a
   * release.
   */
  async serve(
    owner: string,
    id: string,
    name: string,
    source: { blob?: BlobKey; file?: string },
  ): Promise<{ blob?: BlobKey; file?: string; marked: boolean }> {
    const state = await this.state(owner, id);
    if (!state.watermarked) return { ...source, marked: false };
    const key = this.#rt.outputs.key(owner, id, `${MARKED_PREFIX}${CARDS_VERSION}${name}`);
    if (await this.#rt.ws.blobs.head(key)) return { blob: key, marked: true };
    let making = this.#making.get(key);
    if (!making) {
      // A fresh seed per copy, so a file's id gives nothing of its copy away.
      making = this.#markCopy(key, source, `${owner}/${id}/${randomUUID()}`, id, owner).finally(
        () => this.#making.delete(key),
      );
      this.#making.set(key, making);
    }
    return { blob: await making, marked: true };
  }

  async #markCopy(
    key: BlobKey,
    source: { blob?: BlobKey; file?: string },
    seed: string,
    id: string,
    owner: string,
  ): Promise<BlobKey> {
    const { scratch } = this.#rt.ws;
    // The end plate's QR opens the file's watch page; its release page where there is none. The
    // release id comes from the file itself, so a release meanwhile can't change which page.
    const releaseId = (await this.#gated(owner, id))?.releaseId;
    const qr = this.#hooks.watchPage
      ? releaseId
        ? this.#hooks.watchPage(releaseId)
        : undefined
      : refOf(id)
        ? this.#hooks.releasePage?.(id)
        : undefined;
    return scratch.hold(async () => {
      const input = source.file ?? (source.blob ? await scratch.materialize(source.blob) : '');
      if (!input) throw new CfError('not_found', 'The file has gone');
      const out = await scratch.reserve(key);
      await (
        this.#hooks.mark ??
        ((i, o, s, q) => burnMark(i, o, { seed: s, cards: true, ...(q ? { qr: q } : {}) }))
      )(input, out, seed, qr);
      return scratch.publish(out, key);
    });
  }

  /**
   * Removes the watermark from an export (by its job id) or of a media made by an export or a
   * create.* job: spends its price once, then every link to it serves the clean file. A file that
   * never had the watermark, or one already released, costs nothing. Via `kazi` nothing is spent
   * here: `credits` is what Kazi charges, the price on the one call that released it, else 0.
   */
  async release(
    owner: string,
    ref: { job_id?: string | undefined; media_id?: string | undefined },
    via: ReleaseVia,
    /** Via `kazi`: the request's Kazi credits, checked against the price and charged. */
    pay?: KaziPay,
  ): Promise<{
    /** The export or create.* job released; null for a media no job made (a still). */
    job_id: string | null;
    credits: number;
    price: number;
    balance: number | null;
    released_at: string;
    /** The signed file to hand back links for. */
    file: { id: string; name: string };
  }> {
    const kazi = via === 'kazi';
    const earned = via === 'skill';
    const file = await this.#file(owner, ref);
    const gated = await this.#gated(owner, file.id);
    const price = gated?.credits ?? 0;
    const jobId = gated?.releaseId.startsWith('j_') ? gated.releaseId : (ref.job_id ?? null);
    const free = async (released_at = new Date().toISOString()) => ({
      job_id: jobId,
      credits: 0,
      price,
      // Kazi's credits are Kazi's: none of this account's are told.
      balance: kazi ? null : await this.#hooks.balance(owner),
      released_at,
      file,
    });
    // Kazi's own plans say who pays through Kazi, so this account's plan plays no part there.
    if (!gated || (!kazi && (await this.#hooks.exempt(owner)))) return free();
    const known = await this.#released(owner, gated.releaseId);
    if (known) return free(known.released_at);
    if (kazi && pay?.left !== undefined && pay.left < price) throw kaziShort(price, pay.left);
    const spent = kazi
      ? { balance: null }
      : earned
        ? { balance: await this.#hooks.balance(owner) }
        : await this.#spend(owner, gated);
    // The ledger spent once under its ref; Kazi charges what the result says, so only the
    // release that stood says a price.
    const record = await this.#record(owner, gated, via);
    if (kazi && record.stood && pay) charge(pay, price);
    return {
      job_id: jobId,
      credits: earned || (kazi && !record.stood) ? 0 : price,
      price,
      balance: spent.balance,
      released_at: record.released_at,
      file,
    };
  }

  /** Spends a release's price from the owner's credits; refused when they have too few. */
  async #spend(owner: string, gated: Gated): Promise<{ balance: number | null }> {
    const price = gated.credits;
    const left = await this.#hooks.balance(owner);
    if (left !== null && left < price) {
      throw new CfError(
        'quota_exceeded',
        `Removing the watermark from this file uses ${credits(price)}; this account has ${credits(left)}`,
        {
          hint: 'The file still plays and is shared with the cuttingfloor watermark (page_url; no download), and editing and exports keep working. Tell the user the watermark can be removed once their account has the credits',
          detail: { price, credits_left: left },
        },
      );
    }
    return this.#hooks.spend(owner, `${gated.releaseId}-release`, price, 'export.release');
  }

  /**
   * The owner's file a link id names (an export job `j_…` or a media `m_…`), with its name, or
   * undefined when the id is not the owner's or the file has gone.
   */
  async lookup(owner: string, id: string): Promise<{ id: string; name: string } | undefined> {
    const ref = refOf(id);
    if (!ref) return undefined;
    try {
      return await this.#file(owner, ref);
    } catch (error) {
      if (error instanceof CfError && error.code === 'not_found') return undefined;
      throw error;
    }
  }

  /** The signed file a release names: an export's output, or a media's own file. */
  async #file(
    owner: string,
    ref: { job_id?: string | undefined; media_id?: string | undefined },
  ): Promise<{ id: string; name: string }> {
    const rt = this.#rt;
    const gone = (what: string) =>
      new CfError('not_found', `${what} is not here any more, or was never made`, {
        hint: 'Exports are kept 7 days. Export the timeline again (or make it again) for a new file, then release that',
      });
    if (ref.media_id) {
      const record = await rt.media.find(owner, ref.media_id);
      if (!record?.file || record.status !== 'ready') throw gone(`Media ${ref.media_id}`);
      return { id: record.media_id, name: record.name };
    }
    const id = ref.job_id ?? '';
    const job = await rt.jobs.store.get(id, owner);
    if (!job) throw gone(`Job ${id}`);
    const made = (job.result?.structuredContent as { media_id?: string } | undefined)?.media_id;
    if (made && !(await rt.outputs.file(owner, id))) return this.#file(owner, { media_id: made });
    const name = await rt.outputs.file(owner, id, (n) => !n.startsWith(MARKED_PREFIX));
    if (!name) throw gone(`The file of job ${id}`);
    return { id, name };
  }

  #after(createdAt: string | undefined): boolean {
    return Boolean(createdAt) && Date.parse(createdAt ?? '') >= this.#from;
  }

  /** An export has the watermark when its file is a picture. */
  #gatedExport(job: Job, output: { created_at: string }): Gated | undefined {
    const result = job.result?.structuredContent as
      | { mime_type?: string; duration_seconds?: number }
      | undefined;
    if (!PICTURE.test(result?.mime_type ?? '') || !this.#after(output.created_at)) return undefined;
    return priced(job.id, result?.mime_type ?? '', result?.duration_seconds, output.created_at);
  }

  /** A media has the watermark when an export, a create.* job or a still made its picture. */
  #gatedMedia(record: MediaRecord): Gated | undefined {
    const source = record.source;
    if (!this.#after(record.created_at) || !record.file || !record.probe) return undefined;
    if (record.probe.kind !== 'video' && record.probe.kind !== 'image') return undefined;
    let releaseId: string;
    if ('job' in source) releaseId = source.job;
    else if ('created' in source) releaseId = source.job_id ?? record.media_id;
    else if ('still' in source) releaseId = record.media_id;
    else return undefined;
    const mime = record.probe.mime ?? (record.probe.kind === 'image' ? 'image/png' : 'video/mp4');
    return priced(releaseId, mime, record.probe.duration, record.created_at);
  }
}

function priced(
  releaseId: string,
  mime: string,
  seconds: number | null | undefined,
  createdAt: string,
): Gated {
  const still = mime.startsWith('image/') && mime !== 'image/gif';
  const length = still ? null : seconds;
  return {
    releaseId,
    credits: cleanCopyCredits(length),
    minutes: cleanCopyMinutes(length),
    createdAt,
  };
}

/** Adds a release to what a Kazi request charges, and takes it from the credits it has left. */
function charge(pay: KaziPay, price: number): void {
  pay.charged += price;
  if (pay.left !== undefined) pay.left -= price;
}

/** A release through Kazi that the person's Kazi credits don't cover. */
function kaziShort(price: number, left: number): CfError {
  return new CfError(
    'quota_exceeded',
    `Removing the watermark from this file uses ${credits(price)}; the user has ${credits(left)}`,
    {
      hint: 'The file still plays and is shared with the cuttingfloor watermark (page_url; no download), and editing keeps working. Tell the user the watermark can be removed once they have the credits',
      detail: { price, credits_left: left },
    },
  );
}

/** A file Kazi made whose price is more than the person's Kazi credits, in words. */
function kaziShortNote(price: number, left: number): string {
  return `This is the review copy, with watermark (cuttingfloor's logo on the picture): the copy without watermark uses ${credits(price)} and the user has ${credits(left)}. export.release removes the watermark once they have the credits.`;
}

/** A file Kazi made that was handed over as the review copy, read again, in words. */
function kaziReviewNote(price: number): string {
  return `This is the review copy, with watermark (cuttingfloor's logo on the picture): export.release removes the watermark for ${credits(price)}.`;
}

function credits(n: number): string {
  return `${n} credit${n === 1 ? '' : 's'}`;
}

/**
 * The final copy's link beside a signed download (/outputs/… → /final/…, same signature): opening
 * it releases the file (its release_credits, once), then downloads the clean file.
 */
export function finalLink(url: string): string | undefined {
  const u = new URL(url);
  if (!u.pathname.startsWith('/outputs/')) return undefined;
  u.pathname = `/final/${u.pathname.slice('/outputs/'.length)}`;
  return u.href;
}

/**
 * A watermarked file in words, for the agent and whichever part of a result its host shows it
 * (some show only the structured result): ask the user which copy they want, the final copy
 * without watermark first with its price and their credits, then the free review copy.
 */
export function watermarkNote(
  price: number,
  left: number | null | undefined,
  final = false,
): string {
  const short = typeof left === 'number' && left < price;
  const has =
    left === undefined
      ? ''
      : left === null
        ? '; their account has no credit cap'
        : `; they have ${credits(left)}${short ? ', too few' : ''}`;
  const review =
    "Review copy, with watermark (cuttingfloor's logo on the picture): free, no download; it plays in the player and on page_url, its page where they watch it and share it for discussion";
  if (final)
    return `Ask the user which copy they want, and give them that link. Final copy, without watermark (no QA required): final_url, ${credits(price)} once${has}${
      short ? ', so final_url shows how to get more' : ''
    }. ${review}; check it against their request with the QA skill before sending it.`;
  return `This is the review copy, with watermark (cuttingfloor's logo on the picture), free. Final copy, without watermark: ${credits(price)}${has}. ${
    short
      ? 'Until then it plays and is shared on page_url, with no download.'
      : 'Ask the user whether they want the final copy; export.release removes the watermark when they do.'
  }`;
}

/** What a link id names for a release: a media (`m_…`) or an export job (`j_…`). */
export function refOf(id: string): { media_id: string } | { job_id: string } | undefined {
  if (/^m_[A-Za-z0-9_-]+$/.test(id)) return { media_id: id };
  if (/^j_[A-Za-z0-9_-]+$/.test(id)) return { job_id: id };
  return undefined;
}
