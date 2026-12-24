---
name: duckduckgo-search
description: Search the web without an API key, returning clean structured titles, URLs, and snippets.
---
# URL-Based Web Search

`web_search` fetches `https://html.duckduckgo.com/html/?q=...` directly and reads
the results from the page. If DuckDuckGo blocks the request or finds nothing, it
tries Bing's results page, then the Marginalia search API. Results that do not
match the query are dropped, and an engine that blocks us is skipped for ten
minutes.

## Guidelines
- Call `web_search` with concise, specific queries (spaces replaced with `+` or `%20` under the hood).
- For time-sensitive queries, append terms like `past day`, `past week`, or `past month`.
- When a result looks promising and needs full context, follow up with `read_web_page` on the target URL.
- If a Brave or Tavily API key is configured in Settings, `web_search` uses that API first and only falls back to the engines above when it fails or is unset.
- If `web_search` fails because the engines blocked it, say so. Never report that as "nothing found".
