// DoH su Netlify Functions: blocca NRD (Hagezi) via bloom filter in Netlify Blobs,
// inoltra il resto a Control D Family.

import { getStore } from "@netlify/blobs";

const SEEDS = [2166136261, 2654435761, 2246822519];
const UPSTREAM = "https://freedns.controld.com/family";

let cachedBloom = null;
let cachedAt = 0;

function fnv1a(value, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function decodeBase64(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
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
  const qid = new DataView(
    query.buffer,
    query.byteOffset,
    query.byteLength,
  ).getUint16(0);
  view.setUint16(0, qid);
  view.setUint16(2, 0x8183); // NXDOMAIN
  view.setUint16(4, 1);
  view.setUint16(6, 0);
  view.setUint16(8, 0);
  view.setUint16(10, 0);
  resp.set(query.subarray(12, qEnd), 12);
  return new Response(resp, {
    headers: { "content-type": "application/dns-message" },
  });
}

async function getBloom() {
  const now = Date.now();
  if (cachedBloom && now - cachedAt < 5 * 60 * 1000) return cachedBloom;
  const store = getStore("nrd");
  const value = await store.get("bloom", { type: "text" });
  if (!value) return null;
  cachedBloom = decodeBase64(value);
  cachedAt = now;
  return cachedBloom;
}

export default async (req, context) => {
  const url = new URL(req.url);

  if (url.pathname === "/health") {
    return new Response("ok", { headers: { "content-type": "text/plain" } });
  }

  if (url.pathname === "/check" && url.searchParams.has("name")) {
    const name = url.searchParams.get("name");
    const bloom = await getBloom();
    return new Response(
      JSON.stringify({ name, blocked: isBlocked(name, bloom) }),
      { headers: { "content-type": "application/json" } },
    );
  }

  if (url.pathname === "/admin/update" && req.method === "POST") {
    const token = process.env.ADMIN_TOKEN;
    if (!token || req.headers.get("authorization") !== `Bearer ${token}`) {
      return new Response("unauthorized", { status: 401 });
    }
    const body = (await req.text()).trim();
    const store = getStore("nrd");
    await store.set("bloom", body, { consistency: "strong" });
    cachedBloom = decodeBase64(body);
    cachedAt = Date.now();
    return new Response("updated", {
      headers: { "content-type": "text/plain" },
    });
  }

  let query;
  if (req.method === "POST") {
    query = new Uint8Array(await req.arrayBuffer());
  } else if (req.method === "GET" && url.searchParams.has("dns")) {
    query = decodeBase64(url.searchParams.get("dns"));
  } else {
    return new Response("Use POST with application/dns-message", {
      status: 400,
    });
  }

  const { name, qEnd } = parseQuery(query);
  const bloom = await getBloom();
  if (isBlocked(name, bloom)) return blockedResponse(query, qEnd);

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
};
