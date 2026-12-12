import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { useSession } from '../context/SessionContext';
import { getNativeStatus, isNative } from '../native/lifecoach';
import { checkCode } from '../api/client';
import { CODE_RE } from '../utils/format';

const ROLES = {
  self: {
    icon: 'heart',
    title: '내 건강 보기',
    desc: '내 걸음·수면·심박과 복약을 확인해요',
    codeLabel: '내 공유 코드',
    codeHint: '휴대폰 라이프코치 앱의 \'더보기\'에 있는 코드예요. (길게 눌러 복사)',
    nameLabel: '이름 (선택)',
    namePlaceholder: '예: 홍길동',
    defaultName: '나',
  },
  guardian: {
    icon: 'users',
    title: '가족 건강 돌보기',
    desc: '부모님의 건강 상태와 복약을 함께 챙겨요',
    codeLabel: '가족의 공유 코드',
    codeHint: '가족 휴대폰 라이프코치 앱의 \'더보기\'에 있는 코드를 받아 입력하세요.',
    nameLabel: '부르는 이름',
    namePlaceholder: '예: 어머니',
    defaultName: '가족',
  },
};

function Welcome() {
  const navigate = useNavigate();
  const { start } = useSession();
  const [role, setRole] = useState(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const [busy, setBusy] = useState(false);
  const [deviceCode, setDeviceCode] = useState('');
  const cfg = role && ROLES[role];

  // 안드로이드 앱에서는 이 휴대폰의 공유 코드를 자동으로 채운다.
  useEffect(() => {
    if (!isNative) return;
    getNativeStatus().then((s) => s?.shareCode && setDeviceCode(s.shareCode));
  }, []);

  const pickRole = (key) => {
    setRole(key);
    setCode(key === 'self' ? deviceCode : '');
  };

  const submit = async (e) => {
    e.preventDefault();
    const value = code.trim();
    if (!CODE_RE.test(value)) {
      setError('코드를 다시 확인해주세요. (lcs_로 시작하는 36자)');
      return;
    }
    setBusy(true);
    try {
      await checkCode(value);
    } catch (err) {
      setBusy(false);
      setError(err.status === 401 ? '등록되지 않은 코드예요. 앱에서 코드를 다시 확인해주세요.' : '서버에 연결하지 못했어요. 잠시 후 다시 시도해주세요.');
      return;
    }
    start(role, value, name.trim() || cfg.defaultName);
    navigate('/home', { replace: true });
  };

  return (
    <div className="app welcome">
      <section className="welcome-hero">
        <img className="welcome-logo" src={`${process.env.PUBLIC_URL}/logo192.png`} alt="" />
        <h1 className="welcome-title">라이프코치</h1>
        <p className="welcome-sub">부모님 건강, 매일 함께 챙겨요</p>
      </section>

      <div className="welcome-body">
        {!cfg ? (
          <>
            <p className="section-label">어떻게 사용하실 건가요?</p>
            {Object.entries(ROLES).map(([key, r]) => (
              <button key={key} className="role-card" onClick={() => pickRole(key)}>
                <span className={`role-ic ${key === 'guardian' ? 'sun' : ''}`}>
                  <Icon name={r.icon} size={28} />
                </span>
                <span>
                  <span className="role-title">{r.title}</span>
                  <br />
                  <span className="role-desc">{r.desc}</span>
                </span>
                <Icon name="chevronRight" className="muted" style={{ marginLeft: 'auto' }} />
              </button>
            ))}
            <p className="footer-note">건강 데이터는 휴대폰의 Health Connect에서 자동으로 모아요.</p>
          </>
        ) : (
          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <button
              type="button"
              className="back-link"
              onClick={() => {
                setRole(null);
                setError('');
              }}
            >
              <Icon name="chevronLeft" size={20} /> 처음으로
            </button>
            <h2 className="topbar-title">{cfg.title}</h2>

            <div className="field">
              <label htmlFor="code">{cfg.codeLabel}</label>
              <input
                id="code"
                className="input"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setError('');
                }}
                placeholder="lcs_..."
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck="false"
                autoFocus
              />
              <p className="field-hint">
                {role === 'self' && deviceCode && code === deviceCode ? '이 휴대폰의 코드를 자동으로 넣었어요.' : cfg.codeHint}
              </p>
              {error && <p className="field-error">{error}</p>}
            </div>

            <div className="field">
              <label htmlFor="name">{cfg.nameLabel}</label>
              <input
                id="name"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={cfg.namePlaceholder}
                maxLength={20}
              />
            </div>

            <button className="btn btn-primary btn-block" type="submit" disabled={!code.trim() || busy}>
              {busy ? '확인하는 중…' : '시작하기'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default Welcome;
