import axios from 'axios';
import { BASE_URL, request, withCode } from './client';

const q = encodeURIComponent;

// 모든 함수의 첫 인자 code = 보고 있는 사람의 공유 코드. 누구의 약인지는 서버가 코드로 정한다.

// 알약 사진 업로드 → LLM 분석 결과 반환
export async function uploadPillImage(code, file) {
  const formData = new FormData();
  formData.append('file', file);

  // Content-Type은 axios가 boundary 포함해서 자동 설정하도록 둔다
  const res = await axios.post(`${BASE_URL}/v1/ingest/pill_image`, formData, {
    headers: withCode(code),
    timeout: 90_000, // 서버 분석 제한(60초) + 업로드 여유. 끝없이 기다리지 않게.
  });
  return res.data;
}

// 복약 기록 조회
export function getPillList(code) {
  return request('/v1/ingest/pill_list', { headers: withCode(code) });
}

// 복약 기록 삭제 (그 코드 주인의 기록만 삭제됨)
export function deletePill(code, id) {
  return request(`/v1/ingest/pill/${q(id)}`, { method: 'DELETE', headers: withCode(code) });
}

// 오늘(또는 지정 날짜) 복약 체크 현황: { doses: { [pillId]: {morning, noon, night} } }
export function getDoses(code, date) {
  const d = date ? `?date=${q(date)}` : '';
  return request(`/v1/meds/doses${d}`, { headers: withCode(code) });
}

// 복약 체크 저장
export function setDose(code, pillId, slot, taken) {
  return request('/v1/meds/doses', {
    method: 'PUT',
    headers: withCode(code),
    body: { pill_id: pillId, slot, taken },
  });
}
