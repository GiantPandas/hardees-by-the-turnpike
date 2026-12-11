// Cloudflare Worker: tiny shared leaderboard store (KV-backed, no auth)
// Deploy: see server/README.md
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

async function readList(env) {
  const raw = await env.LEADERBOARD.get("top") || "[]";
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function rank(list) {
  return list
    .filter((e) => e && typeof e.score === "number")
    .sort((a, b) => b.score - a.score)
    .slice(0, 100);
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

    if (req.method === "GET") {
      const top = rank(await readList(env));
      return new Response(JSON.stringify(top), {
        headers: { ...CORS, "content-type": "application/json" },
      });
    }

    if (req.method === "POST") {
      let entry;
      try {
        entry = await req.json();
      } catch {
        return new Response("bad json", { status: 400, headers: CORS });
      }
      if (!entry || typeof entry.score !== "number" || !isFinite(entry.score)) {
        return new Response("bad entry", { status: 400, headers: CORS });
      }
      const list = await readList(env);
      list.push({
        name: String(entry.name || "DRIVER").slice(0, 12),
        score: Math.round(entry.score),
        time: Number(entry.time) || 0,
        misses: Number(entry.misses) || 0,
        date: Date.now(),
      });
      const ranked = rank(list);
      await env.LEADERBOARD.put("top", JSON.stringify(ranked));
      return new Response(JSON.stringify(ranked.slice(0, 10)), {
        headers: { ...CORS, "content-type": "application/json" },
      });
    }

    return new Response("not found", { status: 404, headers: CORS });
  },
};