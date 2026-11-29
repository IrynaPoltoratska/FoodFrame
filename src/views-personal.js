'use strict';
/* ───── Збережене ───── */
const savedIds=(t)=>Object.entries(prefs().saved[t]).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
VIEWS.saved=()=>{
  const myLists=Object.values(DB.lists).filter(l=>l.owner===who()).concat(Object.values(Cloud.lists).filter(l=>isListOwner(l)&&!DB.lists[l.id]));
  if(!me())return {title:'Збережене',html:`<h1>Збережене</h1>${empty('Зберігайте, щоб повернутися','Після входу тут будуть страви, ресторани та ролики.','<button class="btn primary" data-act="loginBtn">Увійти</button><a class="btn" href="#feed">Відкрити стрічку</a><a class="btn" href="#search">Відкрити пошук</a>')}`};
  const tab=UI.tab.saved||'dish',ids=savedIds(tab);
  UI.pick=UI.pick.filter(i=>prefs().saved.dish[i]);
  let body;
  if(!ids.length)body=empty('Тут поки порожньо','Натисніть на закладку біля страви, ресторану або ролика.','<a class="btn primary" href="#feed">Відкрити стрічку</a><a class="btn" href="#search">Відкрити пошук</a>');
  else if(tab==='dish')body=`<p class="muted">Позначте дві страви, щоб порівняти, або до п’яти для спільного вибору.</p><div class="grid">${ids.map(dish).filter(Boolean).map(d=>dishCard(d,`<label class="check pickbox"><input type="checkbox" data-ch="pick" value="${d.id}" data-fk="pick-${d.id}" ${UI.pick.includes(d.id)?'checked':''}>Вибрати</label>`)).join('')}</div>
    <div class="sticky-actions"><button class="btn primary" data-act="comparePicked" ${UI.pick.length===2?'':'disabled'}>Порівняти (${UI.pick.length} з 2)</button><button class="btn" data-act="listPicked" ${UI.pick.length&&UI.pick.length<=5?'':'disabled'}>«Що беремо?»</button></div>`;
  else if(tab==='rest')body=`<div class="grid">${ids.map(rest).filter(Boolean).map(r=>restCard(r)).join('')}</div>`;
  else body=`<div class="grid">${ids.map(i=>{const v=video(i);return v&&v.status==='published'?videoCard(v):`<article class="card video-card is-off"><div class="card-body"><h3>Відео недоступне</h3><p class="muted">${esc(v?.title||'Видалений ролик')}</p></div>${bm('video',i)}</article>`}).join('')}</div>`;
  return {title:'Збережене',html:`<h1>Збережене</h1>${tabs('saved',[['dish','Страви'],['rest','Ресторани'],['video','Відео']],'dish')}${body}
  <section class="section"><h2>Спільний вибір «Що беремо?»</h2>${myLists.length?`<ul class="rows">${myLists.map(l=>`<li><a href="#lists-${l.id}">${esc(l.title)}</a><span class="muted">${l.ids.length} з 5${l.closed?', посилання закрито':l.ended?', голосування завершено':''}</span></li>`).join('')}</ul>`:'<p class="muted">Добірок ще немає.</p>'}<button class="btn" data-act="newList">Створити добірку</button></section>`};
};
ACT.loginBtn=()=>needLogin(()=>render(),'Увійдіть в акаунт.');
CH.pick=(el)=>{UI.pick=el.checked?[...UI.pick,el.value]:UI.pick.filter(x=>x!==el.value);save();render(true)};
ACT.comparePicked=()=>{UI.compare=UI.pick.slice(0,2);save();location.hash='compare'};
ACT.compareFrom=(el)=>needLogin(()=>{UI.compare=[el.dataset.id];save();location.hash='compare'},'Порівняння бере другу позицію зі збереженого.');
ACT.toList=(el)=>{const id=el.dataset.id,mine=Object.values(DB.lists).filter(l=>l.owner===who()&&!l.closed&&!l.ended&&l.ids.length<5&&!l.ids.includes(id));
  if(!mine.length){createList([id]);return}
  dialog(`<div class="stack">${mine.map(l=>`<button class="btn" data-act="addToList" data-l="${l.id}" data-id="${id}">Додати в «${esc(l.title)}»</button>`).join('')}<button class="btn primary" data-act="createWith" data-id="${id}">Нова добірка</button></div>`,'Що беремо?')};
