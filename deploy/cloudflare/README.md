# Cloudflare Setup for DevFlow (Zero-Downtime Website + Protected MCP Backend)

Your repo now includes everything needed to keep the DevFlow website online on **Cloudflare Pages** even if the EC2 instance stops, plus a free **Cloudflare Worker** (`worker.js`) that streams MCP/OAuth/API/Webhook traffic to EC2 without caching.

## 1. Move `project7.me` DNS from Namecheap to Cloudflare

1. Add `project7.me` on Cloudflare (**Free** plan).
2. Confirm DNS records:
   - **Option A (proxy only, quickest):** `A` | `devflow` | `13.127.103.201` | **Proxied (Orange Cloud)**
   - **Option B (Pages + EC2 backend):**
     - `A` | `origin.devflow` | `13.127.103.201` | **Proxied (Orange Cloud)** _(used by `worker.js`)_
     - `CNAME` | `devflow` | `<your-project>.pages.dev` | **Proxied (Orange Cloud)** _(added automatically when attaching the custom domain in Cloudflare Pages)_
3. In **Namecheap -> Domain List -> `project7.me` -> Manage -> Nameservers**, choose **Custom DNS** and paste the 2 Cloudflare nameservers. Save and wait until Cloudflare shows **Active**.

## 2. Critical Cloudflare Security & SSL Settings

- **SSL/TLS -> Overview:** **`Full (strict)`** _(never `Flexible` — Caddy already terminates TLS on `443`)_.
- **SSL/TLS -> Edge Certificates:** Enable **Always Use HTTPS**.
- **Security -> Bots:** Keep **Bot Fight Mode** **`OFF`** (or skip on `/mcp*`, `/oauth/*`, `/.well-known/*`, `/webhooks/*`) so Claude, ChatGPT, Cursor, and Jira Cloud webhooks are never challenged.
- **Caching -> Cache Rules:** Bypass cache for paths starting with `/mcp`, `/oauth`, `/.well-known`, `/api`, `/webhooks`, `/sync`.

## 3. Option B Only — Deploy Cloudflare Pages + Edge Router Worker

1. **Cloudflare Dashboard -> Workers & Pages -> Create -> Pages -> Connect to Git (`sanket-rajput/DevFlow`):**
   - **Root directory:** `/`
   - **Build command:** `npm run build --workspace=@devflow/shared && npm run build --workspace=@devflow/web`
   - **Build output directory:** `apps/web/dist`
   - **Environment variable:** `NODE_VERSION = 22`
   - Attach custom domain `devflow.project7.me` after the first build completes.
2. **Add `origin.devflow.project7.me` to `deploy/Caddyfile` on EC2** (only _after_ the `A origin.devflow` DNS record resolves!):
   Replace the first line of `deploy/Caddyfile` with:
   ```caddy
   {$DEVFLOW_DOMAIN:localhost}, origin.{$DEVFLOW_DOMAIN:localhost} {
   ```
   Then restart Caddy (`docker restart devflow-caddy`) so it issues a cert for `origin.devflow.project7.me`.
3. **Deploy the Edge Router Worker from your terminal:**
   ```bash
   npx wrangler login
   npx wrangler deploy -c deploy/cloudflare/wrangler.toml
   ```

## 4. Verify After Cutover

- `curl -i https://devflow.project7.me/` (expect `cf-ray` header and `200 OK`)
- `curl -i https://devflow.project7.me/mcp/health` (expect `cf-cache-status: DYNAMIC` or `BYPASS` and `"status":"ok"`)
- `curl -i https://devflow.project7.me/devflow-explainer.webm` (expect `200 OK`, `video/webm`, `Accept-Ranges: bytes`)
