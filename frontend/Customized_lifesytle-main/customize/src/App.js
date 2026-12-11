import { useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import TabBar from './components/TabBar';
import { useSession } from './context/SessionContext';
import Home from './pages/Home';
import Meds from './pages/Meds';
import More from './pages/More';
import Records from './pages/Records';
import Welcome from './pages/Welcome';

// 연결된 사람이 있어야 들어갈 수 있는 탭 화면들
function TabLayout() {
  const { isReady } = useSession();
  const { pathname } = useLocation();
  // 탭을 바꾸면 항상 맨 위부터 보이게
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  if (!isReady) return <Navigate to="/" replace />;
  return (
    <div className="app">
      <Outlet />
      <TabBar />
    </div>
  );
}

function App() {
  const { isReady } = useSession();
  return (
    <Routes>
      <Route path="/" element={isReady ? <Navigate to="/home" replace /> : <Welcome />} />
      <Route element={<TabLayout />}>
        <Route path="/home" element={<Home />} />
        <Route path="/records" element={<Records />} />
        <Route path="/meds" element={<Meds />} />
        <Route path="/more" element={<More />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
