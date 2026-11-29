'use strict';
const KEY='foodframe-demo-uk-v1';
const PUBLIC_URL=''; /* подставляется сборкой */
let DB, UI;
const esc=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=(s,el=document)=>el.querySelector(s), $$=(s,el=document)=>[...el.querySelectorAll(s)];
const uid=(p)=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Kyiv'});
const fmtDate=(d)=>d?d.slice(0,10).split('-').reverse().join('.'):'';
const plural=(n,a,b,c)=>{const m=n%10,h=n%100;return m===1&&h!==11?a:(m>=2&&m<=4&&(h<12||h>14)?b:c)};

function load(){
  try{const s=JSON.parse(localStorage.getItem(KEY));DB=s&&s.v===1?s:seedData()}catch(e){DB=seedData()}
  let u={};try{u=JSON.parse(sessionStorage.getItem(KEY+'-ui'))||{}}catch(e){}
  upgradeData();
  UI=Object.assign({acc:null,flags:{},viewed:[],guestId:uid('g'),filters:{},compare:[],pick:[],tab:{},feedTab:'foryou',feedAt:null,subs:false},u);
  if(!UI.v3){UI.subs=false;UI.v3=true}
}
function save(){
  try{localStorage.setItem(KEY,JSON.stringify(Auth.publicDB()))}catch(e){}
  try{sessionStorage.setItem(KEY+'-ui',JSON.stringify(Auth.publicUI()))}catch(e){}
  Auth.persist();
}
const me=()=>UI.acc;
const who=()=>UI.acc||'guest';
function prefs(a=who()){
  if(!DB.users[a])DB.users[a]={saved:{dish:{},rest:{},video:{}},allergens:a==='u1'?[]:[],hideMine:false,onlyFilled:false,city:'Київ',district:'',lang:'uk',notify:true,searches:[],chats:[],chatId:null,chatAllergens:true,hidden:[],interests:{}};
  return DB.users[a];
}
const rest=(id)=>DB.restaurants.find(r=>r.id===id);
const dish=(id)=>DB.dishes.find(d=>d.id===id);
const video=(id)=>DB.videos.find(v=>v.id===id);
const authorName=(v)=>v.type==='official'?rest(v.r).name:(DB.accounts[v.author]?.publicName||'Видалений автор');
const publicVideos=()=>DB.videos.filter(v=>v.status==='published');
const videosOf=(did)=>publicVideos().filter(v=>v.dishes.includes(did));
const variant=(d,vid)=>d.variants.find(v=>v.id===vid)||d.variants[0];
const price=(d,vid)=>variant(d,vid).price;
const money=(p)=>p==null?'Ціну не вказано':p.toLocaleString('uk-UA')+' ₴';
const available=(d)=>d.state==='ok';
const stateText={ok:'У меню',out:'Сьогодні немає',removed:'Страва недоступна'};

/* ───── Аллергены: единое правило для всех экранов ───── */
function alStatus(d,aid,vid){
  const v=variant(d,vid), r=v.al[aid];
  if(!r||r.rv!==v.rv||r.conflict) return {a:aid,s:'unknown',date:r?.date,why:!r?'Ресторан не заповнив дані':r.conflict?'Є розбіжність, триває перевірка':'Рецепт змінено, дані не підтверджено повторно'};
  return {a:aid,s:r.s,date:r.date,why:''};
}
const RANK={contains:0,traces:1,unknown:2,absent:3};
const al=(id)=>ALLERGENS.find(a=>a.id===id);
function alText(st){const a=al(st.a);return {contains:'Містить '+a.prep,traces:'Можливі сліди '+a.gen,absent:a.name+' не вказано у складі за даними ресторану',unknown:'Дані про '+a.prep+' не підтверджені'}[st.s]}
const ICON_AL={contains:'alert',traces:'warn',unknown:'question',absent:'info'};
const mineStatuses=(d,vid)=>prefs().allergens.map(a=>alStatus(d,a,vid)).sort((x,y)=>RANK[x.s]-RANK[y.s]);
const alTag=(st)=>`<span class="al al-${st.s}">${icon(ICON_AL[st.s])}<span>${esc(alText(st))}</span></span>`;
function alCompact(d,vid){
  const list=mineStatuses(d,vid); if(!list.length) return noData(d,vid);
  return `<span class="al-wrap">${alTag(list[0])}${list.length>1?`<button class="link small" data-act="allmarks" data-id="${d.id}" data-v="${vid||''}">Ще ${list.length-1} ${plural(list.length-1,'позначка','позначки','позначок')}</button>`:''}</span>`;
}
function noData(d,vid){return Object.keys(variant(d,vid).al).length?'':`<span class="al al-unknown">${icon('question')}<span>Немає підтверджених даних про склад</span></span>`}
const safeFor=(d,list)=>d.variants.some(v=>list.every(a=>alStatus(d,a,v.id).s==='absent'));

