'use strict';
/* ═════ Друга редакція ТЗ: лайки, пошук за моментом, враження, підписки, сповіщення ═════ */
const MOODS=['Велика порція','Зручно для компанії','Тихо в будні','Швидко подають','Гарна подача','Смак вартий ціни'];

/* Доповнює збережені дані попередньої версії, не стираючи змін користувача */
function upgradeData(){
  const seed=seedData();
  DB.likes=DB.likes||{};DB.moods=DB.moods||{};
  if(!DB.rev2){
    ['v11','v12'].forEach(id=>{if(!video(id))DB.videos.push(seed.videos.find(v=>v.id===id))});
    const v6=video('v6'),s6=seed.videos.find(v=>v.id==='v6');
    if(v6&&v6.rev===1&&v6.dur===12)Object.assign(v6,{dur:s6.dur,subs:s6.subs,chapters:s6.chapters});
    const d5=dish('d5');if(d5&&d5.ver===1)d5.state='out';
    DB.rev2=true;
  }
  if(!DB.rev3){if(!video('v13'))DB.videos.push(seed.videos.find(v=>v.id==='v13'));DB.rev3=true}
  if(!DB.rev4){
    for(let n=14;n<=20;n++)if(!video('v'+n))DB.videos.push(seed.videos.find(v=>v.id==='v'+n));
    const v13=video('v13');if(v13&&v13.date.endsWith('-00'))Object.assign(v13,{date:'2026-11-01',views:90,saves:5,opens:11,baseLikes:undefined,baseMoods:undefined});
    const v6=video('v6');if(v6&&v6.rev===1&&v6.chapters.length===1)v6.chapters=seed.videos.find(v=>v.id==='v6').chapters;
    DB.rev4=true;
  }
  if(!DB.rev5){
    for(const k of ['restaurants','dishes','videos','collections']){const have=new Set(DB[k].map(x=>x.id));seed[k].forEach(x=>{if(!have.has(x.id))DB[k].push(x)})}
    DB.rev5=true;
  }
  DB.videos.forEach(v=>{const demo=seed.videos.some(s=>s.id===v.id)&&v.views>0;
    if(v.baseLikes===undefined)v.baseLikes=demo?Math.round(v.views*.07):0;
    if(v.baseMoods===undefined)v.baseMoods=demo?[(v.views%17)+3,(v.views%11)+1,v.views%7,0,0,0]:[]});
}

/* Оптимістична дія: стан змінюється одразу, при збої відновлюється. Задаємо стан, а не додаємо, тому повтор безпечний. */
function optimistic(apply,had,on,paint,okText){
  apply(on);paint();
  const fail=UI.flags.saveFail||UI.flags.offline;
  setTimeout(()=>{
    if(fail){apply(had);paint();save();toast('Не вдалося зберегти зміну',{label:'Повторити',fn:()=>optimistic(apply,had,on,paint,okText)})}
    else{save();okText&&toast(okText)}
  },fail?600:0);
}
/* Дія для гостя: після входу повертаємося до того самого ролика або сторінки */
function afterAuth(vid,fn,why){
  if(me()){fn();return}
  needLogin(()=>{if(vid)UI.feedAt=vid;setTimeout(()=>{render();fn()},0)},why);
}

/* ───── Лайки ───── */
const isLiked=(vid)=>!!me()&&!!DB.likes[vid]?.[me()];
const likeCount=(v)=>(v.baseLikes||0)+Object.keys(DB.likes[v.id]||{}).length;
const likeBtn=(v,cls)=>`<button class="${cls} like" data-act="like" data-id="${v.id}" aria-pressed="${isLiked(v.id)}" aria-label="Подобається" aria-describedby="lk-${cls}-${v.id}" data-fk="like-${v.id}">${icon('heart')}<span class="count" id="lk-${cls}-${v.id}">${likeCount(v)}</span></button>`;
function paintLike(vid){const v=video(vid);$$(`.like[data-id="${vid}"]`).forEach(b=>{b.setAttribute('aria-pressed',isLiked(vid));$('.count',b).textContent=likeCount(v)})}
function setLiked(vid,on){
  const who_=me();
  optimistic(x=>{const m=DB.likes[vid]=DB.likes[vid]||{};if(x)m[who_]=1;else delete m[who_]},isLiked(vid),on,()=>paintLike(vid));
}
ACT.like=(el)=>{const id=el.dataset.id;if(me())setLiked(id,!isLiked(id));else afterAuth(id,()=>setLiked(id,true),'Щоб поставити лайк, увійдіть.')};

