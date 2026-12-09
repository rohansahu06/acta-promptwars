import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AutonomousPage } from './features/autonomous/AutonomousPage';
import { BrandIdentityPage } from './features/brand/BrandIdentityPage';
import { DeveloperPage } from './features/developer/DeveloperPage';
import { HistoryPage } from './features/history/HistoryPage';
import { HomeExperience } from './features/home/HomeExperience';
import { IntelligencePage } from './features/intelligence/IntelligencePage';
import { InteractionPage } from './features/interaction/InteractionPage';
import { VoicePage } from './features/voice/VoicePage';
import { actaApi } from './services/api';
import type { HealthResponse } from './shared/types';

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [homeResetSignal, setHomeResetSignal] = useState(0);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    return window.localStorage.getItem('acta_theme') === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('acta_theme', theme);
  }, [theme]);

  useEffect(() => {
    void actaApi
      .getHealth()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  return (
    <BrowserRouter>
      <AppShell
        health={health}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onNewChat={() => setHomeResetSignal((n) => n + 1)}
      >
        <Routes>
          <Route path="/" element={<HomeExperience resetSignal={homeResetSignal} />} />
          <Route path="/voice" element={<VoicePage />} />
          <Route path="/autonomous" element={<AutonomousPage />} />
          <Route path="/intelligence" element={<IntelligencePage />} />
          <Route path="/interaction" element={<InteractionPage />} />
          <Route path="/developer" element={<DeveloperPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/brand" element={<BrandIdentityPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}
