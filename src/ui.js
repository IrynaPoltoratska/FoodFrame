'use strict';
const VIEWS={}, ACT={}, CH={}, FORM={};
let route={name:'feed',param:''}, scrollPos={}, DEPTH=0, RETURNING=false;

/* ───── Диалоги и уведомления ───── */
function dialog(html,label){
  const d=$('#dlg');d.innerHTML=`<div class="dlg-head"><h2 id="dlg-title">${esc(label)}</h2><button class="icon-btn" data-act="close" aria-label="Закрити">✕</button></div><div class="dlg-body">${html}</div>`;
  if(!d.open){d._from=document.activeElement;d.showModal()}
}
function closeDialog(){const d=$('#dlg');if(d.open)d.close()}
ACT.close=closeDialog;
function toast(text,action){const t=$('#toast');t.innerHTML=`<span>${esc(text)}</span>`;if(action){const b=document.createElement('button');b.className='link';b.textContent=action.label;b.onclick=()=>{t.hidden=true;action.fn()};t.append(b)}t.hidden=false;clearTimeout(t._h);t._h=setTimeout(()=>t.hidden=true,action?8000:3800)}
function confirmDialog(title,text,label,fn){dialog(`<p>${esc(text)}</p><div class="row"><button class="btn primary" id="cf-yes">${esc(label)}</button><button class="btn" data-act="close">Скасувати</button></div>`,title);$('#cf-yes').onclick=()=>{closeDialog();fn()}}
async function copyText(text,okMsg){
  try{await navigator.clipboard.writeText(text);toast(okMsg||'Скопійовано')}
  catch(e){dialog(`<p>Виділіть текст і скопіюйте його.</p><textarea readonly rows="4" id="copy-area">${esc(text)}</textarea>`,'Копіювання');$('#copy-area').select()}
}
const linkFor=(hash)=>(PUBLIC_URL||location.href.split('#')[0])+'#'+hash;

/* ───── Сохранение ───── */
const isSaved=(t,id)=>!!me()&&!!prefs().saved[t][id];
const bm=(t,id,cls,label)=>{const on=isSaved(t,id);return `<button class="${cls||'icon-btn'} bm" data-act="save" data-t="${t}" data-id="${id}" aria-pressed="${on}" ${label?'':t==='video'?'aria-label="Зберегти відео"':`aria-label="${on?'Збережено. Прибрати зі збереженого':'Зберегти'}"`}>${icon('bookmark')}${label?`<span>${on?'Збережено':'Зберегти'}</span>`:''}</button>`};
function paintBm(t,id){$$(`.bm[data-t="${t}"][data-id="${id}"]`).forEach(b=>{const on=isSaved(t,id);b.setAttribute('aria-pressed',on);const s=$('span',b);if(s)s.textContent=on?'Збережено':'Зберегти';else if(t!=='video')b.setAttribute('aria-label',on?'Збережено. Прибрати зі збереженого':'Зберегти')})}
function setSaved(t,id,on){
  const s=prefs().saved[t], had=s[id];
  if(on)s[id]=s[id]||Date.now();else delete s[id];
  paintBm(t,id);
  const fail=UI.flags.saveFail||UI.flags.offline;
  setTimeout(()=>{
    if(!fail&&t==='video'&&!!had!==on&&video(id))video(id).saves+=on?1:-1;
    if(fail){if(had)s[id]=had;else delete s[id];paintBm(t,id);save();toast('Не вдалося зберегти зміну',{label:'Повторити',fn:()=>setSaved(t,id,on)})}
    else{save();toast(on?'Збережено':'Прибрано зі збереженого');if(route.name==='saved')render(true);else paintBm(t,id)}
  },fail?600:0);
}
ACT.save=(el)=>{const{t,id}=el.dataset;if(!me()){afterAuth(t==='video'?id:null,()=>setSaved(t,id,true),'Щоб зберегти, увійдіть.');return}setSaved(t,id,!isSaved(t,id))};

