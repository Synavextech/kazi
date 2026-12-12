import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { wsClient } from './wsClient';
import { useDashboardStore } from '../store/useDashboardStore';

/**
 * Passively tracks client screen state (route, viewport, active filters, scroll)
 * and persists it in the background to Redis over uWebSockets.js (bypasses Supabase).
 */
export function useScreenTracker() {
  const location = useLocation();
  const filters = useDashboardStore((s) => s.filters);
  const timerRef = useRef(null);

  useEffect(() => {
    const syncState = () => {
      wsClient.send('screen:sync', {
        route: `${location.pathname}${location.search}`,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        filters,
        scrollY: Math.round(window.scrollY || 0)
      });
    };

    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(syncState, 350);

    const onScrollOrResize = () => {
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(syncState, 1200);
    };

    window.addEventListener('resize', onScrollOrResize, { passive: true });
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    return () => {
      clearTimeout(timerRef.current);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize);
    };
  }, [location.pathname, location.search, filters]);
}
