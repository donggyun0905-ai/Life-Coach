import { useRef, useState } from 'react';
import Empty from '../components/Empty';
import Icon from '../components/Icon';
import Sheet from '../components/Sheet';
import TopBar from '../components/TopBar';
import { useToast } from '../components/Toast';
import { useSession } from '../context/SessionContext';
import useAsync from '../hooks/useAsync';
import { deletePill, getDoses, getPillList, setDose, uploadPillImage } from '../api/pill';

const SLOTS = [
  { key: 'morning', label: '아침', icon: 'sunrise' },
  { key: 'noon', label: '점심', icon: 'sun' },
  { key: 'night', label: '저녁', icon: 'moon' },
];

const known = (v) => v && v !== 'unknown';

function PillCard({ pill, doses, onToggle, onDelete }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="pill-card">
      <button className="pill-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="pill-icon">
          <Icon name="pill" />
        </span>
        <span style={{ minWidth: 0 }}>
          <span className="pill-name">{known(pill.pill_name) ? pill.pill_name : '이름 모를 약'}</span>
          {known(pill.main_usage) && <span className="pill-usage">{pill.main_usage}</span>}
        </span>
        <Icon name="chevronDown" className={`pill-chevron ${open ? 'open' : ''}`} />
      </button>

      <div className="dose-row">
        {SLOTS.map((s) => {
          const on = !!doses?.[s.key];
          return (
            <button
              key={s.key}
              className={`dose-btn ${on ? 'on' : ''}`}
              onClick={() => onToggle(pill.id, s.key, !on)}
              aria-pressed={on}
              aria-label={`${s.label} ${on ? '복용함' : '복용 안 함'}`}
            >
              <Icon name={on ? 'check' : s.icon} size={22} strokeWidth={on ? 3 : 2} />
              {s.label}
            </button>
          );
        })}
      </div>

      {open && (
        <dl className="pill-detail">
          {known(pill.appearance) && (
            <div>
              <dt>모양</dt>
              <dd>{pill.appearance}</dd>
            </div>
          )}
          {known(pill.main_usage) && (
            <div>
              <dt>효능</dt>
              <dd>{pill.main_usage}</dd>
            </div>
          )}
          {known(pill.warning) && (
            <div>
              <dt>주의사항</dt>
              <dd>{pill.warning}</dd>
            </div>
          )}
          {known(pill.extra_advice) && (
            <div>
              <dt>도움말</dt>
              <dd>{pill.extra_advice}</dd>
            </div>
          )}
          <button className="btn btn-sm btn-danger-ghost" onClick={() => onDelete(pill)} style={{ justifySelf: 'start' }}>
            <Icon name="trash" size={18} /> 이 약 삭제
          </button>
        </dl>
      )}
    </article>
  );
}

function Meds() {
  const { active } = useSession();
  const uid = active?.uid;
  const toast = useToast();
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [localDoses, setLocalDoses] = useState({});

  const list = useAsync(async () => {
    const [pills, doses] = await Promise.all([getPillList(uid), getDoses(uid).catch(() => ({ doses: {} }))]);
    setLocalDoses(doses.doses || {});
    return pills;
  }, [uid]);

  const pills = list.data || [];
  const total = pills.length * 3;
  const taken = pills.reduce((n, p) => n + SLOTS.filter((s) => localDoses[p.id]?.[s.key]).length, 0);

  const toggle = async (pillId, slot, next) => {
    const apply = (v) => setLocalDoses((d) => ({ ...d, [pillId]: { ...d[pillId], [slot]: v } }));
    apply(next);
    try {
      await setDose(uid, pillId, slot, next);
    } catch {
      apply(!next);
      toast('저장하지 못했어요. 인터넷 연결을 확인해주세요.');
    }
  };

  const upload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadPillImage(uid, file);
      if (!res?.ok) {
        toast('약을 알아보지 못했어요. 밝은 곳에서 글자가 보이게 다시 찍어주세요.');
      } else {
        toast(`'${known(res.pill_name) ? res.pill_name : '약'}'을(를) 추가했어요`);
        list.reload();
      }
    } catch (err) {
      const status = err?.response?.status;
      toast(
        err?.code === 'ECONNABORTED'
          ? '분석이 오래 걸려 멈췄어요. 잠시 후 다시 시도해주세요.'
          : status === 413
          ? '사진 용량이 너무 커요.'
          : status === 400
          ? '사진 파일만 올릴 수 있어요.'
          : '업로드하지 못했어요. 인터넷 연결을 확인해주세요.'
      );
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const doDelete = async () => {
    const pill = confirm;
    setConfirm(null);
    try {
      await deletePill(uid, pill.id);
      toast('삭제했어요');
      list.reload();
    } catch {
      toast('삭제하지 못했어요.');
    }
  };

  return (
    <main className="screen">
      <TopBar title="복약" sub={new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })} />

      <button className="btn btn-primary btn-block" onClick={() => fileRef.current?.click()} disabled={uploading}>
        <Icon name="camera" /> 약 사진 찍어서 추가
      </button>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => upload(e.target.files[0])} />

      {pills.length > 0 && (
        <section className="card">
          <div className="card-title">
            오늘 먹은 약
            <span className="hint">
              {taken}/{total}
            </span>
          </div>
          <div className="progress" aria-hidden="true">
            <span style={{ width: `${total ? (taken / total) * 100 : 0}%` }} />
          </div>
          {taken === total && total > 0 && <p className="small" style={{ marginTop: '0.6rem', color: 'var(--brand-strong)', fontWeight: 700 }}>오늘 약을 모두 챙겼어요!</p>}
        </section>
      )}

      {list.loading && !list.data ? (
        <>
          <div className="skeleton" style={{ height: '9rem' }} />
          <div className="skeleton" style={{ height: '9rem' }} />
        </>
      ) : list.error ? (
        <div className="card">
          <Empty icon="alert" title="약 목록을 불러오지 못했어요" action={<button className="btn btn-sm btn-ghost" onClick={list.reload}>다시 시도</button>} />
        </div>
      ) : pills.length === 0 ? (
        <div className="card">
          <Empty icon="pill" title="등록된 약이 없어요">
            약 봉투나 알약 사진을 찍으면 이름과 효능, 주의사항을 정리해드려요.
          </Empty>
        </div>
      ) : (
        pills.map((p) => <PillCard key={p.id} pill={p} doses={localDoses[p.id]} onToggle={toggle} onDelete={setConfirm} />)
      )}

      <p className="notice">
        <Icon name="info" size={20} style={{ flex: 'none' }} />
        사진으로 추정한 참고용 정보예요. 정확한 복용법은 의사·약사와 상담하세요.
      </p>

      {uploading && (
        <div className="overlay" role="status">
          <div className="spinner" />
          약을 살펴보고 있어요…
          <span className="small muted">10초 정도 걸릴 수 있어요</span>
        </div>
      )}

      {confirm && (
        <Sheet title="이 약을 삭제할까요?" onClose={() => setConfirm(null)}>
          <p className="muted">'{known(confirm.pill_name) ? confirm.pill_name : '이름 모를 약'}'과 복약 기록이 함께 삭제돼요.</p>
          <div className="row">
            <button className="btn btn-ghost" onClick={() => setConfirm(null)}>
              취소
            </button>
            <button className="btn btn-danger-ghost" onClick={doDelete}>
              삭제
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}

export default Meds;
