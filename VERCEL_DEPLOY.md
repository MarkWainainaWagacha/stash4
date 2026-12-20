# Deploy Pakakumi to Vercel

This repository is configured to deploy from the repository root. Do not set Vercel's Root Directory to `frontend`, because the `/api` serverless functions are in the root-level `api/` directory.

## One-time Vercel setup

1. Import this GitHub repository into Vercel.
2. Leave **Root Directory** set to `./` (repository root).
3. Vercel reads `vercel.json`; the install, build and output settings are already configured.
4. Add the environment variables from `.env.example` in Vercel Project Settings → Environment Variables:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_API_URL` (your Vercel deployment URL, e.g. `https://your-project.vercel.app`)
   - `BLUEPAY_API_SECRET`
   - `BLUEPAY_ACCOUNT_ID`
   - `BLUEPAY_CHANNEL_ID`
   - `BLUEPAY_CALLBACK_URL` (e.g. `https://your-project.vercel.app/api/webhook`)
   - `FIREBASE_SERVICE_ACCOUNT` (the full Firebase Admin service-account JSON, stored as a secret)
5. Deploy. Vercel builds `frontend/` and publishes `frontend/dist`; files in `api/` become `/api/*` serverless endpoints.

## Important

- Never put BluePay secrets or the Firebase Admin service-account JSON in frontend variables (`VITE_*`), source code, or Git.
- The Firebase browser configuration (`VITE_FIREBASE_*`) is public client configuration; protect the project with correct Firebase Security Rules and App Check.
- After the first deployment, update `VITE_API_URL` and `BLUEPAY_CALLBACK_URL` to the final Vercel domain and redeploy.
- This configuration only prepares Vercel hosting and API routing. It does not make the current game/wallet implementation safe for real-money use. Review `docs/SECURITY_REVIEW.md` before enabling payments.
