import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon';
import Sheet from '../components/Sheet';
import NativeSyncCard from '../components/NativeSyncCard';
import { checkCode } from '../api/client';
import { isNative, rotateShareCode } from '../native/lifecoach';
import TopBar from '../components/TopBar';
import { useToast } from '../components/Toast';
import { useSession } from '../context/SessionContext';
import { CODE_RE, initial, maskCode } from '../utils/format';

function PersonForm({ initialValue, onSubmit, onCancel, submitLabel, withCode }) {
  const [code, setCode] = useState(initialValue?.uid || '');
  const [name, setName] = useState(initialValue?.nickname || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (withCode && !CODE_RE.test(code.trim())) {
      setError('코드를 다시 확인해주세요. (lcs_로 시작하는 36자)');
      return;
    }
    if (!name.trim()) {
      setError('이름을 입력해주세요.');
      return;
    }
    if (withCode) {
      setBusy(true);
      try {
        await checkCode(code.trim());
      } catch (err) {
        setBusy(false);
        setError(err.status === 401 ? '등록되지 않은 코드예요. 가족에게 코드를 다시 받아주세요.' : '서버에 연결하지 못했어요. 잠시 후 다시 시도해주세요.');
        return;
      }
      setBusy(false);
    }
    onSubmit(code.trim(), name.trim());
  };

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: '1rem' }}>
      {withCode && (
        <div className="field">
          <label htmlFor="p-code">가족의 공유 코드</label>
          <input id="p-code" className="input" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="off" spellCheck="false" />
          <p className="field-hint">가족 휴대폰 라이프코치 앱의 '더보기'에 있어요.</p>
        </div>
      )}
      <div className="field">
        <label htmlFor="p-name">부르는 이름</label>
        <input id="p-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 어머니" maxLength={20} />
      </div>
      {error && <p className="field-error">{error}</p>}
      <div className="row">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          취소
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