/* ───── Часы работы в часовом поясе филиала ───── */
function localNow(tz,now=new Date()){
  let z=tz;try{new Intl.DateTimeFormat('en',{timeZone:z})}catch(e){z='Europe/Kiev'}
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:z,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',weekday:'short',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
  return {date:`${p.year}-${p.month}-${p.day}`,min:+p.hour*60+ +p.minute,day:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(p.weekday)};
}
const mins=(s)=>{const[h,m]=s.split(':').map(Number);return h*60+m};
function openState(r,now){
  if(r.tempClosed) return {k:'temp',open:false,text:'Тимчасово зачинено'};
  if(!r.hours) return {k:'nodata',open:false,text:'Години не вказані'};
  const n=localNow(r.tz,now);
  const slot=(date,day)=>{const ex=r.exceptions.find(e=>e.date===date);if(ex)return ex.closed?null:[ex.open,ex.close];return r.hours[day]};
  const prevDate=new Date(Date.parse(n.date+'T12:00:00Z')-864e5).toISOString().slice(0,10);
  const y=slot(prevDate,(n.day+6)%7);
  if(y&&mins(y[1])<=mins(y[0])&&n.min<mins(y[1])) return {k:'open',open:true,text:'Відчинено до '+y[1]};
  const t=slot(n.date,n.day);
  if(!t) return {k:'closed',open:false,text:'Сьогодні зачинено'};
  const o=mins(t[0]);let c=mins(t[1]);if(c<=o)c+=1440;
  if(n.min>=o&&n.min<c) return {k:'open',open:true,text:'Відчинено до '+(t[1]==='00:00'?'24:00':t[1])};
  return {k:'closed',open:false,text:n.min<o?'Зачинено, відчиниться о '+t[0]:'Зачинено'};
}
const openBadge=(r)=>{const s=openState(r);return `<span class="open open-${s.k}">${icon(s.open?'dot':'clock')}${esc(s.text)}</span>`};

function km(a,b){const R=6371,t=Math.PI/180,x=(b[1]-a[1])*t*Math.cos((a[0]+b[0])/2*t),y=(b[0]-a[0])*t;return Math.hypot(x,y)*R}
const origin=()=>UI.geo||districtsOf(prefs().city)[prefs().district]||null;
/* ── місто: каталог, стрічка та пошук показують лише вибране ── */
const cityNow=()=>CITIES[prefs().city]?prefs().city:'Київ';
const restsIn=(city=cityNow())=>DB.restaurants.filter(r=>r.city===city);
const inCity=(rid,city=cityNow())=>rest(rid)?.city===city;
const restOptions=(list,selected)=>CITY_NAMES.map(c=>{const x=list.filter(r=>r.city===c);return x.length?`<optgroup label="${esc(c)}">${x.map(r=>`<option value="${r.id}" ${r.id===selected?'selected':''}>${esc(r.name)}, ${esc(c)}, ${esc(r.address)}</option>`).join('')}</optgroup>`:''}).join('');
const routeUrl=(r)=>`https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`;

