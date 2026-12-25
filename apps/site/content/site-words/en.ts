import { ALLOW_ACCESS_SHOT, allowAccessNote, VIDEO_IN_CHAT, VIDEO_IN_LINK } from '../clients.ts';
import type { ConnectFacts, PricingFacts, WaysFacts } from './facts.ts';

// The words of /pricing, /connect, /how-to-connect and /demos in English. Every other language
// has the same shape (SiteWords is this object's type), so tsc refuses a missing line. Numbers,
// prices and addresses come in as facts; product and tool names stay as they are. The pricing
// words also build /pricing.md, /pricing.json and llms.txt (app/pricing.ts), and the connect and
// ways words their Markdown twins, so English is written once, here.

const pricing = (f: PricingFacts) => {
  const cleanPrice = `credits, priced by the video's length (a ${f.shortSeconds}-second Short is ${f.shortCredits} credit)`;
  const fromPack = `${f.smallest.price} for ${f.smallest.credits} credits`;
  const marked =
    'Every video, GIF or image you export is free with a cuttingfloor watermark: you watch it in the player beside your chat and on its own page, where you can share it for discussion. It downloads once the watermark is removed.';
  const neverMarked =
    'Audio (WAV, MP3, voiceovers), captions and transcripts, project files (SRT, VTT, FCPXML, OTIO, EDL) and your own uploads are never watermarked.';
  const kept = `On the hosted server, media and exports are kept ${f.keptDays} days, timelines ${f.timelineHours} hours after last use.`;
  return {
    cleanPrice,
    fromPack,
    /** The hosted plans' names and one-line notes. */
    plans: {
      free: { name: 'Free', note: 'Every tool, no card.' },
      credits: {
        name: 'Pay as you go',
        note: 'Buy credits when you need them. They never expire.',
      },
      enterprise: {
        name: 'Enterprise',
        note: 'Agents editing all day, for a team. Credits, seats and dedicated servers to suit.',
      },
    },
    freePrice: f.zero,
    freePer: 'no card',
    contactPrice: 'Talk to us',
    packPrice: `From ${f.smallest.price}`,
    packPer: `for ${f.smallest.credits} credits`,
    selfHosted: {
      name: 'Self-hosted',
      price: 'Free',
      note: `Open source under ${f.licence}. The same Docker image the hosted service runs, on your own machine: no watermark, no limits, no credits. Bring your own keys where a feature needs one.`,
      cta: 'Run it yourself',
    },
    startFree: 'Start free',
    emailUs: 'Email us',
    marks: { included: 'Included', not: 'Not included', key: 'Your own key' },
    rows: {
      price: {
        label: 'Price',
        selfHosted: 'Free',
        free: `${f.zero}, no card`,
        packs: `Packs from ${fromPack} to ${f.largest.price} for ${f.largest.credits}. No subscription`,
      },
      agreed: 'Agreed with us',
      making: {
        label: 'Making (edit, analyse, export, graphics, voiceover)',
        selfHosted: 'Free, no limits',
        hosted: 'Free, as much as you like',
      },
      downloads: {
        label: 'Exports',
        selfHosted: 'Unmarked, to download',
        hosted:
          'Watched and shared free with a cuttingfloor watermark; downloaded once it is removed',
      },
      removing: {
        label: 'Removing the watermark',
        selfHosted: 'Every file, no credits',
        hosted: `${cleanPrice}, once per export`,
      },
      credits: {
        label: 'Credits',
        selfHosted: 'None needed',
        free: `${f.free} when you sign up`,
        bought: 'As many as you buy; they never expire',
      },
      largest: {
        label: 'Largest export',
        selfHosted: 'Any size, including 4K',
        any: 'Any size',
        fourK: '4K (2160p)',
        capped: (side: number) => `${side}p; 4K not included`,
      },
      storage: {
        label: 'Storage held at once',
        selfHosted: 'Your own disk',
        none: 'No limit',
        tb: (n: number) => `${n} TB`,
        gb: (n: number) => `${n} GB`,
      },
      judgments: { label: `Visual judgments (${f.judgmentTools})`, hosted: 'Included, no key' },
      who: {
        label: 'Who runs the server',
        selfHosted: 'You, with Docker',
        hosted: 'We do',
        enterprise: 'We do, with dedicated servers to suit',
      },
    },
    /** What needs a key of your own, in content/facts.ts KEYS order. */
    keys: [
      {
        feature: 'Lip-sync (redraw a speaker’s mouth to new words)',
        hosted:
          'Your own sync. labs key, saved on your account page or sent as a header. sync. labs bills you per second.',
        selfHosted: 'Your own sync. labs key as SYNC_API_KEY.',
      },
      {
        feature:
          'Visual judgment: questions about frames, looking across a video, finding moments in plain words',
        hosted: 'Included. No key.',
        selfHosted: 'A TypeSafe key as TYPESAFE_API_KEY (typesafe.ai).',
      },
    ],
    everyPlan: [
      'Cut by what’s said: pauses, ums and retakes out, from the transcript',
      'Captions, with word-by-word highlights',
      'Voiceover with timed words',
      'Sound mixed to a loudness target, noise cleaned up, music under the voice',
      'Background removal and green screen',
      'Titles, animated text and motion graphics',
      'Vertical Shorts that follow faces',
      'Shaky footage stabilized, voice split from music',
      'Previews and frame checks, so your agent sees its own work',
      'Export to MP4, or hand off to Premiere, Final Cut or Resolve',
    ],
    everyPlanLead: `Every account, free included, has all ${f.toolCount} tools, and making is free. You pay only to remove the watermark.`,
    makingFree:
      'Making is free: import, edit, caption, analyse, export, and create motion graphics and voiceovers as much as you like. Retries cost nothing.',
    marked,
    neverMarked,
    /** The rest of the ledger of what a credit is, after making-free, marked and never-marked. */
    credit: {
      removing: `Removing the watermark costs ${cleanPrice} and gives you the file to download. The least is ${f.stepCredits} credit, a still image is ${f.stepCredits}, and 4K costs the same as HD. You pay once per export; every later download of it is clean.`,
      signUp: `A new account gets ${f.free} free credits when you sign up, with no card. After that, buy credits in packs when you need them, from ${fromPack}. They never expire, and there is no subscription.`,
      outOf: `Out of credits, everything keeps working: making, previews, and watching and sharing your exports with the watermark. Removing watermarks waits until you have credits again. We email you when you have fewer than ${f.low} left, and you can turn on automatic top-up so a pack is bought for you.`,
      selfHosted: 'Self-hosted has no credits and no watermark: no limits, on your own machine.',
    },
    keepFiles: `Download what you want to keep: download links last ${f.keptDays} days, and files are kept ${f.keptDays} days after you last use them.`,
    kept,
    faqs: [
      {
        q: 'Can I self-host for free?',
        a: `Yes. cuttingfloor is open source under ${f.licence} and runs in one Docker image, the same image the hosted service runs. Clone the repository and run docker compose up -d; your agent connects to ${f.localAddress}. On your own machine there are no credits and no watermark, no limits. Lip-sync needs your own sync. labs key and visual judgment needs a TypeSafe key; everything else runs in the image with no key.`,
      },
      {
        q: 'Do I need my own AI keys?',
        a: 'Hosted, only for lip-sync (create.lipsync), which uses your own sync. labs key: save it on your account page, where only its last four characters are shown, and sync. labs bills you per second. Transcripts, voiceover, cutouts, graphics and visual judgment are included. Self-hosted, lip-sync needs SYNC_API_KEY and visual judgment (judge.ask, media.analyze look, media.seek) needs TYPESAFE_API_KEY.',
      },
      {
        q: 'What happens when credits run out?',
        a: `Nothing stops. Making, previews and exports keep working, and you can still watch your exports and share them for discussion with the cuttingfloor watermark. Removing watermarks, and downloading the clean file, waits until you have credits again; buy more on your account page. You are never charged for anything but the packs you buy. We email you when you have fewer than ${f.low} credits left; turn on automatic top-up and a pack of your choice is bought for you instead.`,
      },
      {
        q: 'How much do credits cost?',
        a: `${f.packs.map((p) => `${p.price} for ${p.credits} credits (${p.perCredit} each)`).join(', ')}. Bigger packs cost less a credit. Bought credits never expire.`,
      },
      {
        q: 'What is a credit?',
        a: `Credits remove the watermark from an export. The price depends on the video's length and is shown on each video before you pay: a ${f.shortSeconds}-second Short is ${f.shortCredits} credit, a still image ${f.stepCredits}, and 4K costs the same as HD. You pay once per export; every later download of it is clean. Making the video costs nothing.`,
      },
      {
        q: 'What does the cuttingfloor watermark look like?',
        a: `${marked} The watermark is a light "Cutting Floor AI" that stays in the top corner, so the video is easy to watch, check and share; a video also ends on a few seconds of our end card, with a code that opens its page. ${neverMarked}`,
      },
      {
        q: 'Is there a subscription to cancel?',
        a: 'No. You buy credits in packs when you want them, and nothing renews. Automatic top-up is off unless you turn it on, and you can turn it off any time on your account page. Unused credits from a pack bought in the last 14 days are refunded on request. Payments are by Stripe.',
      },
      {
        q: 'Is it free to try?',
        a: `Yes. Making is free on every account, with no card: every tool, exports up to ${f.freeShortSide}p and ${f.freeStorageGb} GB of storage, and every export, with a cuttingfloor watermark, to watch and share for discussion. A new account gets ${f.free} credits when you sign up, for removing watermarks. Or watch the live demo first, with no sign-up.`,
      },
    ],
    /** The /pricing page's own words. */
    page: {
      title: 'Pricing: make for free, pay only to remove the watermark, no subscription',
      description: `cuttingfloor, the video editing MCP server: making is free, every tool, no card, and every export plays and is shared for discussion free with a cuttingfloor watermark. Removing the watermark, for the file to download, costs ${cleanPrice}; credit packs from ${fromPack} never expire, with no subscription. Enterprise by agreement; free to self-host, with no watermark (open source, ${f.licence}).`,
      crumb: 'Pricing',
      label: 'Pricing',
      h1: 'Make for free. Pay only to remove the watermark.',
      lede: `Editing, exports, graphics and voiceovers cost nothing, retries included. Every export plays free with a cuttingfloor watermark, and you can share it for discussion; removing the watermark, for the file to download, costs ${cleanPrice}.`,
      ledeEm: `${f.free} credits when you sign up, then packs from ${fromPack}. They never expire and there is no subscription. Or run it yourself, free, with no watermark.`,
      selfCta: 'Run it yourself, free',
      share: {
        label: '01 / Share',
        h2: 'Share it before you pay.',
        lede: 'Send the watermarked copy to the people whose say you need, with the documents behind it, free. They watch it on its page, and Kazi, an AI that has watched your video and read your files, answers their questions, even when you are not there.',
        caption: 'Share for discussion, explained · 1:03',
      },
      packs: {
        label: '02 / Credits',
        h2: 'Buy what you take.',
        lede: "Credits remove the watermark, priced by each video's length. Packs, bought on your account page. Bigger packs cost less a credit. Turn on automatic top-up and you never run out.",
        cols: ['Pack', 'Credits', 'A credit'],
        credits: (n: string) => `${n} credits`,
      },
      plans: {
        label: '03 / Ways to run it',
        h2: 'Pick one.',
        cols: ['Option', 'Price', 'For', 'Start'],
      },
      every: {
        label: '04 / Everyone',
        h2: 'What you get.',
        foot: 'All of it, tool by tool:',
        features: 'Features',
      },
      compare: {
        label: '05 / Limits',
        h2: 'What differs.',
        lede: 'The watermark, credits, size and storage. Your first pack lifts the free storage limit. Prices in US dollars.',
        caption: 'What each option includes. Self-hosted is free; hosted prices in USD.',
        feature: 'Feature',
        stripe: 'Payments by Stripe; nothing renews.',
        terms: 'Terms',
        refunds: 'Refunds',
      },
      credits: { label: '06 / Credits', h2: 'What a credit is.' },
      keys: {
        label: '07 / Keys',
        h2: 'What needs your own key.',
        lede: 'Only these. Everything else runs on the server with no key, hosted or self-hosted.',
        cols: ['Feature', 'Tools', 'Hosted', 'Self-hosted'],
      },
      self: {
        label: '08 / Self-hosted',
        h2: 'Self-hosted · Free',
        body: `cuttingfloor is open source under ${f.licence}. It runs in one Docker image (${f.image}), the same image the hosted service runs. You run it on your own machine, with no watermark, no limits and no credits, and bring your own keys for lip-sync and visual judgment (the table above).`,
        connects: 'Your agent then connects to',
        setup: 'The whole setup:',
        setupLink: 'self-hosting cuttingfloor',
        source: 'Source:',
      },
      faq: {
        label: '09 / Questions',
        h2: 'Asked.',
        more: 'Something else?',
        asPage: 'This page as',
        or: 'or',
      },
    },
  };
};

