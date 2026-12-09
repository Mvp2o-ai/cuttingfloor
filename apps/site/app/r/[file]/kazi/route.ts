import { track } from '@vercel/analytics/server';
import { withAuth } from '@workos-inc/authkit-nextjs';
import { cookies } from 'next/headers';
import { FROM_COOKIE } from '../../../from.tsx';
import { kaziLink } from '../../../kazi/link.ts';
import { KAZI_LINKS } from '../../../kazi.tsx';
import { FILE_ID, releaseOf } from '../../../lib/release.ts';

// "Or get it with Kazi" on a review copy's pages: the one-time link into Kazi, signed in with this
// same email, where their videos already are and a clean copy uses Kazi credits. Kazi's clean-copy
// share shows an export's file on arrival (its hand-off call takes the job_id) and removes the
// watermark only once they say yes; a file no export made opens the share without one. The file is found only
// on the signed-in viewer's own account (the release page signs them in first), so a shared link
// opens nothing for a stranger. Anything else goes back to the release page.
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const origin = new URL(request.url).origin;
  const back = (query = '') => Response.redirect(`${origin}/r/${file}${query}`, 303);
  if (!FILE_ID.test(file)) return Response.redirect(`${origin}/account`, 303);
  const { user } = await withAuth();
  if (!user) return back();
  const found = await releaseOf(user.id, file);
  if (!found.ok || !found.release.watermarked) return back();
  const url = await kaziLink(
    user.id,
    (await cookies()).get(FROM_COOKIE)?.value,
    { key: process.env.CUTTINGFLOOR_ACCOUNT_KEY, server: process.env.CUTTINGFLOOR_SERVER_URL },
    fetch,
    {
      share: KAZI_LINKS['clean-copy'],
      reason: 'clean-copy',
      ...(file.startsWith('j_') ? { arguments: { job_id: file } } : {}),
    },
  );
  await track(url ? 'Release: to Kazi' : 'Release: Kazi failed').catch(() => {});
  return url ? Response.redirect(url, 303) : back('?kazi=failed');
}
