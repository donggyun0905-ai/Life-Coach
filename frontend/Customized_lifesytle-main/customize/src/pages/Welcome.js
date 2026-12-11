import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { useSession } from '../context/SessionContext';
import { getNativeStatus, isNative } from '../native/lifecoach';
import { UID_RE } from '../utils/format';

const ROLES = {
  self: {
    icon: 'heart',
    title: '내 건강 보기',
    desc: '내 걸음·수면·심박과 복약을 확인해요',
    codeLabel: '내 기기 코드',
    codeHint: '휴대폰의 라이프코치 앱 첫 화면에 있는 코드예요. (길게 눌러 복사)',
    nameLabel: '이름 (선택)',
    namePlaceholder: '예: 홍길동',
    defaultName: '나',
  },
  guardian: {
    icon: 'users',
    title: '가족 건강 돌보기',
    desc: '부모님의 건강 상태와 복약을 함께 챙겨요',
    codeLabel: '가족의 기기 코드',
    codeHint: '가족 휴대폰의 라이프코치 앱 첫 화면에 있는 코드를 받아 입력하세요.',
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

  const [deviceUid, setDeviceUid] = useState('');
  const cfg = role && ROLES[role];

  // 안드로이드 앱에서는 이 휴대폰의 기기 코드를 자동으로 채운다.
  useEffect(() => {
    if (!isNative) return;
    getNativeStatus().then((s) => s?.uid && setDeviceUid(s.uid));
  }, []);

  const pickRole = (key) => {
    setRole(key);
    setCode(key === 'self' ? deviceUid : '');
  };

  const submit = (e) => {
    e.preventDefault();
    const uid = code.trim();
    if (!UID_RE.test(uid)) {
      setError('코드를 다시 확인해주세요. (영문·숫자·- _ 3~64자)');
      return;
    }
    start(role, uid, name.trim() || cfg.defaultName);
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
                placeholder="lc-xxxxxxxx-xxxx-..."
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck="false"
                autoFocus
              />
              <p className="field-hint">
                {role === 'self' && deviceUid && code === deviceUid ? '이 휴대폰의 코드를 자동으로 넣었어요.' : cfg.codeHint}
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

            <button className="btn btn-primary btn-block" type="submit" disabled={!code.trim()}>
              시작하기
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default Welcome;
