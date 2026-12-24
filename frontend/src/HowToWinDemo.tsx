import { useEffect, useState } from 'react';

type DemoPhase = 'STAKE' | 'FLYING' | 'WIN';

const TARGET_MULTIPLIER = 3.2;
const STAKE_AMOUNT = 100;
const START_WALLET = 1000;

export default function HowToWinDemo() {
  const [phase, setPhase] = useState<DemoPhase>('STAKE');
  const [mult, setMult] = useState(1);

  useEffect(() => {
    let cancelled = false;
    let phaseStart = Date.now();
    let current: DemoPhase = 'STAKE';

    const timer = window.setInterval(() => {
      if (cancelled) return;
      const elapsed = Date.now() - phaseStart;

      if (current === 'STAKE') {
        if (elapsed >= 1400) {
          current = 'FLYING';
          phaseStart = Date.now();
          setPhase('FLYING');
          setMult(1);
        }
        return;
      }

      if (current === 'FLYING') {
        const progress = Math.min(1, elapsed / 2600);
        const eased = 1 + (TARGET_MULTIPLIER - 1) * Math.pow(progress, 1.35);
        setMult(Math.round(eased * 100) / 100);
        if (progress >= 1) {
          current = 'WIN';
          phaseStart = Date.now();
          setPhase('WIN');
          setMult(TARGET_MULTIPLIER);
        }
        return;
      }

      if (elapsed >= 2600) {
        current = 'STAKE';
        phaseStart = Date.now();
        setPhase('STAKE');
        setMult(1);
      }
    }, 50);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const progress = Math.min(1, (mult - 1) / (TARGET_MULTIPLIER - 1));
  const endX = 20 + progress * 250;
  const endY = 128 - Math.pow(progress, 1.25) * 100;
  const payout = Math.round(STAKE_AMOUNT * mult);
  const wallet =
    phase === 'STAKE'
      ? START_WALLET
      : phase === 'FLYING'
        ? START_WALLET - STAKE_AMOUNT
        : START_WALLET - STAKE_AMOUNT + Math.round(STAKE_AMOUNT * TARGET_MULTIPLIER);

  return (
    <div
      style={{
        width: '100%',
        maxWidth: 420,
        margin: '0 auto 18px',
        padding: 16,
        borderRadius: 18,
        background: 'linear-gradient(180deg, #0f172a 0%, #090e1a 100%)',
        border: '1px solid rgba(16, 185, 129, 0.35)',
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.45)',
        color: '#f8fafc',
        fontFamily: 'inherit',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 10,
          fontSize: 12,
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontWeight: 700,
            letterSpacing: '0.06em',
            color: '#34d399',
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: '#10b981',
              boxShadow: '0 0 8px #10b981',
            }}
          />
          HOW TO PLAY &amp; WIN
        </span>
        <span style={{ color: '#cbd5e1', fontWeight: 600 }}>
          Wallet: <strong style={{ color: '#fff' }}>{wallet.toLocaleString()} KES</strong>
        </span>
      </div>

      <div
        style={{
          position: 'relative',
          height: 145,
          borderRadius: 12,
          background: '#050811',
          border: '1px solid rgba(148, 163, 184, 0.14)',
          overflow: 'hidden',
          marginBottom: 12,
        }}
      >
        <svg viewBox="0 0 300 145" style={{ width: '100%', height: '100%' }}>
          <defs>
            <linearGradient id="demoFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
            </linearGradient>
          </defs>
          {phase !== 'STAKE' && (
            <>
              <path
                d={`M 20 128 Q ${20 + progress * 150} 122, ${endX} ${endY} L ${endX} 128 Z`}
                fill="url(#demoFill)"
              />
              <path
                d={`M 20 128 Q ${20 + progress * 150} 122, ${endX} ${endY}`}
                fill="none"
                stroke="#34d399"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <circle cx={endX} cy={endY} r="5.5" fill="#fbbf24" />
            </>
          )}
        </svg>

        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              fontSize: 36,
              fontWeight: 800,
              color: phase === 'WIN' ? '#34d399' : '#f8fafc',
              textShadow:
                phase === 'WIN' ? '0 0 18px rgba(16, 185, 129, 0.65)' : 'none',
            }}
          >
            {mult.toFixed(2)}x
          </div>
          {phase === 'STAKE' && (
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
              Step 1: Stake {STAKE_AMOUNT} KES
            </div>
          )}
          {phase === 'FLYING' && (
            <div style={{ fontSize: 12, color: '#34d399', marginTop: 2 }}>
              Step 2: Watch the multiplier climb...
            </div>
          )}
          {phase === 'WIN' && (
            <div
              style={{
                marginTop: 4,
                padding: '4px 12px',
                borderRadius: 999,
                background: '#10b981',
                color: '#022c22',
                fontWeight: 800,
                fontSize: 12,
              }}
            >
              CASHED OUT · +{Math.round(STAKE_AMOUNT * TARGET_MULTIPLIER)} KES WON!
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <div
          style={{
            flex: 1,
            padding: '10px 12px',
            borderRadius: 10,
            background: '#1e293b',
            fontSize: 13,
            color: '#cbd5e1',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>Stake</span>
          <strong style={{ color: '#fff' }}>{STAKE_AMOUNT} KES</strong>
        </div>
        <div
          style={{
            flex: 1.25,
            padding: '10px 12px',
            borderRadius: 10,
            textAlign: 'center',
            fontSize: 13,
            fontWeight: 800,
            background:
              phase === 'WIN'
                ? '#10b981'
                : phase === 'FLYING'
                  ? 'linear-gradient(90deg, #f59e0b, #10b981)'
                  : '#334155',
            color: phase === 'STAKE' ? '#e2e8f0' : '#022c22',
            transform: phase === 'WIN' ? 'scale(1.03)' : 'scale(1)',
            transition: 'all 0.2s ease',
          }}
        >
          {phase === 'STAKE'
            ? 'READY TO START'
            : phase === 'FLYING'
              ? `CASH OUT ${payout} KES`
              : `WON +${Math.round(STAKE_AMOUNT * TARGET_MULTIPLIER)} KES`}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          marginTop: 10,
          fontSize: 11,
          color: '#94a3b8',
        }}
      >
        <span style={{ color: phase === 'STAKE' ? '#34d399' : undefined }}>1. Stake</span>
        <span style={{ color: phase === 'FLYING' ? '#34d399' : undefined }}>2. Launch</span>
        <span style={{ color: phase === 'WIN' ? '#34d399' : undefined }}>3. Cash Out &amp; Win</span>
      </div>
    </div>
  );
}