/* ───── «Серверный» слой: проверка прав на каждый объект. В демо работает в браузере. ───── */
class Denied extends Error{}
const isMod=()=>me()==='m1';
const member=(a=me())=>DB.team.find(t=>t.acc===a);
const canBranch=(rid)=>isMod()||!!member()?.branches.includes(rid);
function guard(ok,msg){if(!ok)throw new Denied(msg||'Недостатньо прав для цієї дії')}
function audit(action,target,reason){DB.audit.unshift({at:new Date().toISOString(),by:me(),action,target,reason:reason||''})}
const API={
  checkVersion(obj,ver){if(obj.ver!==ver){const e=new Error('Запис уже змінив інший працівник. Показано свіжу версію — повторіть зміни.');e.conflict=true;throw e}},
  saveRestaurant(rid,patch,ver){guard(canBranch(rid),'Сервер відхилив зміну: цю філію вам не призначено');const r=rest(rid);this.checkVersion(r,ver);Object.assign(r,patch);r.ver++;save()},
  saveDish(did,patch,vid,vpatch,ver){
    const d=dish(did);guard(canBranch(d.r),'Сервер відхилив зміну: цю філію вам не призначено');this.checkVersion(d,ver);
    const v=variant(d,vid);
    const recipe=vpatch.ing!==undefined&&vpatch.ing.trim()!==v.ing.trim();
    const was=d.state;Object.assign(d,patch);Object.assign(v,vpatch);
    if(was!=='ok'&&d.state==='ok')notifyReturn(d.id);
    if(recipe){v.rv++;d.log.unshift({at:new Date().toISOString(),by:me(),text:`Змінено рецепт варіанта «${v.name}», версія ${v.rv}. Алергени чекають на підтвердження.`})}
    d.ver++;save();return recipe;
  },
  addDish(rid,name,cat){guard(canBranch(rid));const d={id:uid('d'),r:rid,name,cat,art:rest(rid).cover||'bowl',seed:3,state:'ok',desc:'',ver:1,log:[],variants:[{id:'v1',name:'Стандарт',price:null,weight:null,ing:'',rv:1,al:{}}]};DB.dishes.push(d);save();return d},
  confirmAllergens(did,vid,map,ver){
    const d=dish(did);guard(canBranch(d.r),'Сервер відхилив зміну: цю філію вам не призначено');this.checkVersion(d,ver);const v=variant(d,vid);
    ALLERGENS.forEach(a=>{const s=map[a.id];if(!s){delete v.al[a.id];return}v.al[a.id]={s,date:today(),rv:v.rv}});
    d.log.unshift({at:new Date().toISOString(),by:me(),text:`Підтверджено алергени варіанта «${v.name}», версія рецепта ${v.rv}.`});d.ver++;save();
  },
  invite(email,branches){guard(member()?.role==='owner','Запрошувати може лише власник кабінету');guard(branches.every(b=>member().branches.includes(b)),'Можна призначити лише свої філії');DB.invites.push({id:uid('i'),email,branches,by:me(),code:randomCode(8)});save()},
  revoke(acc,inv){guard(member()?.role==='owner','Відкликати доступ може лише власник кабінету');if(inv)DB.invites=DB.invites.filter(i=>i.id!==inv);else DB.team=DB.team.filter(t=>t.acc!==acc||t.role==='owner');save()},
  moderate(vid,status,reason){guard(isMod(),'Рішення ухвалює лише модератор');const v=video(vid);if(status!=='published'&&!reason)throw new Error('Вкажіть причину рішення');v.status=status;v.reason=reason||'';v.history.unshift({at:new Date().toISOString(),status,reason:v.reason});audit({published:'Опубліковано',changes:'Повернуто на доопрацювання',rejected:'Відхилено',blocked:'Приховано'}[status],'Ролик «'+v.title+'»',reason);save()},
  ownVideo(v){guard(me()&&(v.author===me()||(v.author==='biz'&&canBranch(v.r))||isMod()),'Це не ваша публікація')},
  vote(list,dishId){/* один активный голос участника в подборке */const p=participant();(DB.votes[list.id]=DB.votes[list.id]||{})[p]=dishId;save();Cloud.vote(list.id,dishId)}
};
const participant=()=>Cloud.uid||me()||UI.guestId;

