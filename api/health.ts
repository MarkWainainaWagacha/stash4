import type { VercelRequest, VercelResponse } from '@vercel/node';

export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    ok: true,
    service: 'pakakumi-api',
    paymentsProvider: 'BLUEPAY',
    configuration: {
      bluepay: Boolean(process.env.BLUEPAY_API_SECRET && process.env.BLUEPAY_ACCOUNT_ID && process.env.BLUEPAY_CHANNEL_ID),
      firebaseAdmin: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT),
    },
  });
}
