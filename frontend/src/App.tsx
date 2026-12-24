import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpRight,
  CircleHelp,
  LogOut,
  Wallet,
  Zap,
} from 'lucide-react';
import { auth, db } from './firebase';
import { normalizeKenyanPhone } from './phone';
import HowToWinDemo from './HowToWinDemo';
const MIN_STAKE = 5;
const MAX_STAKE = 5000;
const GROWTH_RATE = 0.12;

type LiveGame = {
  gameId: string;
  stake: number;
  startedAt: number;
  growthRate: number;
};

const multiplierAt = (elapsedMs: number, rate = GROWTH_RATE) => {
  const seconds = Math.max(0, elapsedMs / 1000);
  return Math.max(1, Math.floor(Math.exp(rate * seconds) * 100) / 100);
};

type WalletData = { cashBalance?: number; currency?: string };
type Round = {
  id: string;
  result?: 'CASHED_OUT' | 'CRASHED';
  multiplier?: number;
  stake?: number;
  createdAt?: { seconds: number };
};
type AuthMode = 'login' | 'register' | 'reset';

const money = (n: number) =>
  new Intl.NumberFormat('en-KE', { maximumFractionDigits: 2 }).format(n);

const isValidEmail = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) || (import.meta.env.PROD ? window.location.origin : '')).replace(/\/+$/, '');
const PAYMENTS_ENABLED = Boolean(API_URL);

