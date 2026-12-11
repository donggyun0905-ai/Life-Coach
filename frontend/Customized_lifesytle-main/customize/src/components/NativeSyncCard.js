import { useCallback, useEffect, useState } from 'react';
import Icon from './Icon';
import { useToast } from './Toast';
import { getNativeStatus, isNative, openHealthConnect, requestHealthPermissions, syncNow } from '../native/lifecoach';
import { timeAgo } from '../utils/format';

/** 안드로이드 앱에서만 보이는 'Health Connect 연동' 카드 */
function NativeSyncCard() {
  const toast = useToast();
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => setStatus(await getNativeStatus()), []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (!isNative || !status) return null;

  const grant = async () => {
    const res = await requestHealthPermissions();
    await refresh();
    toast(res?.granted ? '건강 데이터 권한을 허용했어요' : '권한이 허용되지 않았어요');
  };

  const send = async () => {
    setBusy(true);
    const res = await syncNow();
    setBusy(false);
    await refresh();
    toast(res?.success ? '건강 데이터를 보냈어요' : '보내지 못했어요. 인터넷 연결을 확인해주세요.');
  };

  return (
    <section className="card">
      <div className="card-title">
        건강 데이터 연동
        <span className="hint">Health Connect</span>
      </div>
      {!status.healthConnectAvailable ? (
        <>
          <p className="muted">이 휴대폰에 Health Connect가 없어요. 설치하면 걸음·수면·심박을 자동으로 모아요.</p>
          <button className="btn btn-soft btn-block" style={{ marginTop: '0.8rem' }} onClick={openHealthConnect}>
            Health Connect 설치하기
          </button>
        </>
      ) : !status.permissionsGranted ? (
        <>
          <p className="muted">걸음·수면·심박·산소포화도를 읽을 수 있도록 권한을 허용해주세요.</p>
          <button className="btn btn-primary btn-block" style={{ marginTop: '0.8rem' }} onClick={grant}>
            권한 허용하기
          </button>
        </>
      ) : (
        <>
          <p className="muted">
            <Icon name="check" size={16} /> 연결됨 · 마지막 전송{' '}
            {status.lastSync ? timeAgo(status.lastSync) : '아직 없음'}
          </p>
          <button className="btn btn-soft btn-block" style={{ marginTop: '0.8rem' }} onClick={send} disabled={busy}>
            {busy ? '보내는 중…' : '지금 보내기'}
          </button>
        </>
      )}
    </section>
  );
}

export default NativeSyncCard;