/* ───── Поделиться, жалоба, отметки, вопрос ресторану ───── */
ACT.share=(el)=>copyText(linkFor(el.dataset.hash),'Посилання скопійовано');
const REASONS=['Неправильний ресторан','Неправильні відомості про склад','Прихована реклама','Контент не за темою','Порушення прав або публікація особистих даних','Спам та образи'];
ACT.report=(el)=>{const{kind,id}=el.dataset;needLogin(()=>{
  const d=kind==='dish'?dish(id):dish(video(id).dishes[0]);
  dialog(`<form data-form="report" data-kind="${kind}" data-id="${id}"><fieldset><legend>Причина</legend>${REASONS.map((r,i)=>`<label class="check"><input type="radio" name="reason" value="${r}" ${i===(kind==='dish'?1:0)?'checked':''}>${r}</label>`).join('')}</fieldset>
  ${d?`<label>Якщо розбіжність у складі, який алерген<select name="allergen"><option value="">Не вказувати</option>${ALLERGENS.map(a=>`<option value="${a.id}">${a.name}</option>`).join('')}</select></label>`:''}
  <label>Подробиці<textarea name="text" rows="3" maxlength="600"></textarea></label><button class="btn primary">Надіслати скаргу</button></form>`,'Скарга')},'Скарги приймаються від користувачів, які увійшли.')};
FORM.report=(f,data)=>{DB.complaints.unshift({id:uid('k'),kind:f.dataset.kind,target:f.dataset.id,allergen:data.allergen||'',reason:data.reason,text:data.text,by:me(),status:'open',date:today()});save();closeDialog();toast('Скаргу надіслано модератору')};
ACT.allmarks=(el)=>{const d=dish(el.dataset.id);dialog(`<div class="al-list">${mineStatuses(d,el.dataset.v).map(alTag).join('')}</div><a class="btn" href="#dishes-${d.id}" data-act="close">Відкрити страву</a>`,d.name)};
const askText=(d,aid)=>`Підкажіть, будь ласка, чи є ${al(aid).name.toLowerCase()} у страві «${d.name}» і чи можливі сліди під час приготування?`;
ACT.ask=(el)=>{const d=dish(el.dataset.id),r=rest(d.r),first=el.dataset.a||prefs().allergens[0]||'sesame';
  dialog(`<label>Інгредієнт<select data-ch="askAllergen" data-id="${d.id}">${ALLERGENS.map(a=>`<option value="${a.id}" ${a.id===first?'selected':''}>${a.name}</option>`).join('')}</select></label>
  <label>Повідомлення, його можна змінити<textarea id="ask-text" rows="4">${esc(askText(d,first))}</textarea></label>
  <div class="row"><button class="btn primary" data-act="askCopy">Скопіювати</button>${r.channel?`<a class="btn" href="${esc(r.channel.url)}" target="_blank" rel="noopener">${esc(r.channel.label)}</a>`:''}</div>
  <p class="muted small">${r.channel?'Повідомлення надсилаєте лише ви. ':'Ресторан не вказав канал зв’язку, тому доступне копіювання. Телефон: '+esc(r.phone)+'. '}Відповідь із зовнішнього каналу не змінює офіційний склад.</p>`,'Запитати ресторан')};
CH.askAllergen=(el)=>{$('#ask-text').value=askText(dish(el.dataset.id),el.value)};
ACT.askCopy=()=>copyText($('#ask-text').value,'Повідомлення скопійовано');

