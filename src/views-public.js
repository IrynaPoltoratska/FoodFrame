'use strict';
/* ───── Стрічка ───── */
function feedList(){
  const p=prefs(),o=origin();
  if(UI.feedTab==='similar'){if(UI.similar)return similarFeed();UI.feedTab='foryou'}
  if(UI.feedTab==='subs')return subFeed().filter(v=>!p.hidden.includes(v.id));
  let list=publicVideos().filter(v=>!p.hidden.includes(v.id)&&inCity(v.r));
  if(UI.feedTab==='near'){
    if(!o)return [];
    list=list.map(v=>({v,d:km(o,[rest(v.r).lat,rest(v.r).lng])})).filter(x=>x.d<=4.5).sort((a,b)=>a.d-b.d||b.v.date.localeCompare(a.v.date)).map(x=>x.v);
  }else{
    const likes={...p.interests};Object.keys(p.saved.dish).forEach(id=>{const d=dish(id);if(d){const c=rest(d.r).cuisine;likes[c]=(likes[c]||0)+1}});
    const max=Math.max(1,...list.map(v=>v.views));
    const score=v=>v.views/max+Math.max(0,1-(Date.now()-Date.parse(v.date))/(30*864e5))+Math.min(1.2,(likes[rest(v.r).cuisine]||0)*.4)+(p.saved.rest[v.r]?.5:0);
    list.sort((a,b)=>score(b)-score(a));
  }
  /* одно заведение не занимает соседние позиции */
  const out=[],pool=[...list];while(pool.length){let i=pool.findIndex(v=>!out.length||rest(v.r).name.split(' на ')[0]!==rest(out.at(-1).r).name.split(' на ')[0]);out.push(pool.splice(i<0?0:i,1)[0])}
  return out;
}
function dishLine(d,v){return `<span class="price">${money(price(d))}</span>`}
const restBtn=(v)=>`<a class="side-btn to-rest" href="#restaurants-${v.r}-${v.id}" aria-label="Ресторан «${esc(rest(v.r).name)}»">${icon('store')}</a>`;
const moreBtn=(v)=>`<button class="side-btn" data-act="reelMenu" data-id="${v.id}" aria-label="Ще: субтитри, розділи, опис, скарга" data-fk="more">${icon('more')}</button>`;
function reel(v,i){
  const r=rest(v.r),ds=v.dishes.map(dish).filter(Boolean),d=ds[0];
  return `<article class="reel" data-vid="${v.id}" aria-label="${esc(v.title)}">
   <div class="frame">${playerHtml(v,true)}
    <div class="side">${likeBtn(v,'side-btn')}${bm('video',v.id,'side-btn')}${similarBtn(v)}${restBtn(v)}<button class="side-btn" data-act="share" data-hash="videos-${v.id}" aria-label="Поділитися">${icon('share')}</button>${moreBtn(v)}</div>
    <div class="caption">
      <p class="subs" aria-live="off"></p>
      ${similarWhy(v)}${closeUps(v)}
      <p class="who">${authorLink(v)} <span class="vkind type-${v.type}">${typeName(v)}</span></p>
      <h2>${d?`<a href="#dishes-${d.id}">${esc(d.name)}</a> <span class="price">${money(price(d))}</span>`:esc(v.title)}</h2>
      <p><a href="#restaurants-${r.id}-${v.id}">${esc(r.name)}</a>, ${esc(r.district)}${d&&!available(d)?' · '+stateText[d.state]:''}${ds.length>1?` · <button class="link" data-act="reelDishes" data-id="${v.id}">ще ${ds.length-1} ${plural(ds.length-1,'страва','страви','страв')}</button>`:''}</p>
      ${d&&(prefs().allergens.length||!Object.keys(d.variants[0].al).length)?alCompact(d):''}
    </div>
   </div></article>`;
}
function feedAside(v){const d=dish(v.dishes[0]),r=rest(v.r);if(!d)return restCard(r);
  return `<div class="aside-card">${thumb(d,'wide')}<h2>${esc(d.name)}</h2><p class="muted"><a href="#restaurants-${r.id}">${esc(r.name)}</a>, ${esc(r.address)}</p><p class="price big">${money(price(d))}</p>${openBadge(r)}${prefs().allergens.length?alCompact(d):'<p class="muted small"><a href="#allergens">Виберіть свої алергени</a>, щоб бачити позначки.</p>'}<p>${esc(d.desc)}</p><div class="row"><a class="btn primary" href="#dishes-${d.id}">Склад і ресторан</a><a class="btn" href="${routeUrl(r)}" target="_blank" rel="noopener">Маршрут</a></div></div>`}
