// Multi-tenant order-record SaaS -- Cloudflare Worker + D1 + R2, the same
// real hosted stack Xapi itself runs on, not a static site or a local
// SQLite file. Every row is scoped by org_id (:orgId in the URL) so this
// serves more than one atelier from one deployment; a placeholder org_id
// is fine to start with, ownership of the actual account/domain moves to
// the real business once real identity exists, same non-negotiable as
// every other proposal in this engagement.
//
// Fields mirror the order-record proposal's own paper-template fields
// plus its two explicitly-added ones (enquiry channel, event date):
// bride name, contact, enquiry channel, measurements, price, delivery
// date, event date, notes, reference photo.

// Gated behind Basic Auth until a real client's identity is confirmed --
// same reasoning as web-presence.html/bridal-dress-website: no unauthenticated
// public write access to live storage for a business that isn't confirmed yet.
function checkAuth(request, env) {
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Basic ")) return false;
  let decoded;
  try {
    decoded = atob(header.slice(6));
  } catch {
    return false;
  }
  const sep = decoded.indexOf(":");
  if (sep === -1) return false;
  return decoded.slice(0, sep) === env.ACCESS_USER && decoded.slice(sep + 1) === env.ACCESS_PASS;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function formHtml(orgId) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>New order &middot; ${escapeHtml(orgId)}</title>
<style>
  :root { --paper: #f6f2ea; --card: #fff; --ink: #231f1a; --muted: #8a7f6c; --rule: #e6ddcd; --accent: #b5652c; }
  * { box-sizing: border-box; } body { margin: 0; background: var(--paper); color: var(--ink); font: 16px/1.5 -apple-system, sans-serif; padding: 24px; }
  form { max-width: 440px; margin: 0 auto; background: var(--card); border: 1px solid var(--rule); border-radius: 14px; padding: 24px; display: flex; flex-direction: column; gap: 14px; }
  h1 { font-size: 18px; margin: 0 0 4px; } label { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; display: block; margin-bottom: 4px; }
  input, textarea { width: 100%; padding: 10px 12px; border: 1px solid var(--rule); border-radius: 8px; font-size: 15px; font-family: inherit; }
  button { padding: 12px; border: none; border-radius: 8px; background: var(--accent); color: #fff; font-weight: 600; font-size: 15px; cursor: pointer; }
  a { color: var(--accent); font-size: 13px; }
</style></head><body>
<form action="/${encodeURIComponent(orgId)}/orders" method="post" enctype="multipart/form-data">
  <h1>New order</h1>
  <div><label>Bride's name</label><input name="bride_name" required></div>
  <div><label>Contact</label><input name="contact"></div>
  <div><label>How did the enquiry arrive?</label><input name="enquiry_channel" placeholder="Instagram, WhatsApp, Viber, referral, walk-in"></div>
  <div><label>Measurements (optional notes)</label><textarea name="measurements" rows="2"></textarea></div>
  <div><label>Price</label><input name="price"></div>
  <div><label>Delivery date</label><input name="delivery_date" type="date"></div>
  <div><label>Wedding / event date</label><input name="event_date" type="date"></div>
  <div><label>Reference photo</label><input name="photo" type="file" accept="image/*"></div>
  <div><label>Notes</label><textarea name="notes" rows="2"></textarea></div>
  <button type="submit">Save order</button>
  <a href="/${encodeURIComponent(orgId)}/orders">View all orders</a> &middot; <a href="/${encodeURIComponent(orgId)}/orders/export.csv">Export CSV</a>
</form>
</body></html>`;
}

function listHtml(orgId, rows) {
  const trs = rows
    .map(
      (r) =>
        `<tr><td>${r.id}</td><td>${escapeHtml(r.bride_name)}</td><td>${escapeHtml(r.enquiry_channel)}</td><td>${escapeHtml(r.price)}</td><td>${escapeHtml(r.delivery_date)}</td><td>${escapeHtml(r.event_date)}</td><td>${r.photo_key ? `<a href="/${encodeURIComponent(orgId)}/photos/${encodeURIComponent(r.photo_key)}" target="_blank">view</a>` : "—"}</td><td>${escapeHtml(r.created_at)}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Orders &middot; ${escapeHtml(orgId)}</title>
  <style>body{font:14px sans-serif;padding:24px;background:#f6f2ea;}table{width:100%;border-collapse:collapse;background:#fff;}td,th{padding:8px;border-bottom:1px solid #e6ddcd;text-align:left;font-size:12px;}</style>
  </head><body><p><a href="/${encodeURIComponent(orgId)}">New order</a> &middot; <a href="/${encodeURIComponent(orgId)}/orders/export.csv">Export CSV</a></p>
  <table><tr><th>ID</th><th>Bride</th><th>Channel</th><th>Price</th><th>Delivery</th><th>Event</th><th>Photo</th><th>Created</th></tr>${trs}</table>
  </body></html>`;
}

function csvEscape(v) {
  return `"${String(v ?? "").replace(/"/g, '""')}"`;
}

export default {
  async fetch(request, env) {
    if (!checkAuth(request, env)) {
      return new Response("Authentication required", {
        status: 401,
        headers: { "WWW-Authenticate": 'Basic realm="atelier-crm"' },
      });
    }

    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);

    // The bare root is where a real person actually lands -- show the
    // working form for a default org instead of a JSON status blob.
    if (parts.length === 0 && request.method === "GET") {
      return new Response(formHtml("atelier"), { headers: { "content-type": "text/html; charset=utf-8" } });
    }

    const orgId = decodeURIComponent(parts[0]);

    // GET /:orgId -- the new-order form
    if (parts.length === 1 && request.method === "GET") {
      return new Response(formHtml(orgId), { headers: { "content-type": "text/html; charset=utf-8" } });
    }

    // POST /:orgId/orders -- create
    if (parts.length === 2 && parts[1] === "orders" && request.method === "POST") {
      const form = await request.formData();
      const brideName = (form.get("bride_name") || "").toString().trim();
      if (!brideName) return Response.json({ error: "bride_name is required" }, { status: 400 });

      let photoKey = null;
      const photo = form.get("photo");
      if (photo && typeof photo === "object" && photo.size > 0) {
        photoKey = `${orgId}/${Date.now()}-${photo.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        await env.PHOTOS.put(photoKey, await photo.arrayBuffer(), { httpMetadata: { contentType: photo.type } });
      }

      await env.DB.prepare(
        `INSERT INTO orders (org_id, bride_name, contact, enquiry_channel, measurements, price, delivery_date, event_date, notes, photo_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          orgId,
          brideName,
          form.get("contact") || null,
          form.get("enquiry_channel") || null,
          form.get("measurements") || null,
          form.get("price") || null,
          form.get("delivery_date") || null,
          form.get("event_date") || null,
          form.get("notes") || null,
          photoKey,
        )
        .run();

      return Response.redirect(`${url.origin}/${encodeURIComponent(orgId)}/orders`, 303);
    }

    // GET /:orgId/orders -- list (HTML or JSON)
    if (parts.length === 2 && parts[1] === "orders" && request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT * FROM orders WHERE org_id = ? ORDER BY created_at DESC").bind(orgId).all();
      if (request.headers.get("accept")?.includes("application/json")) {
        return Response.json(results);
      }
      return new Response(listHtml(orgId, results), { headers: { "content-type": "text/html; charset=utf-8" } });
    }

    // GET /:orgId/orders/export.csv
    if (parts.length === 3 && parts[1] === "orders" && parts[2] === "export.csv" && request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT * FROM orders WHERE org_id = ? ORDER BY created_at ASC").bind(orgId).all();
      const header = "id,bride_name,contact,enquiry_channel,measurements,price,delivery_date,event_date,notes,photo_key,created_at";
      const lines = results.map((r) =>
        [r.id, r.bride_name, r.contact, r.enquiry_channel, r.measurements, r.price, r.delivery_date, r.event_date, r.notes, r.photo_key, r.created_at]
          .map(csvEscape)
          .join(","),
      );
      return new Response([header, ...lines].join("\n") + "\n", { headers: { "content-type": "text/csv" } });
    }

    // GET /:orgId/photos/:key
    if (parts.length >= 3 && parts[1] === "photos" && request.method === "GET") {
      const key = decodeURIComponent(parts.slice(2).join("/"));
      const object = await env.PHOTOS.get(key);
      if (!object) return new Response("Not found", { status: 404 });
      const headers = new Headers();
      object.writeHttpMetadata(headers);
      headers.set("etag", object.httpEtag);
      return new Response(object.body, { headers });
    }

    return new Response("Not found", { status: 404 });
  },
};
