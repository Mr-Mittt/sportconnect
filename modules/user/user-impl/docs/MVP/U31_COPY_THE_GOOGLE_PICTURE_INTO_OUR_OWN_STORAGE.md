# U31 · Copy the Google picture into our own storage

**Status:** `TODO` (low priority; a follow-up of A36)
**Type:** Enhancement · **Depends on:** MEDIA-1, U30
**Filed:** 2026-12-14, from `/feature media`: the owner asked how a Google avatar is served today. Answer: A36 stores the Google URL (`*.googleusercontent.com`) in `users.avatar_url` on the first Google sign-in, **hotlinked, no copy**; A36 itself listed "copy the picture into our own image storage (a follow-up if hotlinking proves fragile)" as out of scope.

## Why

A hotlinked Google URL can stop working (Google rotates or restricts them), is a third-party request on every avatar view, and is not covered by our EXIF and size rules. With MEDIA-1 there is a place to copy it.

## What to decide and build when picked up

- When to copy: at the first Google sign-in (inside `applyGoogleAvatarOnce`, which must still never fail a sign-in) or lazily by a job over rows whose `avatar_url` is a Google URL (a backfill for existing users too, bounded per run, with its row in `BACKGROUND_JOBS.md`).
- A server-side fetch of an external URL: only https on `googleusercontent.com` (the A36 allow-list), a size and time limit, no redirects to another host (an SSRF guard); the result goes through the MEDIA-1 re-encode as a `USER_AVATAR` and is attached like a client upload (a server-initiated `claim`).
- A user who already replaced the avatar is never overwritten; A36's "the first Google sign-in only" flag keeps its meaning.

## Out of scope

Facebook and Zalo pictures (A34); refreshing the picture on later sign-ins.
