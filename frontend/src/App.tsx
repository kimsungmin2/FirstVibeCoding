import { useEffect, useState, useCallback, useRef, type CSSProperties } from 'react';
import { api, type Employee, type EmployeeId, type Task } from './api';
import { getRosterMeta } from './roster';
import { Hud } from './components/Hud';
import { DeskSpot } from './components/DeskSpot';
import { Avatar } from './components/Avatar';
import { Character } from './components/Character';
import { Ticker } from './components/Ticker';
import { TaskPanel } from './components/TaskPanel';
import { DelegateModal } from './components/DelegateModal';
import type { WanderBounds } from './useWander';

const POLL_INTERVAL_MS = 2500;

// A fixed seating chart: two rows facing each other across an aisle, like a
// real office — not a card grid. Back row = planning/design, front row =
// dev, assigned by list order so renaming an employee's id never reshuffles
// seats. PD's own seat sits below, facing the room. Employees themselves are
// rendered as separately-positioned Avatars that roam the whole floor while
// idle (ZEP-style) and walk back to their desk's anchor point once working.
const WALL_HEIGHT = 90;
const FLOOR_WIDTH = 760;
const FLOOR_HEIGHT = 620 + WALL_HEIGHT;
const DESK_POSITIONS = [
  { x: 20, y: 20 + WALL_HEIGHT },
  { x: 300, y: WALL_HEIGHT },
  { x: 580, y: 20 + WALL_HEIGHT },
  { x: 160, y: 280 + WALL_HEIGHT },
  { x: 440, y: 280 + WALL_HEIGHT },
];
const PD_SPOT = { x: 300, y: 480 + WALL_HEIGHT };
const AVATAR_HOME = DESK_POSITIONS.map((p) => ({ x: p.x + 75, y: p.y + 88 }));
const FLOOR_BOUNDS: WanderBounds = { minX: 40, maxX: FLOOR_WIDTH - 40, minY: WALL_HEIGHT + 30, maxY: FLOOR_HEIGHT - 60 };

