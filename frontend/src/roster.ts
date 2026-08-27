import type { RoleKey } from './api';

export interface RosterMeta {
  roleColor: string;
  chipBg: string;
  sprite: string;
  suggestions: string[];
}

const DEFAULT_META: RosterMeta = {
  roleColor: '#8a7460',
  chipBg: '#ece2d0',
  sprite: 'assistant-pd.png',
  suggestions: [],
};

// Keyed by roleKey (stable) rather than employee id, which can be renamed
// (nicknames, etc.) without breaking the visual/role mapping. sprite points
// at a file under public/sprites/urban/ (Kenney "RPG Urban Pack", CC0).
const ROSTER_META_BY_ROLE: Record<string, RosterMeta> = {
  ASSISTANT_PD: {
    roleColor: '#e8a33d',
    chipBg: '#fce8c9',
    sprite: 'assistant-pd.png',
    suggestions: ['일정 조율', '기획서 검토', '팀 미팅 준비'],
  },
  UI_UX: {
    roleColor: '#9b6fd1',
    chipBg: '#ede3f8',
    sprite: 'ui-ux.png',
    suggestions: ['메인 화면 와이어프레임', '유저 플로우 정리', '버튼 인터랙션 설계'],
  },
  DESIGNER: {
    roleColor: '#e87da0',
    chipBg: '#fbe1ea',
    sprite: 'designer.png',
    suggestions: ['캐릭터 일러스트', 'UI 아이콘 제작', '타이틀 로고 디자인'],
  },
  BACKEND_DEV: {
    roleColor: '#5b93c4',
    chipBg: '#dceaf6',
    sprite: 'backend.png',
    suggestions: ['API 서버 구축', 'DB 스키마 설계', '로그인 인증 구현'],
  },
  FRONTEND_DEV: {
    roleColor: '#5fae82',
    chipBg: '#e1f2e8',
    sprite: 'frontend.png',
    suggestions: ['대시보드 화면 구현', '상태관리 연동', '반응형 레이아웃 작업'],
  },
};

export function getRosterMeta(roleKey: RoleKey): RosterMeta {
  return ROSTER_META_BY_ROLE[roleKey] ?? DEFAULT_META;
}
