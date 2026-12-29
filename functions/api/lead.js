// Mobetta Sites — website preview request endpoint (Cloudflare Pages Function).
// Route: POST /api/lead
//
// 1. Validates the request.
// 2. Saves the lead in the LEADS KV namespace (key: lead:<id>).
// 3. Emails Joseph through Cloudflare Email Service when CF_EMAIL_TOKEN is set.
//
// Cloudflare Pages bindings and secrets (Settings -> Bindings / Variables and Secrets):
//   LEADS            KV namespace binding (stores the requests for /admin)
//   ADMIN_PASSCODE   secret passcode for /admin
//   CF_EMAIL_TOKEN   optional secret API token with "Email Sending: Edit" (turns on email alerts)
//   CF_ACCOUNT_ID    optional Cloudflare account id (defaults to the joemobetta.com account)
//   LEAD_FROM_EMAIL  optional sender on the onboarded Email Service domain (default leads@joemobetta.com)
//   LEAD_TO_EMAIL    optional verified destination address (default joseph@joemobetta.com)

const DEFAULT_ACCOUNT_ID = "7f1a9995c01f690e0a9b6cc285ee0418";
const DEFAULT_FROM_EMAIL = "leads@joemobetta.com";
const DEFAULT_TO_EMAIL = "joseph@joemobetta.com";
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

function emailAccepted(data) {
  if (!data || data.success !== true) return false;
  const result = data.result || {};
  const accepted = [].concat(result.delivered || [], result.queued || []);
  return accepted.length > 0;
}

async function notifyJoseph(env, lead) {
  const cfToken = String((env && env.CF_EMAIL_TOKEN) || "").trim();
  if (!cfToken) return "not_configured";

  const accountId = String((env && env.CF_ACCOUNT_ID) || DEFAULT_ACCOUNT_ID).trim();
  const to = String((env && env.LEAD_TO_EMAIL) || DEFAULT_TO_EMAIL).trim();
  const from = String((env && env.LEAD_FROM_EMAIL) || DEFAULT_FROM_EMAIL).trim();

  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/email/sending/send`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfToken}`
        },
        body: JSON.stringify({
          from: { address: from, name: "Mobetta Sites requests" },
          to,
          reply_to: lead.email,
          subject: oneLine("Free preview request: " + lead.business + " — " + lead.city, 180),
          text: buildEmailText(lead)
        }),
        signal: AbortSignal.timeout(8000)
      }
    );
    let data = null;
    try {
      data = await res.json();
    } catch (_) {
      data = null;
    }
    if (res.ok && emailAccepted(data)) return "sent";
    console.error("Mobetta Sites email notification failed", lead.id, res.status);
  } catch (err) {
    console.error("Mobetta Sites email notification error", lead.id, err && err.message);
  }
  return "failed";
}

async function saveLead(env, lead) {
  const kv = env && env.LEADS;
  if (!kv || typeof kv.put !== "function") return false;
  try {
    await kv.put(`lead:${lead.id}`, JSON.stringify(lead));
    return true;
  } catch (err) {
    console.error("Mobetta Sites lead save failed", err && err.message);
    return false;
  }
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
    const id = now.getTime().toString(36) + "-" + crypto.randomUUID().slice(0, 8);
    const lead = {
      id,
      business,
      what,
      city,
      phone,
      email,
      services: services || "",
      currentSite: currentSite || "",
      done: false,
      createdAt: now.toISOString()
    };

    const saved = await saveLead(env, lead);
    const emailStatus = await notifyJoseph(env, lead);

    // Email always tries; the lead is saved when LEADS is bound. The visitor
    // also gets a ready-to-send email draft in their own mail app.
    return json({ ok: true, id, saved, email: emailStatus });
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
