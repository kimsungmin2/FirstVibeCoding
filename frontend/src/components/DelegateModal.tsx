import { useEffect, useRef, useState } from 'react';
import { api, type Delegation } from '../api';

interface DelegateModalProps {
  onClose: () => void;
}

const POLL_MS = 1500;

export function DelegateModal({ onClose }: DelegateModalProps) {
  const [instruction, setInstruction] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [delegation, setDelegation] = useState<Delegation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => () => clearInterval(pollRef.current), []);

  const handleSubmit = async () => {
    if (!instruction.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createDelegation(instruction.trim());
      setDelegation(created);
      pollRef.current = setInterval(async () => {
        try {
          const latest = await api.getDelegation(created.id);
          setDelegation(latest);
          if (latest.status !== 'planning') clearInterval(pollRef.current);
        } catch {
          clearInterval(pollRef.current);
        }
      }, POLL_MS);
    } catch (err) {
      setError(err instanceof Error ? err.message : '지시 전달에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const planning = delegation?.status === 'planning';
  const done = delegation && delegation.status !== 'planning';

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(58,42,32,0.35)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onClick={(e) => { if (e.target === e.currentTarget && !planning) onClose(); }}
    >
      <div style={{ width: 420, maxWidth: '90vw', background: '#fdf6ea', borderRadius: 20, boxShadow: '0 12px 32px rgba(58,42,32,0.28)', padding: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontFamily: "'Jua', sans-serif", fontSize: 18, color: '#3a2a20' }}>총괄 지시 내리기</div>
          {!planning && (
            <div
              onClick={onClose}
              style={{ cursor: 'pointer', width: 26, height: 26, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff8ec', boxShadow: '0 2px 8px rgba(58,42,32,0.12)' }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#3a2a20" strokeWidth="2.5">
                <path d="M5 5l14 14M19 5L5 19" />
              </svg>
            </div>
          )}
        </div>

        {!delegation && (
          <>
            <div style={{ fontSize: 12, color: '#8a7460', marginBottom: 10 }}>
              하나의 지시를 입력하면 보조PD가 읽고 관련된 팀원들에게 알아서 나눠 배정해요.
            </div>
            <textarea
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="예: 로그인 화면을 새로 만들어줘"
              rows={4}
              autoFocus
              style={{ width: '100%', fontFamily: "'Noto Sans KR', sans-serif", fontSize: 13, border: 'none', borderRadius: 14, padding: 10, resize: 'vertical', boxShadow: 'inset 0 0 0 1px rgba(58,42,32,0.10)' }}
            />
            <div
              onClick={handleSubmit}
              style={{
                marginTop: 10,
                cursor: submitting ? 'not-allowed' : 'pointer',
                opacity: submitting ? 0.55 : 1,
                background: '#e8a33d',
                color: '#fff8ec',
                fontSize: 13,
                fontWeight: 700,
                textAlign: 'center',
                padding: '10px 10px',
                borderRadius: 999,
                boxShadow: '0 4px 12px rgba(232,163,61,0.45)',
              }}
            >
              {submitting ? '전달하는 중…' : '보조PD에게 전달'}
            </div>
            {error && <div style={{ marginTop: 8, fontSize: 12, color: '#a03f3f' }}>{error}</div>}
          </>
        )}

        {planning && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '18px 4px', fontSize: 13, color: '#8a5a2a' }}>
            <div style={{ width: 8, height: 8, borderRadius: 999, background: '#e8a33d', animation: 'dc-pulse 1s ease-in-out infinite' }} />
            보조PD가 계획을 세우는 중…
          </div>
        )}

        {done && delegation.status === 'assigned' && (
          <div style={{ fontSize: 13, color: '#2f6f52', background: '#e1f2e8', borderRadius: 12, padding: 12, lineHeight: 1.6 }}>
            {delegation.planSummary}
          </div>
        )}

        {done && delegation.status === 'failed' && (
          <div style={{ fontSize: 13, color: '#a03f3f', background: '#f7dede', borderRadius: 12, padding: 12, lineHeight: 1.6 }}>
            계획을 세우지 못했어요: {delegation.errorMessage}
          </div>
        )}
      </div>
    </div>
  );
}
