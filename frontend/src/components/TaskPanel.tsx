import { useRef, useState } from 'react';
import type { Employee, Task } from '../api';
import { parseExecutionLog } from '../api';
import type { RosterMeta } from '../roster';
import { Character } from './Character';
import { formatLogEntry } from '../logFormat';

interface TaskPanelProps {
  employee: Employee;
  meta: RosterMeta;
  tasks: Task[];
  submitting: boolean;
  errorMessage: string | null;
  onSubmit: (prompt: string) => void;
  onClose: () => void;
}

const STATUS_STYLE: Record<Task['status'], { label: string; color: string; bg: string }> = {
  pending: { label: '대기', color: '#8a7460', bg: '#f0e4d0' },
  running: { label: '작업중', color: '#2f6f52', bg: '#e1f2e8' },
  done: { label: '완료', color: '#2f4f6f', bg: '#dceaf6' },
  failed: { label: '실패', color: '#a03f3f', bg: '#f7dede' },
  needs_input: { label: '확인 필요', color: '#a3671f', bg: '#fdead0' },
};

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return '방금 전';
  if (mins < 60) return `${mins}분 전`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}시간 전`;
  return `${Math.floor(hours / 24)}일 전`;
}

export function TaskPanel({ employee, meta, tasks, submitting, errorMessage, onSubmit, onClose }: TaskPanelProps) {
  const [prompt, setPrompt] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isBusy = tasks.some((t) => t.status === 'running' || t.status === 'pending');

  const handleSubmit = () => {
    if (!prompt.trim() || submitting || isBusy) return;
    onSubmit(prompt.trim());
    setPrompt('');
  };

  const handleRework = (t: Task) => {
    const prefix =
      t.status === 'failed'
        ? `이전 시도가 실패했어요 (사유: ${t.resultSummary ?? '알 수 없음'}). 다시 시도해주세요.\n원래 지시: "${t.prompt}"\n`
        : `이전 지시를 다시 요청합니다.\n원래 지시: "${t.prompt}"\n이전 결과: "${(t.resultSummary ?? '').slice(0, 200)}"\n`;
    setPrompt(`${prefix}개선 요청: `);
    textareaRef.current?.focus();
    textareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <div
          onClick={onClose}
          style={{
            cursor: 'pointer',
            width: 28,
            height: 28,
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#fff8ec',
            boxShadow: '0 2px 8px rgba(58,42,32,0.12)',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#3a2a20" strokeWidth="2.5">
            <path d="M5 5l14 14M19 5L5 19" />
          </svg>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: -10 }}>
        <div
          style={{
            width: 96,
            height: 96,
            borderRadius: 999,
            background: meta.chipBg,
            boxShadow: '0 4px 14px rgba(58,42,32,0.14)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            paddingTop: 8,
          }}
        >
          <Character sprite={meta.sprite} pixelSize={7} bobDelay={0} working={isBusy} wander={false} />
        </div>
        <div style={{ fontFamily: "'Jua', sans-serif", fontSize: 20, marginTop: 10, color: '#3a2a20' }}>
          {employee.id} · {employee.name}
        </div>
      </div>

      <div style={{ marginTop: 20 }}>
        <div style={{ fontFamily: "'Jua', sans-serif", fontSize: 13, color: '#8a5a2a', marginBottom: 8 }}>새 작업 지시</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {meta.suggestions.map((s) => (
            <div
              key={s}
              onClick={() => setPrompt(s)}
              style={{
                cursor: 'pointer',
                fontSize: 11,
                background: '#fff8ec',
                borderRadius: 999,
                boxShadow: '0 2px 6px rgba(58,42,32,0.10)',
                padding: '4px 9px',
              }}
            >
              {s}
            </div>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="어떤 작업을 시킬까요? 구체적으로 적을수록 결과가 좋아요."
          rows={4}
          style={{
            width: '100%',
            fontFamily: "'Noto Sans KR', sans-serif",
            fontSize: 12,
            border: 'none',
            borderRadius: 14,
            padding: 8,
            resize: 'vertical',
            boxShadow: 'inset 0 0 0 1px rgba(58,42,32,0.10)',
          }}
        />
        <div
          onClick={handleSubmit}
          style={{
            marginTop: 8,
            cursor: submitting || isBusy ? 'not-allowed' : 'pointer',
            opacity: submitting || isBusy ? 0.55 : 1,
            background: '#e8a33d',
            color: '#fff8ec',
            fontSize: 12,
            fontWeight: 700,
            textAlign: 'center',
            padding: '9px 10px',
            borderRadius: 999,
            boxShadow: '0 4px 12px rgba(232,163,61,0.45)',
          }}
        >
          {isBusy ? '작업 진행 중…' : submitting ? '배정하는 중…' : '배정하기'}
        </div>
        {errorMessage && (
          <div style={{ marginTop: 6, fontSize: 11, color: '#a03f3f' }}>{errorMessage}</div>
        )}
      </div>

      <div style={{ marginTop: 20 }}>
        <div style={{ fontFamily: "'Jua', sans-serif", fontSize: 13, color: '#8a5a2a', marginBottom: 8 }}>작업 이력</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 320, overflowY: 'auto' }}>
          {tasks.length === 0 && <div style={{ fontSize: 12, color: '#8a7460' }}>아직 배정된 작업이 없어요.</div>}
          {tasks.map((t) => {
            const s = STATUS_STYLE[t.status];
            return (
              <div key={t.id} style={{ background: '#fff8ec', borderRadius: 14, boxShadow: '0 2px 8px rgba(58,42,32,0.08)', padding: '8px 10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: s.color, background: s.bg, borderRadius: 999, padding: '1px 8px' }}>
                    {s.label}
                  </span>
                  <span style={{ fontSize: 10, color: '#a89680' }}>{timeAgo(t.createdAt)}</span>
                </div>
                <div style={{ fontSize: 12, marginBottom: t.resultSummary ? 4 : 0 }}>{t.prompt}</div>
                {t.status === 'running' && (
                  <div
                    style={{
                      fontSize: 11,
                      color: '#2f6f52',
                      background: '#e1f2e8',
                      border: '1px dashed #b6d9c4',
                      borderRadius: 6,
                      padding: '5px 8px',
                      marginTop: 4,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                    }}
                  >
                    {parseExecutionLog(t)
                      .slice(-3)
                      .map((entry, i) => (
                        <div key={i} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          · {formatLogEntry(entry)}
                        </div>
                      ))}
                    {parseExecutionLog(t).length === 0 && <div>시작하는 중…</div>}
                  </div>
                )}
                {t.resultSummary && (
                  <div style={{ fontSize: 11, color: '#6b5a45', borderTop: '1px dashed #e0d2b8', paddingTop: 4 }}>
                    {t.resultSummary.length > 160 ? t.resultSummary.slice(0, 160) + '…' : t.resultSummary}
                  </div>
                )}
                {(t.status === 'done' || t.status === 'failed' || t.status === 'needs_input') && (
                  <div
                    onClick={() => handleRework(t)}
                    style={{
                      marginTop: 6,
                      cursor: 'pointer',
                      display: 'inline-block',
                      fontSize: 10,
                      fontWeight: 700,
                      color: '#8a5a2a',
                      background: '#fce8c9',
                      borderRadius: 999,
                      padding: '3px 9px',
                    }}
                  >
                    다시 요청하기 ↻
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
