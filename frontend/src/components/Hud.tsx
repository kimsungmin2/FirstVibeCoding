interface HudProps {
  runningCount: number;
  doneCount: number;
  issueCount: number;
  onDelegateClick: () => void;
}

export function Hud({ runningCount, doneCount, issueCount, onDelegateClick }: HudProps) {
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 64,
        background: 'linear-gradient(180deg,#ffefc4,#ffdca0)',
        boxShadow: '0 2px 14px rgba(58,42,32,0.12)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 20px',
        zIndex: 20,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div
          style={{
            width: 34,
            height: 34,
            background: '#e8a33d',
            borderRadius: 14,
            boxShadow: '0 2px 6px rgba(232,163,61,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <rect x="3" y="3" width="7" height="7" rx="3" fill="#fff8ec" />
            <rect x="14" y="3" width="7" height="7" rx="3" fill="#fff8ec" />
            <rect x="3" y="14" width="7" height="7" rx="3" fill="#fff8ec" />
            <rect x="14" y="14" width="7" height="7" rx="3" fill="#fff8ec" />
          </svg>
        </div>
        <div style={{ fontFamily: "'Jua', sans-serif", fontSize: 22, letterSpacing: 0.5, color: '#3a2a20' }}>SM 오피스</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Chip>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#3a2a20" strokeWidth="2">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 3" />
          </svg>
          진행중 {runningCount}
        </Chip>
        <Chip>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#3a2a20" strokeWidth="2">
            <path d="M20 6L9 17l-5-5" />
          </svg>
          완료 {doneCount}
        </Chip>
        {issueCount > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: '#fdead0',
              color: '#a3671f',
              borderRadius: 999,
              padding: '6px 14px',
              fontSize: 13,
              fontWeight: 700,
              boxShadow: '0 2px 8px rgba(58,42,32,0.10)',
            }}
          >
            <div style={{ width: 8, height: 8, borderRadius: 999, background: '#e8a33d', animation: 'dc-pulse 1s ease-in-out infinite' }} />
            이슈 {issueCount}
          </div>
        )}
        <div
          onClick={onDelegateClick}
          style={{
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: '#e8a33d',
            color: '#fff8ec',
            borderRadius: 999,
            padding: '6px 14px',
            fontSize: 13,
            fontWeight: 700,
            boxShadow: '0 3px 10px rgba(232,163,61,0.45)',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff8ec" strokeWidth="2.2">
            <path d="M4 12h16M13 5l7 7-7 7" />
          </svg>
          지시 내리기
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: '#3a2a20',
            color: '#fff8ec',
            borderRadius: 999,
            padding: '6px 14px 6px 8px',
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="#ffce54">
            <path d="M3 8l4 3 5-6 5 6 4-3-2 10H5L3 8z" />
          </svg>
          총괄 PD · YOU
        </div>
      </div>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        background: '#fff8ec',
        borderRadius: 999,
        boxShadow: '0 2px 8px rgba(58,42,32,0.10)',
        padding: '6px 14px',
        fontSize: 13,
        fontWeight: 700,
      }}
    >
      {children}
    </div>
  );
}
