import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, BookOpenText, Check, GraduationCap, LockKeyhole, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import './landing.css';
import { LandingHome } from '../public/LandingHome';

type Mode = 'login' | 'register';
type Role = 'student' | 'professor';
function ResearchNetwork() {
  const links = [[105,170,275,115],[275,115,450,210],[450,210,650,110],[650,110,835,190],[835,190,1050,105],[105,170,205,375],[205,375,450,210],[450,210,575,415],[575,415,835,190],[835,190,985,400],[205,375,345,615],[345,615,575,415],[575,415,760,640],[760,640,985,400],[985,400,1120,625]];
  const nodes = [
    {x:105,y:170,kind:'book',tone:'blue'},{x:275,y:115,kind:'dot',tone:'blue'},{x:450,y:210,kind:'paper',tone:'violet'},
    {x:650,y:110,kind:'dot',tone:'teal'},{x:835,y:190,kind:'book',tone:'teal'},{x:1050,y:105,kind:'paper',tone:'gold'},
    {x:205,y:375,kind:'paper',tone:'gold'},{x:575,y:415,kind:'book',tone:'blue'},{x:985,y:400,kind:'paper',tone:'violet'},
    {x:345,y:615,kind:'book',tone:'violet'},{x:760,y:640,kind:'paper',tone:'teal'},{x:1120,y:625,kind:'dot',tone:'blue'},
  ];
  return <div className="research-network" aria-hidden="true"><div className="network-aura aura-blue"/><div className="network-aura aura-peach"/><div className="network-aura aura-teal"/><div className="network-grain"/><svg viewBox="0 0 1200 760" preserveAspectRatio="xMidYMid slice" role="presentation"><defs><linearGradient id="networkLine" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#6ca1fa" stopOpacity=".25"/><stop offset=".5" stopColor="#9282db" stopOpacity=".48"/><stop offset="1" stopColor="#37b6b0" stopOpacity=".23"/></linearGradient></defs>{links.map(([x1,y1,x2,y2],index)=><line key={index} className="network-link" x1={x1} y1={y1} x2={x2} y2={y2} style={{animationDelay:`-${index*.7}s`}}/>)}{nodes.map((node,index)=><g key={index} className={`network-node network-${node.tone}`} transform={`translate(${node.x} ${node.y})`} style={{animationDelay:`-${index*.83}s`,animationDuration:`${8+index%4*2}s`}}><circle className="node-halo" r={node.kind==='dot'?18:42}/>{node.kind==='dot'?<circle className="node-dot" r="7"/>:<><circle className="node-disc" r="31"/>{node.kind==='book'?<g className="node-icon"><path d="M-19-14Q-8-18 0-12Q8-18 19-14V15Q8 11 0 17Q-8 11-19 15Z"/><path d="M0-12V17M-13-6Q-7-8-4-6M5-6Q11-8 14-6M-13 1Q-7-1-4 1M5 1Q11-1 14 1"/></g>:<g className="node-icon"><path d="M-14-19H7L16-10V19H-14Z"/><path d="M7-19V-10H16M-8-3H9M-8 4H9M-8 11H5"/></g>}</>}</g>)}</svg></div>;
}

