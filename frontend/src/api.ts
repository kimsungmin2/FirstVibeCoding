const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

// The backend seed assigns each employee an arbitrary id (was 'A'-'E', can now
// be any nickname) — `roleKey` is the stable identifier for role-based logic.
export type EmployeeId = string;
export type RoleKey = 'ASSISTANT_PD' | 'UI_UX' | 'DESIGNER' | 'BACKEND_DEV' | 'FRONTEND_DEV' | (string & {});

export interface Employee {
  id: EmployeeId;
  name: string;
  roleKey: RoleKey;
  systemPrompt: string;
  cwdRelativePath: string;
  allowedTools: string[];
  createdAt: string;
}

export type TaskStatus = 'pending' | 'running' | 'done' | 'failed' | 'needs_input';

export interface Task {
  id: string;
  employeeId: EmployeeId;
  prompt: string;
  status: TaskStatus;
  resultSummary: string | null;
  executionLog: string | null;
  costUsd: number | null;
  turnCount: number | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

// Mirrors backend/src/agent/agent-log.util.ts's condensed log entry shape.
export interface LogEntry {
  t: 'tool_use' | 'text' | 'tool_result' | 'system';
  tool?: string;
  file?: string;
  inputSummary?: string;
  text?: string;
  ok?: boolean;
  preview?: string;
  ts: string;
}

export type DelegationStatus = 'planning' | 'assigned' | 'failed';

export interface Delegation {
  id: string;
  instruction: string;
  status: DelegationStatus;
  planSummary: string | null;
  errorMessage: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export function parseExecutionLog(task: Pick<Task, 'executionLog'>): LogEntry[] {
  if (!task.executionLog) return [];
  try {
    const parsed = JSON.parse(task.executionLog);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `${res.status} ${res.statusText}`);
  }
  return res.json();
}

export const api = {
  getEmployees: () => request<Employee[]>('/employees'),
  getTasks: () => request<Task[]>('/tasks'),
  getTask: (id: string) => request<Task>(`/tasks/${id}`),
  createTask: (employeeId: EmployeeId, prompt: string) =>
    request<Task>('/tasks', {
      method: 'POST',
      body: JSON.stringify({ employeeId, prompt }),
    }),
  createDelegation: (instruction: string) =>
    request<Delegation>('/delegations', {
      method: 'POST',
      body: JSON.stringify({ instruction }),
    }),
  getDelegation: (id: string) => request<Delegation>(`/delegations/${id}`),
};
