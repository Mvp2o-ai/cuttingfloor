---
name: connect-to-cuttingfloor-mcp
description: Connect cuttingfloor, the video editing MCP server at https://api.cuttingfloor.ai/mcp, to an AI app - ChatGPT, Claude, Codex, Claude Code, Cursor, Kazi or any app that takes a remote MCP server - and sign in. The person only has to ask their assistant to connect it; the assistant does the rest or walks them through their app's own current steps. Covers the address and transport (Streamable HTTP, OAuth sign-in), one-line commands for command-line agents, the phone apps (iPhone and Android), what the free credits are (3 on a new account, 25 on a Kazi account) and how to get more. Use when someone asks how to connect, add, install or set up cuttingfloor, says "connect to the cuttingfloor MCP", asks how to use it on their phone, or runs out of credits.
version: 1
type: playbook
source: system
author: Ken Wiltshire
---

# How to connect cuttingfloor

The whole setup, for the person, is one sentence to the assistant they already use: "Connect to the cuttingfloor MCP" (or "Hey Claude", "Hey ChatGPT", "Hey Codex, can you connect to cuttingfloor.ai's MCP?"). Everything below is for the assistant that hears it.

## When to use
- Someone asks to connect, add, install or set up cuttingfloor in an AI app.
- Someone wants to edit video by talking or typing on their phone.
- Someone has run out of credits, or asks how to get more.

## Prerequisites
- The MCP address: `https://api.cuttingfloor.ai/mcp` (Streamable HTTP; sign-in is OAuth, so no API key and no config beyond the address).
- An AI app that takes a remote MCP server, or none (then Kazi or the phone app, below).

## Steps
1. The assistant should add the server itself where it can. Command-line agents run one line and then sign in:
   - Claude Code: `claude mcp add --transport http cuttingfloor https://api.cuttingfloor.ai/mcp`, then `/mcp` to sign in.
   - Codex: `codex mcp add cuttingfloor --url https://api.cuttingfloor.ai/mcp`, then `codex mcp login cuttingfloor`.
   - Any other app with an MCP config file: an HTTP server named `cuttingfloor` with that URL.
2. The assistant should, where the person has to add it (ChatGPT, Claude on the web or desktop, Claude Cowork), give the steps its own app shows today, from its own knowledge or its vendor's help, with the address to paste. It is a custom connector (Claude) or a custom MCP server / app (ChatGPT), with OAuth. Menus move, so never recite another vendor's menus from memory as fact.
3. The assistant should have the person sign in on the page the first call opens. Signing in makes the cuttingfloor account; nothing is edited, made or exported before it. Before sign-in an app can already list the tools (the MCP standard allows it), so "it didn't ask me to sign in" is expected until a tool runs.
4. The assistant should expect, in Claude Code and Codex, that the sign-in page may warn about a redirect to an application on this machine. That is the agent's own sign-in listener on localhost and is expected; allow access. More: https://cuttingfloor.ai/sign-in-warning
5. The assistant should check the connection by calling a tool (`media.list` or `skills.search`). An answer means it works; a sign-in prompt means step 3 is not done.
6. The assistant should tell the person what it costs: making is free (edits, exports, motion graphics, voiceovers). Exports come with a watermark; the clean copy costs credits, priced by the video's length. A new account gets 3 free credits; no card, no time limit.
7. The assistant should point phone users to the CuttingfloorAI app, which edits by voice, signed in with the same email (same account, same credits). iPhone: https://apps.apple.com/app/id6832958273 · Android: https://play.google.com/store/apps/details?id=ai.cuttingfloor.app
8. The assistant should, when credits run low, name both ways to get more: buy a pack on the account page (https://cuttingfloor.ai/account; packs from $5, bigger packs cost less a credit), or use Kazi, our own AI agent on phone and computer, where cuttingfloor is already connected and a Kazi account starts with 25 free credits: https://app.apifunnel.ai/s/2XDlD9QfXx

## Decision table
| Situation | The assistant should |
|---|---|
| Command-line agent (Claude Code, Codex, Gemini CLI…) | Run the add command itself, then sign in (step 1). |
| ChatGPT | Walk them through adding a custom MCP server; a paid plan (Plus or above) is needed, and on a work or school workspace an admin first allows custom servers. |
| Claude (web, desktop, Cowork) | Walk them through adding a custom connector; on Team and Enterprise an owner adds it first. |
| ChatGPT or Claude phone app | They use what was added on the web but can't add it; add it on the web once, or use the CuttingfloorAI app or Kazi. |
| No AI app, or a free ChatGPT plan | Kazi (nothing to set up, 25 free credits) or the CuttingfloorAI phone app. |
| Tools listed but every call asks to sign in | Finish the OAuth sign-in (step 3). |
| Out of credits | A pack on the account page, or Kazi's 25 free credits (step 8). |
| Building an app or a script, not chatting | REST `/v1` with an API key from the account page: https://cuttingfloor.ai/how-to-connect |

## Required behavior
- The person is never asked for an API key, a config file or a terminal when their agent can do it or their app has a connector screen.
- The address is given exactly: `https://api.cuttingfloor.ai/mcp`.
- Another app's menus are not recited as fact; the steps come from that app's current help or the assistant's own app.
- Credits are stated as they are: making is free, clean copies cost credits, 3 free on a new account, 25 on a Kazi account, packs on the account page.
