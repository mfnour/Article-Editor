import { ArrowUpLeft, BookOpenText } from 'lucide-react';
const domestic = [
 ['نورمگز','مقالات علوم انسانی و اسلامی','https://www.noormags.ir'],
 ['SID','پایگاه اطلاعات علمی جهاد دانشگاهی','https://www.sid.ir'],
 ['گنج ایرانداک','پایان‌نامه‌ها و رساله‌های دانشگاهی','https://ganj.irandoc.ac.ir'],
 ['مگیران','نشریات و مقالات فارسی','https://www.magiran.com'],
 ['سیویلیکا','مقالات کنفرانسی و نشریات','https://civilica.com'],
 ['پرتال علوم انسانی','منابع تخصصی علوم انسانی','https://ensani.ir'],
];
const international = [
 ['Web of Science','نمایه استنادی و مجلات؛ شناخته‌شده با ISI','https://www.webofscience.com'],
 ['Scopus','چکیده‌ها و اطلاعات استنادی','https://www.scopus.com'],
 ['PubMed','منابع پزشکی و علوم زیستی','https://pubmed.ncbi.nlm.nih.gov'],
 ['DOAJ','فهرست مجلات دسترسی آزاد','https://doaj.org'],
 ['Google Scholar','جستجوی آثار علمی و دانشگاهی','https://scholar.google.com'],
 ['arXiv','پیش‌چاپ‌های علمی','https://arxiv.org'],
];
export function ResearchDirectory() {
 return <section id="resources" className="section landing-container directory"><div className="section-heading"><span className="section-label">کتابخانه راهنمای منابع</span><h2>از منابع فارسی تا پژوهش‌های جهان</h2><p>مسیر مستقیم به پایگاه‌های مقاله، نشریه، پایان‌نامه و رساله.</p></div>{[[domestic,'منابع داخلی','پژوهش را از اینجا آغاز کنید'],[international,'منابع بین‌المللی','گستره جستجوی خود را بیشتر کنید']].map(([items,title,subtitle],group)=><div className="directory-group" key={String(title)}><div className="directory-title"><span>۰{group+1}</span><div><h3>{String(title)}</h3><p>{String(subtitle)}</p></div></div><div className="directory-grid">{(items as string[][]).map(([name,description,url])=><a className="resource-card" href={url} target="_blank" rel="noopener noreferrer" key={url}><span className="resource-logo"><img src={`${new URL(url).origin}/favicon.ico`} alt={`نشان ${name}`} loading="lazy" onError={event=>{event.currentTarget.style.display='none';}}/><BookOpenText size={19}/></span><div><h4>{name}</h4><p>{description}</p><small dir="ltr">{new URL(url).hostname}</small></div><ArrowUpLeft size={17}/></a>)}</div></div>)}<p className="directory-note">این بخش راهنمای لینک‌های مستقل است. دسترسی به متن کامل تابع شرایط هر پایگاه و اشتراک دانشگاه شماست.</p></section>;
}
export function ResearchBlog(){return <section id="blog" className="section landing-container research-blog"><div className="section-heading"><span className="section-label">وبلاگ پژوهش</span><h2>یادداشت‌هایی برای یک مسیر علمی روشن‌تر</h2></div><div className="blog-grid">{[['جستجوی منابع','چطور جستجوی علمی را شروع کنیم؟','پرسش پژوهش را به چند مفهوم تقسیم کنید. برای هر مفهوم، کلیدواژه فارسی و معادل انگلیسی بنویسید. نتایج را با توجه به تاریخ، نوع منبع و ارتباط با پرسش خود بررسی کنید.'],['نگارش علمی','پیش از نوشتن مقاله، ساختار بسازید','هدف، روش، یافته‌ها و محدودیت‌ها را در یک طرح کوتاه ثبت کنید. برای هر بخش، شواهد لازم را مشخص کنید و سپس پیش‌نویس را بر اساس راهنمای مجله مقصد توسعه دهید.'],['مدیریت استناد','منابع را از روز اول مرتب نگه دارید','نام نویسندگان، سال، عنوان و شناسه منبع را هنگام مطالعه ثبت کنید. پیش از ارائه، استنادهای متن و فهرست منابع را با یکدیگر تطبیق دهید.']].map(([tag,title,text],index)=><article className="blog-card" key={title}><span className="blog-index">۰{index+1} / یادداشت پژوهشی</span><span className="blog-tag">{tag}</span><h3><a href={`/blog/${['scientific-search','article-outline','reference-management'][index]}`}>{title}</a></h3><p>{text}</p><a className="text-link" href={`/blog/${['scientific-search','article-outline','reference-management'][index]}`}>مطالعه راهنمای کامل <ArrowUpLeft size={16}/></a></article>)}</div></section>}
