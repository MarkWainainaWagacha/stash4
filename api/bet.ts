import crypto from 'crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyCors } from './_lib/cors';
import { FieldValue, getAdminDb, verifyBearerUser } from './_lib/firebaseAdmin';

const GROWTH_RATE = 0.12;
const HOUSE_EDGE_PERCENT = 10; // P(crash >= m) = (1 - 0.10) / m
const MIN_STAKE = 5;
const MAX_STAKE = 5000;
const MAX_CRASH = 1000;

function randomFloat(): number {
  return crypto.randomBytes(4).readUInt32BE(0) / 2 ** 32;
}

function generateCrashPoint(edgePercent = HOUSE_EDGE_PERCENT): number {
  const edge = Math.min(20, Math.max(1, edgePercent)) / 100;
  const r = Math.min(randomFloat(), 1 - 1e-12);
  const raw = Math.floor((100 * (1 - edge)) / (1 - r)) / 100;
  return Math.max(1, Math.min(MAX_CRASH, raw));
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { uid } = await verifyBearerUser(req);
    const rawStake = Number(req.body?.stake);

    if (!Number.isFinite(rawStake) || rawStake < MIN_STAKE || rawStake > MAX_STAKE) {
      return res.status(400).json({
        error: `Stake must be between ${MIN_STAKE} and ${MAX_STAKE} KES.`,
      });
    }

    const cleanStake = Math.round(rawStake * 100) / 100;
    const db = getAdminDb();
    const userRef = db.collection('users').doc(uid);
    const gameRef = db.collection('privateGames').doc();
    const startedAt = Date.now();
    const crashPoint = generateCrashPoint();

    const result = await db.runTransaction(async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists) {
        throw new Error('Wallet not found. Please reload the page.');
      }

      const data = userSnap.data() || {};
      const currentBalance = typeof data.cashBalance === 'number' ? data.cashBalance : 0;
      if (currentBalance < cleanStake) {
        throw new Error('Insufficient KES balance.');
      }

      const nextBalance = Math.round((currentBalance - cleanStake) * 100) / 100;

      tx.update(userRef, {
        cashBalance: nextBalance,
        updatedAt: FieldValue.serverTimestamp(),
      });

      // Secret crash point stays server-only (blocked by firestore.rules)
      tx.set(gameRef, {
        uid,
        stake: cleanStake,
        startedAt,
        growthRate: GROWTH_RATE,
        crashPoint,
        status: 'ACTIVE',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(userRef.collection('cashLedger').doc(), {
        uid,
        type: 'BET',
        amount: -cleanStake,
        gameId: gameRef.id,
        balanceAfter: nextBalance,
        createdAt: FieldValue.serverTimestamp(),
      });

      return { cashBalance: nextBalance };
    });

    // Never return crashPoint while the round is active
    return res.status(200).json({
      gameId: gameRef.id,
      stake: cleanStake,
      startedAt,
      growthRate: GROWTH_RATE,
      cashBalance: result.cashBalance,
    });
  } catch (err) {
    const msg = (err as Error).message || 'Could not start round.';
    const status = msg.startsWith('Unauthorized') ? 401 : 400;
    return res.status(status).json({ error: msg });
  }
}
