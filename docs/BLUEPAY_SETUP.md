# BluePay setup

Set BluePay credentials only as server-side Vercel environment variables. Configure the webhook callback to `/api/webhook`. Confirm STK Push, B2C payout and webhook signature/payload formats with BluePay support before production. Test deposits, duplicate webhook delivery, failed callbacks, pending payouts and reconciliation using approved test credentials. Do not enable real-money gameplay; the game engine in this project is still client-side demo code.