/* ───── Карточки ───── */
const thumb=(d,cls)=>`<div class="thumb ${cls||''}">${dishArt(d.art,d.seed)}</div>`;
function dishCard(d,extra){
  const r=rest(d.r),vids=videosOf(d.id).length;
  return `<article class="card dish-card ${available(d)?'':'is-off'}"><a href="#dishes-${d.id}" class="card-media" tabindex="-1" aria-hidden="true">${thumb(d)}</a>
  <div class="card-body"><h3><a href="#dishes-${d.id}">${esc(d.name)}</a></h3><p class="muted"><a href="#restaurants-${r.id}">${esc(r.name)}</a>, ${esc(r.district)}</p>
  <p class="price">${money(price(d))}${vids?` <span class="muted small">${icon('video')} Є відео</span>`:''}</p>${available(d)?'':`<p class="status">${stateText[d.state]}</p>`}${alCompact(d)}${extra||''}</div>${bm('dish',d.id)}</article>`;
}
function restCard(r,extra){return `<article class="card rest-card"><a href="#restaurants-${r.id}" class="card-media" tabindex="-1" aria-hidden="true"><div class="thumb">${dishArt(r.cover||'bowl',+r.id.slice(1)||2)}</div></a><div class="card-body"><h3><a href="#restaurants-${r.id}">${esc(r.name)}</a></h3><p class="muted">${esc(r.cuisine)} кухня, ${esc(r.district)}</p><p>${openBadge(r)}</p>${extra||''}</div>${bm('rest',r.id)}</article>`}
function videoCard(v){const d=dish(v.dishes[0]),r=rest(v.r);return `<article class="card video-card"><a href="#videos-${v.id}" class="card-media" tabindex="-1" aria-hidden="true"><div class="thumb">${d?dishArt(d.art,d.seed):dishArt(r.cover||'bowl',2)}<span class="dur">0:${String(Math.round(v.dur)).padStart(2,'0')}</span></div></a><div class="card-body"><h3><a href="#videos-${v.id}">${esc(v.title)}</a></h3><p class="muted">${typeName(v)}: ${esc(authorName(v))}</p></div>${bm('video',v.id)}</article>`}
const typeName=(v)=>({review:'Огляд',official:'Від ресторану',ad:'Реклама'}[v.type]);
const empty=(title,text,actions)=>`<div class="empty"><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row center">${actions||''}</div></div>`;
const notFound=(what)=>({title:'Недоступно',html:empty(what+(/^(Сторінка|Страва|Добірка|Чернетка)/.test(what)?' недоступна':/^(Профіль|Ресторан)/.test(what)?' недоступний':' недоступне'),'Об’єкт видалено, приховано або посилання неправильне.','<a class="btn primary" href="#search">Відкрити пошук</a><a class="btn" href="#feed">У стрічку</a>')});
const tabs=(key,list,def)=>{const cur=UI.tab[key]||def||list[0][0];return `<div class="tabs" role="tablist">${list.map(([id,name])=>`<button role="tab" aria-selected="${cur===id}" data-act="tab" data-k="${key}" data-id="${id}" data-fk="tab-${key}-${id}">${name}</button>`).join('')}</div>`};
ACT.tab=(el)=>{UI.tab[el.dataset.k]=el.dataset.id;save();render(true)};