export default function App() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedId, setSelectedId] = useState<EmployeeId | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [delegateOpen, setDelegateOpen] = useState(false);
  const [toasts, setToasts] = useState<IssueToast[]>([]);
  const seenIssueIdsRef = useRef<Set<string> | null>(null);
  const employeesRef = useRef<Employee[]>([]);

  const refreshTasks = useCallback(async () => {
    try {
      const list = await api.getTasks();
      setTasks(list);
      setConnectionError(null);

      const issues = list.filter((t) => t.status === 'failed' || t.status === 'needs_input');
      if (seenIssueIdsRef.current === null) {
        // First load: remember whatever's already there without alerting —
        // only genuinely new issues should interrupt the user.
        seenIssueIdsRef.current = new Set(issues.map((t) => t.id));
      } else {
        const newIssues = issues.filter((t) => !seenIssueIdsRef.current!.has(t.id));
        for (const t of newIssues) seenIssueIdsRef.current.add(t.id);
        if (newIssues.length > 0) {
          const empName = (id: string) => employeesRef.current.find((e) => e.id === id)?.name ?? id;
          setToasts((prev) => [
            ...prev,
            ...newIssues.map((t) => ({
              id: t.id,
              tone: t.status as 'failed' | 'needs_input',
              message:
                t.status === 'needs_input'
                  ? `${t.employeeId} · ${empName(t.employeeId)}가 확인을 요청했어요`
                  : `${t.employeeId} · ${empName(t.employeeId)}의 작업이 실패했어요`,
            })),
          ]);
        }
      }
    } catch (err) {
      setConnectionError(err instanceof Error ? err.message : '백엔드에 연결할 수 없습니다.');
    }
  }, []);

  useEffect(() => {
    api
      .getEmployees()
      .then((list) => {
        setEmployees(list);
        employeesRef.current = list;
      })
      .catch((err) => setConnectionError(err instanceof Error ? err.message : '백엔드에 연결할 수 없습니다.'));
    refreshTasks();
  }, [refreshTasks]);

  useEffect(() => {
    const interval = setInterval(refreshTasks, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [refreshTasks]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setTimeout(() => setToasts((prev) => prev.slice(1)), 6000);
    return () => clearTimeout(timer);
  }, [toasts]);

  const handleAssign = async (employeeId: EmployeeId, prompt: string) => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      await api.createTask(employeeId, prompt);
      await refreshTasks();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : '작업 배정에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedEmployee = employees.find((e) => e.id === selectedId) ?? null;
  const panelOpen = !!selectedEmployee;

  const runningCount = tasks.filter((t) => t.status === 'running' || t.status === 'pending').length;
  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const issueCount = tasks.filter((t) => t.status === 'failed' || t.status === 'needs_input').length;

  return (
    <div
      style={{
        fontFamily: "'Noto Sans KR', system-ui, sans-serif",
        color: '#4a3527',
        background: '#fbf3e7',
        backgroundImage: 'radial-gradient(#efe0c8 1.5px, transparent 1.5px)',
        backgroundSize: '18px 18px',
        width: '100vw',
        height: '100vh',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <Hud runningCount={runningCount} doneCount={doneCount} issueCount={issueCount} onDelegateClick={() => setDelegateOpen(true)} />

      <IssueToastStack toasts={toasts} onDismiss={dismissToast} />

      {delegateOpen && (
        <DelegateModal
          onClose={() => {
            setDelegateOpen(false);
            refreshTasks();
          }}
        />
      )}

      {connectionError && (
        <div
          style={{
            position: 'absolute',
            top: 72,
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#f7dede',
            color: '#a03f3f',
            borderRadius: 999,
            boxShadow: '0 4px 12px rgba(160,63,63,0.18)',
            padding: '8px 14px',
            fontSize: 12,
            zIndex: 40,
          }}
        >
          백엔드에 연결할 수 없어요: {connectionError} (backend가 실행 중인지 확인해주세요)
        </div>
      )}

      <div style={{ position: 'absolute', top: 64, left: 0, right: 0, bottom: 0, display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            flex: 1,
            position: 'relative',
            backgroundColor: '#eef5f0',
            backgroundImage: 'radial-gradient(#d7e8dd 1.6px, transparent 1.6px)',
            backgroundSize: '22px 22px',
            overflow: 'auto',
            padding: '34px 40px',
          }}
        >
          <div style={{ position: 'relative', width: FLOOR_WIDTH, height: FLOOR_HEIGHT, margin: '0 auto' }}>
            <OfficeWall width={FLOOR_WIDTH} height={WALL_HEIGHT} />

            {/* aisle rug between the two facing rows */}
            <div
              style={{
                position: 'absolute',
                left: 30,
                top: 210 + WALL_HEIGHT,
                width: FLOOR_WIDTH - 60,
                height: 56,
                background: 'rgba(232,163,61,0.14)',
                borderRadius: 20,
              }}
            />
            {/* potted plants for atmosphere */}
            <Plant x={FLOOR_WIDTH - 46} y={220 + WALL_HEIGHT} />
            <Plant x={4} y={220 + WALL_HEIGHT} />
            <WaterCooler x={FLOOR_WIDTH - 60} y={FLOOR_HEIGHT - 96} />
            <Bookshelf x={14} y={FLOOR_HEIGHT - 100} />

            {employees.map((emp, i) => {
              const pos = DESK_POSITIONS[i % DESK_POSITIONS.length];
              const latestTask = tasks
                .filter((t) => t.employeeId === emp.id)
                .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
              return (
                <DeskSpot
                  key={emp.id}
                  employee={emp}
                  meta={getRosterMeta(emp.roleKey)}
                  latestTask={latestTask}
                  selected={selectedId === emp.id}
                  x={pos.x}
                  y={pos.y}
                  onClick={() => {
                    setSelectedId(emp.id);
                    setSubmitError(null);
                  }}
                />
              );
            })}

            <PdSpot x={PD_SPOT.x} y={PD_SPOT.y} />

            {employees.map((emp, i) => {
              const home = AVATAR_HOME[i % AVATAR_HOME.length];
              const latestTask = tasks
                .filter((t) => t.employeeId === emp.id)
                .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
              const isWorking = latestTask?.status === 'running' || latestTask?.status === 'pending';
              return (
                <Avatar
                  key={emp.id}
                  meta={getRosterMeta(emp.roleKey)}
                  homeX={home.x}
                  homeY={home.y}
                  isWorking={isWorking}
                  bounds={FLOOR_BOUNDS}
                  selected={selectedId === emp.id}
                  onClick={() => {
                    setSelectedId(emp.id);
                    setSubmitError(null);
                  }}
                />
              );
            })}
          </div>
        </div>

        <Ticker tasks={tasks} employees={employees} />
      </div>

      {panelOpen && (
        <div
          style={{ position: 'absolute', inset: 0, top: 64, background: 'rgba(58,42,32,0.28)', zIndex: 25 }}
          onClick={() => setSelectedId(null)}
        />
      )}

      <div
        style={{
          position: 'absolute',
          top: 64,
          right: 0,
          bottom: 0,
          width: 320,
          background: '#fdf6ea',
          boxShadow: '-4px 0 20px rgba(58,42,32,0.10)',
          zIndex: 30,
          overflowY: 'auto',
          transform: panelOpen ? 'translateX(0)' : 'translateX(100%)',
          transition: 'transform 0.28s ease',
        }}
      >
        {selectedEmployee && (
          <TaskPanel
            employee={selectedEmployee}
            meta={getRosterMeta(selectedEmployee.roleKey)}
            tasks={tasks
              .filter((t) => t.employeeId === selectedEmployee.id)
              .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())}
            submitting={submitting}
            errorMessage={submitError}
            onSubmit={(prompt) => handleAssign(selectedEmployee.id, prompt)}
            onClose={() => setSelectedId(null)}
          />
        )}
      </div>
    </div>
  );
}

interface IssueToast {
  id: string;
  tone: 'failed' | 'needs_input';
  message: string;
}

function IssueToastStack({ toasts, onDismiss }: { toasts: IssueToast[]; onDismiss: (id: string) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div style={{ position: 'absolute', top: 76, right: 20, zIndex: 45, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {toasts.map((t) => (
        <div
          key={t.id}
          onClick={() => onDismiss(t.id)}
          style={{
            cursor: 'pointer',
            maxWidth: 280,
            fontSize: 12,
            fontWeight: 700,
            padding: '10px 14px',
            borderRadius: 14,
            color: t.tone === 'failed' ? '#a03f3f' : '#a3671f',
            background: t.tone === 'failed' ? '#f7dede' : '#fdead0',
            boxShadow: '0 6px 18px rgba(58,42,32,0.22)',
            animation: 'dc-tickerIn 0.25s ease',
          }}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}

function Plant({ x, y }: { x: number; y: number }) {
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: 40, pointerEvents: 'none' }}>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 2, marginBottom: -4 }}>
        <div style={{ width: 14, height: 20, background: '#5fae82', borderRadius: '60% 40% 50% 50% / 70% 70% 30% 30%', boxShadow: '0 2px 4px rgba(58,42,32,0.18)', transform: 'rotate(-18deg)' }} />
        <div style={{ width: 14, height: 24, background: '#7cc98f', borderRadius: '60% 40% 50% 50% / 70% 70% 30% 30%', boxShadow: '0 2px 4px rgba(58,42,32,0.18)' }} />
        <div style={{ width: 14, height: 20, background: '#5fae82', borderRadius: '60% 40% 50% 50% / 70% 70% 30% 30%', boxShadow: '0 2px 4px rgba(58,42,32,0.18)', transform: 'rotate(18deg)' }} />
      </div>
      <div style={{ width: 28, height: 20, margin: '0 auto', background: 'linear-gradient(180deg,#dcae7e,#c9986a)', borderRadius: '10px 10px 14px 14px', boxShadow: '0 2px 6px rgba(58,42,32,0.15)' }} />
    </div>
  );
}

function OfficeWall({ width, height }: { width: number; height: number }) {
  const windowStyle: CSSProperties = {
    position: 'absolute',
    top: 16,
    width: 96,
    height: height - 34,
    background: 'linear-gradient(180deg,#cfe6f7,#e8f3fb)',
    borderRadius: 18,
    boxShadow: '0 3px 10px rgba(58,42,32,0.12)',
  };
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width, height, pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg,#f7ecd8,#efe0c4)',
          boxShadow: '0 2px 10px rgba(58,42,32,0.08)',
        }}
      />
      {/* baseboard trim */}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, background: '#d8c39a' }} />

      <div style={{ ...windowStyle, left: 54 }}>
        <div style={{ position: 'absolute', left: '50%', top: 8, bottom: 8, width: 3, background: 'rgba(58,42,32,0.25)', borderRadius: 2, transform: 'translateX(-50%)' }} />
        <div style={{ position: 'absolute', top: '50%', left: 8, right: 8, height: 3, background: 'rgba(58,42,32,0.25)', borderRadius: 2, transform: 'translateY(-50%)' }} />
      </div>
      <div style={{ ...windowStyle, right: 54 }}>
        <div style={{ position: 'absolute', left: '50%', top: 8, bottom: 8, width: 3, background: 'rgba(58,42,32,0.25)', borderRadius: 2, transform: 'translateX(-50%)' }} />
        <div style={{ position: 'absolute', top: '50%', left: 8, right: 8, height: 3, background: 'rgba(58,42,32,0.25)', borderRadius: 2, transform: 'translateY(-50%)' }} />
      </div>

      {/* wall sign */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 20,
          transform: 'translateX(-50%)',
          background: '#fff8ec',
          borderRadius: 999,
          padding: '6px 18px',
          fontFamily: "'Jua', sans-serif",
          fontSize: 14,
          color: '#3a2a20',
          boxShadow: '0 4px 12px rgba(58,42,32,0.14)',
        }}
      >
        SM 오피스
      </div>
    </div>
  );
}