/* ───── Общие подборки между зрителями (хранилище артефакта), иначе localStorage ───── */
const Cloud={db:null,uid:null,lists:{},votes:{},ok:false,
  async init(){
    if(!window.claude?.use)return;
    try{const [db,user]=await Promise.all([claude.use('db'),claude.use('user')]);if(!db||!user)return;this.uid=await user.id();if(!this.uid)return;this.db=db;
      const fail=()=>{this.ok=false};
      db.collection('lists').onSnapshot(q=>{this.ok=true;this.lists={};q.docs.forEach(d=>{const x=d.data()||{};Object.entries(x.lists||{}).forEach(([id,l])=>{const c=cleanList(id,l,d.id);if(c)this.lists[id]=c})});refreshShared()},fail);
      db.collection('votes').onSnapshot(q=>{this.votes={};q.docs.forEach(d=>{Object.entries((d.data()||{}).votes||{}).forEach(([lid,did])=>{(this.votes[lid]=this.votes[lid]||{})[d.id]=String(did)})});refreshShared()},fail);
    }catch(e){this.db=null;this.uid=null}
  },
  queue:Promise.resolve(),
  write(fn){if(!this.db||!this.uid)return;this.queue=this.queue.then(fn).catch(()=>toast('Не вдалося зберегти в спільному сховищі. Зміна залишилася в цьому браузері.'))},
  vote(lid,did){this.write(async()=>{const ref=this.db.doc('votes/'+this.uid),s=await ref.get(),cur=(s.exists&&s.data()?.votes)||{};await ref.set({votes:{...cur,[lid]:did}})})},
  deleteLists(ids){if(!ids.length)return;this.write(async()=>{const ref=this.db.doc('lists/'+this.uid),s=await ref.get(),cur={...((s.exists&&s.data()?.lists)||{})};ids.forEach(i=>delete cur[i]);await ref.set({lists:cur})})},
  saveList(l){this.write(async()=>{const ref=this.db.doc('lists/'+this.uid),s=await ref.get(),cur=(s.exists&&s.data()?.lists)||{};await ref.set({lists:{...cur,[l.id]:{title:l.title,ids:l.ids,closed:!!l.closed,ended:!!l.ended,pinned:l.pinned||''}}})})}
};
function cleanList(id,l,owner){if(!l||!Array.isArray(l.ids)||!/^[a-z0-9]+$/i.test(id))return null;return {id,owner:'cloud:'+owner,title:String(l.title||'Що беремо?').slice(0,60),ids:l.ids.filter(x=>typeof x==='string'&&dish(x)).slice(0,5),closed:!!l.closed,ended:!!l.ended,pinned:String(l.pinned||'')}}
function getList(id){const own=DB.lists[id];if(own&&own.owner===who())return own;return Cloud.lists[id]||own||null}
const isListOwner=(l)=>l.owner===who()||(Cloud.uid&&l.owner==='cloud:'+Cloud.uid);
function votesOf(l){const m=Object.assign({},DB.votes[l.id],Cloud.votes[l.id]);if(Cloud.uid){const own=DB.votes[l.id]||{};if(own[me()]||own[UI.guestId])Object.keys(own).forEach(k=>{if(k!==Cloud.uid&&(k===me()||k===UI.guestId)&&Cloud.votes[l.id]?.[Cloud.uid])delete m[k]})}return m}
function refreshShared(){if(/^#(lists|saved)/.test(location.hash))render(true)}

/* ───── Иконки ───── */
const P={spark:'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 15l.8 2.200 2.200.8-2.200.8-.8 2.200-.8-2.200-2.200-.8 2.200-.8z',heart:'M12 20.5S3.5 15 3.5 8.8C3.5 6 5.6 4 8.200 4c1.700 0 3 .9 3.800 2.200C12.800 4.900 14.100 4 15.800 4c2.600 0 4.700 2 4.700 4.800C20.500 15 12 20.500 12 20.500z',bell:'M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4',feed:'M4 5h16v14H4zM10 9l5 3-5 3z',search:'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm5 12l4 4',chat:'M4 5h16v11H9l-5 4zM8 10h8',bookmark:'M6 4h12v17l-6-4-6 4z',user:'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21c1-5 15-5 16 0',plus:'M12 5v14M5 12h14',share:'M12 3v12M7 8l5-5 5 5M5 13v7h14v-7',more:'M5 12h.01M12 12h.01M19 12h.01',alert:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v6M12 16.5h.01',warn:'M12 3l10 18H2zM12 10v5M12 18h.01',question:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM9.5 9.5c0-3 5-3 5 0 0 2-2.5 2-2.5 4M12 17h.01',info:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 11v6M12 7.5h.01',dot:'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',clock:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l4 2',pin:'M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12zM12 7a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',sound:'M4 9v6h4l5 4V5L8 9zM17 9a5 5 0 0 1 0 6',mute:'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6',cc:'M3 6h18v12H3zM10 10c-4-2-4 6 0 4M17 10c-4-2-4 6 0 4',play:'M8 5l11 7-11 7z',pause:'M8 5v14M16 5v14',check:'M5 12l5 5 9-10',back:'M15 5l-7 7 7 7',store:'M4 10h16v10H4zM3 10l2-6h14l2 6M10 20v-5h4v5',video:'M3 6h12v12H3zM15 10l6-3v10l-6-3',shield:'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',flask:'M9 3h6M10 3v6l-6 11h16L14 9V3',send:'M4 12l16-8-6 16-3-7z'};
const icon=(n)=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
