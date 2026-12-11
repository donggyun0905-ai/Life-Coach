import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon';
import Ring from '../components/Ring';
import TopBar from '../components/TopBar';
import { useSession } from '../context/SessionContext';
import useAsync from '../hooks/useAsync';
import { getAiReport, getAlerts, getTodaySummary } from '../api/health';
import { getDoses, getPillList } from '../api/pill';
import { fmtInt, fmtKm, greeting, timeAgo } from '../utils/format';

const GOALS = { steps: 4000, sleep: 480 };

const STATUS = {
  normal: { icon: 'shield', label: '건강해요', desc: '심박과 산소포화도가 안정적이에요.' },
  warn: { icon: 'alert', label: '주의가 필요해요', desc: '아래 내용을 확인해주세요.' },
  danger: { icon: 'alert', label: '지금 확인이 필요해요', desc: '상태를 바로 확인해주세요.' },
  unknown: { icon: 'phone', label: '기록을 기다리는 중', desc: '휴대폰 앱에서 동기화되면 여기에 표시돼요.' },
};

function StatusBanner({ data, loading, self }) {
  if (loading && !data) return <div className="skeleton" style={{ height: '8.5rem' }} />;
  const level = data?.level && STATUS[data.level] ? data.level : 'unknown';
  const s = STATUS[level];
  const alerts = (data?.alerts || []).filter((a) => a.level !== 'normal');
  const label = level === 'normal' && self ? '오늘 상태 좋아요' : s.label;

  return (
    <section className={`status ${level === 'normal' ? '' : level}`} aria-live="polite">
      <div className="status-head">
        <span className="status-icon">
          <Icon name={s.icon} size={24} />
        </span>
        <span className="status-label">{label}</span>
      </div>
      {alerts.length > 0 ? (
        <ul className="status-list">
          {alerts.map((a, i) => (
            <li key={i}>{a.message}</li>
          ))}
        </ul>
      ) : (
        <p className="status-desc">{s.desc}</p>
      )}
      {data?.last_seen && <p className="status-desc small">마지막 기록 {timeAgo(data.last_seen)}</p>}
    </section>
  );
}

function Tile({ icon, cls, label, value, unit }) {
  return (
    <div className="tile">
      <span className="tile-label">
        <Icon name={icon} size={20} className={cls} /> {label}
      </span>
      <span className="tile-value">
        {value}
        {value !== '-' && unit && <small>{unit}</small>}
      </span>
    </div>
  );
}

function Home() {
  const { active, role } = useSession();
  const uid = active?.uid;

  const alerts = useAsync(() => getAlerts(uid), [uid]);
  const today = useAsync(() => getTodaySummary(uid), [uid]);
  const report = useAsync(() => getAiReport(uid), [uid]);
  const meds = useAsync(async () => {
    const [pills, doses] = await Promise.all([getPillList(uid), getDoses(uid)]);
    const total = pills.length * 3;
    const taken = Object.values(doses.doses || {}).reduce((n, d) => n + Object.values(d).filter(Boolean).length, 0);
    return { count: pills.length, total, taken };
  }, [uid]);

  // 보호자 화면은 켜두고 보는 경우가 많아 5분마다 알림 갱신
  const reloadAlerts = alerts.reload;
  useEffect(() => {
    const t = setInterval(reloadAlerts, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [reloadAlerts]);

  const s = today.data?.has_summary ? today.data : null;
  const sleepH = s?.sleep_minutes != null ? (s.sleep_minutes / 60).toFixed(1) : '-';
  const pred = report.data?.prediction;
  const self = role === 'self';

  return (
    <main className="screen">
      <TopBar sub={greeting()} title={self ? '오늘의 건강' : `${active?.nickname}님 오늘`} />

      <StatusBanner data={alerts.data} loading={alerts.loading} self={self} />

      <section className="card">
        <div className="card-title">
          오늘 목표
          <span className="hint">{new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}</span>
        </div>
        <div className="rings">
          <div className="ring-card">
            <Ring value={s?.steps} goal={GOALS.steps}>
              <span className="ring-value">{fmtInt(s?.steps)}</span>
              <span className="ring-unit">걸음</span>
            </Ring>
            <span className="ring-label">
              <Icon name="steps" size={18} className="ic-step" /> 걸음
            </span>
            <span className="ring-goal">목표 {GOALS.steps.toLocaleString()}걸음</span>
          </div>
          <div className="ring-card">
            <Ring value={s?.sleep_minutes} goal={GOALS.sleep} color="#5b6ee1">
              <span className="ring-value">{sleepH}</span>
              <span className="ring-unit">시간</span>
            </Ring>
            <span className="ring-label">
              <Icon name="moon" size={18} className="ic-sleep" /> 수면
            </span>
            <span className="ring-goal">목표 8시간</span>
          </div>
        </div>
      </section>

      <div className="tiles">
        <Tile
          icon="heart"
          cls="ic-heart"
          label="심박수"
          value={fmtInt(alerts.data?.latest_heart_rate?.bpm ?? s?.avg_heart_rate)}
          unit="bpm"
        />
        <Tile icon="droplet" cls="ic-o2" label="산소포화도" value={fmtInt(alerts.data?.latest_oxygen?.percentage ?? s?.avg_oxygen)} unit="%" />
        <Tile icon="route" cls="ic-route" label="이동 거리" value={s ? fmtKm(s.distance_m) : '-'} unit="km" />
        <Tile icon="flame" cls="ic-fire" label="활동 칼로리" value={fmtInt(s?.calories_kcal)} unit="kcal" />
      </div>

      <Link to="/meds" className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
        <div className="card-title">
          오늘 복약
          <Icon name="chevronRight" className="muted" />
        </div>
        {meds.data && meds.data.count > 0 ? (
          <div className="dose-summary">
            <div className="progress" aria-hidden="true">
              <span style={{ width: `${(meds.data.taken / meds.data.total) * 100}%` }} />
            </div>
            <strong>
              {meds.data.taken}/{meds.data.total}
            </strong>
          </div>
        ) : (
          <p className="muted">{meds.loading ? '불러오는 중…' : '등록된 약이 없어요. 사진으로 약을 추가해보세요.'}</p>
        )}
      </Link>

      <section className="card">
        <div className="card-title">
          코치의 한마디
          {pred?.health_score != null && (
            <span className="score-pill">
              {pred.health_score}
              <small>점</small>
            </span>
          )}
        </div>
        <div className="coach">
          <span className="coach-badge">
            <Icon name="sparkles" />
          </span>
          <p className="coach-text">
            {report.loading
              ? '분석 중이에요…'
              : pred?.one_line_advice ||
                (report.data?.error ? '기록이 5일 이상 쌓이면 맞춤 조언을 드릴게요.' : '조언을 불러오지 못했어요.')}
          </p>
        </div>
        <Link to="/records" className="btn btn-ghost btn-block" style={{ marginTop: '1rem', textDecoration: 'none' }}>
          기록과 분석 자세히 보기
        </Link>
      </section>
    </main>
  );
}

export default Home;