function More() {
  const { role, people, active, addPerson, renamePerson, removePerson, replaceCode, setActive, largeText, setLargeText, logout } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const adding = params.get('add') === '1';
  const guardian = role === 'guardian';

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('코드를 복사했어요');
    } catch {
      toast('복사하지 못했어요. 길게 눌러 직접 복사해주세요.');
    }
  };

  const share = async () => {
    const text = `라이프코치에서 제 건강 기록을 함께 볼 수 있어요.\n공유 코드: ${active.uid}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: '라이프코치', text });
      } catch {
        // 사용자가 취소
      }
    } else {
      copy(active.uid);
    }
  };

  // 공유 코드 새로 만들기 (휴대폰 앱에서 본인만). 예전 코드로 보던 사람은 더 이상 볼 수 없다.
  const rotate = async () => {
    setConfirmRotate(false);
    const res = await rotateShareCode();
    if (!res?.shareCode) {
      toast('코드를 바꾸지 못했어요. 인터넷 연결을 확인해주세요.');
      return;
    }
    replaceCode(active.uid, res.shareCode);
    toast('새 코드를 만들었어요');
  };

  return (
    <main className="screen">
      <TopBar title="더보기" />

      <section className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <span className="avatar" style={{ width: '3.4rem', height: '3.4rem', fontSize: '1.3rem' }}>
            {initial(active?.nickname)}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontWeight: 800, fontSize: '1.2rem' }}>{active?.nickname}</p>
            <span className="badge">{guardian ? '가족 돌보기' : '내 건강'}</span>
          </div>
          <button className="icon-btn" onClick={() => setEditing(active)} aria-label="이름 바꾸기">
            <Icon name="edit" size={20} />
          </button>
        </div>
        <p className="section-label" style={{ margin: '1rem 0 0.4rem' }}>공유 코드</p>
        <div className="code-box">
          <span>{active?.uid}</span>
          <button className="icon-btn" onClick={() => copy(active.uid)} aria-label="코드 복사">
            <Icon name="copy" size={20} />
          </button>
        </div>
        {!guardian && (
          <button className="btn btn-soft btn-block" style={{ marginTop: '0.9rem' }} onClick={share}>
            <Icon name="users" /> 가족에게 코드 보내기
          </button>
        )}
        {!guardian && isNative && (
          <button className="btn btn-ghost btn-block" style={{ marginTop: '0.5rem' }} onClick={() => setConfirmRotate(true)}>
            코드 새로 만들기
          </button>
        )}
      </section>

      {guardian && (
        <section className="card">
          <div className="card-title">
            돌보는 가족
            <span className="hint">{people.length}명</span>
          </div>
          <div className="list">
            {people.map((p) => (
              <div key={p.uid} className="list-item">
                <button
                  className="grow"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', textAlign: 'left' }}
                  onClick={() => {
                    setActive(p.uid);
                    navigate('/home');
                  }}
                >
                  <span className="avatar">{initial(p.nickname)}</span>
                  <span style={{ minWidth: 0 }}>
                    <span className="title">{p.nickname}</span>
                    {p.uid === active?.uid && (
                      <>
                        {' '}
                        <span className="badge">보는 중</span>
                      </>
                    )}
                    <br />
                    <span className="sub">{maskCode(p.uid)}</span>
                  </span>
                </button>
                {people.length > 1 && (
                  <button className="icon-btn" onClick={() => removePerson(p.uid)} aria-label={`${p.nickname} 목록에서 빼기`}>
                    <Icon name="trash" size={20} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <button className="btn btn-soft btn-block" style={{ marginTop: '0.6rem' }} onClick={() => setParams({ add: '1' })}>
            <Icon name="plus" /> 가족 추가하기
          </button>
        </section>
      )}

      {!guardian && <NativeSyncCard />}

      <section className="card">
        <div className="card-title">설정</div>
        <div className="list">
          <button className="list-item" onClick={() => setLargeText(!largeText)} role="switch" aria-checked={largeText}>
            <Icon name="text" className="muted" />
            <span className="grow">
              <span className="title">큰 글씨</span>
              <br />
              <span className="sub">모든 화면의 글자를 크게 보여줘요</span>
            </span>
            <span className={`switch ${largeText ? 'on' : ''}`} />
          </button>
          <button className="list-item" onClick={() => setConfirmLogout(true)}>
            <Icon name="logout" className="muted" />
            <span className="grow">
              <span className="title">처음 화면으로</span>
              <br />
              <span className="sub">이 기기에 저장된 연결 정보를 지워요</span>
            </span>
            <Icon name="chevronRight" className="muted" />
          </button>
        </div>
      </section>

      <p className="footer-note">
        라이프코치 1.0 · 건강 정보는 참고용이며 의료 진단을 대신하지 않아요.
        <br />
        몸이 불편하면 꼭 의료진과 상담하세요.
      </p>

      {adding && (
        <Sheet title="가족 추가하기" onClose={() => setParams({})}>
          <PersonForm
            withCode
            submitLabel="추가"
            onCancel={() => setParams({})}
            onSubmit={(uid, name) => {
              addPerson(uid, name);
              setParams({});
              toast(`${name}님을 추가했어요`);
            }}
          />
        </Sheet>
      )}

      {editing && (
        <Sheet title="이름 바꾸기" onClose={() => setEditing(null)}>
          <PersonForm
            initialValue={editing}
            submitLabel="저장"
            onCancel={() => setEditing(null)}
            onSubmit={(_, name) => {
              renamePerson(editing.uid, name);
              setEditing(null);
            }}
          />
        </Sheet>
      )}

      {confirmRotate && (
        <Sheet title="코드를 새로 만들까요?" onClose={() => setConfirmRotate(false)}>
          <p className="muted">지금 코드로 보던 가족은 더 이상 볼 수 없어요. 새 코드를 다시 보내 주세요.</p>
          <div className="row">
            <button className="btn btn-ghost" onClick={() => setConfirmRotate(false)}>
              취소
            </button>
            <button className="btn btn-primary" onClick={rotate}>
              새로 만들기
            </button>
          </div>
        </Sheet>
      )}

      {confirmLogout && (
        <Sheet title="처음 화면으로 갈까요?" onClose={() => setConfirmLogout(false)}>
          <p className="muted">건강 기록은 서버에 그대로 남아 있어요. 공유 코드를 다시 입력하면 이어서 볼 수 있어요.</p>
          <div className="row">
            <button className="btn btn-ghost" onClick={() => setConfirmLogout(false)}>
              취소
            </button>
            <button
              className="btn btn-primary"
              onClick={() => {
                logout();
                navigate('/', { replace: true });
              }}
            >
              확인
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}

export default More;
