import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import App from './App.tsx';
import { Login } from './components/Login';
import { loadAppState } from './utils/storage';
import type { StoredAppState } from './types';
import './index.css';

function Entry() {
  const [user, setUser] = useState<string | null>(null);
  const [state, setState] = useState<StoredAppState | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetch('/api/auth/me').then(async response => {
      if (response.ok) {
        const result = await response.json();
        setUser(result.username);
        setState(await loadAppState(result.username));
      }
    }).finally(() => setLoading(false));
  }, []);
  async function onLogin(username: string) {
    setState(await loadAppState(username));
    setUser(username);
  }
  if (loading) return <div className="min-h-screen bg-[#FAF9FD]"/>;
  if (!user || !state) return <Login onLogin={onLogin}/>;
  return <App key={user} initialState={state} username={user} onLogout={async()=>{ await fetch('/api/auth/logout',{method:'POST'}); setState(null); setUser(null); }}/>;
}

createRoot(document.getElementById('root')!).render(<Entry/>);