const connect = (f: ConnectFacts) => ({
  title: 'Connect cuttingfloor to Kazi, Claude, ChatGPT, Codex, Cursor and more',
  description:
    'cuttingfloor gives the AI agent you already use real video editing tools. Stay in Kazi, Claude, ChatGPT, Codex, Cursor or any MCP app, add one server address and sign in. Steps for each app.',
  lead: 'cuttingfloor isn’t another editor with AI inside. It gives the agent you already use the tools to edit video. Stay where you are, add one server address and sign in.',
  leadEm: 'One address works in every app below, and your app opens the sign-in for you.',
  crumb: 'Connect',
  label: 'Connect your agent',
  h1: 'Keep your agent. Add the editing.',
  jump: 'Three ways in: apps, REST, MCP',
  checked: 'Steps checked',
  checkedAfter: 'against each app’s own help pages',
  apps: { label: '00 / Your app', h2: 'Which one do you use?', aria: 'Pick your app' },
  how: {
    label: 'How it works',
    h2: 'Your agent edits. You watch.',
    steps: [
      {
        title: 'You ask your agent.',
        text: 'In the app you already use, say what you want: “Cut the pauses, add big captions, make it vertical.”',
      },
      {
        title: 'It calls the tools.',
        text: 'Your agent imports the footage, reads the transcript and makes each cut, caption and mix, even the music, with cuttingfloor’s editing tools.',
      },
      {
        title: 'Every edit comes back with a preview.',
        text: 'Each edit returns a new version of the timeline and a picture of it, so your agent sees what it made and fixes what’s off. Earlier versions stay. When it’s right, it exports an MP4 and gives you the link.',
      },
      { title: 'You keep what you want.', text: f.keepFiles },
    ],
  },
  faq: { label: 'Questions', h2: 'Asked.' },
  faqs: [
    {
      q: 'Do I need to sign in to use cuttingfloor?',
      a: 'Yes. Your AI app can see cuttingfloor’s list of tools before you sign in, which the MCP standard allows (it is the same list for everyone and does nothing by itself), so Claude may say the server didn’t ask for sign-in. Every tool still needs your cuttingfloor sign-in, with OAuth: nothing is edited, made or exported until you sign in.',
    },
    {
      q: 'How do I use Claude to edit video?',
      a: `Add cuttingfloor as a custom connector: on claude.ai open Plugins, click Add, choose Add custom connector and paste ${f.mcpUrl}. Choose OAuth, turn on Sign in when needed (under Other options, …) and click Add. Then ask for the edit in a chat or a Cowork task. In Claude Code, run claude mcp add --transport http cuttingfloor ${f.mcpUrl}, then /mcp to sign in.`,
    },
    {
      q: 'Can ChatGPT edit video?',
      a: `Yes, with cuttingfloor added as a plugin, on ChatGPT Plus, Pro or a work plan (not the free plan; no developer mode needed). Open chatgpt.com/plugins, click Add, choose Add custom MCP server and paste ${f.mcpUrl} (Authentication is already OAuth), then sign in on the cuttingfloor page. Then type @cuttingfloor in a chat or a ChatGPT Work task.`,
    },
    {
      q: 'Is there a video editing MCP server for Codex?',
      a: `cuttingfloor is one. Run codex mcp add cuttingfloor --url ${f.mcpUrl}, then codex mcp login cuttingfloor to sign in. The Codex CLI, the IDE extension and the ChatGPT desktop app share the same settings, so adding it once covers all three.`,
    },
    {
      q: 'Do I have to install anything?',
      a: 'No. The editing and rendering run on our servers, and your agent connects to one address. If you’d rather run it on your own computer, it’s free and open source: see Run it yourself.',
    },
    {
      q: 'Can a script use it without a browser sign-in?',
      a: 'Yes. Make a key on your account page (it starts with cf_) and have the script send it as Authorization: Bearer cf_… to the same address.',
    },
    {
      q: 'Is there a REST API and an OpenAPI spec?',
      a: `Yes. Every tool is also plain HTTP: POST ${f.apiUrl}/v1/<tool> with its arguments as JSON and a key from your account page as Authorization: Bearer cf_…. The OpenAPI spec at ${f.apiUrl}/openapi.json describes every tool, so code generators and API clients can read it.`,
    },
  ],
  end: {
    start: 'Start free',
    self: 'Run it yourself',
    demos: 'Watch it edit',
    skills: 'Skills',
  },
  /** One app's section. */
  client: {
    srName: ': how to connect cuttingfloor',
    helpPage: (name: string) => `${name}’s own help page`,
  },
  /** The note for apps that sign in through localhost. */
  allow: {
    note: allowAccessNote,
    why: 'Why?',
    more: 'You can read more in the',
    spec: 'MCP spec',
    seen: 'What you’ll see.',
    seenFor: (name: string) =>
      `What you’ll see, shown for Codex: ${name}’s name appears in its place.`,
    shotAlt: ALLOW_ACCESS_SHOT.alt,
  },
  /** The last step of every app: how the video gets in. */
  videoInChat: VIDEO_IN_CHAT,
  videoInLink: VIDEO_IN_LINK,
});

