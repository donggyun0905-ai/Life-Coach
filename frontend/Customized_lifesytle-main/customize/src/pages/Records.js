import { useMemo, useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import Empty from '../components/Empty';
import Icon from '../components/Icon';
import TopBar from '../components/TopBar';
import { useSession } from '../context/SessionContext';
import useAsync from '../hooks/useAsync';
import { getAiReport, getMeSummary } from '../api/health';
import { toLocalDateString } from '../utils/date';

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, Filler, Tooltip);

const METRICS = [
  { key: 'steps', label: '걸음', icon: 'steps', unit: '걸음', color: '#1e9c78', goal: 4000, chart: 'bar', fmt: (v) => Math.round(v).toLocaleString() },
  { key: 'sleep_minutes', label: '수면', icon: 'moon', unit: '시간', color: '#5b6ee1', goal: 480, chart: 'bar', fmt: (v) => (v / 60).toFixed(1), scale: 1 / 60 },
  { key: 'avg_heart_rate', label: '심박', icon: 'heart', unit: 'bpm', color: '#e0505a', chart: 'line', fmt: (v) => Math.round(v) },
  { key: 'avg_oxygen', label: '산소', icon: 'droplet', unit: '%', color: '#2a9ad6', chart: 'line', fmt: (v) => v.toFixed(1) },
  { key: 'distance_m', label: '거리', icon: 'route', unit: 'km', color: '#8a63d2', chart: 'bar', fmt: (v) => (v / 1000).toFixed(1), scale: 1 / 1000 },
  { key: 'calories_kcal', label: '칼로리', icon: 'flame', unit: 'kcal', color: '#ef7b2d', chart: 'bar', fmt: (v) => Math.round(v).toLocaleString() },
];

const PERIODS = [
  { days: 7, label: '1주' },
  { days: 30, label: '1개월' },
  { days: 90, label: '3개월' },
];

