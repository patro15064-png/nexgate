import { useEffect, useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { Workspace } from './components/Workspace';
import { useCircuitStore } from './store/useCircuitStore';
import { decodeCircuitFromShareHash } from './utils/appBridge';

export function App() {
  const [view, setView] = useState<'landing' | 'workspace'>(() =>
    typeof window !== 'undefined' && window.location.hash.startsWith('#ckt=')
      ? 'workspace'
      : 'landing',
  );

  useEffect(() => {
    const loadFromHash = () => {
      if (!window.location.hash.startsWith('#ckt=')) return;
      const res = decodeCircuitFromShareHash(window.location.hash);
      if (res.ok) {
        useCircuitStore.getState().loadCircuit(res.circuit);
        setView('workspace');
        try {
          window.history.replaceState(
            null,
            '',
            `${window.location.pathname}${window.location.search}`,
          );
        } catch {
          // Ignore restricted history state updates
        }
      }
    };

    loadFromHash();
    window.addEventListener('hashchange', loadFromHash);
    return () => window.removeEventListener('hashchange', loadFromHash);
  }, []);

  if (view === 'workspace') {
    return <Workspace onBackToLanding={() => setView('landing')} />;
  }

  return <LandingPage onLaunch={() => setView('workspace')} />;
}

export default App;