const ways = (f: WaysFacts) => ({
  title: 'How to connect cuttingfloor: AI apps, REST API and code execution',
  description:
    'Edit video in the AI app you already use (Kazi, ChatGPT, Claude Cowork, Codex or your own), or build on the API: REST calls from your app’s backend, or code an LLM runs in a sandbox.',
  /** Each way's card by its id: name, tag, text, its links' words in order, its snippet's label. */
  ways: {
    kazi: {
      name: 'Kazi',
      tag: 'Fastest start',
      text: 'Our own AI agent, on your phone or computer. It opens with a sample clip and edits it on cuttingfloor. Nothing to set up.',
      links: ['Try it live, free', 'How it works'],
    },
    chatgpt: {
      name: 'ChatGPT',
      text: 'Add cuttingfloor to ChatGPT once, then ask for the edit in a chat: “cut the pauses out of this”.',
      links: ['Set it up'],
    },
    'claude-cowork': {
      name: 'Claude Cowork',
      text: 'Give Claude your footage and what you want made. It works through the edit as a task while you get on with other things.',
      links: ['Set it up'],
    },
    codex: {
      name: 'Codex',
      text: 'In the Codex app, on the command line or in your code editor: one line adds cuttingfloor, and you sign in once.',
      links: ['Set it up'],
    },
    'your-app': {
      name: 'Your own AI app',
      text: 'Claude, Cursor, VS Code, Goose or any app that takes an MCP server. Paste one address and the app opens the sign-in for you.',
      links: ['Pick your app'],
      snippet: 'The address',
    },
    rest: {
      name: 'REST API in your app',
      tag: 'For your app’s backend',
      text: `Call cuttingfloor from your own product like any other web service: your backend sends POST ${f.apiUrl}/v1/<tool> with the arguments as JSON and gets the result back as JSON, with real HTTP status codes when a call is refused. Long work (imports, renders, exports) answers at once with a job_id that job.get waits on. The OpenAPI spec feeds code generators and API clients.`,
      links: ['Make an API key', 'OpenAPI spec'],
      snippet: 'A first call',
    },
    'code-execution': {
      name: 'Code execution',
      tag: 'Most efficient for LLMs',
      text: `An LLM writes code that calls the same API from a sandbox, and chains many edits in one run instead of spending a turn on each tool call. It reads only the tools it needs rather than loading every tool’s schema, and keeps big results in variables instead of its context. The sandbox only has to reach ${f.apiUrl} with your key.`,
      links: ['Make an API key', 'OpenAPI spec'],
      snippet: 'In the sandbox (Python)',
    },
  } as Record<
    string,
    { name: string; tag?: string; text: string; links: string[]; snippet?: string }
  >,
  /** The engineers' guides' link words, in BUILDER_GUIDES order. */
  guides: [
    'Add video editing to your app',
    'Build your own video editor',
    'Vibe code a video editor',
  ],
  faqs: [
    {
      q: 'Is there a REST API and an OpenAPI spec?',
      a: `Yes. Every editing tool is one REST call, one to one with the MCP tools: POST ${f.apiUrl}/v1/<tool> with its arguments as JSON and a key from your account page as Authorization: Bearer cf_…. It runs the same tool code as MCP, with the same checks, credits and results. The OpenAPI 3.1 spec at ${f.apiUrl}/openapi.json describes every tool, and new tools appear there the day they ship.`,
    },
    {
      q: 'Can I build my own app on cuttingfloor?',
      a: 'Yes. Your backend calls the REST API with a key from your account page, so your users never need a cuttingfloor account. Every call acts as your account and uses its credits. Editing is free; a finished export comes as a watermarked review copy and a clean copy that spends credits once, when it is first opened or released with export.release.',
    },
    {
      q: 'Can an LLM call it from code execution?',
      a: `Yes. Code running in any sandbox that can reach ${f.apiUrl} calls POST /v1/<tool> with your key. The model chains many edits in one run, reads only the tools it needs from the OpenAPI spec, and keeps large results in variables instead of its context, which costs far fewer tokens and turns than calling tools one at a time.`,
    },
    {
      q: 'How do long jobs and errors work?',
      a: 'Imports, analysis, renders and exports answer at once with a job_id. POST /v1/job.get with {"job_id": "…", "wait_seconds": 30} waits up to 30 seconds for it to finish, and a finished job gives its result and signed download links. A refused call answers with an HTTP error status and {code, message, hint}; the hint says what to do instead. Every edit returns a new timeline_id, and older ones stay valid.',
    },
    {
      q: 'How long are files kept?',
      a: `${f.kept} Download links last ${f.keptDays} days, so store the finished files you want to keep on your side.`,
    },
    {
      q: 'Can I run it on my own servers?',
      a: 'Yes. cuttingfloor is open source and ships as one Docker image, the same server as the hosted one, REST API and OpenAPI spec included. See Run it yourself (/self-host).',
    },
  ],
  /** The /how-to-connect page's own words. */
  page: {
    crumb: 'How to connect',
    label: 'How to connect',
    h1: 'Three ways in. One editor.',
    lede: 'Make videos in the AI app you already use, or build on the API: from your app’s backend, or from code an LLM runs.',
    ledeEm: 'Pick the one that fits you; they all edit the same way.',
    jumpCreators: 'I make videos',
    jumpBuilders: 'I build with code',
    creators: {
      label: 'Creators, students, marketers',
      h2: 'I make videos.',
      lede: 'Use the AI app you already have. You sign in once: no keys, no code.',
    },
    builders: {
      label: 'Engineers and builders',
      tag: 'Recommended for engineers and builders',
      h2: 'I build with code.',
      lede: 'One REST API, two ways to call it: from your app’s backend like any web service, or from code an LLM runs in a sandbox. Either way it takes an API key from your account page, acts as your account and uses its credits.',
      guides: 'Guides:',
    },
    questions: { label: 'Engineers ask', h2: 'Questions.' },
    end: {
      start: 'Start free',
      keys: 'Your API keys',
      setup: 'Setup for every app',
      self: 'Run it yourself',
    },
    /** The picture of the three ways in: each source's title and line, the video's word, the caption. */
    graphic: {
      sources: [
        { title: 'AI apps', sub: 'Kazi · ChatGPT · Claude · Codex' },
        { title: 'Your app', sub: 'REST · POST /v1/<tool>' },
        { title: 'Code execution', sub: 'an LLM’s code, one run' },
      ],
      video: 'your video',
      caption:
        'Three ways in, one editor: an AI app, your app’s REST calls or code an LLM runs each send the edit to cuttingfloor, which builds the timeline and gives back the finished video.',
    },
  },
});

