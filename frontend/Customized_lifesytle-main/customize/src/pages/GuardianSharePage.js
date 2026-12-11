import { useCallback, useEffect, useState } from 'react';
import AppHeader from '../components/AppHeader';
import CloseButton from '../components/CloseButton';
import { useSession } from '../context/SessionContext';
import { getPillList, deletePill, getDoses, setDose } from '../api/pill';
import { getAlerts, getTodaySummary } from '../api/health';
import './GuardianSharePage.css';

function GuardianSharePage() {
  const { selectedUser } = useSession();
  const uid = selectedUser?.uid;
  const nickname = selectedUser?.nickname || '사용자';

  const [alertInfo, setAlertInfo] = useState(null);
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState(null);

  const [pillList, setPillList] = useState([]);
  const [pillLoading, setPillLoading] = useState(false);
  const [pillError, setPillError] = useState(null);

  const loadPillList = useCallback(async () => {
    if (!uid) return;
    try {
      setPillLoading(true);
      setPillError(null);

      // 약 목록 + 오늘 복약 체크 현황(서버 저장)을 함께 불러온다
      const [data, doseRes] = await Promise.all([getPillList(uid), getDoses(uid).catch(() => null)]);
      const doses = doseRes?.doses || {};
      setPillList(
        (data || []).map((p) => ({
          ...p,
          morning: !!doses[p.id]?.morning,
          noon: !!doses[p.id]?.noon,
          night: !!doses[p.id]?.night,
        }))
      );
    } catch (err) {
      console.error('복약 리스트 불러오기 실패:', err);
      setPillError(err.message);
    } finally {
      setPillLoading(false);
    }
  }, [uid]);

  const deleteItem = async (id) => {
    if (!window.confirm('이 복약 기록을 삭제하시겠습니까?')) return;
    try {
      await deletePill(uid, id);
      await loadPillList();
    } catch (err) {
      console.error('복약 기록 삭제 실패:', err);
      alert('삭제에 실패했습니다.');
    }
  };

  useEffect(() => {
    if (!uid) return;

    const fetchAlerts = async () => {
      try {
        setAlertInfo(await getAlerts(uid));
      } catch (err) {
        console.error('건강 알림 불러오기 실패:', err);
      }
    };

    const fetchSummary = async () => {
      try {
        setSummaryLoading(true);
        setSummaryError(null);
        const json = await getTodaySummary(uid);
        setSummary(json?.has_summary ? json : null);
      } catch (err) {
        console.error('요약 데이터 불러오기 실패:', err);
        setSummaryError(err.message);
      } finally {
        setSummaryLoading(false);
      }
    };

    fetchAlerts();
    fetchSummary();
    loadPillList();

    // 보호자 화면은 켜두고 보는 경우가 많으므로 5분마다 알림 갱신
    const timer = setInterval(fetchAlerts, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [uid, loadPillList]);

  const LEVEL_MAP = { normal: 'health', warn: 'warn', danger: 'danger' };
  const level = LEVEL_MAP[alertInfo?.level] || 'none';
  const heart = alertInfo?.latest_heart_rate?.bpm ?? null;

  const toggleDose = async (id, field) => {
    const target = pillList.find((p) => p.id === id);
    if (!target) return;
    const next = !target[field];
    // 낙관적 업데이트 후 실패하면 되돌린다
    setPillList((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: next } : p)));
    try {
      await setDose(uid, id, field, next);
    } catch (err) {
      console.error('복약 체크 저장 실패:', err);
      setPillList((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: !next } : p)));
      alert('복약 체크를 저장하지 못했습니다.');
    }
  };

  return (
    <div className="app-shell guardian-container">
      <AppHeader />
      <CloseButton to="/get-feedback" />

      <aside className="profile">
        <div className="avatar">👤</div>
      </aside>

      <main className="health-summary">
        <h3>● {nickname}님의 최근 건강상태</h3>

        {summaryLoading ? (
          <p className="summary-text">오늘 데이터 불러오는 중...</p>
        ) : summaryError ? (
          <p className="summary-text error">요약 데이터를 불러오지 못했습니다.</p>
        ) : summary ? (
          <div className="summary-text">
            <p>📊 오늘 걸음 수: {summary.steps?.toLocaleString()} 보</p>
            <p>🫀 평균 심박수: {summary.avg_heart_rate != null ? Math.round(summary.avg_heart_rate) : '-'} bpm</p>
            <p>😴 수면 시간: {summary.sleep_minutes ?? '-'} 분</p>
            <p>🔥 소모 칼로리: {summary.calories_kcal != null ? Math.round(summary.calories_kcal) : '-'} kcal</p>
          </div>
        ) : (
          <p className="summary-text">오늘 기록된 건강 데이터가 없습니다.</p>
        )}
      </main>

      <aside className="health-alerts">
        <h3>● 현재 건강 알림</h3>

        <div className={`alert-item ${level !== 'health' ? 'hide-alert' : ''}`}>
          <div className="icon-heart">💚</div>
          <div className="heart-label">건강</div>
        </div>

        <div className={`alert-item ${level !== 'warn' ? 'hide-alert' : ''}`}>
          <div className="icon-warn">⚠️</div>
          <div className="warn-label">주의</div>
        </div>

        <div className={`alert-item ${level !== 'danger' ? 'hide-alert' : ''}`}>
          <div className="icon-danger">🚨</div>
          <div className="danger-label">위험</div>
        </div>

        {heart !== null && <p className="summary-text">최근 심박수: {Math.round(heart)} bpm</p>}
        {alertInfo?.alerts?.length > 0 && (
          <ul className="alert-messages">
            {alertInfo.alerts.map((a, i) => (
              <li key={i} className={`alert-msg ${a.level}`}>
                {a.message}
              </li>
            ))}
          </ul>
        )}
      </aside>

      <section className="med-status">
        <h3>● 복약 상태</h3>

        {pillLoading ? (
          <p className="summary-text">복약 정보를 불러오는 중...</p>
        ) : pillError ? (
          <p className="summary-text error">복약 정보를 불러오지 못했습니다.</p>
        ) : pillList.length === 0 ? (
          <p className="summary-text">등록된 복약 정보가 없습니다.</p>
        ) : (
          <div className="pill-table">
            <div className="pill-header-row">
              <span>약 이름</span>
              <span>아침</span>
              <span>점심</span>
              <span>저녁</span>
              <span> </span>
            </div>

            {pillList.map((p) => (
              <div className="pill-row" key={p.id}>
                <span className="pill-name">{p.pill_name}</span>

                <button type="button" className={`dose-toggle ${p.morning ? 'on' : 'off'}`} onClick={() => toggleDose(p.id, 'morning')}>
                  {p.morning ? '✅' : '❌'}
                </button>
                <button type="button" className={`dose-toggle ${p.noon ? 'on' : 'off'}`} onClick={() => toggleDose(p.id, 'noon')}>
                  {p.noon ? '✅' : '❌'}
                </button>
                <button type="button" className={`dose-toggle ${p.night ? 'on' : 'off'}`} onClick={() => toggleDose(p.id, 'night')}>
                  {p.night ? '✅' : '❌'}
                </button>

                <button type="button" className="pill-delete-btn" onClick={() => deleteItem(p.id)}>
                  삭제
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default GuardianSharePage;
