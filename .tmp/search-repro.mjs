const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const q = "Nafis rayan";
const enc = encodeURIComponent(q).replace(/%20/g, "+");

async function probe(name, url, opts) {
  try {
    const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(12000) });
    const text = await res.text();
    const hasResults = /result__a|result-snippet|uddg=/.test(text);
    const anomaly = /anomaly|captcha|unfortunately|botnet|blocked/i.test(text);
    console.log(`${name}: status=${res.status} len=${text.length} results=${hasResults} anomaly=${anomaly}`);
    if (!hasResults && text.length < 2000) console.log("  body:", text.slice(0, 400).replace(/\n/g, " "));
    if (anomaly) console.log("  head:", text.slice(0, 300).replace(/\n/g, " "));
    return { status: res.status, text };
  } catch (e) {
    console.log(`${name}: ERROR ${e.message}`);
    return { status: 0, text: "" };
  }
}

await probe("html GET ", `https://html.duckduckgo.com/html/?q=${enc}`, { headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "en-US,en;q=0.9" } });
await probe("lite GET  ", `https://lite.duckduckgo.com/lite/?q=${enc}`, { headers: { "User-Agent": UA } });
await probe("html POST ", "https://html.duckduckgo.com/html/", { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", Referer: "https://html.duckduckgo.com/" }, body: new URLSearchParams({ q }).toString() });
await probe("ddg-ia    ", `https://api.duckduckgo.com/?q=${enc}&format=json&no_html=1&skip_disambig=1`, { headers: { Accept: "application/json", "User-Agent": "JARVIS-OS/1.0" } });
