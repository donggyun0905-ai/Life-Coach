// 백엔드 서버 주소 + 인증을 한 곳에서 관리한다.
// 서버 주소는 .env / .env.local 의 REACT_APP_API_BASE_URL 로 설정한다.
//
// 인증: 공용 토큰은 없다. 요청마다 "공유 코드"(휴대폰 앱이 서버에 등록할 때 받은 lcs_… 코드)를
// Authorization: Bearer 로 보내고, 서버가 그 코드로 누구의 데이터인지 정한다.
export const BASE_URL = process.env.REACT_APP_API_BASE_URL || 'http://localhost:8000';

export function withCode(code) {
  return { Authorization: `Bearer ${code}` };
}

/**
 * fetch 기반 공용 요청 헬퍼.
 * - JSON 바디는 자동 직렬화
 * - 실패 시 상태코드 + 본문을 담은 Error를 던진다 (err.status 로 상태코드 확인 가능)
 */
export async function request(path, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`${res.status} ${res.statusText}${text ? ` - ${text}` : ''}`);
    err.status = res.status;
    throw err;
  }

  if (res.status === 204) return null;
  return res.json();
}

// 코드가 맞는지 확인 (코드 입력 화면). 맞으면 { uid, scope }, 틀리면 status 401 에러.
export function checkCode(code) {
  return request('/v1/devices/me', { headers: withCode(code) });
}