/* ───── Плеер: тестовые ролики рисуются из иллюстраций, загруженные файлы играют как видео ───── */
const BLOBS={}, TIMES={}, PLAYERS=new Map(); let activeP=null, raf=0;
const reduced=()=>UI.flags.reducedMotion||matchMedia('(prefers-reduced-motion: reduce)').matches;
/* outerSubs: у стрічці субтитри живуть у підписі над назвою */
function playerHtml(v,outerSubs){
  const d=dish(v.dishes[0]),r=rest(v.r),blob=BLOBS[v.id];
  const art=d?dishArt(d.art,d.seed,'scene-art'):dishArt(r.cover||'bowl',2,'scene-art');
  return `<div class="player" data-vid="${v.id}">
   <div class="stage" data-act="toggle" role="button" tabindex="0" aria-pressed="false" aria-label="Відео «${esc(v.title)}». Натисніть, щоб поставити на паузу або відтворити; стрілки вліво й вправо перемотують">
     ${blob?`<video src="${blob}" playsinline loop preload="metadata"></video>`:`<div class="scene">${art}<div class="steam" aria-hidden="true"><i></i><i></i><i></i></div></div>`}
     <span class="bigplay" aria-hidden="true">${icon('play')}</span>
     <div class="verr" hidden><p>Не вдалося завантажити відео</p><button class="btn" data-act="vretry">Повторити</button>${d?`<a class="btn" href="#dishes-${d.id}">Відкрити страву</a>`:''}</div>
     <div class="poster-load" hidden><span class="spin"></span>Завантажується постер і відео</div>
   </div>
   ${outerSubs?'':'<p class="subs" aria-live="off"></p>'}
  </div>`;
}
function paint(p){
  const v=p.v,t=p.t=Math.max(0,p.t||0);TIMES[v.id]=t;p.el.dataset.t=t.toFixed(2);
  const sub=[...v.subs].reverse().find(s=>s[0]<=t);const text=UI.subs&&sub?sub[1]:'';if(p.sub&&p.sub.textContent!==text)p.sub.textContent=text;
  let ci=-1;v.chapters.forEach((c,i)=>{if(t>=c.t-0.05)ci=i});$$('.close-ups button',p.el.parentElement).forEach((b,i)=>b.setAttribute('aria-current',i===ci));
  if(p.art){const ch=v.chapters[ci],shots=[[1.08,0,0],[1.55,9,-7],[1.3,-8,6],[1.75,-3,4]];const k=ch?(/розріз|крупно/i.test(ch.title)?3:/порц/i.test(ch.title)?0:/подач/i.test(ch.title)?2:1):Math.floor(t/5)%3;const[s,x,y]=shots[k];const drift=(t%6)*.012;p.art.style.transform=`translate(${x}%,${y}%) scale(${s+drift}) rotate(${(t*.8)%360}deg)`}
  if(t/v.dur>=0.5&&!UI.viewed.includes(v.id)&&v.status==='published'){UI.viewed.push(v.id);v.views++;save()}
}
function setPlaying(p,on){
  if(on&&activeP&&activeP!==p)setPlaying(activeP,false);
  p.playing=on;p.el.classList.toggle('playing',on);$('.stage',p.el).setAttribute('aria-pressed',!on);
  /* Гучність задає пристрій. Якщо браузер забороняє автозапуск зі звуком, граємо без нього до першого натискання. */
  if(p.video){const q=p.video;if(on)q.play().catch(()=>{if(!p.playing)return;q.muted=true;q.play().catch(()=>{})});else q.pause()}
  if(on){activeP=p;let last=performance.now();cancelAnimationFrame(raf);
    const step=(now)=>{if(!p.playing||!p.el.isConnected)return;p.t=p.video?p.video.currentTime:(p.t+Math.max(0,Math.min(.25,(now-last)/1000)))%p.v.dur;last=now;paint(p);raf=requestAnimationFrame(step)};raf=requestAnimationFrame(step)}
}
let io=null;
function mountPlayers(){
  io?.disconnect();PLAYERS.clear();activeP=null;cancelAnimationFrame(raf);
  const els=$$('.player');if(!els.length)return;
  io=new IntersectionObserver(es=>es.forEach(e=>{const p=PLAYERS.get(e.target);if(!p)return;p.ratio=e.intersectionRatio;
    if(e.intersectionRatio>=.6){onActive(p);if(p.ready&&!p.userPaused&&!reduced()&&!p.error)setPlaying(p,true)}else if(p.playing)setPlaying(p,false)}),{threshold:[0,.6,1]});
  els.forEach(el=>{const v=video(el.dataset.vid);const p={el,v,t:TIMES[v.id]??0,playing:false,ready:!UI.flags.slow,sub:$('.subs',el.parentElement),art:$('.scene-art',el),video:$('video',el),userPaused:false,error:!!UI.flags.videoError};
    PLAYERS.set(el,p);/* кути ілюстрації не видно: фон сцени того ж кольору */const bg=p.art&&$('rect',p.art)?.getAttribute('fill');if(bg)$('.stage',el).style.background=bg;if(!TIMES[v.id]&&v.poster)p.t=v.poster;if(p.video)p.video.currentTime=p.t;paint(p);
    if(p.error){$('.verr',el).hidden=false}
    if(!p.ready){$('.poster-load',el).hidden=false;setTimeout(()=>{p.ready=true;$('.poster-load',el).hidden=true;if(p.ratio>=.6&&!p.userPaused&&!reduced()&&!p.error&&el.isConnected)setPlaying(p,true)},2500)}
    if(UI.flags.offline){p.error=true;$('.verr',el).hidden=false}
    io.observe(el)});
}
function onActive(p){if(route.name!=='feed')return;UI.feedAt=p.v.id;save();const a=$('#feed-aside');if(a&&a.dataset.vid!==p.v.id){a.dataset.vid=p.v.id;a.innerHTML=feedAside(p.v)}}
const playerOf=(el)=>PLAYERS.get(el.closest('.player'));
ACT.toggle=(el,ev)=>{if(ev.target.closest('.verr'))return;const p=playerOf(el);if(!p||p.error)return;
  if(p.playing&&p.video?.muted){p.video.muted=false;return}
  if(p.video)p.video.muted=false;p.ready=true;$('.poster-load',p.el).hidden=true;p.userPaused=p.playing;setPlaying(p,!p.playing)};