const demos = {
  title: 'Live AI video editing demo, free: Kazi, Claude and ChatGPT edit over MCP',
  description:
    'Try a live AI video edit in your browser, free and with no sign-up: Kazi gives Big Buck Bunny a happier ending on cuttingfloor. Then see creators’ own Kazi, Claude or ChatGPT edit real clips, before and after, every step.',
  crumb: 'Demos',
  real: {
    label: 'Real footage',
    h2: 'Or watch real creators’ edits.',
    lede: 'Each one is a real clip edited by a creator’s own agent with cuttingfloor connected: what they asked for, every step the agent took, and the video before and after.',
  },
  before: 'Before',
  after: 'After',
  /** The live demo at the top. */
  live: {
    videoName: 'Live demo: an AI agent gives Big Buck Bunny a happier ending',
    videoDescription:
      'Kazi, an AI agent, edits the end of Big Buck Bunny over the cuttingfloor video editing MCP server: it finds the final scene, builds a happier-ending animation over it and exports the video. Try it live, free, with no sign-up.',
    label: 'Live demo · Kazi',
    h1: 'Watch an agent edit a video, live.',
    lede: 'One click opens Kazi in your browser. It takes the last minute of Big Buck Bunny, gives it a happier ending with an animation over the final scene, and plays you the finished video. Each step shows up as it runs.',
    facts: ['Free', 'A few minutes', 'No sign-up, nothing to install'],
    go: 'Start the live demo',
    keepGoing:
      'Want to keep going? Kazi then asks for your email: sign up free to keep the chat and edit your own footage.',
    oneWay:
      'Kazi is just one way in. cuttingfloor is an MCP server, so ChatGPT, Claude, Codex or any MCP app connects to it directly, with the same tools:',
    connectYours: 'connect yours',
    whatIsMcp: 'what is MCP?',
    steps: [
      'Opens the last minute of Big Buck Bunny',
      'Finds the final scene',
      'Builds a happier-ending animation over it',
      'Exports the video',
      'Plays it for you in the chat',
    ],
    caption:
      'The end of a real run. Kazi designs the ending each time, so yours will differ a little. Big Buck Bunny © Blender Foundation,',
  },
};

export const EN = { pricing, connect, ways, demos };
