import { createRoot, hydrateRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import App from './App.tsx';
import { Login } from './components/Login';
import { WorkspaceClient, downloadWorkspace } from './utils/storage';
import type { StoredAppState } from './types';
import './index.css';
import './components/landing.css';
import './public/public.css';
import { PublicPage } from './public/PublicPages';
import { pageMeta } from './public/content';

function Entry() {
  const [user, setUser] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<{client:WorkspaceClient;state:StoredAppState;localBackup:StoredAppState|null}|null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  async function load(username: string) {
    setLoading(true); setError(''); setUser(username);
    try {
      const client = new WorkspaceClient(username);
      setWorkspace({client,...await client.load()});
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'بارگیری ناموفق بود.'); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    fetch('/api/auth/me').then(async response => {
      if (response.status === 401) { setLoading(false); return; }
      if (!response.ok) throw Error('بررسی نشست ناموفق بود.');
      await load((await response.json()).username);
    }).catch(() => { setError('ارتباط با سرور برقرار نشد.'); setLoading(false); });
  }, []);
  if (loading) return <div role="status" className="p-8">در حال بارگیری فضای کار…</div>;
  if (error) return <div role="alert" className="p-8">{error}<button onClick={()=>user ? void load(user) : location.reload()} className="mx-3 text-purple-700">تلاش دوباره</button></div>;
  if (!user || !workspace) return <Login onLogin={load}/>;
  return <>
    {workspace.localBackup && <div className="p-3 bg-amber-50">
      یک نسخه محلی متفاوت وجود دارد.
      <button className="mx-2 text-purple-700" onClick={()=>downloadWorkspace(workspace.localBackup!)}>دانلود نسخه محلی</button>
      <button onClick={()=>setWorkspace({...workspace,localBackup:null})}>بستن</button>
    </div>}
    <App key={user} initialState={workspace.state} client={workspace.client}
      onReload={async()=>{await load(user);}}
      onLogout={async()=> {
        const response = await fetch('/api/auth/logout',{method:'POST'});
        if (!response.ok) throw Error('خروج ناموفق بود.');
        setWorkspace(null); setUser(null);
      }}/>
  </>;
}
const publicPath = location.pathname.replace(/\/+$/, '') || '/';
const root = document.getElementById('root')!;
if (pageMeta[publicPath] && root.hasChildNodes()) hydrateRoot(root, <PublicPage path={publicPath}/>);
else createRoot(root).render(pageMeta[publicPath] ? <PublicPage path={publicPath}/> : <Entry/>);
