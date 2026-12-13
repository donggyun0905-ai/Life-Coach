import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * 안드로이드 앱(Capacitor) 안에서만 동작하는 네이티브 기능.
 * 웹(브라우저/PWA)에서는 isNative 가 false 이고 모든 호출은 null 을 돌려준다.
 */
const LifeCoach = registerPlugin('LifeCoach');

export const isNative = Capacitor.isNativePlatform();

async function call(method, args) {
  if (!isNative) return null;
  try {
    return await LifeCoach[method](args);
  } catch (e) {
    console.warn(`[LifeCoach] ${method} 실패`, e);
    return null;
  }
}

/** { shareCode(서버 등록 전이면 null), healthConnectAvailable, permissionsGranted, lastSync(ISO 문자열 또는 null) } */
export const getNativeStatus = () => call('getStatus');
/** { granted: boolean } */
export const requestHealthPermissions = () => call('requestHealthPermissions');
/** { success: boolean } */
export const syncNow = () => call('syncNow');
export const openHealthConnect = () => call('openHealthConnect');
/** 공유 코드 새로 만들기 → { shareCode } */
export const rotateShareCode = () => call('rotateShareCode');
