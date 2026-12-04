/**
 * DoH cloud gratuito per iPad:
 *  - blocca i domini appena registrati (Hagezi NRD) con connotazione adult/cam
 *  - inoltra tutto il resto a Control D Family (NSFW/gambling/proxy, no log, no cap)
 *
 * Il bloom filter viene aggiornato da GitHub Actions e letto da KV.
 * Nessun PC sempre acceso, nessun ricollegamento dell'iPad dopo la prima installazione.
 */

const SEEDS = [2166136261, 2654435761, 2246822519];
const UPSTREAM = "https://freedns.controld.com/family";

let cachedBloom = null;
let cachedAt = 0;

function fnv1a(str, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function decodeBase64(s) {
  const normalized = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function isBlocked(name, bloom) {
  if (!bloom || !name) return false;
  const bits = bloom.length * 8;
  const target = name.toLowerCase();
  for (const seed of SEEDS) {
    const bit = fnv1a(target, seed) % bits;
    if (((bloom[bit >>> 3] >>> (bit & 7)) & 1) === 0) return false;
  }
  return true;
}

function parseQuery(buf) {
  let pos = 12;
  const labels = [];
  while (pos < buf.length) {
    const len = buf[pos++];
    if (len === 0) break;
    if ((len & 0xc0) === 0xc0) {
      pos++;
      break;
    }
    labels.push(new TextDecoder().decode(buf.subarray(pos, pos + len)));
    pos += len;
  }
  return { name: labels.join("."), qEnd: Math.min(pos + 4, buf.length) };
}

function blockedResponse(query, qEnd) {
  const resp = new Uint8Array(qEnd);
  const view = new DataView(resp.buffer);
  const qid = new DataView(query.buffer, query.byteOffset, query.byteLength).getUint16(0);
  view.setUint16(0, qid);
  view.setUint16(2, 0x8183); // QR=1, RD=1, RA=1, rcode=3 (NXDOMAIN)
  view.setUint16(4, 1); // QDCOUNT
  view.setUint16(6, 0); // ANCOUNT
  view.setUint16(8, 0); // NSCOUNT
  view.setUint16(10, 0); // ARCOUNT
  resp.set(query.subarray(12, qEnd), 12);
  return new Response(resp, {
    headers: { "content-type": "application/dns-message" },
  });
}

async function getBloom(env) {
  const now = Date.now();
  if (cachedBloom && now - cachedAt < 5 * 60 * 1000) return cachedBloom;
  const raw = (await env.NRD_BLOOM.get("bloom"))?.trim();
  if (!raw) return null;
  cachedBloom = decodeBase64(raw);
  cachedAt = now;
  return cachedBloom;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return new Response("ok", { headers: { "content-type": "text/plain" } });
    }

    if (url.pathname === "/check" && url.searchParams.has("name")) {
      const name = url.searchParams.get("name");
      const bloom = await getBloom(env);
      return new Response(
        JSON.stringify({ name, blocked: isBlocked(name, bloom) }),
        { headers: { "content-type": "application/json" } }
      );
    }

    let query;
    if (request.method === "POST") {
      query = new Uint8Array(await request.arrayBuffer());
    } else if (request.method === "GET" && url.searchParams.has("dns")) {
      query = decodeBase64(url.searchParams.get("dns"));
    } else {
      return new Response("Use POST with application/dns-message", { status: 400 });
    }

    const { name, qEnd } = parseQuery(query);
    const bloom = await getBloom(env);
    if (isBlocked(name, bloom)) {
      return blockedResponse(query, qEnd);
    }

    const upstream = await fetch(UPSTREAM, {
      method: "POST",
      headers: {
        "content-type": "application/dns-message",
        accept: "application/dns-message",
      },
      body: query,
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { "content-type": "application/dns-message" },
    });
  },
};
