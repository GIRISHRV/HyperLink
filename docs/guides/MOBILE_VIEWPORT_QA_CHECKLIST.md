# Mobile Viewport QA Checklist

Date: 2026-04-15
Scope: Transfer, history, status, and settings pages.

## Breakpoints To Validate

- 320 x 568 (small mobile)
- 375 x 812 (modern mobile)
- 414 x 896 (large mobile)
- 768 x 1024 (tablet portrait)
- 1024 x 768 (tablet landscape)

## Transfer Pages

Files:

- [apps/web/src/app/send/page.tsx](../../apps/web/src/app/send/page.tsx)
- [apps/web/src/app/receive/page.tsx](../../apps/web/src/app/receive/page.tsx)

Checks:

1. Header state text wraps and does not overlap badges.
2. Confidence strip wraps chips to additional lines without clipping.
3. Stage guide text and bullets remain fully readable.
4. Skip links remain keyboard-reachable and visible when focused.
5. Transfer controls are reachable with sticky controls enabled.
6. Logs and diagnostics panels do not force horizontal page scroll.

## History Page

File:

- [apps/web/src/app/history/page.tsx](../../apps/web/src/app/history/page.tsx)

Checks:

1. Mobile card view shows long filenames without clipping.
2. Filter chips remain horizontally scrollable and usable.
3. Desktop table view remains contained with horizontal table scroll only.

## Status Page

File:

- [apps/web/src/app/status/page.tsx](../../apps/web/src/app/status/page.tsx)

Checks:

1. Local metric transfer IDs wrap instead of clipping.
2. Service labels and controls stay within card bounds.
3. No card content overlaps during live metric updates.

## Settings Page

File:

- [apps/web/src/app/settings/page.tsx](../../apps/web/src/app/settings/page.tsx)

Checks:

1. Preference toggles remain fully tappable at small widths.
2. Buttons and cards do not overflow at 320px width.
3. Long labels do not overlap icon actions.

## Pass Criteria

- No horizontal page-level scroll at mobile widths.
- No text clipping for actionable labels, IDs, or statuses.
- No overlap between controls, badges, and labels.
- Keyboard and screen reader access paths still function.