VIEWS.feed=()=>{
  const p=prefs(),list=feedList(),near=UI.feedTab==='near';
  const head=`<header class="feed-head"><button class="city" data-act="city">${icon('pin')} ${esc(p.city)}${p.district?', '+esc(p.district):''}</button>
   <div class="tabs" role="tablist"><button role="tab" aria-selected="${UI.feedTab==='foryou'}" data-act="feedTab" data-id="foryou" data-fk="ft-a">Для вас</button><button role="tab" aria-selected="${near}" data-act="feedTab" data-id="near" data-fk="ft-b">Поруч</button><button role="tab" aria-selected="${UI.feedTab==='subs'}" data-act="feedTab" data-id="subs" data-fk="ft-c">Підписки</button></div>
   <a class="btn small-btn" href="#creator">${icon('plus')} <span>Опублікувати</span></a></header>`;
  let body;
  if(near&&!origin())body=`<div class="empty"><h2>Де шукати поруч?</h2><p>Виберіть район або введіть адресу. Точне місцеперебування не публікується.</p>${areaForm()}</div>`;
  else if(UI.feedTab==='similar'&&!list.length)body=similarEnd();
  else if(!list.length&&UI.feedTab==='subs')body=subsEmpty();
  else if(!list.length)body=empty('Роликів поки немає',near?'Поруч із вибраним районом немає публікацій.':'Для цього міста або після приховування роликів нічого не залишилося.','<button class="btn primary" data-act="city">Вибрати район</button><button class="btn" data-act="resetPrefs">Скинути вподобання</button>');
  else body=`<div class="feed-layout"><div class="feed" tabindex="-1">${list.map(reel).join('')}<div class="reel feed-end">${UI.feedTab==='similar'?similarEnd():UI.feedTab==='subs'?empty('Це всі ролики з підписок','Нові з’являться тут першими.','<a class="btn primary" href="#subs">Мої підписки</a>'):empty('Це всі ролики','Нові публікації з’являться після перевірки.','<a class="btn primary" href="#search">Знайти страву</a>')}</div></div><aside id="feed-aside" aria-label="Страва з ролика">${feedAside(list.find(v=>v.id===UI.feedAt)||list[0])}</aside></div>`;
  return {title:'Стрічка',html:`<h1 class="sr">Стрічка</h1>${head}${UI.feedTab==='similar'?similarBar():''}${body}`};
};
ACT.feedTab=(el)=>{UI.feedTab=el.dataset.id;UI.feedAt=null;save();render(true);const f=$('.feed');if(f)f.scrollTop=0};
const citySelect=()=>`<label>Місто<select data-ch="city" data-fk="city">${CITY_NAMES.map(c=>`<option ${c===cityNow()?'selected':''}>${c}</option>`).join('')}</select></label>`;
function setCity(city){if(!CITIES[city])return;const p=prefs();if(p.city===city)return;p.city=city;p.district='';UI.geo=null;UI.filters={};UI.feedAt=null;UI.similar=null;if(UI.feedTab==='similar')UI.feedTab='foryou'}
CH.city=(el)=>{const open=!!el.closest('#dlg');setCity(el.value);save();render(true);if(open)ACT.city();else $('[data-ch=city]')?.focus({preventScroll:true})};
function areaForm(){const geo=document.featurePolicy?.allowsFeature?.('geolocation');return `<form data-form="area" class="area-form"><label>Район<select name="district"><option value="">Усе місто</option>${Object.keys(districtsOf(cityNow())).map(d=>`<option ${prefs().district===d?'selected':''}>${d}</option>`).join('')}</select></label><label>Або адреса<input name="address" placeholder="Наприклад, Поділ, вул. Демонстраційна"></label><div class="row"><button class="btn primary">Показати поруч</button>${geo?'<button type="button" class="btn" data-act="geo">Визначити за геолокацією</button>':''}</div>${geo?'':'<p class="muted small">Геолокація в цьому вікні недоступна, тому район вибирається вручну.</p>'}</form>`}
FORM.area=(f,data)=>{let d=data.district;if(data.address){const q=data.address.toLowerCase();const hit=Object.keys(districtsOf(cityNow())).find(x=>q.includes(x.toLowerCase()))||restsIn().find(r=>r.address.toLowerCase().includes(q))?.district;if(!hit){toast('Адресу не знайдено в тестовому каталозі. Виберіть район.');return}d=hit}prefs().district=d;UI.geo=null;UI.feedAt=null;save();closeDialog();render(true)};
const nearestCity=(at)=>CITY_NAMES.map(c=>[c,km(at,CITIES[c].at)]).sort((a,b)=>a[1]-b[1])[0];
ACT.geo=()=>navigator.geolocation.getCurrentPosition(p=>{const at=[p.coords.latitude,p.coords.longitude],[city,far]=nearestCity(at);if(far<40)setCity(city);UI.geo=at;save();closeDialog();render(true)},()=>toast('Доступ до геолокації не отримано. Виберіть район або введіть адресу.'),{timeout:8000});
ACT.city=()=>dialog(`${citySelect()}<p class="muted small">Заклади в усіх містах вигадані.</p>${areaForm()}<hr><button class="btn" data-act="resetPrefs">Скинути вподобання стрічки</button>`,'Місто і район');
ACT.resetPrefs=()=>{const p=prefs();p.hidden=[];p.interests={};p.district='';UI.geo=null;UI.feedAt=null;save();closeDialog();render();toast('Вподобання скинуто')};
ACT.reelMenu=(el)=>{const v=video(el.dataset.id),feed=route.name==='feed';
  dialog(`<div class="stack"><button class="btn" data-act="subs" aria-pressed="${UI.subs}">Субтитри: ${UI.subs?'увімкнено':'вимкнено'}</button>
  ${v.chapters.length?`<div class="chapters" role="group" aria-label="Розділи ролика">${v.chapters.map(c=>`<button class="btn" data-act="chapter" data-id="${v.id}" data-t="${c.t}">${esc(chapterLabel(c.title))} · ${mmss(c.t)}</button>`).join('')}</div>`:''}
  ${v.desc?`<p>${esc(v.desc)}</p><p class="small muted">${esc(authorName(v))}. Ціна під відео береться з актуального меню.</p>`:''}
  <button class="btn" data-act="shareNow" data-id="${v.id}">Посилання з цього моменту</button>
  ${v.dishes.length?`<button class="btn" data-act="toList" data-id="${v.dishes[0]}">Додати страву в «Що беремо?»</button>`:''}
  ${feed?`<a class="btn" href="#videos-${v.id}" data-act="close">Відкрити сторінку ролика</a><button class="btn" data-act="hide" data-id="${v.id}">Нецікаво</button>`:`<button class="btn" data-act="share" data-hash="videos-${v.id}">Поділитися</button>`}
  <button class="btn" data-act="report" data-kind="video" data-id="${v.id}">Поскаржитися</button></div>`,v.title)};
