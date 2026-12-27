// The pool's alerts reach Ken by text message through Twilio's REST API, as one-mcp's model
// alerts do. One line: the subject and its first fact. The scaler sends each alert once
// (`pool_alerts`), logs it and shows it at /healthz/pool whether or not the text goes.

/** Twilio's API, unless a test serves one. */
const TWILIO = 'https://api.twilio.com/2010-04-01';
/** Two SMS segments at most. */
const MAX_CHARS = 300;

export interface SmsEnv {
  TWILIO_ACCOUNT_SID?: string | undefined;
  TWILIO_AUTH_TOKEN?: string | undefined;
  TWILIO_MESSAGING_FROM?: string | undefined;
  CUTTINGFLOOR_ALERT_SMS_TO?: string | undefined;
}

/** The scaler's alert sender, or undefined when any of the four settings is missing. */
export function smsAlerts(
  env: SmsEnv,
  base = TWILIO,
): ((alert: { subject: string; lines: string[] }) => Promise<void>) | undefined {
  const sid = env.TWILIO_ACCOUNT_SID?.trim();
  const token = env.TWILIO_AUTH_TOKEN?.trim();
  const from = env.TWILIO_MESSAGING_FROM?.trim();
  const to = env.CUTTINGFLOOR_ALERT_SMS_TO?.trim();
  if (!sid || !token || !from || !to) return undefined;
  return async ({ subject, lines }) => {
    const text = `cuttingfloor render pool: ${subject}. ${lines[0] ?? ''}`.trim();
    const res = await fetch(`${base}/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        From: from,
        To: to,
        Body: text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS - 1)}…` : text,
      }).toString(),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`Twilio ${res.status}: ${(await res.text()).slice(0, 200)}`);
  };
}