ACT.createWith=(el)=>createList([el.dataset.id]);
ACT.addToList=(el)=>{addDishToList(DB.lists[el.dataset.l],el.dataset.id);closeDialog();location.hash='lists-'+el.dataset.l};
function createList(ids){const l={id:uid('l'),owner:who(),title:'Що беремо?',ids:ids.slice(0,5),closed:false,ended:false,pinned:''};DB.lists[l.id]=l;save();Cloud.saveList(l);closeDialog();location.hash='lists-'+l.id}
function addDishToList(l,id){guard(isListOwner(l),'Змінювати добірку може лише власник');if(l.ids.length>=5)throw new Error('У добірці може бути до п’яти варіантів');if(!l.ids.includes(id))l.ids.push(id);saveList(l)}
function saveList(l){DB.lists[l.id]=l;if(Cloud.lists[l.id])Cloud.lists[l.id]=l;save();Cloud.saveList(l)}
ACT.newList=()=>createList(UI.pick);
ACT.listPicked=()=>createList(UI.pick);

/* ───── Порівняння ───── */
VIEWS.compare=()=>{
  const [a,b]=UI.compare.map(dish);
  const options=(slot)=>{const taken=UI.compare[1-slot];const ids=savedIds('dish').filter(i=>i!==taken&&dish(i));const cur=UI.compare[slot];if(cur&&!ids.includes(cur))ids.unshift(cur);return `<label class="replace">${cur?'Замінити позицію':'Виберіть зі збереженого'}<select data-ch="swap" data-slot="${slot}" data-fk="swap-${slot}"><option value="">Не вибрано</option>${ids.map(i=>`<option value="${i}" ${i===cur?'selected':''}>${esc(dish(i).name)}, ${esc(rest(dish(i).r).name)}</option>`).join('')}</select></label>`};
  if(!a&&!b&&savedIds('dish').length<2)return {title:'Порівняння',html:`${backBtn()}<h1>Порівняти дві страви</h1>${empty('Потрібні дві страви','Збережіть позиції зі стрічки або пошуку.','<a class="btn primary" href="#search">Знайти страви</a>')}`};
  const marks=(d)=>{if(!d)return '';const mine=prefs().allergens;const list=mine.length?mineStatuses(d):ALLERGENS.map(x=>alStatus(d,x.id)).filter(s=>s.s==='contains'||s.s==='traces').sort((x,y)=>RANK[x.s]-RANK[y.s]);return list.length?`<div class="al-list">${list.map(alTag).join('')}</div>`:noData(d)||'<span class="muted">Алергени у складі не позначені</span>'};
  const col=(d,slot)=>{if(!d)return `<section class="cmp-col card">${options(slot)}</section>`;const r=rest(d.r),vids=videosOf(d.id);return `<section class="cmp-col card" aria-label="${esc(d.name)}">${thumb(d,'wide')}<h2><a href="#dishes-${d.id}">${esc(d.name)}</a></h2>
    <dl><dt>Ціна за порцію</dt><dd class="price big">${money(price(d))}</dd><dt>Порція</dt><dd>${d.variants[0].weight?d.variants[0].weight+' г':'Вагу не вказано'} (${esc(d.variants[0].name)})</dd><dt>Ресторан і філія</dt><dd><a href="#restaurants-${r.id}">${esc(r.name)}</a><br>${esc(r.address)}, ${esc(r.district)}</dd><dt>Години роботи</dt><dd>${openBadge(r)}</dd><dt>Наявність</dt><dd>${stateText[d.state]}</dd><dt>Склад</dt><dd>${esc(d.variants[0].ing)||'Склад не заповнено'}</dd><dt>Позначки про склад</dt><dd>${marks(d)}</dd><dt>Відео</dt><dd>${vids.length?vids.map(v=>`<a href="#videos-${v.id}">${esc(v.title)}</a>`).join('<br>'):'Відео немає'}</dd></dl>
    <div class="row">${bm('dish',d.id,'btn',true)}<a class="btn primary" href="${routeUrl(r)}" target="_blank" rel="noopener">Маршрут</a></div>${options(slot)}</section>`};
  let summary='';
  if(a&&b){const pa=price(a),pb=price(b),ra=rest(a.r),rb=rest(b.r),sm=(d)=>mineStatuses(d)[0];
    summary=`<div class="cmp-summary"><h2>Головні відмінності</h2><ul><li><b>Ціна:</b> ${pa==null||pb==null?'в однієї з позицій не вказана':pa===pb?'однакова, '+money(pa):`«${esc(pa<pb?a.name:b.name)}» дешевше на ${money(Math.abs(pa-pb))}`}</li><li><b>Район:</b> ${ra.district===rb.district?'обидва в районі '+ra.district:ra.district+' і '+rb.district}</li><li><b>Склад:</b> ${prefs().allergens.length?`${esc(a.name)}: ${esc(alText(sm(a)))}. ${esc(b.name)}: ${esc(alText(sm(b)))}.`:(()=>{const c=(d)=>ALLERGENS.filter(x=>alStatus(d,x.id).s==='contains').map(x=>x.name.toLowerCase()).join(', ')||'не позначено';return `містить: ${c(a)} / ${c(b)}`})()}</li></ul></div>`}
  return {title:'Порівняння',html:`${backBtn()}<h1>Порівняти дві страви</h1>${summary}<div class="cmp">${col(a,0)}${col(b,1)}</div>`};
};
CH.swap=(el)=>{UI.compare[+el.dataset.slot]=el.value||undefined;save();render(true)};

