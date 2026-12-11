# Campus Bus Arrival Predictor

Static website (HTML, CSS, JavaScript) + Supabase database, hosted on Vercel.

## 1. Supabase
1. supabase.com > New project. Save the database password. Pick the region closest to you.
2. SQL Editor > New query > paste everything from `supabase.sql` > Run.
3. Project Settings > API. Copy the Project URL and the anon (or publishable) key.
4. Open `config.js` and paste both values in.

## 2. Test on your laptop
Double-click `index.html`. With no config it runs in demo mode with sample data. With config it uses your database.

## 3. Deploy on Vercel
Option A (GitHub): push this folder to a GitHub repo > vercel.com > Add New Project > import the repo > Framework Preset "Other" > Deploy.
Option B (no GitHub): `npm i -g vercel`, then run `vercel` inside this folder, then `vercel --prod`.

## Security notes
- The anon/publishable key is meant to be public. Row Level Security (in `supabase.sql`) lets visitors only read data and add delay reports.
- Never put the `service_role` key in this project.
- Reports are anonymous and only store the delay in minutes.
