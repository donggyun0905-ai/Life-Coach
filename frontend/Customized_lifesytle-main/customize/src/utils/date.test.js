import { toLocalDateString } from './date';

test('로컬 날짜 기준으로 YYYY-MM-DD를 만든다 (자정 직후에도 하루 밀리지 않음)', () => {
  expect(toLocalDateString(new Date(2026, 2, 1, 0, 30))).toBe('2026-03-01');
  expect(toLocalDateString(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
});
