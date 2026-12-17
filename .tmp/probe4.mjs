const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
for (const q of ["Nafis rayan", "latest AI news"]) {
  const res = await fetch(`https://www.bing.com/search?q=${encodeURIComponent(q)}&format=rss&mkt=en-US`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12000) });
  const xml = await res.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  console.log(`q="${q}" status=${res.status} items=${items.length}`);
  if (items[0]) console.log("  item0:", items[0].replace(/\s+/g, " ").slice(0, 420));
}
