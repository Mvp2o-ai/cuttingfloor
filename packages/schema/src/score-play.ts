import * as z from 'zod/v4';
import { ScoreId } from './ids.ts';
import { NativeView } from './native-view.ts';

// score.play: a score playing live, in a loop, in a view that follows its edits. The view (and any
// app) follows the score through the feed, a signed link that answers the latest version of the
// score's track: each edit, by the agent or in the view, moves the track to a new score_id.

export const ScorePlayInput = z.object({
  score_id: ScoreId.describe('The score to play; the view follows every later edit of it'),
});
export type ScorePlayInput = z.infer<typeof ScorePlayInput>;

export const ScorePlayResult = z.object({
  score_id: ScoreId,
  track_id: ScoreId.describe(
    'The score its chain of edits started from: every version of this music has this track',
  ),
  feed: z
    .object({
      url: z.string().describe('GET: the latest version of the track as it plays (see ScoreFeed)'),
      expires_at: z
        .string()
        .describe('ISO time the link stops answering; score.play again for a new one'),
    })
    .describe('For apps and the view; nothing for you to open'),
  page_url: z.string().describe('The same player in a browser, for the user'),
  native_view: NativeView,
});
export type ScorePlayResult = z.infer<typeof ScorePlayResult>;

/**
 * What a feed link answers: the latest version of a track, as the engine plays it. ETag is the
 * score_id; a request with If-None-Match of the same answers 304. version changes when this shape
 * (project included) changes in a way that breaks a reader; an added field does not change it.
 */
export const ScoreFeed = z.object({
  version: z.literal(1),
  track_id: ScoreId,
  score_id: ScoreId,
  revision: z
    .number()
    .int()
    .positive()
    .describe('How many versions the track has had; grows by one each edit'),
  updated_at: z.string(),
  expires_at: z.string().describe('When this link stops answering'),
  name: z.string().describe("The score's name"),
  parts: z
    .array(
      z.object({
        part_id: z.string(),
        name: z.string(),
        gain_db: z.number(),
        pan: z.number(),
        mute: z.boolean(),
        solo: z.boolean(),
      }),
    )
    .describe(
      "Every part of the score as the mixer shows it; the project's tracks are those that sound, by part_id",
    ),
  loop: z
    .object({
      from_beats: z.number(),
      until_beats: z.number(),
      from_seconds: z.number(),
      until_seconds: z.number(),
    })
    .describe('What plays in a loop: the whole score, from its first beat to its end'),
  bars: z.array(z.number()).describe('Seconds from the loop start of each bar line in the loop'),
  project: z
    .record(z.string(), z.unknown())
    .describe(
      "The engine's render project for the loop (cf-music's input: tracks with devices, notes and clips, sends, master, automation; every time in seconds from the loop start). A clip's or a sampler's file is a media id in media.",
    ),
  instruments: z
    .record(
      z.string(),
      z.object({
        zones_url: z
          .string()
          .optional()
          .describe(
            "A sampled instrument or kit: its zones.json, each zone's FLAC at file_url. Under this link: they answer while it does, only for instruments its latest version plays, and are never to be stored (no-store): keep decoded audio in memory",
          ),
        synth: z
          .record(z.string(), z.unknown())
          .optional()
          .describe(
            "A synth preset: the synth params it plays with (the device's own params are not used)",
          ),
      }),
    )
    .describe("The engine's named instruments the project plays, by device name"),
  media: z
    .record(z.string(), z.object({ url: z.string(), duration: z.number() }))
    .describe('Media the project plays, as FLAC, by media id'),
});
export type ScoreFeed = z.infer<typeof ScoreFeed>;
