// toISOString()은 UTC 기준이라 한국 시간 자정~오전 9시에는 하루 전 날짜가 나온다.
// 날짜 문자열은 항상 이 함수로 "로컬 날짜" 기준으로 만든다.
export function toLocalDateString(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