/* ───── «Що беремо?» ───── */
VIEWS.lists=(id)=>{
  const l=getList(id);
  if(!l)return {title:'Добірка',html:empty('Добірку не знайдено',Cloud.db?'Перевірте посилання або зачекайте на завантаження.':'Без входу в claude.ai добірку видно лише в браузері, де її створено.','<a class="btn primary" href="#search">Відкрити пошук</a>')};
  const owner=isListOwner(l);
  if(l.closed&&!owner)return {title:'Посилання закрито',html:empty('Посилання закрито','Власник закрив доступ до цієї добірки.','<a class="btn primary" href="#search">Відкрити пошук</a>')};
  const votes=votesOf(l),mine=votes[participant()],count=(d)=>Object.values(votes).filter(x=>x===d).length,total=Object.values(votes).filter(x=>l.ids.includes(x)).length;
  const top=Math.max(0,...l.ids.map(count)),leaders=l.ids.filter(i=>top&&count(i)===top);
  const verdict=l.pinned&&dish(l.pinned)?`Вибрано: <b>${esc(dish(l.pinned).name)}</b>, ${esc(rest(dish(l.pinned).r).name)}`:!total?'Голосів поки немає':leaders.length>1?`Нічия: ${leaders.map(i=>'«'+esc(dish(i).name)+'»').join(' і ')}, по ${top}. Власник вибере місце.`:`Попереду «${esc(dish(leaders[0]).name)}»: ${top} ${plural(top,'голос','голоси','голосів')}`;
  const cards=l.ids.map(i=>{const d=dish(i);if(!d)return '';const r=rest(d.r),n=count(i),vids=videosOf(i),on=mine===i,lead=leaders.includes(i),playing=UI.listPlay===l.id+i&&vids.length;return `<article class="card vote-card ${l.pinned===i||lead?'pinned':''}">${playing?`<div class="frame vote-video">${playerHtml(vids[0])}</div>`:vids.length?`<button class="watch" data-act="listPlay" data-key="${l.id+i}" aria-label="Дивитися відео: ${esc(d.name)}">${thumb(d,'wide')}<span class="tile-play" aria-hidden="true">${icon('play')}</span><span class="watch-label">Дивитися відео</span></button>`:thumb(d,'wide')}<div class="card-body">${lead?`<p class="leader">${leaders.length>1?'Ділить перше місце':'Найбільше голосів'}</p>`:''}<h2><a href="#dishes-${d.id}">${esc(d.name)}</a></h2><p class="muted">${esc(r.name)}, ${esc(r.address)}</p><p class="price">${money(price(d))}</p>${available(d)?'':'<p class="status">Недоступно</p>'}${me()&&prefs().allergens.length?alCompact(d)+'<p class="small muted">Позначку бачите лише ви</p>':''}${vids.length?`<p class="small"><a href="#videos-${vids[0].id}">Відкрити сторінку ролика</a></p>`:'<p class="muted small">Відео ще немає</p>'}
   <div class="meter" role="img" aria-label="${n} із ${total} голосів"><i style="width:${total?n/total*100:0}%"></i></div><p><b>${n}</b> ${plural(n,'голос','голоси','голосів')}</p>
   <div class="row"><button class="btn ${on?'primary':''}" data-act="vote" data-l="${l.id}" data-id="${i}" aria-pressed="${on}" data-fk="vote-${i}" ${l.ended||l.closed||(!available(d)&&!on)?'disabled':''}>${on?'✓ Ваш голос':'Голосувати'}</button>
   ${owner?`<button class="btn" data-act="pin" data-l="${l.id}" data-id="${i}">${l.pinned===i?'Відкріпити':'Закріпити вибір'}</button><button class="link" data-act="unlist" data-l="${l.id}" data-id="${i}">Прибрати</button>`:''}</div></div></article>`}).join('');
  const addable=owner&&l.ids.length<5&&!l.ended?DB.dishes.filter(d=>d.state==='ok'&&!l.ids.includes(d.id)):[],saved_=new Set(savedIds('dish'));
  const opt=(d)=>`<option value="${d.id}">${esc(d.name)}, ${esc(rest(d.r).name)} · ${money(price(d))}${videosOf(d.id).length?' · є відео':''}</option>`;
  return {title:l.title,html:`${backBtn()}<h1>${esc(l.title)}</h1>${owner?`<label class="replace">Назва добірки<input data-ch="listTitle" data-l="${l.id}" value="${esc(l.title)}" maxlength="60" data-fk="l-title"></label>`:''}<p class="verdict" aria-live="polite">${verdict}</p>
  <p class="muted">${Cloud.db&&Cloud.ok?'Голоси синхронізуються між учасниками, яким відкрито доступ до цієї сторінки.':'Зараз голоси зберігаються лише в цьому браузері.'} Один учасник — один голос. ${l.ended?'<b>Голосування завершено.</b>':''} ${l.closed?'<b>Посилання закрито для учасників.</b>':''}</p>
  ${owner?`<div class="row"><button class="btn" data-act="endVote" data-l="${l.id}">${l.ended?'Відновити голосування':'Завершити голосування'}</button><button class="btn" data-act="closeList" data-l="${l.id}">${l.closed?'Відкрити доступ':'Закрити доступ за посиланням'}</button></div>`:''}
  ${addable.length?`<label class="replace">Додати страву (${l.ids.length} з 5)<select data-ch="listAdd" data-l="${l.id}" data-fk="l-add"><option value="">Виберіть страву</option>${addable.some(d=>saved_.has(d.id))?`<optgroup label="Збережені">${addable.filter(d=>saved_.has(d.id)).map(opt).join('')}</optgroup>`:''}${restsIn().map(r=>{const x=addable.filter(d=>d.r===r.id&&!saved_.has(d.id));return x.length?`<optgroup label="${esc(r.name)}, ${esc(r.district)}">${x.map(opt).join('')}</optgroup>`:''}).join('')}</select></label>`:''}
  ${l.ids.length?`<div class="votes">${cards}</div>`:empty('Добірка порожня','Додайте до п’яти страв зі списку вище.',`<a class="btn primary" href="#search">Знайти страви</a>`)}
  <div class="sticky-actions"><button class="btn primary" data-act="share" data-hash="lists-${l.id}" ${l.closed?'disabled':''}>${icon('share')} Поділитися</button></div>`};
};
ACT.listPlay=(el)=>{UI.listPlay=el.dataset.key;render(true)};
CH.listTitle=(el)=>{const l=getList(el.dataset.l);guard(isListOwner(l),'Ця дія доступна власнику добірки');l.title=el.value.trim().slice(0,60)||'Що беремо?';saveList(l);render(true)};
const listAct=(el,fn)=>{const l=getList(el.dataset.l);guard(isListOwner(l),'Ця дія доступна власнику добірки');fn(l);saveList(l);render(true)};
ACT.vote=(el)=>{const l=getList(el.dataset.l);if(l.ended||l.closed)return;if(UI.flags.offline){toast('Немає мережі. Голос не надіслано.');return}API.vote(l,el.dataset.id);render(true);toast('Ваш голос враховано')};
ACT.pin=(el)=>listAct(el,l=>l.pinned=l.pinned===el.dataset.id?'':el.dataset.id);
ACT.unlist=(el)=>listAct(el,l=>l.ids=l.ids.filter(i=>i!==el.dataset.id));
ACT.endVote=(el)=>listAct(el,l=>l.ended=!l.ended);
ACT.closeList=(el)=>listAct(el,l=>l.closed=!l.closed);
CH.listAdd=(el)=>{if(el.value){addDishToList(getList(el.dataset.l),el.value);render(true)}};

