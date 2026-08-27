import type { Employee, Task } from '../api';

interface TickerProps {
  tasks: Task[];
  employees: Employee[];
}

function messageFor(task: Task, employeeName: string): string {
  const label = `${task.employeeId} · ${employeeName}`;
  const promptShort = task.prompt.length > 24 ? task.prompt.slice(0, 24) + '…' : task.prompt;
  switch (task.status) {
    case 'done':
      return `${label}가 "${promptShort}" 작업을 완료했습니다.`;
    case 'running':
      return `${label}가 "${promptShort}" 작업을 진행 중입니다.`;
    case 'failed':
      return `${label}의 "${promptShort}" 작업이 실패했습니다.`;
    default:
      return `${label}에게 "${promptShort}" 작업이 배정되었습니다.`;
  }
}

export function Ticker({ tasks, employees }: TickerProps) {
  const nameOf = (id: string) => employees.find((e) => e.id === id)?.name ?? id;

  const recent = [...tasks]
    .sort((a, b) => {
      const at = new Date(a.finishedAt ?? a.startedAt ?? a.createdAt).getTime();
      const bt = new Date(b.finishedAt ?? b.startedAt ?? b.createdAt).getTime();
      return bt - at;
    })
    .slice(0, 4);

  return (
    <div
      style={{
        height: 54,
        background: '#fff8ec',
        boxShadow: '0 -2px 14px rgba(58,42,32,0.08)',
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        padding: '0 20px',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          fontFamily: "'Jua', sans-serif",
          fontSize: 12,
          background: '#e8a33d',
          color: '#fff8ec',
          borderRadius: 999,
          padding: '4px 12px',
          flexShrink: 0,
        }}
      >
        NEWS
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {recent.length === 0 && <div style={{ fontSize: 12 }}>아직 아무 작업도 없어요. 직원을 클릭해서 첫 작업을 배정해보세요.</div>}
        {recent.map((t) => (
          <div key={t.id} style={{ fontSize: 12, animation: 'dc-tickerIn 0.25s ease' }}>
            • {messageFor(t, nameOf(t.employeeId))}
          </div>
        ))}
      </div>
    </div>
  );
}