const maskEmail = (raw: string) => {
  const [name, domain] = raw.split('@');
  if (!name || !domain) return 'your recovery email';
  const shown = name.length <= 2 ? name[0] : name.slice(0, 2);
  return `${shown}***@${domain}`;
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [showIntro, setShowIntro] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [adult, setAdult] = useState(false);

  const [cashBalance, setCashBalance] = useState(0);
  const [stakeInput, setStakeInput] = useState('10');
  const stake = Number(stakeInput);
  const [autoCashout, setAutoCashout] = useState('2.00');
  const [multiplier, setMultiplier] = useState(1);
  const [active, setActive] = useState<LiveGame | null>(null);
  const [history, setHistory] = useState<Round[]>([]);
  const [liveRounds, setLiveRounds] = useState<Round[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState<'info' | 'success' | 'error'>(
    'info'
  );
  const [roundState, setRoundState] = useState<
    'IDLE' | 'RUNNING' | 'CASHED_OUT' | 'CRASHED'
  >('IDLE');
  const [countdown, setCountdown] = useState(0);

  const [payPanel, setPayPanel] = useState<null | 'deposit' | 'withdraw'>(null);
  const [payAmount, setPayAmount] = useState('');
  const settlingRef = useRef(false);
  const hadActiveRef = useRef(false);

  const showNotice = (
    message: string,
    tone: 'info' | 'success' | 'error' = 'info'
  ) => {
    setNotice(message);
    setNoticeTone(tone);
  };

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        const data = snap.data() as WalletData | undefined;
        setCashBalance(typeof data?.cashBalance === 'number' ? data.cashBalance : 0);
      },
      (err) => {
        showNotice(`Could not read wallet: ${err.message}`, 'error');
      }
    );

    return unsub;
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'publicRounds'),
      orderBy('createdAt', 'desc'),
      limit(12)
    );
    return onSnapshot(
      q,
      (snap) => {
        setHistory(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) } as Round))
        );
      },
      () => {}
    );
  }, [user]);

  useEffect(() => {
    if (!active || roundState !== 'RUNNING' || !user) return;
    settlingRef.current = false;

    const timer = window.setInterval(() => {
      if (settlingRef.current) return;
      const elapsed = Date.now() - active.startedAt;
      const m = multiplierAt(elapsed, active.growthRate);
      setMultiplier(m);

      const target = Number(autoCashout);
      if (target >= 1.01 && m >= target && API_URL) {
        settlingRef.current = true;
        window.clearInterval(timer);
        user
          .getIdToken()
          .then((token) =>
            fetch(`${API_URL}/api/cashout`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                gameId: active.gameId,
                targetMultiplier: target,
              }),
            })
          )
          .then(async (resp) => {
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) {
              throw new Error(data.error || 'Cash-out failed.');
            }
            if (typeof data.cashBalance === 'number') {
              setCashBalance(data.cashBalance);
            }
            if (data.status === 'CRASHED') {
              const cp = Number(data.crashPoint || 1);
              setMultiplier(cp);
              setRoundState('CRASHED');
              setActive(null);
              setLiveRounds((prev) =>
                [
                  {
                    id: active.gameId,
                    result: 'CRASHED' as const,
                    multiplier: cp,
                    createdAt: { seconds: Math.floor(Date.now() / 1000) },
                  },
                  ...prev,
                ].slice(0, 12)
              );
              showNotice(`Crashed at ${cp.toFixed(2)}x. Your stake was lost.`, 'error');
              return;
            }
            const fm = Number(data.multiplier || target);
            const payout = Number(data.payout || 0);
            setMultiplier(fm);
            setRoundState('CASHED_OUT');
            setActive(null);
            setLiveRounds((prev) =>
              [
                {
                  id: active.gameId,
                  result: 'CASHED_OUT' as const,
                  multiplier: fm,
                  createdAt: { seconds: Math.floor(Date.now() / 1000) },
                },
                ...prev,
              ].slice(0, 12)
            );
            showNotice(
              `Auto cash-out: ${fm.toFixed(2)}x · +${money(payout)} KES`,
              'success'
            );
          })
          .catch((e) => {
            setRoundState('CRASHED');
            setActive(null);
            showNotice((e as Error).message, 'error');
          });
      }
    }, 60);

    return () => window.clearInterval(timer);
  }, [active, roundState, autoCashout, user]);

  // Keep the crash graph continuously running like a live round feed even when not betting
  useEffect(() => {
    if (!user) {
      hadActiveRef.current = false;
      return;
    }
    if (active) {
      hadActiveRef.current = true;
      return;
    }

    const justFinishedRound = hadActiveRef.current;
    hadActiveRef.current = false;

    let cancelled = false;
    let phase: 'COUNTDOWN' | 'FLYING' | 'PAUSE' = justFinishedRound ? 'PAUSE' : 'COUNTDOWN';
    let phaseStart = Date.now();
    let ambientCrash = 1 + Math.random() * 3.5;

    const pickCrash = () => {
      const r = Math.random();
      if (r < 0.08) return 1.0 + Math.random() * 0.25;
      return Math.min(25, Math.max(1.15, Math.floor((0.9 / Math.max(0.03, 1 - r)) * 100) / 100));
    };

    ambientCrash = pickCrash();
    if (!justFinishedRound) {
      setMultiplier(1);
      setRoundState('IDLE');
      setCountdown(3);
    }

    const timer = window.setInterval(() => {
      if (cancelled) return;
      const now = Date.now();
      const elapsed = now - phaseStart;

      if (phase === 'COUNTDOWN') {
        const left = Math.max(0, Math.ceil((3000 - elapsed) / 1000));
        setCountdown(left);
        if (elapsed >= 3000) {
          phase = 'FLYING';
          phaseStart = now;
          ambientCrash = pickCrash();
          setCountdown(0);
          setMultiplier(1);
          setRoundState('RUNNING');
        }
        return;
      }

      if (phase === 'FLYING') {
        const m = Math.max(1, multiplierAt(elapsed));
        if (m >= ambientCrash) {
          const finalCrash = Math.round(ambientCrash * 100) / 100;
          setMultiplier(finalCrash);
          setRoundState('CRASHED');
          setLiveRounds((prev) => [
            {
              id: `live_${now}`,
              result: (finalCrash >= 2 ? 'CASHED_OUT' : 'CRASHED') as Round['result'],
              multiplier: finalCrash,
              createdAt: { seconds: Math.floor(now / 1000) },
            },
            ...prev,
          ].slice(0, 12));
          phase = 'PAUSE';
          phaseStart = now;
          return;
        }
        setMultiplier(m);
        return;
      }

      if (elapsed >= 2200) {
        phase = 'COUNTDOWN';
        phaseStart = now;
        setMultiplier(1);
        setRoundState('IDLE');
        setCountdown(3);
      }
    }, 60);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user, active]);

  const switchAuthMode = (next: AuthMode) => {
    setAuthMode(next);
    setNotice('');
    setNoticeTone('info');
    if (next === 'reset' && phone.trim() && !resetIdentifier.trim()) {
      setResetIdentifier(phone.trim());
    }
  };

  const resolveEmailFromPhone = async (
    phone254: string
  ): Promise<string | null> => {
    const snap = await getDoc(doc(db, 'phoneDirectory', phone254));
    if (!snap.exists()) return null;
    const data = snap.data() as { email?: string };
    return typeof data.email === 'string' && isValidEmail(data.email)
      ? data.email.trim().toLowerCase()
      : null;
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setNotice('');

    // --- RESET PASSWORD (accepts phone number OR recovery email) ---
    if (authMode === 'reset') {
      const raw = resetIdentifier.trim();
      if (!raw) {
        showNotice('Enter your phone number or recovery email.', 'error');
        return;
      }

      setBusy(true);
      try {
        let targetEmail: string | null = null;
        if (raw.includes('@')) {
          if (!isValidEmail(raw)) {
            showNotice('Enter a valid email address.', 'error');
            return;
          }
          targetEmail = raw.toLowerCase();
        } else {
          const phone254 = normalizeKenyanPhone(raw);
          if (!phone254) {
            showNotice(
              'Enter a valid Kenyan phone number (e.g. 0712 345 678) or recovery email.',
              'error'
            );
            return;
          }
          targetEmail = await resolveEmailFromPhone(phone254);
          if (!targetEmail) {
            showNotice(
              'No account with a recovery email was found for that phone number.',
              'error'
            );
            return;
          }
        }

        await sendPasswordResetEmail(auth, targetEmail);
        showNotice(
          `Password reset link sent to ${maskEmail(
            targetEmail
          )}. Check your inbox (and spam folder).`,
          'success'
        );
      } catch (err) {
        const code = (err as { code?: string }).code || '';
        if (code === 'auth/too-many-requests') {
          showNotice(
            'Too many reset requests. Please wait a bit and try again.',
            'error'
          );
        } else if (code === 'auth/user-not-found') {
          showNotice('No account was found with that email address.', 'error');
        } else {
          showNotice(
            'Could not send reset email. Make sure Email/Password sign-in is enabled in Firebase Authentication.',
            'error'
          );
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    // --- REGISTER (phone + recovery email + password) ---
    const phone254 = normalizeKenyanPhone(phone);
    if (!phone254) {
      showNotice(
        'Enter a valid Kenyan phone number, e.g. 0712 345 678.',
        'error'
      );
      return;
    }

    if (password.length < 6) {
      showNotice('Password must be at least 6 characters.', 'error');
      return;
    }

    if (authMode === 'register') {
      const cleanEmail = email.trim().toLowerCase();
      if (!isValidEmail(cleanEmail)) {
        showNotice(
          'Enter a valid recovery email so you can reset your password if you forget it.',
          'error'
        );
        return;
      }
      if (!adult) {
        showNotice('You must be 18 or older to register.', 'error');
        return;
      }

      setBusy(true);
      try {
        const existing = await getDoc(doc(db, 'phoneDirectory', phone254));
        if (existing.exists()) {
          showNotice(
            'This phone number is already registered. Sign in instead.',
            'error'
          );
          return;
        }

        const cred = await createUserWithEmailAndPassword(
          auth,
          cleanEmail,
          password
        );

        await Promise.all([
          setDoc(doc(db, 'phoneDirectory', phone254), {
            uid: cred.user.uid,
            phone: phone254,
            email: cleanEmail,
            createdAt: serverTimestamp(),
          }),
          setDoc(
            doc(db, 'users', cred.user.uid),
            {
              uid: cred.user.uid,
              email: cleanEmail,
              phone: phone254,
              currency: 'KES',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          ),
        ]);
      } catch (err) {
        const code = (err as { code?: string }).code || '';
        if (code === 'auth/email-already-in-use') {
          showNotice(
            'That recovery email is already linked to an account. Sign in or use Forgot password.',
            'error'
          );
        } else if (code === 'auth/operation-not-allowed') {
          showNotice(
            'Sign-in is not enabled yet. Enable Email/Password in Firebase Authentication.',
            'error'
          );
        } else {
          showNotice('Could not create account. Please try again.', 'error');
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    // --- LOGIN (phone + password) ---
    setBusy(true);
    try {
      const linkedEmail = await resolveEmailFromPhone(phone254);
      if (!linkedEmail) {
        showNotice(
          'No account found for that phone number. Create an account first.',
          'error'
        );
        return;
      }
      await signInWithEmailAndPassword(auth, linkedEmail, password);
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        showNotice(
          'Wrong phone number or password. Use "Forgot password?" below if needed.',
          'error'
        );
      } else if (code === 'auth/too-many-requests') {
        showNotice('Too many attempts. Try again later.', 'error');
      } else if (code === 'auth/operation-not-allowed') {
        showNotice(
          'Sign-in is not enabled yet. Enable Email/Password in Firebase Authentication.',
          'error'
        );
      } else {
        showNotice('Could not sign in. Please try again.', 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const play = async () => {
    if (!user || busy || active) return;
    if (!API_URL) {
      showNotice('Game server URL is not configured.', 'error');
      return;
    }
    if (!Number.isFinite(stake) || stake < MIN_STAKE || stake > MAX_STAKE) {
      showNotice(`Enter a stake between ${MIN_STAKE} and ${MAX_STAKE} KES.`, 'error');
      return;
    }
    setBusy(true);
    showNotice('');
    try {
      const token = await user.getIdToken();
      const resp = await fetch(`${API_URL}/api/bet`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ stake }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Could not start round.');
      }
      if (typeof data.cashBalance === 'number') {
        setCashBalance(data.cashBalance);
      }
      setActive({
        gameId: String(data.gameId),
        stake: Number(data.stake || stake),
        startedAt: Number(data.startedAt || Date.now()),
        growthRate: Number(data.growthRate || GROWTH_RATE),
      });
      setMultiplier(1);
      setCountdown(0);
      setRoundState('RUNNING');
      showNotice('Round started. Cash out before the crash.', 'info');
    } catch (err) {
      showNotice((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const cash = async () => {
    if (!user || !active || busy || settlingRef.current || !API_URL) return;
    settlingRef.current = true;
    setBusy(true);
    try {
      const token = await user.getIdToken();
      const resp = await fetch(`${API_URL}/api/cashout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ gameId: active.gameId }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Cash-out failed.');
      }
      if (typeof data.cashBalance === 'number') {
        setCashBalance(data.cashBalance);
      }
      if (data.status === 'CRASHED') {
        const cp = Number(data.crashPoint || 1);
        setMultiplier(cp);
        setRoundState('CRASHED');
        setActive(null);
        setLiveRounds((prev) =>
          [
            {
              id: active.gameId,
              result: 'CRASHED' as const,
              multiplier: cp,
              createdAt: { seconds: Math.floor(Date.now() / 1000) },
            },
            ...prev,
          ].slice(0, 12)
        );
        showNotice(`Crashed at ${cp.toFixed(2)}x. Your stake was lost.`, 'error');
        return;
      }
      const fm = Number(data.multiplier || 1);
      const payout = Number(data.payout || 0);
      setMultiplier(fm);
      setRoundState('CASHED_OUT');
      setActive(null);
      setLiveRounds((prev) =>
        [
          {
            id: active.gameId,
            result: 'CASHED_OUT' as const,
            multiplier: fm,
            createdAt: { seconds: Math.floor(Date.now() / 1000) },
          },
          ...prev,
        ].slice(0, 12)
      );
      showNotice(
        `Cashed out at ${fm.toFixed(2)}x · +${money(payout)} KES`,
        'success'
      );
    } catch (err) {
      setRoundState('CRASHED');
      setActive(null);
      showNotice((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };


  const submitPayment = async () => {
    if (!user || !payPanel || !API_URL) return;
    const amt = Number(payAmount);
    const isDep = payPanel === 'deposit';
    const lo = isDep ? 10 : 50;
    const hi = 20000;
    if (!Number.isInteger(amt) || amt < lo || amt > hi) {
      showNotice(`Enter a whole amount between ${lo} and ${hi} KES.`, 'error');
      return;
    }
    setBusy(true);
    showNotice('');
    try {
      const token = await user.getIdToken();
      const resp = await fetch(`${API_URL}/api/${isDep ? 'deposit' : 'withdraw'}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ amount: amt }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Payment request failed.');
      }
      if (!isDep && typeof data.cashBalance === 'number') {
        setCashBalance(data.cashBalance);
      }
      showNotice(
        isDep
          ? 'Check your phone and enter your M-Pesa PIN to complete the deposit.'
          : 'Withdrawal sent to your registered M-Pesa number.',
        'success'
      );
      setPayPanel(null);
      setPayAmount('');
    } catch (err) {
      showNotice((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const chartHeight = useMemo(
    () => Math.min(82, Math.max(8, (multiplier - 1) * 18)),
    [multiplier]
  );

  if (showIntro) {
    return (
      <main className="auth-shell">
        <div className="brand">
          <span className="brand-mark">P</span>
          <span>PAKAKUMI STASH4</span>
        </div>
        <HowToWinDemo />
        <button
          type="button"
          className="primary"
          onClick={() => setShowIntro(false)}
          style={{
            width: '100%',
            maxWidth: 420,
            margin: '0 auto',
            padding: '14px 18px',
            fontSize: 15,
            fontWeight: 800,
            borderRadius: 12,
          }}
        >
          {user ? 'CONTINUE TO GAME' : 'REGISTER / SIGN IN'}
        </button>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="auth-shell">
        <div className="brand">
          <span className="brand-mark">P</span>
          <span>PAKAKUMI STASH4</span>
        </div>
        <section className="auth-card">
          <div className="eyebrow">PAA · CRASH GAME</div>
          <h1>
            {authMode === 'register'
              ? 'Create your account'
              : authMode === 'reset'
                ? 'Reset your password'
                : 'Welcome back'}
          </h1>
          <p className="muted">
            {authMode === 'register'
              ? 'Use your Kenyan phone number and a recovery email for free password resets.'
              : authMode === 'reset'
                ? 'Enter your phone number or recovery email to receive a free password reset link.'
                : 'Sign in with your phone number and password.'}
          </p>

          <form onSubmit={handleAuthSubmit}>
            {authMode === 'reset' ? (
              <>
                <label htmlFor="reset-id">Phone number or recovery email</label>
                <input
                  id="reset-id"
                  value={resetIdentifier}
                  onChange={(e) => setResetIdentifier(e.target.value)}
                  type="text"
                  autoComplete="username"
                  placeholder="0712 345 678 or you@example.com"
                  required
                />
              </>
            ) : (
              <>
                <label htmlFor="auth-phone">Phone number</label>
                <input
                  id="auth-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="0712 345 678"
                  required
                />
              </>
            )}

            {authMode === 'register' && (
              <>
                <label htmlFor="auth-email">Recovery email (for password reset)</label>
                <input
                  id="auth-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  required
                />
              </>
            )}

            {authMode !== 'reset' && (
              <>
                <label htmlFor="auth-password">Password</label>
                <input
                  id="auth-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type="password"
                  autoComplete={
                    authMode === 'register' ? 'new-password' : 'current-password'
                  }
                  placeholder="At least 6 characters"
                  required
                />
              </>
            )}

            {authMode === 'login' && (
              <div className="auth-links-inline">
                <button
                  type="button"
                  className="inline-link"
                  onClick={() => switchAuthMode('reset')}
                >
                  Forgot password?
                </button>
              </div>
            )}

            {authMode === 'register' && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={adult}
                  onChange={(e) => setAdult(e.target.checked)}
                />
                I confirm that I am 18 or older.
              </label>
            )}

            <button className="primary full" type="submit" disabled={busy}>
              {busy
                ? 'Please wait...'
                : authMode === 'register'
                  ? 'Create account'
                  : authMode === 'reset'
                    ? 'Send reset link'
                    : 'Sign in'}
            </button>
          </form>

          {authMode === 'login' && (
            <button
              type="button"
              className="link-btn"
              onClick={() => switchAuthMode('register')}
            >
              New here? Create an account
            </button>
          )}
          {authMode === 'register' && (
            <button
              type="button"
              className="link-btn"
              onClick={() => switchAuthMode('login')}
            >
              Already have an account? Sign in
            </button>
          )}
          {authMode === 'reset' && (
            <button
              type="button"
              className="link-btn"
              onClick={() => switchAuthMode('login')}
            >
              Back to sign in
            </button>
          )}

          {notice && (
            <p
              className={`notice ${
                noticeTone === 'success'
                  ? 'success'
                  : noticeTone === 'error'
                    ? 'error'
                    : ''
              }`}
            >
              {notice}
            </p>
          )}

          <p className="tiny">18+ only.</p>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">P</span>
          <span>PAKAKUMI STASH4</span>
        </div>
        <div className="top-actions">
          <div className="balance cash-balance" title="Wallet">
            <Wallet size={16} />
            <span>{money(cashBalance)} <small>KES</small></span>
          </div>
          <button
            className="icon-btn"
            title="Sign out"
            onClick={() => signOut(auth)}
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <main className="layout">
        <section className="main-column">
          <div className="page-heading">
            <div>
              <div className="eyebrow">GAME ROOM</div>
              <h1>
                Paa <span>Crash</span>
              </h1>
              <p className="muted">
                Watch the multiplier climb. Cash out before it crashes.
              </p>
            </div>
          </div>

          <section className="game-panel">
            <div className="game-top">
              <span>
                <Activity size={15} /> MULTIPLIER
              </span>
              <span className="round-status">
                {roundState === 'RUNNING'
                  ? 'ROUND IN PROGRESS'
                  : roundState === 'CASHED_OUT'
                    ? 'CASHED OUT'
                    : roundState === 'CRASHED'
                      ? 'ROUND ENDED'
                      : countdown > 0 ? `NEXT ROUND IN ${countdown}s` : 'READY'}
              </span>
            </div>

            <div
              className="chart"
              style={
                { '--chart-height': `${chartHeight}%` } as React.CSSProperties
              }
            >
              <div className="grid-lines" />
              <div className="chart-glow" />
              <svg
                viewBox="0 0 800 300"
                preserveAspectRatio="none"
                className="chart-svg"
              >
                <path
                  d={
                    roundState === 'RUNNING'
                      ? `M 0 280 Q 130 270 210 235 T 390 170 T 560 ${Math.max(
                          35,
                          180 - chartHeight * 1.4
                        )} T 800 ${Math.max(12, 280 - chartHeight * 3)}`
                      : 'M 0 280 Q 130 270 210 235 T 390 170 T 560 120 T 800 55'
                  }
                  className="chart-path"
                />
              </svg>
              <div className="multiplier-readout">
                <strong className={roundState === 'CRASHED' ? 'red' : ''}>
                  {multiplier.toFixed(2)}x
                </strong>
                <span>
                  {roundState === 'RUNNING'
                    ? 'MULTIPLIER RISING'
                    : roundState === 'CRASHED'
                      ? 'CRASHED'
                      : roundState === 'CASHED_OUT'
                        ? 'WIN SECURED'
                        : countdown > 0 ? `LAUNCHING IN ${countdown}s · PLACE YOUR BET` : 'PLACE YOUR BET'}
                </span>
              </div>
            </div>

            <div className="game-controls">
              <div className="control-grid">
                <div className="field">
                  <label>STAKE</label>
                  <div className="stake-input">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={stakeInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '' || /^\d*(\.\d{0,2})?$/.test(raw)) {
                          setStakeInput(raw);
                        }
                      }}
                      placeholder="10"
                    />
                    <span>KES</span>
                  </div>
                  <div className="quick-stakes">
                    {[10, 25, 50, 100].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setStakeInput(String(v))}
                        className={stake === v ? 'selected' : ''}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label>AUTO CASH-OUT</label>
                  <div className="stake-input">
                    <input
                      value={autoCashout}
                      onChange={(e) => setAutoCashout(e.target.value)}
                      type="number"
                      min="0"
                      step="0.01"
                    />
                    <span>x</span>
                  </div>
                  <p className="field-hint">
                    Set 0 to disable automatic cash-out.
                  </p>
                </div>
              </div>

              <div className="button-row">
                <button
                  className="primary play-btn"
                  disabled={
                    busy ||
                    !!active ||
                    stakeInput === '' ||
                    !Number.isFinite(stake) ||
                    stake < MIN_STAKE ||
                    stake > MAX_STAKE ||
                    stake > cashBalance
                  }
                  onClick={play}
                >
                  <Zap size={17} />
                  {busy ? 'PLEASE WAIT' : 'START ROUND'}
                </button>
                <button
                  className="cash-btn"
                  disabled={!active || busy}
                  onClick={cash}
                >
                  <ArrowUpRight size={17} /> CASH OUT
                </button>
              </div>

              <div
                className={`notice-line ${
                  noticeTone === 'success'
                    ? 'ok'
                    : noticeTone === 'error'
                      ? 'bad'
                      : ''
                }`}
              >
                {notice}
              </div>
            </div>
          </section>

          <section className="history-panel">
            <div className="section-title">
              <div>
                <h2>Recent rounds</h2>
                <p className="muted">Latest round results</p>
              </div>
              <span className="history-count">
                {Math.min(12, [...liveRounds, ...history].length)} rounds
              </span>
            </div>
            <div className="round-list">
              {[...liveRounds, ...history].slice(0, 12).length ? (
                [...liveRounds, ...history].slice(0, 12).map((r) => (
                  <div className="round-chip" key={r.id}>
                    <span
                      className={
                        r.result === 'CASHED_OUT' ? 'green-dot' : 'red-dot'
                      }
                    />
                    <b>{(r.multiplier || 1).toFixed(2)}x</b>
                  </div>
                ))
              ) : (
                <p className="empty">Latest rounds will appear here.</p>
              )}
            </div>
          </section>
        </section>

        <aside className="side-column">
          <section className="side-card">
            <div className="side-title">
              <Wallet size={17} />
              <h3>Wallet</h3>
            </div>
            <div className="wallet-amount">
              {money(cashBalance)} <small>KES</small>
            </div>
            <div className="wallet-actions">
              <button
                type="button"
                className={PAYMENTS_ENABLED ? 'enabled' : ''}
                disabled={!PAYMENTS_ENABLED || busy}
                onClick={() => {
                  setPayPanel(payPanel === 'deposit' ? null : 'deposit');
                  setPayAmount('');
                }}
              >
                <ArrowDownToLine size={15} /> Deposit
              </button>
              <button
                type="button"
                className={PAYMENTS_ENABLED ? 'enabled' : ''}
                disabled={!PAYMENTS_ENABLED || busy || !!active}
                onClick={() => {
                  setPayPanel(payPanel === 'withdraw' ? null : 'withdraw');
                  setPayAmount('');
                }}
              >
                <ArrowUpRight size={15} /> Withdraw
              </button>
            </div>
            {PAYMENTS_ENABLED && payPanel && (
              <div className="pay-panel">
                <label>
                  {payPanel === 'deposit'
                    ? 'Deposit amount (10–20,000 KES)'
                    : 'Withdraw amount (50–20,000 KES)'}
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="e.g. 500"
                />
                <p className="muted small">
                  {payPanel === 'deposit'
                    ? 'You will receive an M-Pesa prompt on your registered phone.'
                    : 'Paid directly to your registered M-Pesa number.'}
                </p>
                <button
                  type="button"
                  className="primary full"
                  disabled={busy}
                  onClick={submitPayment}
                >
                  {busy
                    ? 'Please wait...'
                    : payPanel === 'deposit'
                      ? 'Send M-Pesa prompt'
                      : 'Withdraw to M-Pesa'}
                </button>
              </div>
            )}
          </section>

          <section className="side-card help-card">
            <div className="side-title">
              <CircleHelp size={17} />
              <h3>How to play</h3>
            </div>
            <ol>
              <li>Choose your stake.</li>
              <li>Start a round and watch the multiplier.</li>
              <li>Cash out before the hidden crash point.</li>
              <li>If the crash happens first, your stake is lost.</li>
            </ol>
          </section>

        </aside>
      </main>

      <footer>
        PAKAKUMI STASH4 © 2026
      </footer>
    </div>
  );
}
