// Mobetta Sites — website preview request endpoint (Cloudflare Pages Function).
// Route: POST /api/lead
//
// 1. Validates the request.
// 2. Saves the lead in Supabase table public.mobetta_site_leads
//    (project iiefwegbnvqcerkzciin, the Kindred project).
// 3. Sends Joseph an alert email through Resend when RESEND_API_KEY is set.
//
// Cloudflare Pages variables and secrets (Settings -> Variables and Secrets -> Production):
//   SUPABASE_SERVICE_ROLE_KEY  secret: service role key of Supabase project iiefwegbnvqcerkzciin
//   SUPABASE_URL               optional: defaults to https://iiefwegbnvqcerkzciin.supabase.co
//   RESEND_API_KEY             secret: Resend API key for the verified joemobetta.com domain
//   LEAD_FROM_EMAIL            optional: defaults to "Mobetta Sites <leads@joemobetta.com>"
//   LEAD_TO_EMAIL              optional: defaults to joseph@joemobetta.com
//   ADMIN_PASSCODE             secret: used by /api/admin (already set)

const DEFAULT_SUPABASE_URL = "https://iiefwegbnvqcerkzciin.supabase.co";
const DEFAULT_FROM_EMAIL = "Mobetta Sites <leads@joemobetta.com>";
const DEFAULT_TO_EMAIL = "joseph@joemobetta.com";
const TABLE = "mobetta_site_leads";
const MAX_BODY_BYTES = 64 * 1024;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function badRequest(error, field) {
  const body = { ok: false, error };
  if (field) body.field = field;
  return json(body, 400);
}

function cleanText(value, max) {
  if (typeof value !== "string") return "";
  const text = value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  return text.length > max ? text.slice(0, max + 1) : text;
}

function oneLine(value, max) {
  return String(value || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function formatCentral(date) {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      dateStyle: "medium",
      timeStyle: "short"
    }).format(date);
  } catch (_) {
    return date.toISOString();
  }
}

function buildEmailText(lead) {
  return [
    "New free website preview request from Mobetta Sites",
    "",
    "Business name: " + lead.business,
    "What they do: " + lead.what,
    "City or town: " + lead.city,
    "Phone: " + lead.phone,
    "Email: " + lead.email,
    "Services: " + (lead.services || "Not listed yet"),
    "Current website: " + (lead.currentSite || "None"),
    "",
    "Logo and photos: customer sends them after approving the preview.",
    "Submitted: " + formatCentral(new Date(lead.createdAt)),
    "",
    "Lead ID: " + lead.id,
    "All requests: /admin (enter ADMIN_PASSCODE)"
  ].join("\n");
}

function supabaseConfig(env) {
  const url = String((env && env.SUPABASE_URL) || DEFAULT_SUPABASE_URL).trim().replace(/\/+$/, "");
  const key = String((env && (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY)) || "").trim();
  return { url, key };
}

async function saveLead(env, lead) {
  const { url, key } = supabaseConfig(env);
  if (!key) return { saved: false, id: null, reason: "not_configured" };

  try {
    const res = await fetch(url + "/rest/v1/" + TABLE, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        Prefer: "return=representation"
      },
      body: JSON.stringify({
        business: lead.business,
        city: lead.city,
        phone: lead.phone,
        email: lead.email,
        services: lead.services,
        current_site: lead.currentSite,
        message: lead.what,
        status: "new"
      }),
      signal: AbortSignal.timeout(8000)
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      console.error("Mobetta Sites lead save failed", res.status, data && data.message ? String(data.message).slice(0, 200) : "");
      return { saved: false, id: null, reason: "http_" + res.status };
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) return { saved: false, id: null, reason: "no_row" };
    return { saved: true, id: row.id, createdAt: row.created_at || lead.createdAt };
  } catch (err) {
    console.error("Mobetta Sites lead save error", err && err.message);
    return { saved: false, id: null, reason: "network" };
  }
}

async function sendAlert(env, lead) {
  const key = String((env && env.RESEND_API_KEY) || "").trim();
  if (!key) return "not_configured";

  const to = String((env && env.LEAD_TO_EMAIL) || DEFAULT_TO_EMAIL).trim();
  const from = String((env && env.LEAD_FROM_EMAIL) || DEFAULT_FROM_EMAIL).trim();

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: lead.email,
        subject: oneLine("Free preview request: " + lead.business + " — " + lead.city, 180),
        text: buildEmailText(lead)
      }),
      signal: AbortSignal.timeout(8000)
    });
    const data = await res.json().catch(() => null);
    const sentId = data && (data.id || (data.data && data.data.id));
    if (res.ok && sentId) return "sent";
    console.error("Mobetta Sites alert email failed", res.status, data && data.message ? String(data.message).slice(0, 200) : "");
  } catch (err) {
    console.error("Mobetta Sites alert email error", err && err.message);
  }
  return "failed";
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return json({ ok: false, error: "Request is too large." }, 413);
    }

    let body;
    try {
      body = await request.json();
    } catch (_) {
      return badRequest("Invalid request.");
    }
    if (!body || typeof body !== "object") return badRequest("Invalid request.");

    // Honeypot and speed trap: bots get a normal reply and nothing is stored.
    const startedAt = Number(body._ts || 0);
    const honeypot = String(body._hp || "").trim();
    if (honeypot !== "" || !Number.isFinite(startedAt) || startedAt <= 0 || Date.now() - startedAt < 1000) {
      return json({ ok: true, id: null });
    }

    const business = cleanText(body.business, 120);
    const what = cleanText(body.what, 500);
    const city = cleanText(body.city, 100);
    const phone = cleanText(body.phone, 30);
    const email = cleanText(body.email, 254).toLowerCase();
    const services = cleanText(body.services, 1000);
    const currentSite = oneLine(body.currentSite, 200);

    if (!business || business.length > 120) return badRequest("Enter your business name.", "business");
    if (!what || what.length > 500) return badRequest("Tell us what you do (500 characters max).", "what");
    if (!city || city.length > 100) return badRequest("Enter your city or town.", "city");
    const digits = phone.replace(/\D/g, "");
    if (!/^[0-9+(). \-xX]+$/.test(phone) || phone.length > 30 || digits.length < 7) {
      return badRequest("Enter a valid phone number.", "phone");
    }
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return badRequest("Enter a valid email address.", "email");
    }
    if (services.length > 1000) return badRequest("Services are too long (1000 characters max).", "services");

    const now = new Date();
    const lead = {
      id: null,
      business,
      what,
      city,
      phone,
      email,
      services: services || "",
      currentSite: currentSite || "",
      createdAt: now.toISOString()
    };

    const saveResult = await saveLead(env, lead);
    if (saveResult.saved) lead.id = saveResult.id;

    // The alert email still tries if the database save failed, so Joseph hears
    // about the lead. The visitor also gets a ready-to-send email draft.
    const emailStatus = await sendAlert(env, lead);

    if (!saveResult.saved) {
      return json(
        { ok: false, error: "We could not save your request online. Please email or call Joseph.", saved: false, email: emailStatus },
        502
      );
    }

    return json({ ok: true, id: saveResult.id, saved: true, email: emailStatus });
  } catch (err) {
    console.error("Mobetta Sites lead endpoint error", err && err.stack ? err.stack : err);
    return json({ ok: false, error: "We could not save your request. Please email or call Joseph." }, 500);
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
