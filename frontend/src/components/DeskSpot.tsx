import type { Employee, Task } from '../api';
import { parseExecutionLog } from '../api';
import type { RosterMeta } from '../roster';
import { formatLogEntry } from '../logFormat';

interface DeskSpotProps {
  employee: Employee;
  meta: RosterMeta;
  latestTask: Task | undefined;
  selected: boolean;
  onClick: () => void;
  x: number;
  y: number;
}

const SPOT_WIDTH = 150;

export function DeskSpot({ employee, meta, latestTask, selected, onClick, x, y }: DeskSpotProps) {
  const isWorking = latestTask?.status === 'running' || latestTask?.status === 'pending';
  const needsInput = latestTask?.status === 'needs_input';
  const statusLabel = needsInput ? '확인 필요' : isWorking ? '작업중' : '대기중';
  const statusDotColor = needsInput ? '#e8a33d' : isWorking ? '#4caf6d' : '#b0a493';

  const log = latestTask ? parseExecutionLog(latestTask) : [];
  const liveLine = isWorking && log.length > 0 ? formatLogEntry(log[log.length - 1]) : null;
  const taskLabel = needsInput
    ? latestTask!.resultSummary ?? '확인이 필요해요'
    : liveLine || (latestTask ? latestTask.prompt : '대기 중');

  return (
    <div
      onClick={onClick}
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: SPOT_WIDTH,
        cursor: 'pointer',
        borderRadius: 20,
        padding: '6px 4px',
        background: selected ? 'rgba(232,163,61,0.16)' : 'transparent',
        boxShadow: selected ? '0 0 0 3px #e8a33d' : 'none',
        transition: 'background 0.15s ease, box-shadow 0.15s ease',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            background: '#fff8ec',
            borderRadius: 999,
            boxShadow: '0 2px 6px rgba(58,42,32,0.10)',
            padding: '2px 8px',
            fontSize: 10,
            fontWeight: 700,
          }}
        >
          <div
            style={{
              width: 6,
              height: 6,
              borderRadius: 999,
              background: statusDotColor,
              animation: isWorking || needsInput ? 'dc-pulse 1.2s ease-in-out infinite' : undefined,
            }}
          />
          {statusLabel}
        </div>
      </div>

      <div
        style={{
          width: 100,
          height: 8,
          background: '#fff8ec',
          boxShadow: 'inset 0 1px 3px rgba(58,42,32,0.12)',
          borderRadius: 999,
          margin: '6px auto 4px',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: isWorking ? '60%' : '0%',
            background: '#7cc98f',
            borderRadius: 999,
            animation: isWorking ? 'dc-pulse 1.4s ease-in-out infinite' : undefined,
          }}
        />
      </div>

      <div
        style={{
          width: 108,
          height: 24,
          margin: '10px auto 0',
          background: 'linear-gradient(180deg,#dcae7e,#c9986a)',
          borderRadius: 14,
          boxShadow: '0 3px 8px rgba(58,42,32,0.16)',
          position: 'relative',
        }}
      >
        <div style={{ position: 'absolute', left: '50%', top: -14, width: 30, height: 16, background: '#fff8ec', borderRadius: 6, transform: 'translateX(-50%)', boxShadow: '0 2px 5px rgba(58,42,32,0.12)' }} />
        <div style={{ position: 'absolute', left: '50%', top: -12, width: 24, height: 11, background: meta.roleColor, borderRadius: 4, transform: 'translateX(-50%)' }} />
      </div>

      <div style={{ textAlign: 'center', marginTop: 8, fontFamily: "'Jua', sans-serif", fontSize: 14, color: '#3a2a20' }}>
        {employee.id} · {employee.name}
      </div>
      <div
        style={{
          textAlign: 'center',
          fontSize: 11,
          color: needsInput ? '#a3671f' : liveLine ? '#3a2a20' : '#8a7460',
          fontWeight: liveLine || needsInput ? 700 : 400,
          background: needsInput ? '#fdead0' : liveLine ? meta.chipBg : 'transparent',
          boxShadow: liveLine || needsInput ? '0 2px 6px rgba(58,42,32,0.10)' : 'none',
          borderRadius: liveLine || needsInput ? 999 : 0,
          padding: liveLine || needsInput ? '2px 8px' : 0,
          marginTop: 4,
          maxWidth: 138,
          margin: '4px auto 0',
          overflow: needsInput ? 'visible' : 'hidden',
          whiteSpace: needsInput ? 'normal' : 'nowrap',
          textOverflow: 'ellipsis',
          animation: liveLine || needsInput ? 'dc-tickerIn 0.2s ease' : undefined,
        }}
        key={taskLabel}
      >
        {taskLabel}
      </div>
    </div>
  );
}
