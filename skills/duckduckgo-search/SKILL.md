---
name: duckduckgo-search
description: Search the web via DuckDuckGo's HTML endpoint without an API key, returning clean structured titles, URLs, and snippets.
---
# DuckDuckGo Search

Use DuckDuckGo's `/html/` endpoint (`https://html.duckduckgo.com/html/?q=...`) for keyless web searches.

## Guidelines
- Call `web_search` with concise, specific queries (spaces replaced with `+` or `%20` under the hood).
- For time-sensitive queries, append terms like `past day`, `past week`, or `past month`.
- When a result looks promising and needs full context, follow up with `read_web_page` on the target URL.
- If a Brave or Tavily API key is configured in Settings, `web_search` uses that first and falls back to DuckDuckGo HTML automatically.