function WaterCooler({ x, y }: { x: number; y: number }) {
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: 34, pointerEvents: 'none' }}>
      <div style={{ width: 20, height: 22, margin: '0 auto', background: 'rgba(207,230,247,0.85)', borderRadius: '10px 10px 4px 4px', boxShadow: '0 2px 5px rgba(58,42,32,0.15)' }} />
      <div style={{ width: 30, height: 34, margin: '-2px auto 0', background: '#fff8ec', borderRadius: 14, boxShadow: '0 3px 8px rgba(58,42,32,0.14)' }} />
      <div style={{ width: 22, height: 6, margin: '0 auto', background: 'rgba(58,42,32,0.4)', borderRadius: 999 }} />
    </div>
  );
}

function Bookshelf({ x, y }: { x: number; y: number }) {
  const spineColors = ['#e8a33d', '#9b6fd1', '#5fae82', '#e87da0', '#5b93c4'];
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: 56,
        height: 46,
        background: 'linear-gradient(180deg,#dcae7e,#c9986a)',
        borderRadius: 16,
        boxShadow: '0 3px 8px rgba(58,42,32,0.16)',
        pointerEvents: 'none',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        gap: 2,
        padding: '4px 4px 3px',
      }}
    >
      {spineColors.map((c, i) => (
        <div key={i} style={{ width: 6, height: 12 + ((i * 7) % 14), background: c, borderRadius: 3 }} />
      ))}
    </div>
  );
}

