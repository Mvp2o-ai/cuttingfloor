import {
  ProgressResult,
  ProgressSetInput,
  ProgressStartInput,
  ProgressStartResult,
} from '@cuttingfloor/schema';
import { setProgress, startProgress } from '../progress.ts';
import { guard, ok } from '../result.ts';
import type { ServerDeps, ToolHost } from '../tool-set.ts';

/** Minutes without an update after which the meter's view steps back into the chat. */
export const PROGRESS_STALE_MINUTES = 3;

export const PROGRESS_START_DESCRIPTION = `Show the user a progress meter for something you make over many calls (a song, an edit): a chat app that displays this server's views shows it beside the conversation, with the title, the message and the percent. The percent is yours to estimate; progress.set moves the meter and opens no view of its own, so one meter follows the whole build, and only 100 ends it: a meter not set to 100 before your answer still shows its last percent as if the work were going on. The meter steps back into the chat by itself at 100, or after ${PROGRESS_STALE_MINUTES} minutes with no update, and the user can send it back any time. It takes the place beside the chat from a view of this server already there (the live player); any view opened after it takes the place from it. Returns at once a progress_id.`;

export const PROGRESS_SET_DESCRIPTION =
  'Move a meter from progress.start: new words and percent, shown at once in its view; opens no view of its own. 100 ends it (the meter shows done and steps back into the chat); until then the user reads the work as still going on, so the build is not finished for them before 100. Returns at once.';

export function registerProgressTools(server: ToolHost, deps: ServerDeps): void {
  server.registerTool(
    'progress.start',
    {
      title: 'Show progress',
      description: PROGRESS_START_DESCRIPTION,
      inputSchema: ProgressStartInput,
      outputSchema: ProgressStartResult,
      annotations: {
        title: 'Show progress',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    guard(async (args) => ok(await startProgress(deps.runtime, deps.owner(), args))),
  );
  server.registerTool(
    'progress.set',
    {
      title: 'Move progress',
      description: PROGRESS_SET_DESCRIPTION,
      inputSchema: ProgressSetInput,
      outputSchema: ProgressResult,
      annotations: {
        title: 'Move progress',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    guard(async (args) => ok(await setProgress(deps.runtime, deps.owner(), args))),
  );
}
