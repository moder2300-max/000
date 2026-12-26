import { Dashboard } from './pages/Dashboard.tsx';
import { OverlayView } from './pages/OverlayView.tsx';
import { ChatOverlayView } from './pages/ChatOverlayView.tsx';

export default function App() {
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';

  if (pathname === '/overlay/chat' || pathname === '/overlay/chat/') {
    return <ChatOverlayView />;
  }
  if (pathname === '/overlay/alerts' || pathname === '/overlay/alerts/') {
    return <OverlayView kind="alerts" />;
  }
  if (pathname === '/overlay/leaderboard' || pathname === '/overlay/leaderboard/') {
    return <OverlayView kind="leaderboard" />;
  }
  if (pathname === '/overlay/latest-supporter' || pathname === '/overlay/latest-supporter/') {
    return <OverlayView kind="latest-supporter" />;
  }
  if (pathname === '/overlay/top-donors' || pathname === '/overlay/top-donors/') {
    return <OverlayView kind="top-donors" />;
  }
  if (
    pathname === '/overlay/full-screen-celebration' ||
    pathname === '/overlay/full-screen-celebration/'
  ) {
    return <OverlayView kind="full-screen-celebration" />;
  }
  if (pathname === '/overlay/donor-battle' || pathname === '/overlay/donor-battle/') {
    return <OverlayView kind="donor-battle" />;
  }

  return <Dashboard />;
}