ACT.subs=(el)=>{UI.subs=!UI.subs;save();PLAYERS.forEach(paint);el.setAttribute('aria-pressed',UI.subs);el.textContent='Субтитри: '+(UI.subs?'увімкнено':'вимкнено')};
function seekTo(p,t){p.t=Math.max(0,Math.min(p.v.dur-.05,t));if(p.video)p.video.currentTime=p.t;paint(p)}
ACT.chapter=(el)=>{const p=[...PLAYERS.values()].find(p=>p.v.id===el.dataset.id);closeDialog();if(!p)return;seekTo(p,+el.dataset.t);if(!p.error){p.userPaused=false;setPlaying(p,true)}};
ACT.vretry=(el)=>{const p=playerOf(el);if(UI.flags.offline||UI.flags.videoError){toast('Відео поки недоступне. Перевірте з’єднання.');return}p.error=false;$('.verr',p.el).hidden=true;setPlaying(p,true)};

/* ───── Оболочка и роутер ───── */
function navHtml(){
  const main=[['feed','Стрічка','feed'],['search','Пошук','search'],['assistant','ШІ-чат','chat'],['saved','Збережене','bookmark'],['profile','Профіль','user']];
  const work=[];if(me()){work.push(['notifications','Сповіщення'+(unread()?' ('+unread()+')':''),'bell']);work.push(['creator','Студія автора','video'])}if(me()&&(member()||isMod()))work.push(['business','Кабінет ресторану','store']);else if(me())work.push(['business','Для ресторанів','store']);if(isMod())work.push(['admin','Модерація','shield']);
  const cur={authors:'feed',subs:'profile',videos:'feed',dishes:'search',restaurants:'search',collections:'search',compare:'saved',lists:'saved',allergens:'profile',privacy:'profile'}[route.name]||route.name;
  const li=([h,n,i],cls)=>`<a href="#${h}" class="${cls||''}" ${cur===h?'aria-current="page"':''}>${icon(i)}<span>${n}</span>${h==='profile'&&unread()?`<b class="dot"><span class="sr">, нових сповіщень: </span>${unread()}</b>`:''}</a>`;
  return `<a class="logo" href="#feed">FoodFrame</a><div class="nav-main">${main.map(x=>li(x)).join('')}</div><div class="nav-work">${work.map(x=>li(x)).join('')}${li(['demo','Перевірка сценаріїв','flask'])}${li(['privacy','Захист даних','shield'])}<p class="muted small">${me()?'Ви увійшли: '+esc(DB.accounts[me()].publicName):'Ви переглядаєте як гість'}. Усі заклади, ціни та склади — тестові.</p></div>`;
}
function parse(){let h=location.hash.slice(1);try{h=decodeURIComponent(h)}catch(e){}h=h||'feed';const i=h.indexOf('-');return i<0?{name:h,param:''}:{name:h.slice(0,i),param:h.slice(i+1)}}
let KEEP=false;
function render(keep){
  KEEP=!!keep;
  const active=document.activeElement, fk=active?.dataset?.fk, fid=active?.id;
  const y=scrollY, feedTop=$('.feed')?.scrollTop;
  route=parse();const view=VIEWS[route.name]||(()=>notFound('Сторінка'));
  let out;try{out=view(route.param)}catch(e){console.error(e);out={title:'Помилка',html:empty('Екран не відкрився','Частина даних не завантажилася. Повторіть спробу.','<button class="btn primary" data-act="rerender">Повторити</button>')}}
  document.title=out.title+' — FoodFrame';
  document.body.dataset.route=route.name;
  $('#nav').innerHTML=navHtml();
  $('#banner').innerHTML=(UI.flags.offline?'<p class="net">Немає мережі. Показано збережені дані; зміни можна повторити пізніше. <button class="link" data-act="online">Перевірити знову</button></p>':'')+(!['demo'].includes(route.name)&&Object.entries(UI.flags).some(([k,v])=>v&&k!=='offline')?'<p class="net test">Увімкнено імітацію збою. <a href="#demo">Налаштування перевірки</a></p>':'');
  $('#main').innerHTML=out.html;
  mountPlayers();out.after&&out.after();
  const h=location.hash;
  if(keep){scrollTo(0,y);if(feedTop!=null&&$('.feed'))$('.feed').scrollTop=feedTop}
  else scrollTo(0,RETURNING||['search','saved','restaurants','collections'].includes(route.name)?(scrollPos[h]||0):0);
  if(route.name==='feed'&&!keep&&UI.feedAt){const el=$(`.reel[data-vid="${UI.feedAt}"]`),f=$('.feed');if(el&&f)f.scrollTop=el.offsetTop}
  if(keep&&(fk||fid)){const el=fk?$(`[data-fk="${fk}"]`):document.getElementById(fid);el?.focus({preventScroll:true})}
}
ACT.rerender=()=>render(true);
ACT.online=()=>{UI.flags.offline=false;save();render(true)};
/* Кожен запис історії зберігає свою глибину: так «Назад» знає, чи є попередня сторінка сайту (і після перезавантаження). */
const PARENT={dishes:'search',restaurants:'search',collections:'search',compare:'saved',lists:'saved',allergens:'profile',privacy:'profile',subs:'profile',notifications:'profile'};
ACT.back=()=>{if(DEPTH>0)history.back();else location.hash=PARENT[route.name]||'feed'};
const backBtn=()=>`<button class="back" data-act="back">${icon('back')} Назад</button>`;