ACT.hide=(el)=>{const p=prefs(),v=video(el.dataset.id),c=rest(v.r).cuisine;p.hidden.push(v.id);p.interests[c]=(p.interests[c]||0)-1;save();closeDialog();location.hash='feed';render();toast('Ролик приховано',{label:'Повернути',fn:()=>{p.hidden=p.hidden.filter(x=>x!==v.id);p.interests[c]++;UI.feedAt=v.id;save();render()}})};
ACT.reelDishes=(el)=>{const v=video(el.dataset.id);dialog(`<div class="stack">${v.dishes.map(dish).filter(Boolean).map(d=>`<a class="pick" href="#dishes-${d.id}" data-act="close">${thumb(d,'mini')}<span><b>${esc(d.name)}</b><span class="price">${money(price(d))}</span>${alCompact(d).replace(/<button[\s\S]*?<\/button>/,'')}</span></a>`).join('')}</div>`,'Страви з ролика')};

VIEWS.videos=(param)=>{const[id,at]=param.split('-');const v=video(id);if(!v||v.status!=='published')return notFound('Відео');const r=rest(v.r);
  if(at!==undefined&&!KEEP&&Number(at)>=0)TIMES[id]=Math.min(Number(at)||0,v.dur-.1);
  return {title:v.title,html:`${backBtn()}<div class="split video-page"><div class="frame">${playerHtml(v,true)}<div class="side">${likeBtn(v,'side-btn')}${bm('video',v.id,'side-btn')}${similarBtn(v)}${restBtn(v)}${moreBtn(v)}</div><div class="caption"><p class="subs" aria-live="off"></p>${closeUps(v)}</div></div><div class="stack"><span class="badge static type-${v.type}">${typeName(v)}</span><h1>${esc(v.title)}</h1><p>${esc(v.desc)}</p><p class="muted">${authorLink(v)}, ${fmtDate(v.date)}${v.showMetrics?`, ${v.views} ${plural(v.views,'перегляд','перегляди','переглядів')}`:''}</p>
  <div class="row"><a class="btn primary" href="#restaurants-${r.id}-${v.id}">Перейти до меню</a>${v.author!=='biz'&&DB.accounts[v.author]?subBtn('author',v.author):subBtn('rest',v.r)}</div>
  ${moodBlock(v)}<h2>Страви в ролику</h2>${v.dishes.map(dish).filter(Boolean).map(d=>dishCard(d)).join('')||'<p>Позиції немає в меню сайту, її названо в описі.</p>'}</div></div>`}};

