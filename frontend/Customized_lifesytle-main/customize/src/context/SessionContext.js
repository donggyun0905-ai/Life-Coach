import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// 이 기기에 저장되는 앱 상태.
//  role: 'self'(내 건강 보기) | 'guardian'(가족 돌보기)
//  people: 볼 수 있는 사람 목록 [{ uid, nickname }]
//          ※ uid 칸에는 서버 uid가 아니라 그 사람의 '공유 코드'(lcs_…)를 저장한다.
//            API 요청은 이 코드로 인증하고, 서버가 코드로 누구인지 정한다.
//  activeUid: 지금 보고 있는 사람
//  largeText: 큰 글씨 모드
// v3: 예전(v2)에 저장된 값은 기기 uid라서 새 서버에서 쓸 수 없다 → 버리고 처음부터.
const STORAGE_KEY = 'lifecoach.session.v3';
const EMPTY = { role: null, people: [], activeUid: null, largeText: false };

const SessionContext = createContext(null);

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...EMPTY, ...JSON.parse(raw) };
  } catch {
    // 저장소 접근 불가(프라이빗 모드 등) → 기본값
  }
  return EMPTY;
}

export function SessionProvider({ children }) {
  const [state, setState] = useState(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // 무시
    }
  }, [state]);

  useEffect(() => {
    document.documentElement.classList.toggle('large-text', !!state.largeText);
  }, [state.largeText]);

  const start = useCallback((role, uid, nickname) => {
    setState((s) => ({ ...s, role, people: [{ uid, nickname }], activeUid: uid }));
  }, []);

  const addPerson = useCallback((uid, nickname) => {
    setState((s) => {
      const exists = s.people.some((p) => p.uid === uid);
      const people = exists
        ? s.people.map((p) => (p.uid === uid ? { ...p, nickname } : p))
        : [...s.people, { uid, nickname }];
      return { ...s, people, activeUid: uid };
    });
  }, []);

  const renamePerson = useCallback((uid, nickname) => {
    setState((s) => ({ ...s, people: s.people.map((p) => (p.uid === uid ? { ...p, nickname } : p)) }));
  }, []);

  const removePerson = useCallback((uid) => {
    setState((s) => {
      const people = s.people.filter((p) => p.uid !== uid);
      const activeUid = s.activeUid === uid ? people[0]?.uid ?? null : s.activeUid;
      return { ...s, people, activeUid };
    });
  }, []);

  // 공유 코드가 바뀌었을 때 (휴대폰 앱에서 새로 만들기)
  const replaceCode = useCallback((oldCode, newCode) => {
    setState((s) => ({
      ...s,
      people: s.people.map((p) => (p.uid === oldCode ? { ...p, uid: newCode } : p)),
      activeUid: s.activeUid === oldCode ? newCode : s.activeUid,
    }));
  }, []);

  const setActive = useCallback((uid) => setState((s) => ({ ...s, activeUid: uid })), []);
  const setLargeText = useCallback((on) => setState((s) => ({ ...s, largeText: on })), []);
  const logout = useCallback(() => setState((s) => ({ ...EMPTY, largeText: s.largeText })), []);

  const value = useMemo(() => {
    const active = state.people.find((p) => p.uid === state.activeUid) || state.people[0] || null;
    return {
      ...state,
      active,
      isReady: !!state.role && !!active,
      start,
      addPerson,
      renamePerson,
      removePerson,
      replaceCode,
      setActive,
      setLargeText,
      logout,
    };
  }, [state, start, addPerson, renamePerson, removePerson, replaceCode, setActive, setLargeText, logout]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession은 SessionProvider 내부에서만 사용할 수 있습니다.');
  return ctx;
}
