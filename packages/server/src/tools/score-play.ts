import { ScorePlayInput, ScorePlayResult } from '@cuttingfloor/schema';
import { guard, ok } from '../result.ts';
import { openLive } from '../score-live.ts';
import type { ServerDeps, ToolHost } from '../tool-set.ts';

export const SCORE_PLAY_DESCRIPTION =
  "Play a score to the user live, in a loop, while you keep editing it: a chat app that displays this server's views opens a player beside the conversation (anywhere else page_url opens it in a browser), and every later edit of this score, yours with the score.* tools or a fader the user moves in the player, is heard in the loop that is playing, nothing rendered. The loop is the whole score and grows with it. A change to notes or parts comes in at the next bar line; a level, pan or device param at once. Open it once and keep editing the latest score_id; opening another of this server's views can take the player's place beside the chat. score.render still makes the file to download. Returns at once.";

export function registerScorePlayTool(server: ToolHost, deps: ServerDeps): void {
  server.registerTool(
    'score.play',
    {
      title: 'Play score live',
      description: SCORE_PLAY_DESCRIPTION,
      inputSchema: ScorePlayInput,
      outputSchema: ScorePlayResult,
      annotations: {
        title: 'Play score live',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    guard(async (args) => ok(await openLive(deps.runtime, deps.owner(), args.score_id))),
  );
}
