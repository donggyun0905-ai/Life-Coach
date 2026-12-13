export const fmtInt = (v) => (v == null ? '-' : Math.round(v).toLocaleString('ko-KR'));

export function fmtSleep(min) {
  if (min == null) return { value: '-', unit: '' };
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return { value: m ? `${h}시간 ${m}분` : `${h}시간`, unit: '' };
}

export function fmtKm(m) {
  if (m == null) return '-';
  return (m / 1000).toFixed(m >= 10000 ? 0 : 1);
}

export function timeAgo(iso) {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 60000;
  if (diff < 1) return '방금 전';
  if (diff < 60) return `${Math.floor(diff)}분 전`;
  if (diff < 60 * 24) return `${Math.floor(diff / 60)}시간 전`;
  return `${Math.floor(diff / 60 / 24)}일 전`;
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 6) return '편안한 밤 보내세요';
  if (h < 11) return '좋은 아침이에요';
  if (h < 17) return '좋은 오후예요';
  return '편안한 저녁 보내세요';
}

// 공유 코드 형식: lcs_ + 32자 (휴대폰 앱이 서버에 등록할 때 받는다)
export const CODE_RE = /^lcs_[A-Za-z0-9_-]{32}$/;

// 목록에 보여 줄 때는 코드 일부만 (어깨 너머로 보이지 않게)
export const maskCode = (code) => (code ? `${code.slice(0, 8)}…` : '');

export function initial(name) {
  return (name || '?').trim().charAt(0) || '?';
}
