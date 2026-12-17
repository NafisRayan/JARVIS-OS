const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const q = "Nafis rayan";
const enc = encodeURIComponent(q);

async function dump(name, url, opts) {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }, ...opts, signal: AbortSignal.timeout(12000) });
    const text = await res.text();
    console.log(`===== ${name}: ${res.status} len=${text.length} ct=${res.headers.get("content-type")}`);
    console.log(text.slice(0, 600).replace(/\s+/g, " "));
    console.log("");
  } catch (e) { console.log(`===== ${name}: ERROR ${e.message.slice(0,120)}`); }
}

await dump("bing rss", `https://www.bing.com/search?q=${enc}&format=rss&mkt=en-US`);
await dump("searx.be", `https://searx.be/search?q=${enc}&format=json`);
await dump("baresearch", `https://baresearch.org/search?q=${enc}&format=json`);
await dump("startpage", `https://www.startpage.com/sp/search?query=${enc}`);
