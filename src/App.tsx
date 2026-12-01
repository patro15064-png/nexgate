import { useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { Workspace } from './components/Workspace';

export function App() {
  const [view, setView] = useState<'landing' | 'workspace'>('landing');

  if (view === 'workspace') {
    return <Workspace onBackToLanding={() => setView('landing')} />;
  }

  return <LandingPage onLaunch={() => setView('workspace')} />;
}

export default App;
