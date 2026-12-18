// A new ChatGPT chat or a new Claude chat with a request already typed in.
export const chatgptUrl = (ask: string) => `https://chatgpt.com/?q=${encodeURIComponent(ask)}`;
export const claudeUrl = (ask: string) => `https://claude.ai/new?q=${encodeURIComponent(ask)}`;
