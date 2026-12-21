import { useState, type FormEvent } from 'react';
import { BrandAvatar } from './BrandAvatar';

export function Login({ onLogin }: { onLogin: (username: string) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/login', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({username,password}) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'ورود انجام نشد.');
      setPassword(''); onLogin(result.username);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'ارتباط با سرور برقرار نشد.'); }
    finally { setBusy(false); }
  }
  return <main dir="rtl" className="min-h-screen flex items-center justify-center bg-[#FAF9FD] px-4 dark:bg-[#111018]">
    <form onSubmit={submit} className="w-full max-w-[390px] rounded-3xl border border-[#E5E0F0] bg-white p-8 shadow-xl dark:border-[#332A48] dark:bg-[#1B1728]">
      <div className="flex items-center gap-3 mb-8"><BrandAvatar size="lg"/><div><h1 className="text-xl font-bold text-[#271842] dark:text-white">چت آرتیکل</h1><p className="text-sm text-[#756A89] dark:text-[#B9AECF]">ورود به فضای نگارش مقاله</p></div></div>
      <label className="block mb-4 text-sm text-[#403456] dark:text-[#ECE6F7]">نام کاربری<input required autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} className="mt-2 w-full rounded-xl border border-[#DCD4EB] bg-white px-4 py-3 outline-none focus:border-[#7C3AED] dark:border-[#4A3E5F] dark:bg-[#241D33]"/></label>
      <label className="block mb-5 text-sm text-[#403456] dark:text-[#ECE6F7]">رمز عبور<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-[#DCD4EB] bg-white px-4 py-3 outline-none focus:border-[#7C3AED] dark:border-[#4A3E5F] dark:bg-[#241D33]"/></label>
      {error && <p role="alert" className="mb-4 text-sm text-rose-600">{error}</p>}
      <button disabled={busy} className="w-full rounded-xl bg-[#6D28D9] px-4 py-3 font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60">{busy ? 'در حال ورود...' : 'ورود'}</button>
    </form>
  </main>;
}