/* ───── Пошук ───── */
const emptyFilters=()=>({q:'',district:'',cuisine:'',max:'',open:false,video:false,hideMine:prefs().hideMine,onlyFilled:prefs().onlyFilled});
const F=()=>UI.filters.q===undefined?(UI.filters=emptyFilters()):UI.filters;
const norm=(s)=>String(s).toLowerCase().replace(/ё/g,'е').replace(/[’'ʼ`]/g,'').trim();
function dishMatches(d,f){
  const r=rest(d.r),mine=prefs().allergens;
  if(d.state==='removed'||r.city!==cityNow())return false;
  if(f.q){const hay=norm([d.name,d.cat,r.name,r.cuisine,r.district,d.desc].join(' '));if(!norm(f.q).split(/\s+/).every(w=>hay.includes(w.length>3?w.slice(0,-1):w)))return false}
  if(f.district&&r.district!==f.district)return false;
  if(f.cuisine&&r.cuisine!==f.cuisine)return false;
  if(f.max&&(price(d)==null||!d.variants.some(v=>v.price!=null&&v.price<=+f.max)))return false;
  if(f.open&&!openState(r).open)return false;
  if(f.video&&!videosOf(d.id).length)return false;
  if(mine.length&&f.hideMine&&d.variants.every(v=>mine.some(a=>['contains','traces'].includes(alStatus(d,a,v.id).s))))return false;
  if(mine.length&&f.onlyFilled&&!d.variants.some(v=>mine.every(a=>alStatus(d,a,v.id).s!=='unknown')))return false;
  return true;
}
const activeFilters=(f)=>[f.q&&['q','«'+f.q+'»'],f.district&&['district',f.district],f.cuisine&&['cuisine',f.cuisine],f.max&&['max','до '+f.max+' ₴'],f.open&&['open','Відчинено зараз'],f.video&&['video','З відео'],f.hideMine&&prefs().allergens.length&&['hideMine','Приховано мої алергени'],f.onlyFilled&&prefs().allergens.length&&['onlyFilled','Лише із заповненими даними']].filter(Boolean);
function searchResults(){
  const f=F(),m=momentSearch(f),df=m?{...f,q:m.term}:f,found=DB.dishes.filter(d=>dishMatches(d,df));
  const noFilters=!activeFilters(f).length;
  const rs=restsIn().filter(r=>found.some(d=>d.r===r.id)||(df.q&&norm(r.name+' '+r.cuisine+' '+r.district).includes(norm(df.q))&&!f.max&&!f.video&&(!f.open||openState(r).open)&&(!f.district||r.district===f.district)));
  const tab=UI.tab.search||'dishes';
  const chips=activeFilters(f).map(([k,n])=>`<button class="chip on" data-act="unfilter" data-k="${k}" aria-label="Зняти фільтр ${esc(n)}">${esc(n)} ✕</button>`).join('');
  let list;
  if(tab==='dishes')list=found.length?`<div class="grid">${found.map(d=>dishCard(d)).join('')}</div>`:'';
  else list=rs.length?`<div class="grid">${rs.map(r=>{const n=found.filter(d=>d.r===r.id).length;return restCard(r,`<p class="small">${noFilters?n+' '+plural(n,'страва','страви','страв')+' у меню':n+' '+plural(n,'страва підходить','страви підходять','страв підходять')+' під фільтри'}</p>`)}).join('')}</div>`:'';
  return `${chips?`<div class="chips">${chips}<button class="link" data-act="clearFilters">Скинути все</button></div>`:''}
  ${m?momentsHtml(m):''}
  ${m?.found.length&&!found.length&&!rs.length?'':`<div class="tabs" role="tablist"><button role="tab" aria-selected="${tab==='dishes'}" data-act="tab" data-k="search" data-id="dishes" data-fk="s-d">Страви: ${found.length}</button><button role="tab" aria-selected="${tab==='rests'}" data-act="tab" data-k="search" data-id="rests" data-fk="s-r">Ресторани: ${rs.length}</button></div>`}
  ${list||(m?'':empty('Нічого не знайдено','Зніміть один із фільтрів вище або змініть запит.','<button class="btn primary" data-act="focusQ">Змінити запит</button><button class="btn" data-act="clearFilters">Скинути фільтри</button>'))}`;
}
function suggestions(q){
  if(!q||q.length<2)return '';const n=norm(q),out=[];
  DB.dishes.filter(d=>d.state!=='removed'&&inCity(d.r)&&norm(d.name).includes(n)).slice(0,3).forEach(d=>out.push(['Страва',d.name,rest(d.r).name,'#dishes-'+d.id]));
  [...new Set(restsIn().map(r=>r.cuisine))].filter(c=>norm(c).includes(n)).forEach(c=>out.push(['Кухня',c,'','cuisine:'+c]));
  restsIn().filter(r=>norm(r.name).includes(n)||DB.dishes.some(d=>d.r===r.id&&norm(d.name).includes(n))).slice(0,3).forEach(r=>out.push(['Ресторан',r.name,norm(r.name).includes(n)?r.district:'є в меню','#restaurants-'+r.id]));
  Object.keys(districtsOf(cityNow())).filter(d=>norm(d).includes(n)).forEach(d=>out.push(['Район',d,'','district:'+d]));
  return out.map(([t,name,sub,to])=>{const inner=`<span class="kind">${t}</span><b>${esc(name)}</b><span class="muted">${esc(sub)}</span>`;return to[0]==='#'?`<a href="${to}">${inner}</a>`:`<button data-act="suggest" data-to="${esc(to)}">${inner}</button>`}).join('');
}
const liveCollections=()=>DB.collections.filter(c=>c.city===prefs().city&&today()>=c.from&&today()<=c.to&&collectionDishes(c).length);
const collectionDishes=(c)=>DB.dishes.filter(d=>{if(d.state!=='ok'||!inCity(d.r,c.city))return false;if(c.ids.length)return c.ids.includes(d.id);const r=rest(d.r),q=c.rule;return (!q.maxPrice||(price(d)!=null&&price(d)<=q.maxPrice))&&(!q.cats||q.cats.includes(d.cat))&&(!q.district||r.district===q.district)&&(!q.metro||r.metro)});
VIEWS.search=()=>{
  const f=F(),cu=[...new Set(restsIn().map(r=>r.cuisine))],mine=prefs().allergens;
  const sel=(k,label,opts)=>`<label>${label}<select data-ch="filter" data-k="${k}" data-fk="f-${k}"><option value="">Будь-який варіант</option>${opts.map(([v,n])=>`<option value="${v}" ${String(f[k])===String(v)?'selected':''}>${n}</option>`).join('')}</select></label>`;
  const chk=(k,label,dis)=>`<label class="check"><input type="checkbox" data-ch="filter" data-k="${k}" data-fk="f-${k}" ${f[k]?'checked':''} ${dis?'disabled':''}>${label}</label>`;
  const cols=liveCollections();
  return {title:'Пошук',html:`<h1>Пошук</h1><div class="searchbox"><label class="sr" for="q">Страва, кухня, заклад, район або фраза з відео</label>${icon('search')}<input id="q" type="search" data-in="query" value="${esc(f.q)}" placeholder="Страва, кухня, заклад, район" autocomplete="off"><div class="suggest" id="suggest" hidden></div></div>
  <div class="search-layout"><div class="filters">${citySelect()}<div class="quick">${chk('open','Відчинено зараз')}${chk('video','Є відео')}</div>
  <details class="more" ${matchMedia('(min-width:960px)').matches||UI.filtersOpen?'open':''}><summary data-act="filtersToggle">Усі фільтри</summary><div class="stack">${sel('district','Район',Object.keys(districtsOf(cityNow())).map(x=>[x,x]))}${sel('cuisine','Кухня',cu.map(x=>[x,x]))}${sel('max','Ціна страви',[200,300,350,400,450,600].map(x=>[x,'до '+x+' ₴']))}
  <fieldset><legend>Алергени</legend>${chk('hideMine','Приховати страви з позначеними алергенами',!mine.length)}${chk('onlyFilled','Показувати лише страви із заповненими даними про мої алергени',!mine.length)}${mine.length?`<p class="small muted">${mine.map(a=>al(a).name).join(', ')}. <a href="#allergens">Змінити</a></p>`:'<p class="small"><a href="#allergens">Виберіть алергени</a>, щоб увімкнути перемикачі.</p>'}</fieldset></div></details></div>
  <div class="results">${cols.length?`<div class="strip" aria-label="Тематичні добірки">${cols.map(c=>`<a class="coll" href="#collections-${c.id}">${dishArt(c.art,5)}<span>${esc(c.title)}</span></a>`).join('')}</div>`:''}<div id="res" aria-live="polite">${searchResults()}</div></div></div>`};
};
ACT.filtersToggle=(el)=>{const d=el.parentElement;d.open=!d.open;UI.filtersOpen=d.open;save()};
ACT.query=(el)=>{F().q=el.value;save();$('#res').innerHTML=searchResults();const s=$('#suggest'),h=suggestions(el.value);s.innerHTML=h;s.hidden=!h};
document.addEventListener('focusout',(e)=>{const box=e.target.closest?.('.searchbox');if(box&&!box.contains(e.relatedTarget))setTimeout(()=>{const s=$('#suggest');if(s&&!s.parentElement.contains(document.activeElement))s.hidden=true},150)});
document.addEventListener('keydown',(e)=>{if(e.key==='Escape'&&$('#suggest'))$('#suggest').hidden=true});
document.addEventListener('change',(e)=>{if(e.target.id!=='q')return;const q=e.target.value.trim(),p=prefs();if(q.length>1){p.searches=[q,...p.searches.filter(x=>x!==q)].slice(0,10);save()}});
ACT.suggest=(el)=>{const[k,v]=el.dataset.to.split(':');F()[k]=v;F().q='';save();render(true)};
CH.filter=(el)=>{F()[el.dataset.k]=el.type==='checkbox'?el.checked:el.value;if(['hideMine','onlyFilled'].includes(el.dataset.k)){prefs()[el.dataset.k]=el.checked}save();render(true)};
ACT.unfilter=(el)=>{const k=el.dataset.k;F()[k]=typeof F()[k]==='boolean'?false:'';if(k in prefs())prefs()[k]=false;save();render(true)};
ACT.clearFilters=()=>{prefs().hideMine=prefs().onlyFilled=false;UI.filters=emptyFilters();save();render(true)};
ACT.focusQ=()=>{$('#q').focus();$('#q').select()};

VIEWS.collections=(id)=>{const c=DB.collections.find(x=>x.id===id);if(!c||!liveCollections().includes(c))return notFound('Добірка');const list=collectionDishes(c);return {title:c.title,html:`${backBtn()}<div class="hero short">${dishArt(c.art,5)}</div><h1>${esc(c.title)}</h1><p class="muted">${esc(c.city)}. Показується до ${fmtDate(c.to)}. Ціни, наявність і попередження беруться з меню зараз.</p><div class="grid">${list.map(d=>dishCard(d)).join('')}</div>`}};

/* ───── Страва ───── */
function allergenBlock(d,v){
  const mine=prefs().allergens,r=rest(d.r);
  const rows=ALLERGENS.map(a=>alStatus(d,a.id,v.id)).sort((x,y)=>(mine.includes(y.a)-mine.includes(x.a))||RANK[x.s]-RANK[y.s]);
  const row=(s)=>`<li>${alTag(s)}<span class="small muted">${s.why?esc(s.why):'Джерело: ресторан, оновлено '+fmtDate(s.date)}</span></li>`;
  const my=rows.filter(s=>mine.includes(s.a)),other=rows.filter(s=>!mine.includes(s.a));
  return `<section class="allergens" aria-labelledby="al-h"><h2 id="al-h">Алергени</h2>
  ${mine.length?`<h3>Ваші позначки</h3><ul>${my.map(row).join('')}</ul>`:'<p class="small"><a href="#allergens">Виберіть свої алергени</a>, і вони з’являться першими.</p>'}
  <details ${mine.length?'':'open'}><summary>${mine.length?'Інші алергени':'Усі алергени'}</summary><ul>${other.map(row).join('')}</ul></details>
  ${r.kitchen?`<p class="kitchen">${icon('warn')} <span><b>Спільна кухня та ризик контакту.</b> ${esc(r.kitchen)}</span></p>`:''}
  <p class="small muted">Відомості заповнює філія «${esc(r.name)}», варіант «${esc(v.name)}». Перед замовленням уточніть склад.</p>
  <div class="row"><button class="btn" data-act="ask" data-id="${d.id}" data-a="${my.find(s=>s.s==='unknown')?.a||''}">Запитати ресторан</button><button class="link" data-act="report" data-kind="dish" data-id="${d.id}">Повідомити про розбіжність</button></div></section>`;
}
VIEWS.dishes=(id)=>{const d=dish(id);if(!d)return notFound('Страва');const r=rest(d.r),v=variant(d,UI.tab['var-'+d.id]),vids=videosOf(d.id);
  return {title:d.name,html:`${backBtn()}<div class="split dish-page"><div class="hero">${dishArt(d.art,d.seed)}<span class="photo-note">Ілюстрація, демонстраційні дані</span></div><div class="stack">
  <h1>${esc(d.name)}</h1><p><a href="#restaurants-${r.id}">${esc(r.name)}</a>, філія: ${esc(r.address)}</p>
  ${available(d)?'':`<div class="notice"><b>Страва недоступна.</b> ${d.state==='out'?'Сьогодні її не готують.':'Позицію знято з меню.'} <a href="#restaurants-${r.id}">Відкрити актуальне меню</a></div>`}
  ${d.variants.length>1?`<fieldset class="variants"><legend>Варіант</legend>${d.variants.map(x=>`<label class="chip ${x.id===v.id?'on':''}"><input type="radio" name="variant" data-ch="variant" data-id="${d.id}" value="${x.id}" data-fk="var-${x.id}" ${x.id===v.id?'checked':''}>${esc(x.name)}</label>`).join('')}</fieldset>`:''}
  ${waitBlock(d)}
  <p><span class="price big">${money(v.price)}</span>${v.weight?` <span class="muted">${v.weight} г</span>`:''} <span class="muted">· ${stateText[d.state]}</span></p>
  ${openBadge(r)}${prefs().allergens.length?alCompact(d,v.id):noData(d,v.id)}
  <div class="row">${bm('dish',d.id,'btn primary',true)}<a class="btn" href="#restaurants-${r.id}">Відкрити ресторан</a><button class="btn" data-act="ask" data-id="${d.id}">Уточнити в ресторані</button><button class="btn" data-act="compareFrom" data-id="${d.id}">Порівняти</button><button class="btn" data-act="toList" data-id="${d.id}">У «Що беремо?»</button><button class="icon-btn" data-act="share" data-hash="dishes-${d.id}" aria-label="Поділитися">${icon('share')}</button></div>
  <p>${esc(d.desc)||'<span class="muted">Опис не заповнено</span>'}</p><h2>Склад</h2><p>${esc(v.ing)||'<span class="muted">Склад не заповнено</span>'}</p>
  ${allergenBlock(d,v)}</div></div>
  <h2>Відео з цією стравою</h2>${vids.length?`<div class="grid">${vids.map(videoCard).join('')}</div>`:'<p class="muted">Роликів поки немає.</p>'}`}};
CH.variant=(el)=>{UI.tab['var-'+el.dataset.id]=el.value;save();render(true)};

/* ───── Ресторан ───── */
const DAYS=['Понеділок','Вівторок','Середа','Четвер','П’ятниця','Субота','Неділя'];
VIEWS.restaurants=(param)=>{const[id,from]=param.split('-');const r=rest(id);if(!r)return notFound('Ресторан');
  if(from&&!KEEP&&!RETURNING){UI.tab['r-'+id]='menu';UI.menuView='video'}
  const seen=publicVideos().find(v=>v.id===from&&v.r===r.id),seenDishes=seen?seen.dishes.map(dish).filter(d=>d&&d.state!=='removed'):[];
  const watched=seen?`<section class="watched" aria-labelledby="watched-h"><h2 id="watched-h">Ви дивилися це відео</h2><div class="grid wide-cards">${videoCard(seen)}</div>${seenDishes.length?`<h3>Страви з ролика</h3><p class="seen-dishes">${seenDishes.map(d=>`<a class="chip" href="#dishes-${d.id}">${esc(d.name)} · ${money(price(d))}</a>`).join('')}</p>`:''}</section>`:'';
  if(['reels','others'].includes(UI.tab['r-'+r.id]))UI.tab['r-'+r.id]=UI.tab['r-'+r.id]==='others'?'videos':'menu';
  const menu=DB.dishes.filter(d=>d.r===r.id&&d.state!=='removed'),cats=[...new Set(menu.map(d=>d.cat))],vids=publicVideos().filter(v=>v.r===r.id),saved_=UI.tab['r-'+r.id],tab=['videos','about'].includes(saved_)?saved_:'menu',view=UI.menuView==='list'?'list':'video',own=vids.filter(v=>v.author==='biz'),about=aboutRest(r);
  const branches=DB.restaurants.filter(x=>x.id!==r.id&&x.city===r.city&&x.name.split(' на ')[0]===r.name.split(' на ')[0]);
  const n=localNow(r.tz);
  const contacts=`<div class="stack"><h2>Контакти</h2><p>${esc(r.address)}, ${esc(r.district)}<br><a href="tel:${r.phone.replace(/\s/g,'')}">${esc(r.phone)}</a></p>${r.channel?`<a href="${esc(r.channel.url)}" target="_blank" rel="noopener">${esc(r.channel.label)}</a>`:''}${r.links.map(([t,u])=>`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join('')}
  <h2>Години</h2>${r.hours?`<table class="hours">${DAYS.map((d,i)=>`<tr class="${i===n.day?'today':''}"><th>${d}</th><td>${r.hours[i]?r.hours[i].join('–'):'вихідний'}</td></tr>`).join('')}</table>`:'<p>Години не вказані</p>'}${r.exceptions.filter(e=>e.date>=n.date).map(e=>`<p class="small">${fmtDate(e.date)}: ${e.closed?'зачинено':e.open+'–'+e.close}${e.note?' ('+esc(e.note)+')':''}</p>`).join('')}<p class="small muted">Час філії: за Києвом.</p></div>`;
  const toggle=`<div class="view-switch" role="group" aria-label="Вигляд меню">${[['video','Відео'],['list','Список']].map(([k,l])=>`<button data-act="menuView" data-id="${k}" aria-pressed="${view===k}" data-fk="mv-${k}">${l}</button>`).join('')}</div>`;
  const list=menu.length?cats.map(c=>`<h2>${esc(c)}</h2><div class="grid">${menu.filter(d=>d.cat===c).map(d=>dishCard(d)).join('')}</div>`).join(''):'<p>Меню ще не заповнено.</p>';
  const body=tab==='menu'?toggle+(view==='video'?menuReels(menu):list)
   :tab==='videos'?`<section class="section"><h2>Відео закладу: ${own.length}</h2>${own.length?`<div class="grid wide-cards">${own.map(v=>videoCard(v)).join('')}</div>`:'<p>Заклад ще не публікував власних роликів.</p>'}</section>${aboutHtml(r,about)}`
   :`${contacts}<h2>Особливості відвідування</h2><p>${esc(r.features)||'Не вказані'}</p>${r.kitchen?`<p class="kitchen">${icon('warn')} <span>${esc(r.kitchen)}</span></p>`:''}`;
  const aside=tab==='menu'&&view==='list';
  return {title:r.name,html:`${backBtn()}<div class="hero short">${dishArt(r.cover||'bowl',+r.id.slice(1)||2)}</div><div class="rest-head"><h1>${esc(r.name)}</h1><p class="muted">${esc(r.cuisine)} кухня · ${esc(r.city)}, ${esc(r.address)}, ${esc(r.district)}</p><p>${openBadge(r)}</p>
  ${r.tempClosed?'<div class="notice"><b>Заклад тимчасово зачинено.</b> Меню та контакти залишаються доступними.</div>':''}
  <div class="row"><a class="btn primary" href="${routeUrl(r)}" target="_blank" rel="noopener" data-act="routeClick" data-id="${r.id}">${icon('pin')} Маршрут</a>${bm('rest',r.id,'btn',true)}${subBtn('rest',r.id)}<button class="btn" data-act="share" data-hash="restaurants-${r.id}">Поділитися</button></div>
  ${branches.length?`<p class="small">Інші філії: ${branches.map(b=>`<a href="#restaurants-${b.id}">${esc(b.address)}, ${esc(b.district)}</a>`).join(', ')}. У кожної свої години та меню.</p>`:''}</div>
  ${watched}<div class="rest-tabs">${tabs('r-'+r.id,[['menu','Меню'],['videos',`Відео: ${own.length+about.tagged.length+about.mentioned.length}`],['about','Про заклад']],'menu')}</div><div class="rest-body ${aside?'with-contacts':''}"><div>${body}</div>${aside?`<aside>${contacts}</aside>`:''}</div>`}};
ACT.menuView=(el)=>{UI.menuView=el.dataset.id;save();render(true)};
ACT.routeClick=(el)=>{const r=rest(el.dataset.id);r.routes=(r.routes||0)+1;save()};
