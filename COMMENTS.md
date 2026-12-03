# Comments on Feed posts (1.2)

Written Dec 3, 2026. Goes out **after 1.1** (in version 1.2). Likes were already in the Feed.

## What it does

- A speech-bubble button next to the heart on every post, and a "View all N comments" line
  (or "Add a comment…") under the caption. Both open the Comments page.
- Comments page: the caption at the top, comments oldest first, a box at the bottom to write one
  (up to 500 characters). Tap a name or photo to open that person's profile.
- **Safety (Apple requires this for user content):** tap ••• or long-press a comment:
  - your own comment → Delete
  - a comment on your own post → Delete (you control your posts)
  - someone else's comment → Report comment / Block this user
  Blocking hides all their comments, posts, stories and listings and removes follows both ways.
  People who blocked each other cannot comment on each other's posts.
  A short list of slurs and threats is refused before sending, and the server limits anyone to
  20 comments a minute. Guests must create an account to comment.
- Reports land in the same `marketplace_reports` table as post reports, with `target_type = 'comment'`.

## Turn it on (Supabase, one time, only when 1.2 is ready to go to Apple)

Supabase → SQL Editor → New query → open `supabase/v1_2_post_comments.sql`, copy all of it,
paste, **Run**. Run it **after** `v1_2_follow_and_feed.sql`. Safe to run again.
The 1.1 app keeps working after it runs.

No new secrets, no server functions, no new app permissions.

## Test it (two accounts)

1. Account A posts something. Account B follows A.
2. B: tap the speech bubble → write "Love this" → Post. A's post now shows "View 1 comment".
3. A: open the comments → ••• on B's comment → Delete. It disappears.
4. B comments again. A: ••• → Report comment → Spam → "Report received".
5. A: ••• → Block this user. B's comments disappear; B can no longer comment on A's posts.

## App Store notes

- What's New: "Comment on your friends' looks."
- Review notes: "Comments can be reported, deleted by the post owner, and their authors blocked
  (••• next to each comment)."