function PdSpot({ x, y }: { x: number; y: number }) {
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: 150, textAlign: 'center', pointerEvents: 'none' }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="#ffce54" style={{ marginBottom: 2 }}>
        <path d="M3 8l4 3 5-6 5 6 4-3-2 10H5L3 8z" />
      </svg>
      <div style={{ display: 'flex', justifyContent: 'center', height: 60, alignItems: 'flex-end' }}>
        <Character sprite="pd-boss.png" pixelSize={4} bobDelay={0.5} working={false} wander={false} />
      </div>
      <div
        style={{
          width: 108,
          height: 24,
          margin: '2px auto 0',
          background: 'linear-gradient(180deg,#dcae7e,#c9986a)',
          borderRadius: 14,
          boxShadow: '0 3px 8px rgba(58,42,32,0.16)',
          position: 'relative',
        }}
      >
        <div style={{ position: 'absolute', left: '50%', top: -14, width: 30, height: 16, background: '#fff8ec', borderRadius: 6, transform: 'translateX(-50%)', boxShadow: '0 2px 5px rgba(58,42,32,0.12)' }} />
        <div style={{ position: 'absolute', left: '50%', top: -12, width: 24, height: 11, background: '#ffce54', borderRadius: 4, transform: 'translateX(-50%)' }} />
      </div>
      <div style={{ marginTop: 8, fontFamily: "'Jua', sans-serif", fontSize: 14, color: '#3a2a20' }}>총괄PD · YOU</div>
    </div>
  );
}
