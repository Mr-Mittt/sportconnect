# CLIENT-BRAND-1 · Rename SportHub to YourSport

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** none
**Filed:** 2026-12-07, owner: the app is called "SportHub" on screen today, which does not match the yoursport domain, so every user-visible name becomes "YourSport".

Every place a user can read the product name says YourSport instead of SportHub: the TopBar, the login and register pages (`AuthShell`), the page title in `index.html`, the en and vi strings (`login.json`, `sharedComponents.json`, and any other locale file that carries the name), the Keycloak login theme (`client/keycloak-theme`, `messages/en.ts` and `messages_vi.ts`) and its email theme texts, and the wording in `README.md` and `client/CLAUDE.md`. Users are Normal Users, anyone who sees a page, a browser tab or an email.

Not renamed: package names, the repo and folder names, Storybook titles, and the backend's "SportConnect" naming. Check at pickup whether any text the backend sends (the welcome email) says SportHub or SportConnect; if the backend names the product, that is a server ticket, filed at once, not left in prose.

**Out of scope:** a domain or URL change, a new logo or illustration, renaming the backend or the repo, the mobile layout changes (CLIENT-MOBILE-SUPPORT-2).

**Tests:** `noHardcodedText.test.ts` and the e2e specs that assert the old name (`smoke.spec.ts`, `home-feed-journey.spec.ts`) updated; en and vi strings checked together; the TopBar and login baselines that change are listed in the open `BASELINE-UPDATE-<n>` ticket; the Keycloak theme is rebuilt and checked on its own (`infra/scripts/build-keycloak-theme.sh`), and its JAR is part of the release notes (`CLIENT.md` and the box manual action).