function boot(){
  load();Auth.boot();
  document.addEventListener('click',(ev)=>{
    const toDish=ev.target.closest('a[href^="#dishes-"]'),from=toDish&&(toDish.closest('.reel[data-vid]')?.dataset.vid||(route.name==='videos'&&route.param.split('-')[0]));if(video(from)){video(from).opens++;save()}
    const el=ev.target.closest('[data-act]');
    if(!el)return;const fn=ACT[el.dataset.act];if(!fn)return;
    if(el.tagName!=='A')ev.preventDefault();
    if(el.disabled)return;
    try{fn(el,ev)}catch(e){toast(e.message)}
  });
  document.addEventListener('keydown',(ev)=>{if((ev.key==='Enter'||ev.key===' ')&&ev.target.classList?.contains('stage')){ev.preventDefault();ACT.toggle(ev.target,ev)}
    if((ev.key==='ArrowLeft'||ev.key==='ArrowRight')&&ev.target.classList?.contains('stage')){ev.preventDefault();const p=playerOf(ev.target);if(p)seekTo(p,p.t+(ev.key==='ArrowLeft'?-5:5))}});
  document.addEventListener('change',(ev)=>{const el=ev.target.closest('[data-ch]');if(el)try{CH[el.dataset.ch](el,ev)}catch(e){toast(e.message)}});
  document.addEventListener('input',(ev)=>{const el=ev.target;if(el.dataset.in&&ACT[el.dataset.in])ACT[el.dataset.in](el,ev)});
  document.addEventListener('submit',(ev)=>{const f=ev.target;if(!f.dataset.form)return;ev.preventDefault();try{FORM[f.dataset.form](f,Object.fromEntries(new FormData(f)),ev)}catch(e){toast(e.message);if(e.conflict)render(true)}});
  $('#dlg').addEventListener('close',()=>{const d=$('#dlg');if(!d.open&&$('form.auth-form,#export-area,.recovery-code',d))d.innerHTML='';if(d._from?.isConnected)d._from.focus()});
  history.scrollRestoration='manual';
  DEPTH=history.state?.ff||0;history.replaceState({ff:DEPTH},'');
  addEventListener('hashchange',(ev)=>{const old=new URL(ev.oldURL).hash;if(location.hash==='#main'){history.replaceState({ff:DEPTH},'',old||'#feed');$('#main').focus();return}
    scrollPos[old]=scrollY;const seen=history.state?.ff;RETURNING=seen!=null&&seen<DEPTH;DEPTH=seen??DEPTH+1;history.replaceState({ff:DEPTH},'');closeDialog();render();RETURNING=false});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&activeP)setPlaying(activeP,false)});
  render();Cloud.init();
}
