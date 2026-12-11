import axios from 'axios';
import { BASE_URL, request, withBearer } from './client';

const q = encodeURIComponent;

// 알약 사진 업로드 → LLM 분석 결과 반환
export async function uploadPillImage(uid, file) {
  const formData = new FormData();
  formData.append('uid', uid);
  formData.append('file', file);

  // Content-Type은 axios가 boundary 포함해서 자동 설정하도록 둔다
  const res = await axios.post(`${BASE_URL}/v1/ingest/pill_image`, formData, {
    headers: withBearer(),
    timeout: 90_000, // 서버 분석 제한(60초) + 업로드 여유. 끝없이 기다리지 않게.
  });
  return res.data;
}

// 사용자별 복약 기록 조회
export function getPillList(uid) {
  return request(`/v1/ingest/pill_list?uid=${q(uid)}`, { headers: withBearer() });
}

// 복약 기록 삭제 (본인 uid의 기록만 삭제됨)
export function deletePill(uid, id) {
  return request(`/v1/ingest/pill/${q(id)}?uid=${q(uid)}`, { method: 'DELETE', headers: withBearer() });
}

// 오늘(또는 지정 날짜) 복약 체크 현황: { doses: { [pillId]: {morning, noon, night} } }
export function getDoses(uid, date) {
  const d = date ? `&date=${q(date)}` : '';
  return request(`/v1/meds/doses?uid=${q(uid)}${d}`, { headers: withBearer() });
}

// 복약 체크 저장
export function setDose(uid, pillId, slot, taken) {
  return request(`/v1/meds/doses?uid=${q(uid)}`, {
    method: 'PUT',
    headers: withBearer(),
    body: { pill_id: pillId, slot, taken },
  });
}
