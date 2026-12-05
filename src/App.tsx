import { useEffect, useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { Workspace } from './components/Workspace';
import { useCircuitStore } from './store/useCircuitStore';
import { decodeCircuitFromShareHash } from './utils/appBridge';
import { decodeAssignmentFromShareHash } from './utils/assignmentShare';

export function App() {
  const [view, setView] = useState<'landing' | 'workspace'>(() =>
    typeof window !== 'undefined' &&
      (window.location.hash.startsWith('#ckt=') || window.location.hash.startsWith('#assignment='))
      ? 'workspace'
      : 'landing',
  );

  useEffect(() => {
    const loadFromHash = () => {
      if (window.location.hash.startsWith('#assignment=')) {
        const res = decodeAssignmentFromShareHash(window.location.hash);
        if (res.ok) {
          useCircuitStore.getState().loadCircuit(res.payload.circuit);
          try {
            sessionStorage.setItem(
              'nexgate_shared_assignment',
              JSON.stringify(res.payload),
            );
          } catch {
            // Assignment remains available in the URL until the history cleanup succeeds.
          }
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
        return;
      }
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
