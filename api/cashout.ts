import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyCors } from './_lib/cors';
import { FieldValue, getAdminDb, verifyBearerUser } from './_lib/firebaseAdmin';

const GROWTH_RATE = 0.12;
const MAX_PAYOUT = 100000;

function multiplierAt(elapsedMs: number, growthRate = GROWTH_RATE): number {
  const seconds = Math.max(0, elapsedMs / 1000);
  return Math.max(1, Math.floor(Math.exp(growthRate * seconds) * 100) / 100);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { uid } = await verifyBearerUser(req);
    const gameId = typeof req.body?.gameId === 'string' ? req.body.gameId.trim() : '';
    const targetRaw = req.body?.targetMultiplier;
    const targetMultiplier =
      typeof targetRaw === 'number' && Number.isFinite(targetRaw) && targetRaw >= 1.01
        ? targetRaw
        : undefined;

    if (!gameId) {
      return res.status(400).json({ error: 'Missing gameId.' });
    }

    const db = getAdminDb();
    const userRef = db.collection('users').doc(uid);
    const gameRef = db.collection('privateGames').doc(gameId);
    const roundRef = db.collection('publicRounds').doc(gameId);

    const outcome = await db.runTransaction(async (tx) => {
      const [gameSnap, userSnap] = await Promise.all([tx.get(gameRef), tx.get(userRef)]);

      if (!gameSnap.exists) {
        throw new Error('Round not found.');
      }

      const game = gameSnap.data() || {};
      if (game.uid !== uid) {
        throw new Error('Unauthorized: this round belongs to another account.');
      }

      const currentBalance =
        userSnap.exists && typeof userSnap.data()?.cashBalance === 'number'
          ? userSnap.data()!.cashBalance
          : 0;

      // Idempotent guard: prevents double cash-out
      if (game.status === 'CASHED_OUT') {
        return {
          status: 'CASHED_OUT' as const,
          multiplier: Number(game.cashOutMultiplier || 1),
          payout: Number(game.payout || 0),
          crashPoint: Number(game.crashPoint || 1),
          cashBalance: currentBalance,
        };
      }

      if (game.status === 'CRASHED') {
        return {
          status: 'CRASHED' as const,
          multiplier: 0,
          payout: 0,
          crashPoint: Number(game.crashPoint || 1),
          cashBalance: currentBalance,
        };
      }

      const startedAt = Number(game.startedAt || 0);
      const stake = Number(game.stake || 0);
      const crashPoint = Number(game.crashPoint || 1);
      const growthRate = Number(game.growthRate || GROWTH_RATE);

      const elapsedMs = Math.max(0, Date.now() - startedAt);
      const serverM = multiplierAt(elapsedMs, growthRate);
      const effectiveM = targetMultiplier ? Math.min(serverM, targetMultiplier) : serverM;

      // Check against the secret server-side crash point
      if (effectiveM >= crashPoint) {
        tx.update(gameRef, {
          status: 'CRASHED',
          endedAt: Date.now(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(roundRef, {
          uid,
          result: 'CRASHED',
          multiplier: crashPoint,
          stake,
          createdAt: FieldValue.serverTimestamp(),
        });

        return {
          status: 'CRASHED' as const,
          multiplier: 0,
          payout: 0,
          crashPoint,
          cashBalance: currentBalance,
        };
      }

      const finalM = Math.max(1, Math.floor(effectiveM * 100) / 100);
      const payout = Math.min(MAX_PAYOUT, Math.floor(stake * finalM * 100) / 100);
      const nextBalance = Math.round((currentBalance + payout) * 100) / 100;

      tx.update(userRef, {
        cashBalance: nextBalance,
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.update(gameRef, {
        status: 'CASHED_OUT',
        cashOutMultiplier: finalM,
        payout,
        endedAt: Date.now(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(userRef.collection('cashLedger').doc(), {
        uid,
        type: 'CASHOUT',
        amount: payout,
        multiplier: finalM,
        gameId,
        balanceAfter: nextBalance,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(roundRef, {
        uid,
        result: 'CASHED_OUT',
        multiplier: finalM,
        stake,
        createdAt: FieldValue.serverTimestamp(),
      });

      return {
        status: 'CASHED_OUT' as const,
        multiplier: finalM,
        payout,
        crashPoint,
        cashBalance: nextBalance,
      };
    });

    return res.status(200).json(outcome);
  } catch (err) {
    const msg = (err as Error).message || 'Cash-out failed.';
    const status = msg.startsWith('Unauthorized') ? 401 : 400;
    return res.status(status).json({ error: msg });
  }
}