export function Login({ onLogin }: { onLogin: (username: string) => void }) {
  const mode: Mode | null = location.pathname === '/login' ? 'login' : location.pathname === '/register' ? 'register' : null;
  const [role, setRole] = useState<Role>(new URLSearchParams(location.search).get('role') === 'professor' ? 'professor' : 'student');
  const [form, setForm] = useState({ fullName:'', username:'', password:'', university:'', field:'', level:'', nationalId:'', captchaAnswer:'' });
  const [challenge, setChallenge] = useState<{id:string;question:string}|null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function refreshCaptcha() {
    setChallenge(null);
    setForm(previous => ({...previous, captchaAnswer:''}));
    try {
      const response = await fetch('/api/auth/captcha', {cache:'no-store'});
      if (!response.ok) throw Error();
      setChallenge(await response.json());
    } catch { setError('بارگیری کپچا ناموفق بود. دوباره تلاش کنید.'); }
  }
  useEffect(() => { if (mode) void refreshCaptcha(); }, [mode]);
  function open(next: Mode, nextRole?: Role) { location.href = `/${next}${nextRole ? `?role=${nextRole}` : ''}`; }
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch(`/api/auth/${mode}`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,role,captchaId:challenge?.id})});
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'درخواست انجام نشد.');
      setForm(previous => ({...previous,password:''})); onLogin(result.username);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'ارتباط با سرور برقرار نشد.');
      void refreshCaptcha();
    } finally { setBusy(false); }
  }
  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm(previous => ({...previous,[key]:event.target.value}));
  if (mode) return <main className="landing auth-page" dir="rtl">
    <ResearchNetwork/>
    <header className="landing-header"><div className="landing-container nav-inner"><a className="brand" href="/"><span className="brand-mark"><BookOpenText size={22}/></span><span>چت آرتیکل<small>همراه پژوهش علمی</small></span></a><a className="auth-home" href="/">بازگشت به صفحه نخست <ArrowLeft size={17}/></a></div></header>
    <div className="landing-container auth-layout"><aside className="auth-side"><div className="eyebrow"><BookOpenText size={16}/> فضای پژوهش شما</div><h1>{mode==='login'?'به مسیر پژوهش خود برگردید.':'مسیر علمی بعدی‌تان از اینجا آغاز می‌شود.'}</h1><p>{mode==='login'?'پروژه‌ها و نوشته‌های خود را در یک فضای منظم ادامه دهید.':'حساب پژوهشی خود را بسازید و ابزارهای نگارش و بازبینی علمی را در کنار هم داشته باشید.'}</p><div className="auth-side-list"><span><Check size={17}/> مناسب دانشجویان همه مقاطع</span><span><Check size={17}/> همراه استادان و پژوهشگران</span><span><Check size={17}/> برای مقاله، پایان‌نامه و رساله</span></div></aside><section className="auth-panel" aria-labelledby="auth-title"><div className="auth-heading"><span className="auth-logo"><LockKeyhole size={22}/></span><h2 id="auth-title">{mode==='login'?'ورود به چت آرتیکل':'ساخت حساب کاربری'}</h2><p>{mode==='login'?'به فضای پژوهش خود خوش آمدید.':'مشخصات خود را وارد کنید تا فضای پژوهش شما آماده شود.'}</p></div>
      {mode==='register' && <div className="role-switch" role="group" aria-label="نوع حساب"><button type="button" className={role==='student'?'active':''} onClick={()=>setRole('student')}><GraduationCap size={18}/> دانشجو</button><button type="button" className={role==='professor'?'active':''} onClick={()=>setRole('professor')}><Users size={18}/> استاد</button></div>}
      <form onSubmit={submit} className="auth-form">{mode==='register' && <><label>نام و نام خانوادگی<input required autoComplete="name" value={form.fullName} onChange={update('fullName')} placeholder="نام کامل شما"/></label><label>کد ملی<input required inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={form.nationalId} onChange={update('nationalId')} placeholder="۱۰ رقم" dir="ltr"/></label><label>دانشگاه<input required value={form.university} onChange={update('university')} placeholder="نام دانشگاه"/></label><label>رشته / حوزه تخصصی<input required value={form.field} onChange={update('field')} placeholder="مثلاً مهندسی کامپیوتر"/></label><label>{role==='student'?'مقطع تحصیلی':'مرتبه علمی'}<select required value={form.level} onChange={update('level')}><option value="">انتخاب کنید</option>{(role==='student'?['کاردانی','کارشناسی','کارشناسی ارشد','دکتری حرفه‌ای','دکتری تخصصی']:['مربی','استادیار','دانشیار','استاد تمام','پژوهشگر']).map(item=><option key={item}>{item}</option>)}</select></label></>}
      <label>نام کاربری<input required autoComplete="username" dir="ltr" minLength={3} maxLength={40} pattern="[a-zA-Z0-9_.-]+" value={form.username} onChange={update('username')} placeholder="username"/></label><label>رمز عبور<input required type="password" autoComplete={mode==='login'?'current-password':'new-password'} minLength={mode==='login'?1:8} value={form.password} onChange={update('password')} placeholder={mode==='login'?'رمز عبور':'حداقل ۸ نویسه'}/></label><div className="captcha-box"><div><ShieldCheck size={19}/><span>تأیید امنیتی</span><strong dir="ltr">{challenge?.question || 'در حال بارگیری…'}</strong><button type="button" onClick={()=>void refreshCaptcha()} aria-label="کپچای جدید"><RefreshCw size={16}/></button></div><input required inputMode="numeric" value={form.captchaAnswer} onChange={update('captchaAnswer')} placeholder="پاسخ را وارد کنید" aria-label="پاسخ کپچا"/></div>{error && <p className="auth-error" role="alert">{error}</p>}<button className="button button-primary auth-submit" disabled={busy || !challenge}>{busy?'در حال پردازش…':mode==='login'?'ورود به فضای کار':'ساخت حساب و شروع'} <ArrowLeft size={18}/></button></form><p className="auth-toggle">{mode==='login'?'حساب کاربری ندارید؟':'قبلاً ثبت‌نام کرده‌اید؟'} <a href={mode==='login'?'/register':'/login'}>{mode==='login'?'ثبت‌نام کنید':'وارد شوید'}</a></p></section></div>
  </main>;
  return <LandingHome/>;
}
