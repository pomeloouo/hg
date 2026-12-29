// 小柚事業報價：每 10 分鐘把 Google 試算表複製到 Cloudflare，網頁從 /api/sheet/<名稱> 讀
// 改價照舊改試算表；試算表換網址時，這裡和 main.html、sale.html 的 SHEET_URLS 要一起改
const PUB = "https://docs.google.com/spreadsheets/d/e/";
const SHEETS = {
  newPhone: [PUB + "2PACX-1vTZ-eyYXj7ugRKnEY0_a0XigyUf6Mtn44nvu6p19qcJxA_rBmwYeCVAqqMUvJek-Q/pub?output=csv"],
  usedPhone: [PUB + "2PACX-1vTgYLobnsGF8DqZSa0Sb0oDtGP3jyvnbW7CL_lxAIImdJoeDpxTqlaghv8zlBjdrA/pub?output=csv"],
  appliance: [PUB + "2PACX-1vQl2U0C56wcQXQ15UJdb5_6Hx2_sy6ufuHyQbRJDCgyIhxSEMcyMWKvHOS2AoB5IQ/pub?output=csv"],
  simDate: [PUB + "2PACX-1vQER5pl-OrWVmZlMV_DuqVEqoN40wlKMJsPidb1EK6YpmTsJYtV-NWOgI1GjGryfHIDrxzKJUfo3One/pub?output=csv"],
  promo: [
    PUB + "2PACX-1vSuo6fcQrgM_5SjxdrpO0cv7Sc-zsMd0IXGO7VbOwLR7yFfzCo7efGdWRAIjLoq847ArcDhu6Unm0RX/pub?output=csv",
    "https://docs.google.com/spreadsheets/d/1VN6GLgcG7lJxeyfpP6jAeqjwlAeT4mAdL9JS7KTjHIY/gviz/tq?tqx=out:csv",
  ],
};
async function pull(key) {
  for (const url of SHEETS[key]) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      const t = r.ok ? await r.text() : "";
      if (t.trim() && !/^\s*</.test(t)) return t;   // 空白或回傳網頁都視為失敗，不覆蓋上一版
    } catch (e) {}
  }
  return null;
}
async function sync(env, key) {
  const [now, old] = await Promise.all([pull(key), env.QUOTES.get(key)]);
  if (now === null) { console.warn("試算表讀取失敗，保留上一版", key); return old; }
  if (now !== old) await env.QUOTES.put(key, now, { metadata: { at: new Date().toISOString() } });   // 有變才寫，省額度
  return now;
}
export default {
  async scheduled(ctrl, env) { await Promise.all(Object.keys(SHEETS).map(k => sync(env, k))); },
  async fetch(req, env) {
    const u = new URL(req.url), m = u.pathname.match(/^\/api\/sheet\/(\w+)$/);
    if (!m || !Object.hasOwn(SHEETS, m[1])) return new Response("Not found", { status: 404 });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const { value, metadata } = await env.QUOTES.getWithMetadata(m[1]);
    const text = value ?? await sync(env, m[1]);
    if (text === null) return new Response("暫時沒有報價資料", { status: 503 });
    return new Response(text, { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "x-updated-at": metadata?.at || "" } });
  },
};
