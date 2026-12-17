const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const q = "Nafis rayan";
const enc = encodeURIComponent(q);

async function probe(name, url, opts, check) {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }, ...opts, signal: AbortSignal.timeout(12000) });
    const text = await res.text();
    const ok = check(res.status, text);
    console.log(`${name}: status=${res.status} len=${text.length} usable=${ok}`);
    if (ok) {
      // show first result-ish snippet
      const m = /https?:\/\/[^\s"'<>\\]+/.exec(text);
      console.log("   sample:", m?.[0]?.slice(0, 100));
    } else if (text.length < 3000) console.log("   body:", text.slice(0, 200).replace(/\s+/g, " "));
  } catch (e) { console.log(`${name}: ERROR ${e.message.slice(0, 120)}`); }
}

// SearXNG public instances with JSON format enabled
for (const host of ["searx.be", "search.inetol.net", "priv.au", "searx.tiekoetter.com", "baresearch.org"]) {
  await probe(`searx ${host}`, `https://${host}/search?q=${enc}&format=json`, { headers: { "User-Agent": UA, Accept: "application/json" } }, (s, t) => { try { const j = JSON.parse(t); return s === 200 && Array.isArray(j.results) && j.results.length > 0; } catch { return false; } });
}
// Qwant API
await probe("qwant api", `https://api.qwant.com/v3/search/web?q=${enc}&count=10&locale=en_US&offset=0&device=desktop`, { headers: { "User-Agent": UA, Accept: "application/json", Referer: "https://www.qwant.com/" } }, (s, t) => { try { const j = JSON.parse(t); return s === 200 && j?.data?.result?.items?.length > 0; } catch { return false; } });
// Mojeek HTML (own index)
await probe("mojeek html", `https://www.mojeek.com/search?q=${enc}`, {}, (s, t) => s === 200 && /<a[^>]+class="ob"/.test(t) || /<h2>/.test(t) && /results\. found/.test(t));
// Ecosia HTML (Bing-backed)
await probe("ecosia html", `https://www.ecosia.org/search?q=${enc}`, {}, (s, t) => s === 200 && /data-test-id="result-link"|result__link/.test(t));
// Bing HTML
await probe("bing html", `https://www.bing.com/search?q=${enc}&format=rss`, { headers: { "User-Agent": UA } }, (s, t) => s === 200 && t.includes("<item>"));
// Startpage
await probe("startpage", `https://www.startpage.com/sp/search?query=${enc}`, {}, (s, t) => s === 200 && /wgl_result|result-link/.test(t));
