# INFRA-33 · Move the `yoursport.vn` DNS from iNET to Cloudflare

**Status:** `IN PROGRESS` — nameservers changed and Cloudflare reports the zone active (2026-12-14); the app records are DNS only and resolve to the box; mail, Keycloak and chat work (owner's word). **Soak running since 2026-12-14 (earliest end 2026-12-21)**; step 9 (TTLs back, guide corrections) and a few checks below are not done.
**Type:** Infra, manual (owner-run), no code
**Depends on:** none. **Blocks:** INFRA-34 (the `cdn.yoursport.vn` custom domain), the media chain (`documentation/md/MEDIA_STORAGE_DESIGN.md`).
**Filed:** 2026-12-14, from `/feature media`.

## Why

Cloudflare serves a bucket under our own name (`cdn.yoursport.vn`, behind its cache) only when it hosts that domain's DNS. The zone was at iNET. Public avatars and covers need that stable name (the chat service, notifications and link previews keep the URL), see the design doc § 3.

## Plan (what the owner runs; the order matters)

1. **Inventory at iNET** before touching anything: every record with its TTL: A `yoursport.vn`, A `auth.yoursport.vn`, CNAME `www`, the Brevo SPF, DKIM and DMARC records, **any MX** (if iNET also hosts mail for the domain this is where it shows), any verification TXT.
2. **Check** that DNSSEC is off at iNET (a DS record at the `.vn` registry would break resolution after the nameserver change; turn it off first) and that iNET lets the owner set custom nameservers on a `.vn` domain. Not verified by anyone yet.
3. **Cloudflare:** free plan, 2FA on, add the zone `yoursport.vn`. Compare the records Cloudflare scanned with the inventory **line by line** (the scan misses records), add what is missing.
4. **Every record DNS only (grey cloud)**, so Caddy's Let's Encrypt, Keycloak, the chat WebSocket and Brevo mail behave exactly as today. Proxying the app records is a separate decision (TLS mode, client IPs, WebSockets), not part of this ticket.
5. **Lower the TTLs at iNET to 300 s** one old-TTL period before the change.
6. **Change the nameservers at iNET** to the two Cloudflare gives. Both zones hold identical records, so a resolver gets the same answer on either side; the nameserver change itself can take up to 48 hours to spread, with no downtime expected.
7. **Verify** (paste the outputs into this ticket):
   - `nslookup` for every record against Cloudflare's nameservers and against `8.8.8.8`;
   - the `curl --resolve` list of the guide's section 10 (12 of 12 identical to before);
   - a test mail to and from the domain with SPF and DKIM passing, and Brevo's domain authentication re-checked;
   - a Keycloak login, a chat message, the Caddy certificate log showing no error.
8. **Soak 7 days** with the iNET records left untouched. **Rollback** = set the nameservers back at iNET.
9. After the soak: TTLs back to their normal value, and **correct `PRODUCTION_DEPLOYMENT_GUIDE.md`**: `grep -n iNET` and fix section 0 (the prerequisites line "Control of the `yoursport.vn` DNS (iNET)"), section 2 ("DNS (iNET)", including the `ns1.inet.vn` check), section 7 (the Brevo records "at iNET"), section 17 steps 2, 7 and 12 (TTL, switch DNS, TTL back) and the old history rows only where they would read as current; after this ticket iNET is only the registrar and DNS is edited in Cloudflare. Record who owns the Cloudflare account and where the recovery codes are kept.

## Progress log (every claim carries its date and source)

| Date | What | Source |
|---|---|---|
| 2026-12-14 | Nameservers of `yoursport.vn` changed at iNET to Cloudflare (`elaine.ns.cloudflare.com`, `yoxall.ns.cloudflare.com`). | Owner's word; the two Cloudflare names seen in a lookup (below) |
| 2026-12-14 | Cloudflare dashboard showed the "domain is now protected" banner (zone active). | Owner's paste (generic banner, proves only activation) |
| 2026-12-14 | First lookups showed the app records **proxied** (A answers `172.67.139.141`, `104.21.94.189`, `Server: cloudflare`), against this plan's DNS-only rule. | Claude's lookups from the dev machine (`nslookup`, `curl -I`) |
| 2026-12-14 | Owner switched `yoursport.vn`, `auth` and `www` to **DNS only**. Re-checked right after: all three resolve to `161.33.72.52` (the A1 box, guide history INFRA-12) at Cloudflare's own nameserver, 8.8.8.8 and 1.1.1.1; `www` is a CNAME to `yoursport.vn`, no AAAA; `https://yoursport.vn/` answers `200` with `Server: Caddy` (direct to the box). | Claude's lookups from the dev machine |
| 2026-12-14 | Mail, Keycloak login and chat "worked well". SPF and DKIM header results were **not pasted**. | Owner's word |
| 2026-12-14 | Seen in the lookups: `_dmarc` present (`p=none`, Brevo), root TXT only `brevo-code:...` (no `v=spf1` seen), no `MX`. Brevo DKIM names not confirmed (selector names unknown to the checker). | Claude's lookups |
| 2026-12-14 | A received mail came from `noreply@12586633.brevosend.com` (Brevo's shared domain) and its password-change link `https://r.mail.yoursport.vn/tr/cl...` did not work. Lookups showed `r.mail`, `mail` and `brevo1._domainkey` answering with Cloudflare IPs and no CNAME, which is how **proxied (orange)** CNAMEs look (Cloudflare imported Brevo's records proxied; only the three app records had been set to DNS only). | Owner's report; Claude's lookups |
| 2026-12-14 | A later test mail: `dkim=pass header.i=@yoursport.vn header.s=brevo1`, `spf=pass` for `bounces-...@mail.yoursport.vn`, `dmarc=pass (p=NONE) header.from=yoursport.vn`, `Return-Path: <bounces-...@mail.yoursport.vn>`. | Owner's paste of the Gmail `ARC-Authentication-Results` |
| 2026-12-14 | Lookups made after that paste still showed Cloudflare IPs and no CNAME for `r.mail`, `mail` and `brevo1._domainkey` (answers differed between resolvers and over a few minutes), and `curl` to `r.mail.yoursport.vn` got no response. Read as: those records are still proxied (or the change was mid-way), so the **tracking link is still broken** and DKIM may fail once caches expire. | Claude's lookups |

| 2026-12-14 | Owner set the Brevo records to DNS only. A fresh mail: `dkim=pass header.s=brevo1` (`d=yoursport.vn`), `dmarc=pass header.from=yoursport.vn`, but `spf=none` for `bounces-...@mail.yoursport.vn`; the password-change link through `r.mail` **worked**. | Owner's paste and word |
| 2026-12-14 | Lookups: `r.mail` CNAME `mail-yoursport-vn.r.brand.brevosend.com`; `brevo1._domainkey` CNAME `b1.yoursport-vn.dkim.brevo.com`; `brevo2._domainkey` CNAME `b2.yoursport-vn.dkim.brevo.com` (all three at Cloudflare's nameserver, 8.8.8.8 and 1.1.1.1). `mail` was still proxied (A/AAAA answered Cloudflare IPs, no CNAME), which is why SPF was `none`. | Claude's lookups |
| 2026-12-14 | Owner set `mail` to DNS only (Cloudflare shows a generic "proxying is required for most security and performance features" notice for any DNS-only record; not an error). Then `mail.yoursport.vn` is a CNAME to `mail-yoursport-vn.brand.brevosend.com`, whose TXT is `v=spf1 include:spf.brevo.com -all` (Cloudflare's nameserver, 8.8.8.8, 1.1.1.1). **No record of the zone is proxied now.** | Claude's lookups |
| 2026-12-14 | The public delegation has settled: 8.8.8.8 and 1.1.1.1 answer the `NS` query with `elaine.ns.cloudflare.com` and `yoxall.ns.cloudflare.com` (earlier they still gave `ns1/2/3.inet.vn`). | Claude's lookups |
| 2026-12-14 | A mail sent after `mail` was fixed: `dkim=pass header.s=brevo1`, `spf=pass` (`bounces-...@mail.yoursport.vn` designates `77.32.148.24`), `dmarc=pass header.from=yoursport.vn`. | Owner's paste of the Gmail `ARC-Authentication-Results` |
| 2026-12-14 | The Cloudflare records were compared with the iNET inventory: "identical". (The comparison itself was not pasted.) | Owner's word |
| 2026-12-14 | Certificates served now: `yoursport.vn`, `auth.yoursport.vn`, `www.yoursport.vn`, all Let's Encrypt (`YE1`), issued 2026-10-26, **valid until 2027-01-24**. They predate the DNS move, so they prove the site still serves a valid chain, not that renewal works from the new DNS; Caddy renews about 30 days before expiry (around 2026-12-25), which is the real test. | Claude's `openssl s_client` from the dev machine |
| 2026-12-14 | `docker logs sc-caddy | grep -i -E "renew|obtain"` on the box showed only Caddy's routine **renewal-window checks** (`got renewal info`, `updated and stored ACME renewal information`) for the three names, every ~8 h from 02:15 to 09:55 UTC, no error line in the paste. They show Caddy reaches Let's Encrypt from the box after the move (outbound). Renewal window 2026-12-24 15:46 to 2026-12-26 10:57 UTC; Caddy's chosen times 2026-12-25 12:30 (`auth`), 12:58 (`www`) and 2026-12-26 03:39 (`yoursport.vn`) UTC; `cert_expiry` 2027-01-24 13:02 UTC (matches the served certificate). **Not a renewal**: the inbound validation after the DNS move is untested until then. | Owner's paste (matching lines only); timestamps converted by Claude |

**Lesson for the guide:** Cloudflare imports a zone's records **proxied** by default. Every record that is not a website (mail, DKIM, tracking, verification) must be DNS only, or it stops working while looking present. When `cdn.yoursport.vn` is added (INFRA-34) it is the one record that must stay proxied.

**Still to do:** the Caddy log on the box (command in the owner's reply; optional now, since nothing renews yet) and **the first real certificate renewal, expected 2026-12-25 to 26** (`docker logs --since 72h sc-caddy 2>&1 | grep -E '"level":"(error|warn)"|obtaining|renewing|certificate obtained'`; `certificate obtained successfully` proves Caddy still gets certificates from the new DNS; record its output here; the old certificates stay valid until 2027-01-24, so a failure leaves about a month); the 7-day soak (earliest end 2026-12-21); step 9 (TTLs back, the guide's remaining "iNET" mentions, Cloudflare account owner and recovery codes). The ticket can close at step 9 without waiting for the renewal only if the owner accepts that risk; otherwise it closes after the renewal.

## Status of the guide (rule: a claim about the live system carries its date and source)

Recorded on 2026-12-14 (see the log above). **Until step 9, the guide still says "iNET" in sections 0, 2, 7 and 17** and carries a dated note in section 2; the full correction is part of this ticket's close.

## Out of scope

Proxying the app records through Cloudflare (orange cloud); Cloudflare's WAF, caching or Page Rules for the app; moving the registration of the domain away from iNET; the R2 buckets and `cdn.` record (INFRA-34).

**Tests:** none in the repo; every step is proven by a pasted output, marked "owner's word" where only a statement exists.
