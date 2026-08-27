# atelier-crm

Multi-tenant order-record SaaS for bridal/tailoring ateliers, built on
Cloudflare Workers, D1, and R2.

Every order is scoped by `org_id`, so one deployment can serve more than
one atelier. There is no client-side storage anywhere — orders and photos
live in real, hosted, durable storage.

## Routes

- `GET /:orgId` — new-order form
- `POST /:orgId/orders` — create an order (multipart form, optional photo)
- `GET /:orgId/orders` — list orders (HTML, or JSON with `Accept: application/json`)
- `GET /:orgId/orders/export.csv` — CSV export
- `GET /:orgId/photos/:key` — serve an uploaded reference photo

## Development

```bash
npm install
npx wrangler dev
```

## Deploy

```bash
npx wrangler d1 execute atelier-crm-db --remote --file=schema.sql   # first time only
npx wrangler deploy
```
