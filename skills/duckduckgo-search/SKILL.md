---
name: duckduckgo-search
description: Search the web without an API key, returning clean structured titles, URLs, and snippets.
---
# URL-Based Web Search

Search engines hard-wall direct server-side fetches (DDG answers every
endpoint with an anti-bot challenge), so `web_search` loads each engine's HTML
results page through a keyless rendering proxy (`r.jina.ai`) that renders it
like a real browser. The system is platform agnostic: any engine's results URL
(DDG html, DDG lite, Mojeek, Brave, …) is scraped by the same generic parser;
sources are tried in order until one returns hits.

## Guidelines
- Call `web_search` with concise, specific queries (spaces replaced with `+` or `%20` under the hood).
- For time-sensitive queries, append terms like `past day`, `past week`, or `past month`.
- When a result looks promising and needs full context, follow up with `read_web_page` on the target URL.
- If a Brave or Tavily API key is configured in Settings, `web_search` uses that API first and only falls back to the URL system when it fails or is unset.
