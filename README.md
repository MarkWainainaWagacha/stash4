# Pakakumi — Vercel + Firebase + BluePay

This repository contains the React/Vite frontend and Vercel serverless API routes. BluePay is the only payment-provider integration in this package. Legacy alternate-provider payment code has been removed.

## Deployment

1. Upload the contents of this folder to the root of your GitHub repository (not the ZIP itself).
2. In Vercel, import that GitHub repository. Set the Root Directory to `./`.
3. Vercel uses `vercel.json`; install and build commands are configured. The frontend output is `frontend/dist`.
4. Add the environment variables listed in `.env.example` to Vercel. Set the `VITE_FIREBASE_*` values as Build and Runtime variables; set BluePay and Firebase Admin values as server-only Runtime variables (not `VITE_`).
5. Set `VITE_API_URL` to the final Vercel origin, e.g. `https://your-project.vercel.app`, then redeploy.
6. Configure BluePay's callback/webhook URL to `https://your-project.vercel.app/api/webhook` and confirm the callback signature format and API endpoints with BluePay before live transactions.

## Vercel environment variables

Required server-only values:
- `BLUEPAY_API_SECRET`
- `BLUEPAY_ACCOUNT_ID`
- `BLUEPAY_CHANNEL_ID`
- `BLUEPAY_CALLBACK_URL`
- `BLUEPAY_WEBHOOK_SECRET` (if BluePay provides a separate webhook signing secret; otherwise the API secret is used by the current verifier)
- `FIREBASE_SERVICE_ACCOUNT` (the full service-account JSON on one line)

Frontend build values:
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_API_URL`

Never commit `.env` files, BluePay secrets, or Firebase service-account JSON.

## Wallet separation and limitations

- The browser game remains a **demo-credit game**. Its client-side game result is not secure for real-money play.
- BluePay deposits and withdrawals use a separate server-controlled `cashBalance` and `cashLedger`; Firestore rules deny browser writes to those fields.
- The demo-credit balance and cash wallet are displayed separately.
- Real-money gameplay is NOT enabled by this package. Before that, the game engine, round creation, cash-out and settlement must be moved fully server-side and independently tested. BluePay webhook signature and payload formats, STK/B2C endpoints, and payout status semantics must be confirmed against your BluePay merchant documentation and tested with approved test credentials.

## Local development

```bash
npm install
npm --prefix frontend install
npm run dev
```

Build:

```bash
npm run build
```

Deploy Firestore rules/indexes separately if needed:

```bash
npm run deploy:rules
```
