// 백엔드 서버 주소 + 인증 토큰을 한 곳에서 관리한다.
// .env / .env.local 의 REACT_APP_API_BASE_URL, REACT_APP_API_TOKEN 으로 설정한다.
//
// ⚠️ REACT_APP_* 값은 빌드 결과(JS 번들)에 그대로 들어가므로 "비밀"이 아니다.
//    이 토큰은 무작위 스캐너를 막는 1차 방어선일 뿐이고, 실제 사용자 인증(로그인)은 별도로 필요하다.
export const BASE_URL = process.env.REACT_APP_API_BASE_URL || 'http://localhost:8000';
const API_TOKEN = process.env.REACT_APP_API_TOKEN || 'local-dev-token';

export function withBearer() {
  return { Authorization: `Bearer ${API_TOKEN}` };
}

export function withDeviceToken(uid) {
  return { ...withBearer(), 'X-DEVICE-TOKEN': uid };
}

/**
 * fetch 기반 공용 요청 헬퍼.
 * - JSON 바디는 자동 직렬화
 * - 실패 시 상태코드 + 본문을 담은 Error를 던진다
 */
export async function request(path, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`${res.status} ${res.statusText}${text ? ` - ${text}` : ''}`);
  }

  if (res.status === 204) return null;
  return res.json();
}
