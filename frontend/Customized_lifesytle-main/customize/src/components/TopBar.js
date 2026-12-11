import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '../context/SessionContext';
import { initial } from '../utils/format';
import Icon from './Icon';
import Sheet from './Sheet';

// 화면 제목 + (보호자일 때) 보고 있는 사람 전환 버튼
function TopBar({ title, sub }) {
  const { role, people, active, setActive } = useSession();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const canSwitch = role === 'guardian';

  return (
    <header className="topbar">
      <div>
        {sub && <p className="topbar-sub">{sub}</p>}
        <h1 className="topbar-title">{title}</h1>
      </div>

      {active && (
        <button
          className="person-chip"
          onClick={() => (canSwitch ? setOpen(true) : navigate('/more'))}
          aria-label={canSwitch ? `보고 있는 사람: ${active.nickname}. 바꾸기` : '내 정보'}
        >
          <span className="avatar">{initial(active.nickname)}</span>
          <span className="name">{active.nickname}</span>
          {canSwitch && <Icon name="chevronDown" size={18} />}
        </button>
      )}

      {open && (
        <Sheet title="누구의 건강을 볼까요?" onClose={() => setOpen(false)}>
          <div className="list">
            {people.map((p) => (
              <button
                key={p.uid}
                className="list-item"
                onClick={() => {
                  setActive(p.uid);
                  setOpen(false);
                }}
              >
                <span className="avatar">{initial(p.nickname)}</span>
                <span className="grow">
                  <span className="title">{p.nickname}</span>
                </span>
                {p.uid === active.uid && <Icon name="check" className="ic-step" />}
              </button>
            ))}
          </div>
          <button
            className="btn btn-soft btn-block"
            onClick={() => {
              setOpen(false);
              navigate('/more?add=1');
            }}
          >
            <Icon name="plus" /> 가족 추가하기
          </button>
        </Sheet>
      )}
    </header>
  );
}

export default TopBar;