/* ───── Пошук за моментом у відео ───── */
const mmss=(t)=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const stem=(w)=>w.length>4?w.slice(0,Math.max(4,w.length-2)):w.length>3?w.slice(0,-1):w;
const words=(s)=>norm(s).split(/[^a-zа-яіїєґ0-9]+/).filter(Boolean);
const wordHit=(q,hay)=>words(hay).some(h=>h.startsWith(stem(q)));
const CHAPTER_WORDS=[['текстура','текстуру','текстури','текстурою'],['порція','порцію','порції','порцією','порция','порцию','порции'],['розріз','розрізу','розрізі','розрізом','разрез','разреза'],['подача','подачу','подачі','подачею','подачи']];
const STOP=['на','у','в','з','із','зі','та','і','для','до','про','покажи','показати','дивитися','відео','момент'];
/* Ділить запит на слова глави («розріз») і решту («чизкейка») */
function splitQuery(q){
  const all=words(q),titles=[...new Set(publicVideos().flatMap(v=>v.chapters.map(c=>c.title)))];
  const custom=titles.filter(t=>words(t).every(w=>all.some(x=>x===w))).flatMap(words);
  const chapter=[],rest_=[];
  all.forEach(w=>{const group=CHAPTER_WORDS.findIndex(g=>g.includes(w));if(group>=0)chapter.push(CHAPTER_WORDS[group][0]);else if(custom.includes(w))chapter.push(w);else if(!STOP.includes(w))rest_.push(w)});
  return {chapter,rest:rest_.join(' ')};
}
/* Найкращий рядок субтитрів: хоча б одне слово запиту звучить у ньому, решта — в ньому або в описі ролика */
function cueMatch(v,qw,context){
  let best=null;
  v.subs.forEach(([t,line])=>{const hits=qw.filter(w=>wordHit(w,line)).length;
    if(hits&&(!best||hits>best.hits)&&qw.every(w=>wordHit(w,line)||wordHit(w,context)))best={t,line,hits}});
  return best;
}
const markWords=(line,qw)=>line.split(/([A-Za-zА-Яа-яІіЇїЄєҐґЁё0-9’'ʼ]+)/).map((part,i)=>i%2&&qw.some(w=>norm(part).startsWith(stem(w)))?`<mark>${esc(part)}</mark>`:esc(part)).join('');
/* Шукає момент за авторськими розділами та за субтитрами */
function momentSearch(f){
  const {chapter,rest:term}=splitQuery(f.q),qw=words(f.q).filter(w=>w.length>2&&!STOP.includes(w)),byChapter=chapter.length>0;
  if(!qw.length&&!byChapter)return null;
  const found=publicVideos().filter(v=>inCity(v.r)).map(v=>{
    const r=rest(v.r),all=v.dishes.map(dish).filter(Boolean);
    /* активні фільтри діють і на моменти */
    const ds=all.filter(d=>dishMatches(d,{...f,q:''}));
    const restOk=!all.length&&!f.max&&(!f.district||r.district===f.district)&&(!f.cuisine||r.cuisine===f.cuisine)&&(!f.open||openState(r).open);
    if(!ds.length&&!restOk)return null;
    const ctx=(d)=>[d?.name,d?.cat,r.name,r.cuisine,r.district,v.title].join(' ');
    if(byChapter){
      const ws=words(term),d=ds.find(d=>ws.every(w=>wordHit(w,ctx(d).replace(v.title,''))));
      if(!d&&!(restOk&&ws.every(w=>wordHit(w,ctx()))))return null;
      const c=v.chapters.find(c=>chapter.some(w=>wordHit(w,c.title)));
      return {v,d,r,c,s:c?null:cueMatch(v,chapter,'')};
    }
    for(const d of ds.length?ds:[null]){const s=cueMatch(v,qw,ctx(d));if(s)return {v,d:ds.find(x=>qw.some(w=>wordHit(w,x.name)))||d,r,s}}
    return null;
  }).filter(Boolean).sort((a,b)=>!!b.c-!!a.c||(b.s?.hits||0)-(a.s?.hits||0)||b.v.date.localeCompare(a.v.date));
  if(!byChapter&&!found.length)return null;
  return {term:byChapter?term:f.q,found,qw:byChapter?chapter:qw,byChapter};
}
function momentsHtml(m){
  if(!m.found.length)return `<section class="moments">${empty('Відео з таким моментом немає','Змініть запит або перегляньте результати за стравою.',`<button class="btn primary" data-act="focusQ">Змінити запит</button>${m.term?`<button class="btn" data-act="byDish" data-q="${esc(m.term)}">Результати за стравою</button>`:'<button class="btn" data-act="clearFilters">Показати всі страви</button>'}`)}</section>`;
  return `<section class="moments" aria-label="Моменти у відео"><h2>Моменти у відео</h2><div class="grid wide-cards">${m.found.map(({v,d,r,c,s})=>{
    const at=c?c.t:s?.t,hash=at===undefined?`videos-${v.id}`:`videos-${v.id}-${Math.floor(at)}`,name=d?d.name:r.name,what={'порція':'порцію','розріз':'розріз','подача':'подачу','текстура':'текстуру'}[norm(c?.title||'')]||`«${c?.title}»`;
    return `<article class="card video-card moment"><a href="#${hash}" class="card-media" tabindex="-1" aria-hidden="true"><div class="thumb">${d?dishArt(d.art,d.seed):dishArt(r.cover||'bowl',2)}</div></a><div class="card-body"><h3>${esc(name)}</h3><p class="muted small">${esc(v.title)}. ${typeName(v)}: ${esc(authorName(v))}</p>
    ${s?`<p class="cue"><span class="muted small">У субтитрах:</span> «${markWords(s.line,m.qw)}»</p>`:''}
    ${at!==undefined?`<a class="btn primary" href="#${hash}">${c?`Дивитися ${esc(what)} · ${mmss(at)}`:`Дивитися з ${mmss(at)}`}</a><button class="link small" data-act="share" data-hash="${hash}">Скопіювати посилання з моментом</button>`:`<a class="btn" href="#${hash}">Дивитися відео</a>`}</div>${bm('video',v.id)}</article>`}).join('')}</div></section>`;
}

/* ───── Чужі відео про заклад ───── */
/* Чи названо заклад у тексті: усі слова назви поспіль, з урахуванням відмінків */
function mentions(text,name){const t=words(text),n=words(name.split(' на ')[0]);return t.some((_,i)=>n.every((w,j)=>t[i+j]?.startsWith(stem(w))))}
function aboutRest(r){
  const others=publicVideos().filter(v=>inCity(v.r,r.city)&&!(v.author==='biz'&&v.r===r.id)).sort((a,b)=>b.date.localeCompare(a.date));
  const tagged=others.filter(v=>v.r===r.id);
  /* ролики інших філій із тією самою назвою не вважаємо згадкою цієї */
  const sameName=(v)=>rest(v.r).name.split(' на ')[0]===r.name.split(' на ')[0];
  const mentioned=others.filter(v=>v.r!==r.id&&!sameName(v)).map(v=>{
    const s=v.subs.find(([,line])=>mentions(line,r.name));
    if(s)return {v,where:'У субтитрах',text:s[1],t:s[0]};
    const text=[v.title,v.desc].find(x=>mentions(x,r.name));
    return text?{v,where:text===v.title?'У назві':'В описі',text}:null}).filter(Boolean);
  return {tagged,mentioned};
}
function aboutHtml(r,{tagged,mentioned}){
  const item=(v,note)=>`<div class="about-item">${videoCard(v)}${note}</div>`;
  return `<section class="section"><h2>Позначили заклад: ${tagged.length}</h2><p class="muted small">Ролики інших авторів, прив’язані до цього закладу.</p>${tagged.length?`<div class="grid wide-cards">${tagged.map(v=>{const ds=v.dishes.map(dish).filter(Boolean);return item(v,`<p class="small">${ds.length?'Позначені страви: '+ds.map(d=>`<a href="#dishes-${d.id}">${esc(d.name)}</a>`).join(', '):'Позначено лише заклад, без страви.'}</p>`)}).join('')}</div>`:'<p>Інші автори ще не позначали цей заклад.</p>'}</section>
  <section class="section"><h2>Згадують без позначки: ${mentioned.length}</h2><p class="muted small">Ролики про інші місця, де назва закладу звучить у назві, описі чи субтитрах. Збіг знайдено автоматично.</p>${mentioned.length?`<div class="grid wide-cards">${mentioned.map(({v,where,text,t})=>item(v,`<p class="small">${where}: ${markWords(text,words(r.name))}${t!==undefined?` <a href="#videos-${v.id}-${Math.floor(t)}">Дивитися з ${mmss(t)}</a>`:''}</p><p class="small muted">Позначений заклад: <a href="#restaurants-${v.r}">${esc(rest(v.r).name)}</a></p>`)).join('')}</div>`:'<p>Згадок поки не знайдено.</p>'}</section>`;
}
ACT.byDish=(el)=>{F().q=el.dataset.q;UI.tab.search='dishes';save();render(true)};
ACT.shareNow=(el)=>{const t=Math.floor(TIMES[el.dataset.id]||0);copyText(linkFor(`videos-${el.dataset.id}-${t}`),`Посилання з позначкою ${mmss(t)} скопійовано`)};

/* ───── Враження відвідувачів ───── */
const moodCount=(v,i)=>(v.baseMoods?.[i]||0)+Object.keys(DB.moods[v.id]?.[i]||{}).length;
const moodBlock=(v)=>`<section class="moods" aria-labelledby="mood-h"><h2 id="mood-h">Враження відвідувачів</h2><div class="chips">${MOODS.map((m,i)=>{const on=!!me()&&!!DB.moods[v.id]?.[i]?.[me()];return `<button class="chip ${on?'on':''}" data-act="mood" data-id="${v.id}" data-i="${i}" aria-pressed="${on}" data-fk="mood-${i}">${on?'✓ ':''}${m} <b>${moodCount(v,i)}</b></button>`}).join('')}</div><p class="small muted">Це суб’єктивні враження, кількість — скільки людей обрали позначку. Склад і алергени дивіться в картці страви.</p></section>`;
ACT.mood=(el)=>{const{id,i}=el.dataset,apply=()=>{const who_=me(),had=!!DB.moods[id]?.[i]?.[who_],on=el.isConnected?!had:true;
  optimistic(x=>{const a=DB.moods[id]=DB.moods[id]||{},m=a[i]=a[i]||{};if(x)m[who_]=1;else delete m[who_]},had,on,()=>{if(route.name==='videos')render(true)})};
  if(me())apply();else afterAuth(null,apply,'Щоб додати враження, увійдіть.')};

/* ───── Підписки ───── */
const subsOf=()=>{const p=prefs();return p.subs=p.subs||{author:{},rest:{}}};
const isSub=(t,id)=>!!me()&&!!subsOf()[t][id];
const subBtn=(t,id)=>t==='author'&&id===me()?'':`<button class="btn sub" data-act="sub" data-t="${t}" data-id="${id}" aria-pressed="${isSub(t,id)}" data-fk="sub-${t}-${id}">${isSub(t,id)?'✓ Ви підписані':'Підписатися'}</button>`;
function setSub(t,id,on){const s=subsOf()[t],had=!!s[id];optimistic(x=>{if(x)s[id]=s[id]||Date.now();else delete s[id]},had,on,()=>render(true),on?'Підписку оформлено':'Ви відписалися')}
ACT.sub=(el)=>{const{t,id}=el.dataset;if(me())setSub(t,id,!isSub(t,id));else afterAuth(null,()=>setSub(t,id,true),'Щоб підписатися, увійдіть.')};
/* Ролики акаунтів: автора — його огляди, закладу — офіційні публікації; нові спочатку */
const subFeed=()=>publicVideos().filter(v=>isSub('author',v.author)||(v.author==='biz'&&isSub('rest',v.r))).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id,'uk',{numeric:true}));
const authorLink=(v)=>v.type==='official'||v.author==='biz'?`<a href="#restaurants-${v.r}">${esc(authorName(v))}</a>`:DB.accounts[v.author]?`<a href="#authors-${v.author}">${esc(authorName(v))}</a>`:esc(authorName(v));
VIEWS.authors=(id)=>{const a=DB.accounts[id];if(!a)return notFound('Профіль автора');const vids=publicVideos().filter(v=>v.author===id).sort((x,y)=>y.date.localeCompare(x.date));
  return {title:a.publicName,html:`${backBtn()}<div class="public author-head"><span class="avatar">${esc(a.publicName[0]||'?')}</span><div><h1>${esc(a.publicName)}</h1><p class="muted">${vids.length} ${plural(vids.length,'ролик','ролики','роликів')}</p></div></div><div class="row">${subBtn('author',id)}</div>${vids.length?`<div class="grid wide-cards">${vids.map(videoCard).join('')}</div>`:'<p class="muted">Опублікованих роликів поки немає.</p>'}`}};
VIEWS.subs=()=>{if(!me())return {title:'Мої підписки',html:`<h1>Мої підписки</h1>${empty('Увійдіть, щоб бачити підписки','Підписки приватні.','<button class="btn primary" data-act="loginBtn">Увійти</button>')}`};
  const s=subsOf(),rows=[...Object.keys(s.author).filter(i=>DB.accounts[i]).map(i=>['author',i,DB.accounts[i].publicName,'Автор','authors-'+i]),...Object.keys(s.rest).filter(rest).map(i=>['rest',i,rest(i).name,'Заклад, '+rest(i).address,'restaurants-'+i])];
  return {title:'Мої підписки',html:`${backBtn()}<h1>Мої підписки</h1>${rows.length?`<ul class="rows">${rows.map(([t,i,n,sub,h])=>`<li><span><a href="#${h}">${esc(n)}</a><span class="muted small">${esc(sub)}</span></span><button class="btn" data-act="sub" data-t="${t}" data-id="${i}">Відписатися</button></li>`).join('')}</ul>`:empty('Підписок поки немає','Знайдіть авторів і заклади в основній стрічці.','<button class="btn primary" data-act="toMainFeed">Відкрити стрічку</button>')}`}};
ACT.toMainFeed=()=>{UI.feedTab='foryou';UI.feedAt=null;save();if(route.name==='feed')render();else location.hash='feed'};
function subsEmpty(){
  if(!me())return empty('Підписки після входу','Увійдіть, щоб бачити нові ролики улюблених авторів і закладів.','<button class="btn primary" data-act="loginBtn">Увійти</button><button class="btn" data-act="toMainFeed">До основної стрічки</button>');
  return empty('Тут поки порожньо','Знайдіть авторів і заклади в основній стрічці та підпишіться на них.','<button class="btn primary" data-act="toMainFeed">Знайти авторів і заклади</button><a class="btn" href="#subs">Мої підписки</a>');
}

/* ───── Сповіщення про повернення страви ───── */
const waits=(a=who())=>{const p=prefs(a);return p.waits=p.waits||{}};
const inbox=()=>{const p=prefs();return p.inbox=p.inbox||[]};
const unread=()=>me()?inbox().filter(n=>!n.read).length:0;
function waitBlock(d){
  const on=!!me()&&!!waits()[d.id];
  if(d.state!=='out'&&!on)return '';
  return `<div class="notice wait">${on?`<p><b>Повідомимо, коли страва повернеться в меню.</b></p><button class="btn" data-act="wait" data-id="${d.id}">Скасувати сповіщення</button>`:`<button class="btn primary" data-act="wait" data-id="${d.id}">Повідомити, коли буде в меню</button>`}<p class="small">Сповіщення з’явиться тут, на сайті. Збереження страви налаштовується окремо.</p></div>`;
}
function setWait(id,on){const w=waits(),had=!!w[id];optimistic(x=>{if(x)w[id]=w[id]||Date.now();else delete w[id]},had,on,()=>render(true),on?'Сповіщення ввімкнено':'Сповіщення скасовано')}
ACT.wait=(el)=>{const id=el.dataset.id;if(me())setWait(id,!waits()[id]);else afterAuth(null,()=>{if(dish(id).state==='out')setWait(id,true)},'Щоб отримати сповіщення, увійдіть.')};
/* Викликається «сервером», коли страва знову доступна: рівно одне сповіщення на підписку */
function notifyReturn(did){Object.values(DB.users).forEach(p=>{if(p.waits?.[did]){delete p.waits[did];(p.inbox=p.inbox||[]).unshift({id:uid('n'),dish:did,at:new Date().toISOString(),read:false})}})}
VIEWS.notifications=()=>{if(!me())return {title:'Сповіщення',html:`<h1>Сповіщення</h1>${empty('Увійдіть, щоб бачити сповіщення','Вони приватні.','<button class="btn primary" data-act="loginBtn">Увійти</button>')}`};
  const list=inbox(),waiting=Object.keys(waits()).filter(dish),fresh=new Set(list.filter(n=>!n.read).map(n=>n.id));
  return {title:'Сповіщення',html:`${backBtn()}<h1>Сповіщення</h1>${list.length?`<ul class="rows">${list.map(n=>{const d=dish(n.dish);return d?`<li><span><a href="#dishes-${d.id}">«${esc(d.name)}» знову в меню</a><span class="muted small">${esc(rest(d.r).name)}, ${fmtDate(n.at)}${fresh.has(n.id)?' · нове':''}</span></span><button class="link" data-act="delNote" data-id="${n.id}">Видалити</button></li>`:''}).join('')}</ul>`:'<p class="muted">Нових сповіщень немає.</p>'}
  <section class="section"><h2>Чекаєте на повернення</h2>${waiting.length?`<ul class="rows">${waiting.map(i=>`<li><a href="#dishes-${i}">${esc(dish(i).name)}</a><button class="btn" data-act="wait" data-id="${i}">Скасувати</button></li>`).join('')}</ul>`:'<p class="muted">Підписок на страви немає.</p>'}</section>`,
  after(){if(fresh.size){list.forEach(n=>n.read=true);save();$('#nav').innerHTML=navHtml()}}}};
ACT.delNote=(el)=>{const p=prefs();p.inbox=inbox().filter(n=>n.id!==el.dataset.id);save();render(true)};
function forgetAccount(a){[...Object.values(DB.likes),...Object.values(DB.moods).flatMap(Object.values)].forEach(m=>delete m[a]);Object.values(DB.users).forEach(p=>{if(p.subs)delete p.subs.author[a]})}
