# chat release notes

One section per released version, newest first. Write your lines under `## Unreleased` in the same PR as the change
(rules and format: [README.md](README.md)). `/release chat` checks this block, turns it into the next version's section,
writes a fresh template and uses the section as the release PR description. Versions before this file existed only say so; the history is in git.

## Unreleased

### Changes

### Applied automatically

### Manual actions on the box

### Rollback

### Depends on

## 0.3.0 — 2026-12-09

### Changes
- No change to the chat service code or image since 0.2.2: the only commits under `services/chat` add docs (CHAT-23 deactivated-account ticket, CHAT-24 stats-cards design, a line in `services/chat/CLAUDE.md`). Version raised to keep the three images in step.

### Manual actions on the box
- none

### Rollback
- none (nothing was migrated or changed; 0.2.2 behaves the same).

## 0.2.2 — 2026-11-03

### Changes

- Released before release notes existed; see `git log chat-v0.2.1..chat-v0.2.2`.

## 0.2.1 — 2026-11-02

### Changes

- Released before release notes existed; see `git log chat-v0.2.0..chat-v0.2.1`.

## 0.2.0 — 2026-10-30

### Changes

- Released before release notes existed; see `git log chat-v0.1.0..chat-v0.2.0`.

## 0.1.0 — 2026-10-29

### Changes

- Released before release notes existed; see `git log chat-v0.1.0`.

