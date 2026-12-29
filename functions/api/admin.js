// Mobetta Sites — admin endpoint (Cloudflare Pages Function).
// Route: POST /api/admin   Body: { passcode, action: "list" | "update" | "delete", id?, done? }
//
// Reads and writes Supabase table public.mobetta_site_leads in project
// iiefwegbnvqcerkzciin (the Kindred project) with the service role key.
//
// Needs these Cloudflare Pages settings (Production):
//   ADMIN_PASSCODE             secret (the passcode Joseph types on /admin)
//   SUPABASE_SERVICE_ROLE_KEY  secret (service role key of project iiefwegbnvqcerkzciin)
//   SUPABASE_URL               optional: defaults to https://iiefwegbnvqcerkzciin.supabase.co

const DEFAULT_SUPABASE_URL = "https://iiefwegbnvqcerkzciin.supabase.co";
const TABLE = "mobetta_site_leads";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function supabaseConfig(env) {
  const url = String((env && env.SUPABASE_URL) || DEFAULT_SUPABASE_URL).trim().replace(/\/+$/, "");
  const key = String((env && (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY)) || "").trim();
  return { url, key };
}

async function supabaseRequest(env, path, options) {
  const { url, key } = supabaseConfig(env);
  const res = await fetch(url + "/rest/v1/" + TABLE + path, Object.assign({
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json"
    },
    signal: AbortSignal.timeout(8000)
  }, options || {}));
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

function rowToLead(row) {
  const status = String((row && row.status) || "new").toLowerCase();
  return {
    id: row.id,
    name: row.name || "",
    business: row.business || "",
    what: row.message || "",
    city: row.city || "",
    phone: row.phone || "",
    email: row.email || "",
    services: row.services || "",
    currentSite: row.current_site || "",
    status,
    done: status !== "new",
    createdAt: row.created_at || ""
  };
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

    const { key } = supabaseConfig(env);
    if (!key) {
      return json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not set on this deployment." }, 503);
    }

    const action = String(body.action || "list");

    if (action === "list") {
      const out = await supabaseRequest(
        env,
        "?select=id,name,business,city,phone,email,services,current_site,message,status,created_at&order=created_at.desc&limit=1000",
        { method: "GET" }
      );
      if (!out.ok || !Array.isArray(out.data)) {
        console.error("Mobetta Sites admin list failed", out.status);
        return json({ ok: false, error: "Could not load requests from Supabase." }, 502);
      }
      return json({ ok: true, leads: out.data.map(rowToLead) });
    }

    const id = String(body.id || "").trim();
    if (!UUID_RE.test(id)) return json({ ok: false, error: "Invalid id." }, 400);
    const filter = "?id=eq." + encodeURIComponent(id);

    if (action === "update") {
      const status = body.done ? "done" : "new";
      const cfg = supabaseConfig(env);
      const out = await supabaseRequest(env, filter, {
        method: "PATCH",
        headers: {
          apikey: cfg.key,
          Authorization: "Bearer " + cfg.key,
          "Content-Type": "application/json",
          Prefer: "return=representation"
        },
        body: JSON.stringify({ status })
      });
      if (!out.ok) {
        console.error("Mobetta Sites admin update failed", out.status);
        return json({ ok: false, error: "Could not update the request." }, 502);
      }
      if (!Array.isArray(out.data) || out.data.length === 0) {
        return json({ ok: false, error: "Request not found." }, 404);
      }
      return json({ ok: true });
    }

    if (action === "delete") {
      const cfg = supabaseConfig(env);
      const out = await supabaseRequest(env, filter, {
        method: "DELETE",
        headers: {
          apikey: cfg.key,
          Authorization: "Bearer " + cfg.key,
          Prefer: "return=representation"
        }
      });
      if (!out.ok) {
        console.error("Mobetta Sites admin delete failed", out.status);
        return json({ ok: false, error: "Could not delete the request." }, 502);
      }
      if (!Array.isArray(out.data) || out.data.length === 0) {
        return json({ ok: false, error: "Request not found." }, 404);
      }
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
