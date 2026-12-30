# Sprout

An anonymous notebook for resolutions and goals. Everyone writes under a made-up name, ticks off daily tasks and helps others keep going.

## What's inside

- **No email, real name or photo.** Sign-in name, password and a one-time recovery code.
- **Pages:** a goal with an if-then plan, daily tasks, progress diary, and achieved or set-aside states.
- **Motivation:** gold stars, streaks with one rest day a week, badges, a calendar and a daily line.
- **Every day:** a daily entry (done, partly or missed) with an update, shown as a day-by-day record.
- **Welcome:** three short screens, then planting a first goal.
- **Home:** share a goal or an opinion, and read, agree with and reply to others'. Daily entry, sprout and helping live on Today.
- **Help one person:** each day the home page shows one person who could use a reply.
- **Your sprout:** a plant that grows with each day kept, a garden in each circle, and a week you can copy and share.
- **Circles:** up to 8 people on the same topic for 30 days, under made-up names. 18 or older.
- **Coming back, focus hour, how I did it:** a restart after missed days, a set hour for Europe and America, and notes from people who finished.
- **Bottles:** write about a hard day; one stranger finds it, and it becomes an anonymous chat only if both keep writing. 18 or older.
- **Rooms:** anonymous chat under a name that changes daily; messages last a day.
- **Reasons to return:** a daily question, a weekly review with one focus, and a daily calendar reminder.
- **Letterbox:** letters between two members. A stranger gets one until the other replies.
- **Together:** cheers, offers of help, opinions, "this helped", keeping up, a "Needs a hand" list, a mailbox.
- **Forums:** private rooms where the starter invites people by name, with discussions, replies and attached resolutions.
- **Letters** to your future self, sealed until a date you pick.
- **Safety:** blocking, reporting, automatic hiding after 3 reports, a moderation page, a helpline prompt.

## Why these features

- If-then plans have good research support: https://hfh.fas.harvard.edu/post/new-years-resolutions
- Shared tracking helps some people and can add anxiety for others, hence rest days and private badges:
  https://arxiv.org/pdf/2603.00847
- The evidence for groups and accountability partners is weaker. Treat forums as something to try.

## Code

- `backend/` – web server, database, one file of routes per area.
- `frontend/` – the pages and styles.
- `test/` – automated tests.

## Put it online (all in the browser)

1. **Database.** Sign up at https://neon.com, create a **new, empty** project in Frankfurt, copy its connection string.
2. **Code.** Put these files in a GitHub repository.
3. **Site.** Sign up at https://render.com with GitHub, choose New, then Blueprint, and pick the repository.
4. Set `DATABASE_URL` to the connection string and `ADMIN_USERNAME` to a sign-in name only you know.
5. When the site is live, **create the account with that sign-in name straight away**. It gets the Moderation page.

Render's free site sleeps when unused. Check both providers' current free limits.

## Run or test on a computer

Needs Node.js 22 and Postgres. `npm ci`, set `DATABASE_URL`, `npm start`.
Tests erase the database in `TEST_DATABASE_URL`, so use a throwaway one, then `npm test`.

## Limits to know

- The people who run the site can read what is stored, including sealed letters and Letterbox letters. They are not end-to-end encrypted.
- Writing style or personal details can still identify someone.
- The helpline prompt matches a few English phrases. It is not crisis detection, and someone must moderate.
- Anyone can open several accounts, so three accounts can hide a post until you restore it.
- Not built: phone notifications, photos, other languages.
