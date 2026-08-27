import type { LogEntry } from './api';

const TOOL_LABEL: Record<string, string> = {
  Read: '읽는 중',
  Write: '작성 중',
  Edit: '수정 중',
  Bash: '명령 실행 중',
  Glob: '파일 탐색 중',
  Grep: '검색 중',
};

export function formatLogEntry(entry: LogEntry): string {
  if (entry.t === 'tool_use') {
    const action = TOOL_LABEL[entry.tool ?? ''] ?? `${entry.tool} 실행 중`;
    if (entry.file) return `${action} · ${entry.file}`;
    return action;
  }
  if (entry.t === 'text') {
    return entry.text ?? '';
  }
  if (entry.t === 'tool_result') {
    return entry.ok === false ? '오류 발생' : '완료';
  }
  if (entry.t === 'system') {
    return entry.text ?? '';
  }
  return '';
}