function Records() {
  const { active } = useSession();
  const uid = active?.uid;
  const [metricKey, setMetricKey] = useState('steps');
  const [days, setDays] = useState(7);
  const metric = METRICS.find((m) => m.key === metricKey);

  const summary = useAsync(() => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (days - 1));
    return getMeSummary(uid, toLocalDateString(start), toLocalDateString(end));
  }, [uid, days]);
  const report = useAsync(() => getAiReport(uid), [uid]);

  const points = useMemo(() => {
    const rows = summary.data?.summary || [];
    const byDate = new Map(rows.map((r) => [String(r.date).slice(0, 10), r[metricKey]]));
    // 기록이 없는 날도 축에 표시 (빈칸으로)
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = toLocalDateString(d);
      const v = byDate.get(key);
      out.push({ date: d, value: v == null ? null : v });
    }
    return out;
  }, [summary.data, metricKey, days]);

  const values = points.map((p) => p.value).filter((v) => v != null && (metricKey.startsWith('avg') ? v > 0 : true));
  const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const max = values.length ? Math.max(...values) : null;
  const hit = metric.goal ? values.filter((v) => v >= metric.goal).length : null;

  const scale = metric.scale || 1;
  const labels = points.map((p) =>
    days <= 7 ? p.date.toLocaleDateString('ko-KR', { weekday: 'short' }) : `${p.date.getMonth() + 1}/${p.date.getDate()}`
  );
  const dataset = {
    data: points.map((p) => (p.value == null ? null : +(p.value * scale).toFixed(2))),
    backgroundColor: metric.color,
    borderColor: metric.color,
    borderRadius: 6,
    maxBarThickness: 28,
    tension: 0.35,
    pointRadius: days <= 30 ? 3 : 0,
    spanGaps: true,
    fill: metric.chart === 'line' ? { target: 'origin', above: `${metric.color}1a` } : false,
  };
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: { label: (ctx) => `${ctx.formattedValue} ${metric.unit}` } },
    },
    scales: {
      x: { grid: { display: false }, ticks: { maxTicksLimit: 7, font: { size: 13 } } },
      y: { beginAtZero: metric.chart === 'bar', grid: { color: '#eef1ef' }, ticks: { maxTicksLimit: 5, font: { size: 12 } } },
    },
  };

  const habit = report.data?.habit;
  const pred = report.data?.prediction;

  return (
    <main className="screen">
      <TopBar title="건강 기록" />

      <div className="chips" role="tablist" aria-label="항목">
        {METRICS.map((m) => (
          <button
            key={m.key}
            role="tab"
            aria-selected={m.key === metricKey}
            className={`chip ${m.key === metricKey ? 'on' : ''}`}
            onClick={() => setMetricKey(m.key)}
          >
            <Icon name={m.icon} size={18} /> {m.label}
          </button>
        ))}
      </div>

      <section className="card">
        <div className="segmented" role="tablist" aria-label="기간">
          {PERIODS.map((p) => (
            <button key={p.days} className={p.days === days ? 'on' : ''} onClick={() => setDays(p.days)} role="tab" aria-selected={p.days === days}>
              {p.label}
            </button>
          ))}
        </div>

        <div className="chart-box" style={{ marginTop: '1rem' }}>
          {summary.loading ? (
            <div className="skeleton" style={{ height: '100%' }} />
          ) : summary.error ? (
            <Empty icon="alert" title="불러오지 못했어요">
              <button className="btn btn-sm btn-ghost" onClick={summary.reload}>
                다시 시도
              </button>
            </Empty>
          ) : values.length === 0 ? (
            <Empty icon={metric.icon} title="이 기간에 기록이 없어요" />
          ) : metric.chart === 'bar' ? (
            <Bar data={{ labels, datasets: [dataset] }} options={options} />
          ) : (
            <Line data={{ labels, datasets: [dataset] }} options={options} />
          )}
        </div>

        <div className="stats">
          <div className="stat">
            <div className="stat-label">평균</div>
            <div className="stat-value">{avg != null ? metric.fmt(avg) : '-'}</div>
          </div>
          <div className="stat">
            <div className="stat-label">최고</div>
            <div className="stat-value">{max != null ? metric.fmt(max) : '-'}</div>
          </div>
          <div className="stat">
            <div className="stat-label">{metric.goal ? '목표 달성' : '기록한 날'}</div>
            <div className="stat-value">{metric.goal ? `${hit}일` : `${values.length}일`}</div>
          </div>
        </div>
        <p className="small muted" style={{ marginTop: '0.6rem', textAlign: 'right' }}>
          단위: {metric.unit}
        </p>
      </section>

      <section className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
            <Icon name="sparkles" size={20} style={{ color: '#d37a12' }} /> 코치 분석
          </span>
          {pred?.health_score != null && <span className="score-pill">{pred.health_score}점</span>}
        </div>
        {report.loading ? (
          <div className="skeleton" style={{ height: '5rem' }} />
        ) : report.error ? (
          <Empty
            icon="alert"
            title="분석을 불러오지 못했어요"
            action={
              <button className="btn btn-sm btn-ghost" onClick={report.reload}>
                다시 시도
              </button>
            }
          >
            인터넷 연결을 확인해주세요.
          </Empty>
        ) : habit ? (
          <div style={{ display: 'grid', gap: '0.8rem' }}>
            <div>
              <p className="section-label" style={{ margin: '0 0 0.2rem' }}>지난 한 달</p>
              <p>{habit.summary_of_last_month}</p>
            </div>
            <div>
              <p className="section-label" style={{ margin: '0 0 0.2rem' }}>이렇게 해보세요</p>
              <p>{habit.habit_recommendation}</p>
            </div>
            {pred?.one_line_advice && (
              <div>
                <p className="section-label" style={{ margin: '0 0 0.2rem' }}>오늘의 조언</p>
                <p>{pred.one_line_advice}</p>
              </div>
            )}
          </div>
        ) : (
          <Empty icon="sparkles" title="아직 분석할 기록이 부족해요">
            {report.data?.message || '기록이 10일 이상 쌓이면 습관을 분석해드려요.'}
          </Empty>
        )}
      </section>
    </main>
  );
}

export default Records;
