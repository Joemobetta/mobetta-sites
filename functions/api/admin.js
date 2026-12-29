// Mobetta Sites — admin endpoint (Cloudflare Pages Function).
// Route: POST /api/admin   Body: { passcode, action: "list" | "update" | "delete", id?, done? }
//
// Needs two Cloudflare Pages settings:
//   ADMIN_PASSCODE   secret (the passcode Joseph types on /admin)
//   LEADS            KV namespace binding (same namespace used by /api/lead)

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

async function sha256Bytes(text) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

async function safeEqual(a, b) {
  const [ha, hb] = await Promise.all([sha256Bytes(String(a)), sha256Bytes(String(b))]);
  let diff = 0;
  for (let i = 0; i < ha.length; i += 1) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const expected = String((env && env.ADMIN_PASSCODE) || "").trim();
    if (!expected) {
      return json({ ok: false, error: "ADMIN_PASSCODE is not set on this deployment." }, 503);
    }

    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ ok: false, error: "Invalid request." }, 400);
    }
    if (!body || typeof body !== "object") return json({ ok: false, error: "Invalid request." }, 400);

    if (!(await safeEqual(String(body.passcode || ""), expected))) {
      return json({ ok: false, error: "Wrong passcode." }, 401);
    }

    const kv = env && env.LEADS;
    if (!kv || typeof kv.list !== "function") {
      return json({ ok: false, error: "The LEADS KV binding is not set on this deployment." }, 503);
    }

    const action = String(body.action || "list");

    if (action === "list") {
      const keys = [];
      let cursor;
      for (let page = 0; page < 20; page += 1) {
        const out = await kv.list({ prefix: "lead:", cursor, limit: 1000 });
        (out.keys || []).forEach((item) => keys.push(item.name));
        if (out.list_complete !== false || !out.cursor) break;
        cursor = out.cursor;
      }
      const rows = await Promise.all(keys.map((key) => kv.get(key, "json")));
      const leads = rows
        .filter((row) => row && typeof row === "object" && row.id)
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      return json({ ok: true, leads });
    }

    const id = String(body.id || "").trim();
    if (!/^[a-z0-9-]{4,64}$/i.test(id)) return json({ ok: false, error: "Invalid id." }, 400);
    const key = "lead:" + id;

    if (action === "update") {
      const lead = await kv.get(key, "json");
      if (!lead) return json({ ok: false, error: "Request not found." }, 404);
      lead.done = Boolean(body.done);
      await kv.put(key, JSON.stringify(lead));
      return json({ ok: true });
    }

    if (action === "delete") {
      const lead = await kv.get(key, "json");
      if (!lead) return json({ ok: false, error: "Request not found." }, 404);
      await kv.delete(key);
      return json({ ok: true });
    }

    return json({ ok: false, error: "Unknown action." }, 400);
  } catch (err) {
    console.error("Mobetta Sites admin endpoint error", err && err.stack ? err.stack : err);
    return json({ ok: false, error: "Server error." }, 500);
  }
}

export async function onRequestGet() {
  return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
    status: 405,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      Allow: "POST",
      "Cache-Control": "no-store"
    }
  });
}
