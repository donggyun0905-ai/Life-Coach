import { request, withDeviceToken } from './client';

const q = encodeURIComponent;

// 오늘/기간 요약 (걸음, 칼로리, 수면, 심박 등 하루 단위 집계)
export function getMeSummary(uid, startDate, endDate) {
  return request(`/v1/data/me-summary?start_date=${q(startDate)}&end_date=${q(endDate)}`, {
    headers: withDeviceToken(uid),
  });
}

// 원시 데이터 (예: 특정 구간 심박수 샘플)
export function getMe(uid, type, startDate, endDate) {
  return request(`/v1/data/me?type=${q(type)}&start_date=${q(startDate)}&end_date=${q(endDate)}`, {
    headers: withDeviceToken(uid),
  });
}

// 오늘 요약 1건
export function getTodaySummary(uid) {
  return request('/v1/data/today-summary', { headers: withDeviceToken(uid) });
}

// 보호자용 건강 알림 (심박/산소포화도/데이터 미수신/활동량)
export function getAlerts(uid) {
  return request('/v1/data/alerts', { headers: withDeviceToken(uid) });
}

// AI 예측/습관 리포트
export function getAiReport(uid) {
  return request('/v1/ai/report', { headers: withDeviceToken(uid) });
}
