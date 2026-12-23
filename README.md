# Greenline Studio

The website version of Plan Studio, for greenlinestudio.com.au.

Planting-plan app for The Plant Shack. Staff sign in, draw beds, place plants, and export sheets to PDF.

- `src/plan-studio.html` is the app (the same file that runs inside Claude).
- `src/web-shim.js` adds the sign-in screen and saves jobs to Supabase.
- `python3 build.py` builds `index.html`, the page the website serves.
- `supabase/schema.sql` sets up the database: only emails in the `staff` table can open jobs.

To add a staff member: in Supabase, open Table Editor, then `staff`, and add their email.

## Moving data across from the old app (inside Claude)

1. In the old app, click **All jobs**, then **Download a backup of everything**.
2. On the website, sign in, then go to the address with `#import` on the end (for example `https://greenlinestudio.com.au/#import`).
3. Pick the backup file and click **Bring it in**. Jobs already on the website are left alone unless you tick "Replace ones already here".

## Hosting

Vercel serves this folder as it is (no build step). After changing `src/`, run `python3 build.py` and commit `index.html`.
