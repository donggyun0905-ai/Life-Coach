import { NavLink } from 'react-router-dom';
import Icon from './Icon';

const TABS = [
  { to: '/home', icon: 'home', label: '오늘' },
  { to: '/records', icon: 'chart', label: '기록' },
  { to: '/meds', icon: 'pill', label: '복약' },
  { to: '/more', icon: 'menu', label: '더보기' },
];

function TabBar() {
  return (
    <nav className="tabbar" aria-label="주요 메뉴">
      {TABS.map((t) => (
        <NavLink key={t.to} to={t.to} className={({ isActive }) => `tab ${isActive ? 'on' : ''}`}>
          <span className="tab-ic">
            <Icon name={t.icon} size={24} />
          </span>
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}

export default TabBar;
