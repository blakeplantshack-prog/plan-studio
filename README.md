# Plan Studio

Planting-plan app for The Plant Shack. Staff sign in, draw beds, place plants, and export sheets to PDF.

- `src/plan-studio.html` is the app (the same file that runs inside Claude).
- `src/web-shim.js` adds the sign-in screen and saves jobs to Supabase.
- `python3 build.py` builds `index.html`, the page the website serves.
- `supabase/schema.sql` sets up the database: only emails in the `staff` table can open jobs.

To add a staff member: in Supabase, open Table Editor, then `staff`, and add their email.
