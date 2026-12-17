const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
for (const q of ["Dipankar Bala", "who is Dipankar Bala", "Dipankar Bala software engineer"]) {
  const res = await fetch(`https://www.bing.com/search?q=${encodeURIComponent(q)}&format=rss&mkt=en-US`, { headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml;q=0.9,*/*;q=0.8", "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(12000) });
  const xml = await res.text();
  const items = xml.match(/<item>([\s\S]*?)<\/item>/g) ?? [];
  console.log(`q="${q}" status=${res.status} len=${xml.length} items=${items.length}`);
  if (items[0]) console.log("  item0:", items[0].replace(/\s+/g, " ").slice(0, 200));
  else console.log("  head:", xml.slice(0, 250).replace(/\s+/g, " "));
}