/* ───── Профиль и аллергены ───── */
VIEWS.profile=()=>{
  const p=prefs(),a=me()&&DB.accounts[me()];
  const history=`<section class="section"><h2>Історія пошуку та чату</h2>${p.searches.length?`<ul class="rows">${p.searches.map((s,i)=>`<li><span>${esc(s)}</span><button class="link" data-act="delSearch" data-i="${i}">Видалити</button></li>`).join('')}</ul>`:'<p class="muted">Пошукових запитів немає.</p>'}${p.chats.length?`<ul class="rows">${p.chats.map(c=>`<li><span>Розмова: ${esc(c.title)}</span><button class="link" data-act="delChat" data-id="${c.id}">Видалити</button></li>`).join('')}</ul><button class="btn" data-act="clearHistory">Видалити всю історію</button>`:'<p class="muted">Розмов немає.</p>'}</section>`;
  const links=`<div class="row"><a class="btn" href="#allergens">${icon('shield')} Мої алергени</a><a class="btn" href="#subs">Мої підписки</a><a class="btn" href="#notifications">${icon('bell')} Сповіщення${unread()?' ('+unread()+')':''}</a><a class="btn primary" href="#creator">${icon('plus')} Опублікувати</a><a class="btn only-mobile" href="#business">Кабінет ресторану</a>${isMod()?'<a class="btn only-mobile" href="#admin">Модерація</a>':''}<a class="btn only-mobile" href="#demo">Перевірка сценаріїв</a><a class="btn only-mobile" href="#privacy">Захист даних</a></div>`;
  if(!a)return {title:'Профіль',html:`<h1>Профіль</h1>${empty('Ви переглядаєте як гість','Увійдіть, щоб зберігати варіанти, публікувати огляди та зберігати налаштування.','<button class="btn primary" data-act="loginBtn">Увійти</button><button class="btn" data-act="registerBtn">Створити акаунт</button>')}${links}${history}`};
  const f=(n,l,type,extra)=>`<label>${l}<input name="${n}" type="${type||'text'}" value="${esc(a[n])}" ${extra||''}></label>`;
  const published=publicVideos().filter(v=>v.author===me()),secured=Auth.isRegistered(me());
  return {title:'Профіль',html:`<h1>Профіль</h1>${links}<section class="section"><h2>Так вас бачать інші</h2><div class="public"><span class="avatar">${esc(a.publicName[0]||'?')}</span><div><b>${esc(a.publicName)}</b><p class="muted">${published.length} ${plural(published.length,'ролик','ролики','роликів')} опубліковано</p></div></div></section>
  <form data-form="profile" class="section form"><h2>Особисті дані</h2>${f('publicName','Ім’я автора (публічне)','text','required maxlength="40"')}${f('name','Ім’я')}${f('surname','Прізвище')}${f('email','Електронна пошта для входу','email',secured?'readonly':'required')}${f('phone','Телефон, необов’язково. Не видимий відвідувачам і авторам','tel')}
  <label>Місто<select name="city">${CITY_NAMES.map(c=>`<option ${c===cityNow()?'selected':''}>${c}</option>`).join('')}</select></label><label>Мова інтерфейсу<select name="lang"><option>Українська</option></select></label><label class="check"><input type="checkbox" name="notify" ${p.notify?'checked':''}>Сповіщення про статуси публікацій</label><button class="btn primary">Зберегти налаштування</button></form>
  ${history}<section class="section"><h2>Вподобання стрічки</h2><button class="btn" data-act="resetPrefs">Скинути вподобання</button></section>
  ${secured?securitySection():'<p class="notice">Це тестова роль із вигаданими даними: вона без пароля й нічого не шифрує.</p>'}<section class="section"><h2>Акаунт</h2><div class="row"><button class="btn" data-act="logout">Вийти</button><button class="btn danger" data-act="deleteAcc">Видалити акаунт</button></div></section>`};
};
FORM.profile=(f,data)=>{const a=DB.accounts[me()];['publicName','name','surname','email','phone'].forEach(k=>{if(k==='email'&&Auth.isRegistered(me()))return;a[k]=data[k].trim()});if(!a.publicName)a.publicName='Користувач';prefs().notify=!!data.notify;setCity(data.city);save();render(true);toast('Налаштування збережено')};
ACT.delSearch=(el)=>{prefs().searches.splice(+el.dataset.i,1);save();render(true)};
ACT.clearHistory=()=>confirmDialog('Видалити історію','Пошук і всі розмови буде видалено без відновлення.','Видалити',()=>{const p=prefs();p.searches=[];p.chats=[];p.chatId=null;save();render(true)});
ACT.logout=()=>{Auth.logout();render();toast('Ви вийшли')};
ACT.deleteAcc=()=>{if(Auth.isRegistered(me()))return deleteDialog();confirmDialog('Видалити тестовий акаунт?','Буде видалено особисті дані, алергени, історію, чернетки та публікації цієї тестової ролі. Повернути їх можна скиданням даних.','Видалити акаунт',()=>{eraseAccount(me());signIn(null);location.hash='feed';render();toast('Акаунт видалено')})};
VIEWS.allergens=()=>{
  const p=prefs();
  return {title:'Мої алергени',html:`${backBtn()}<h1>Мої алергени</h1><p>Список видно лише вам. Ресторан дізнається про нього, тільки якщо ви самі повідомите.${me()?'':' Без входу вибір зберігається в цьому браузері.'}</p>
  <label>Пошук у списку<input type="search" data-in="alSearch" placeholder="Наприклад, арахіс"></label><fieldset class="al-pick"><legend class="sr">Алергени</legend>${ALLERGENS.map(a=>`<label class="check big"><input type="checkbox" data-ch="allergen" value="${a.id}" data-fk="al-${a.id}" ${p.allergens.includes(a.id)?'checked':''}>${a.name}</label>`).join('')}</fieldset>
  <p class="saved-note" aria-live="polite">${p.allergens.length?'Збережено: '+p.allergens.map(a=>al(a).name).join(', '):'Нічого не вибрано'}</p>
  <label class="check"><input type="checkbox" data-ch="chatAl" ${p.chatAllergens?'checked':''}>Враховувати мої алергени в ШІ-чаті</label>
  <div class="legend section"><h2>Що означають позначки</h2><div class="al-list">${['contains','traces','absent','unknown'].map(s=>alTag({a:'peanut',s})).join('')}</div><p class="muted small">Порожнє поле у страви означає відсутність даних, а не відсутність алергену.</p></div>`};
};
ACT.alSearch=(el)=>{const q=norm(el.value);$$('.al-pick label').forEach(l=>l.hidden=!norm(l.textContent).includes(q))};
CH.allergen=(el)=>{const p=prefs();p.allergens=el.checked?[...p.allergens,el.value]:p.allergens.filter(a=>a!==el.value);UI.filters={};save();render(true)};
CH.chatAl=(el)=>{prefs().chatAllergens=el.checked;save()};
