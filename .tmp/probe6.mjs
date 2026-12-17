const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const queries = ["Dipankar Bala", "who is Dipankar Bala", "Dipankar Bala", "\"Dipankar Bala\"", "Dipankar Bala Bangladesh", "Dipankar Bala LinkedIn"];
for (const q of queries) {
  const t = Date.now();
  try {
    const res = await fetch(`https://www.bing.com/search?q=${encodeURIComponent(q)}&format=rss&mkt=en-US`, { headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml;q=0.9,*/*;q=0.8", "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(12000) });
    const xml = await res.text();
    const n = (xml.match(/<item>/g) ?? []).length;
    console.log(`${q.padEnd(28)} status=${res.status} items=${n} ${Date.now()-t}ms`);
  } catch (e) { console.log(`${q.padEnd(28)} ERROR ${e.message.slice(0,60)}`); }
}
