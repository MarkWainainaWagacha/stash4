# Security and deployment review

## Findings from the supplied ZIP

1. The current frontend game path imports `startDemoRound`, `cashOutDemoRound`, and related functions from `frontend/src/gameService.ts`. That file calculates crash points and performs wallet/game writes from the browser. The Firebase Cloud Functions in `functions/src/index.ts` are not the active game path in this frontend.
2. The frontend demo balance remains client-writable for testing and must never represent cash. BluePay uses a separate `cashBalance` and `cashLedger`; Firestore rules block browser writes to those cash fields. Public demo round records and demo ledger entries are still client-created and are not suitable for real-money game settlement.
3. The `functions/` directory contains demo-only server-side game functions. BluePay is the only payment provider and is handled by the Vercel API routes in `api/`. The frontend currently uses its own demo game service; the Cloud Functions game engine is not wired into that frontend path.
4. `vercel.json` is configured for the Vercel API functions, but previously did not define the frontend build command, output directory, install command, or SPA fallback. Those Vercel settings have now been added.
5. The distributable ZIP excludes local `.env` files and `.firebaserc`; use the supplied example templates and add your own project values locally or in Vercel. Never upload a BluePay secret or Firebase Admin service-account JSON to GitHub.

## Required before real-money use

- Make the browser call only trusted server endpoints/callable functions for starting, settling and cashing out rounds.
- Before any real-money game play, move round creation, cash-out, and all demo-balance/game-ledger writes to trusted server functions; do not reuse the current client-side demo game path for cash play.
- Complete BluePay webhook, reconciliation, idempotency and payout tests against BluePay-approved test credentials before live use.
- Add and enforce age/KYC, jurisdiction, responsible-play, fraud/abuse controls, provider approval, legal licensing, monitoring and independent game/RNG review.
- Test with demo/test credentials before any live credentials.

This review is a code inspection, not a penetration test or legal approval.
