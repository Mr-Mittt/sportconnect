# INFRA-34 · Cloudflare R2: buckets, the `cdn.yoursport.vn` domain, box settings and a dev MinIO

**Status:** `DONE` in the repo 2026-12-14 (branch `feature/INFRA-34-r2-setup`); the Cloudflare console steps and the real-R2 live check are the owner's and stay "(not run yet)" in the guide's section 19
**Type:** Infra (owner steps in Cloudflare, plus repo and box files)
**Depends on:** INFRA-33 (the zone must be active in Cloudflare before a custom domain can be attached). **Blocks:** MEDIA-1's production use (its code and tests run against MinIO without this).
**Filed:** 2026-12-14, from `/feature media` (`documentation/md/MEDIA_STORAGE_DESIGN.md` § 3, § 10).

## What to build

1. **Cloudflare (owner, in the console; record each step in the guide as "(not run yet)" until a result exists):**
   - two R2 buckets: `sc-media-public` and `sc-media-private` (private: no public access, no `r2.dev` URL);
   - `cdn.yoursport.vn` attached as a **custom domain of `sc-media-public`** (Cloudflare creates the proxied record itself; this is the only proxied record);
   - one **R2 API token** limited to the two buckets (object read and write), its access key id and secret;
   - **CORS** on both buckets: `PUT` and `GET` from the app origin (`https://yoursport.vn`, and `http://localhost:5173` for dev only on a dev bucket), the headers the presigned request sends;
   - a **lifecycle rule** on both buckets: delete objects under `incoming/` after 1 day.
2. **Box settings** (the server's `server.env` side, through the INFRA-14 / INFRA-22 secret pattern: the key and secret go through the vault, never into git): `MEDIA_R2_ENDPOINT`, `MEDIA_R2_ACCESS_KEY_ID`, `MEDIA_R2_SECRET_ACCESS_KEY`, `MEDIA_PUBLIC_BUCKET`, `MEDIA_PRIVATE_BUCKET`, `MEDIA_PUBLIC_BASE_URL` (`https://cdn.yoursport.vn`). Names are final only when MEDIA-1 reads them; the `prod` profile has no defaults and the server stops at start-up without them (like `PUBLIC_BASE_URL`, B12).
3. **Dev and tests:** MinIO in `infra/docker-compose.dev.yml` (two buckets created at start, a CORS setting for the Vite dev origin), its ports in `infra/documentation/PORTS.md`, the dev profile pointing at it. The MEDIA-1 integration tests use the same image as a Testcontainer.
4. **Caddy / CSP:** confirm nothing blocks the `cdn.` host (no CSP `img-src` rule exists in the repo today); note the result in the guide.
5. **Documentation:** a new guide section (R2 and `cdn.`), a history row, every unrun step marked "(not run yet)"; release notes under `## Unreleased` of `BOX.md` (and `SERVER.md` with MEDIA-1): the new settings are a **manual action on the box**.

## Out of scope

The media code (MEDIA-1); proxying the app records (INFRA-33 keeps them DNS only); a second region or replication; R2 bucket-level event notifications.

**Tests:** `verify`-style script for the box settings if the INFRA-22 pattern has one; the dev MinIO is proven by MEDIA-1's tests; the real R2, CORS preflight and the `cdn.` cache header are checked once on the box and pasted into the guide (owner's word where only a statement exists).

## What was done (2026-12-14)

- **Dev MinIO:** `minio` and `minio-init` in `infra/docker-compose.dev.yml` (port 9000 in `PORTS.md`; no web console: this build has none; two buckets, public one anonymous-read, a 1-day rule on `incoming/` in both, CORS for `http://localhost:5173` and `:5174`). The community `minio/minio` image is no longer pullable from Docker Hub or Quay (checked 2026-12-14), so the stack uses the frozen last Bitnami build `bitnamilegacy/minio:2025.7.23-debian-12-r5`.
- **Not on the box:** `kc-prod.override.yml` gives both services the profile `dev-only`; `config --services` with the override lists neither.
- **Settings:** the six `MEDIA_*` lines in `infra/oracle/server.env.example` (nothing reads them before MEDIA-1; `application-prod.yml` untouched); R2 token row and rotation steps in `infra/oracle/SECRETS.md` (token rides in the existing `sportconnect-prod-server-env` Vault secret).
- **Live check:** `infra/scripts/verify-media-storage.mjs` (no dependencies, SigV4 presigned URLs; `--dev` mode). Proven by `infra/scripts/test-media-storage-dev.sh`: 13 checks pass; six mutations (override not disabling minio, no CORS, no lifecycle rule, a non-repeatable init, a public private bucket, missing ports) are each caught.
- **Docs:** guide section 19 and a history row; `BOX.md` `## Unreleased` lines. Caddy/CSP: no CSP exists in the Caddyfile or client (grep 2026-12-14), nothing blocks `cdn.`.

## Still the owner's (not run yet)

Guide section 19 steps 1 to 6 in the Cloudflare console and Vault, then the live check against R2 and its pasted output here; then look at `docker ps` on the box after the next `sportconnect-setup` (no `minio`). MEDIA-1 can start now against MinIO.
