'use strict';
/* ───── Акаунти з паролем ─────
   Сервера немає, тому пароль не «пропускає» на сайт, а ШИФРУЄ особисті дані в цьому браузері.
   Пароль → PBKDF2-SHA-256 → ключ, який відкриває випадковий ключ даних (AES-GCM 256).
   Той самий ключ даних можна відкрити кодом відновлення. Пароль і код ніде не зберігаються. */
const AUTH_KEY=KEY+'-auth', VAULT=(id)=>KEY+'-vault-'+id;
const PASS_MIN=12, PASS_MAX=128, ITER=600000, IDLE_MS=15*60e3, REMEMBER_MS=14*864e5, FREE_TRIES=5;
const SEED_IDS=new Set(Object.keys(seedData().accounts));
const COMMON_PASS=['password','qwerty','123456','111111','пароль','йцукен','foodframe','iloveyou','admin','welcome','letmein','україна','abc123'];
const enc=new TextEncoder(), dec=new TextDecoder();
const b64=(buf)=>{const a=new Uint8Array(buf);let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)};
const unb64=(s)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const rnd=(n)=>crypto.getRandomValues(new Uint8Array(n));
const normMail=(m)=>String(m||'').trim().toLowerCase();
const CODE_ABC='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const randomCode=(len)=>[...rnd(len)].map(b=>CODE_ABC[b&31]).join('').replace(/(.{4})(?=.)/g,'$1-');
const normCode=(c)=>String(c||'').toUpperCase().replace(/O/g,'0').replace(/[IL]/g,'1').replace(/[^0-9A-Z]/g,'');
class AuthError extends Error{}

function passwordProblem(p,mail,name){
  const low=p.toLowerCase(), local=normMail(mail).split('@')[0];
  if([...p].length<PASS_MIN)return `Пароль має містити щонайменше ${PASS_MIN} символів. Підійде кілька випадкових слів.`;
  if([...p].length>PASS_MAX)return `Пароль задовгий: до ${PASS_MAX} символів.`;
  if(new Set(low).size<5)return 'Пароль надто одноманітний. Додайте різні символи або слова.';
  /* поширене слово з кількома символами навколо — все ще вгадуваний пароль */
  if(COMMON_PASS.some(w=>low.includes(w)&&low.split(w).join('').replace(/[\d\W_]/g,'').length<5)||/^(0123456789|1234567890|9876543210)/.test(low))return 'Такий пароль легко вгадати. Придумайте інший.';
  if((local.length>=4&&low.includes(local))||(name&&name.trim().length>=4&&low.includes(name.trim().toLowerCase())))return 'Не використовуйте в паролі свою пошту чи ім’я.';
  return '';
}

/* ── сховище записів ── */
const Store={
  read(){try{const s=JSON.parse(localStorage.getItem(AUTH_KEY));if(s&&s.v===1)return s}catch(e){}return {v:1,salt:'',users:{},tries:{}}},
  write(s){try{localStorage.setItem(AUTH_KEY,JSON.stringify(s))}catch(e){throw new AuthError('Браузер не дозволяє зберігати дані. Вийдіть із приватного режиму або звільніть місце.')}},
  update(fn){const s=this.read();fn(s);this.write(s);return s}
};
/* Ключ «Запам’ятати мене»: непридатний для експорту CryptoKey в IndexedDB */
const Keep={
  run(mode,fn){return new Promise((ok)=>{try{const q=indexedDB.open('foodframe-auth',1);q.onupgradeneeded=()=>q.result.createObjectStore('s');q.onerror=()=>ok(null);
    q.onsuccess=()=>{try{const db=q.result,tx=db.transaction('s',mode),r=fn(tx.objectStore('s'));tx.oncomplete=()=>{db.close();ok(r.result??true)};tx.onerror=tx.onabort=()=>{db.close();ok(null)}}catch(e){ok(null)}}}catch(e){ok(null)}})},
  get(){return this.run('readonly',s=>s.get(KEY)).then(v=>v&&v!==true?v:null)},
  set(v){return this.run('readwrite',s=>s.put(v,KEY))},
  clear(){return this.run('readwrite',s=>s.delete(KEY))}
};

/* ── криптографія ── */
const Crypt={
  ready(){if(!window.crypto?.subtle)throw new AuthError('Вхід працює лише на захищеній адресі: https або localhost.')},
  async kek(secret,salt,iter){const base=await crypto.subtle.importKey('raw',enc.encode(secret.normalize('NFC')),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:iter},base,{name:'AES-GCM',length:256},false,['wrapKey','unwrapKey'])},
  async wrap(dek,secret,aad){const salt=rnd(16),iv=rnd(12),k=await this.kek(secret,salt,ITER);
    const key=await crypto.subtle.wrapKey('raw',dek,k,{name:'AES-GCM',iv,additionalData:enc.encode(aad)});return {salt:b64(salt),iv:b64(iv),iter:ITER,key:b64(key)}},
  async unwrap(box,secret,aad,extractable){const k=await this.kek(secret,unb64(box.salt),box.iter);
    return crypto.subtle.unwrapKey('raw',unb64(box.key),k,{name:'AES-GCM',iv:unb64(box.iv),additionalData:enc.encode(aad)},{name:'AES-GCM',length:256},!!extractable,['encrypt','decrypt'])},
  async seal(dek,text,aad){const iv=rnd(12);const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(aad)},dek,enc.encode(text));return JSON.stringify({iv:b64(iv),data:b64(data)})},
  async open(dek,raw,aad){const v=JSON.parse(raw);return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(v.iv),additionalData:enc.encode(aad)},dek,unb64(v.data)))},
  async index(mail){let s=Store.read();if(!s.salt)s=Store.update(x=>{x.salt=x.salt||b64(rnd(16))});return b64(await crypto.subtle.digest('SHA-256',enc.encode(s.salt+'|'+normMail(mail))))}
};

const Auth={
  session:null, queue:Promise.resolve(), activeAt:Date.now(),
  isRegistered:(id)=>!!id&&!!Store.read().users[id],
  findByIndex:(idx)=>Object.entries(Store.read().users).find(([,u])=>u.idx===idx),

  /* ── що потрапляє у відкрите сховище ── */
  publicDB(){
    const ids=new Set(Object.keys(Store.read().users));if(!ids.size)return DB;
    const users={},accounts={};
    Object.entries(DB.users).forEach(([k,v])=>{if(!ids.has(k))users[k]=v});
    Object.entries(DB.accounts).forEach(([k,a])=>{accounts[k]=ids.has(k)?this.stub(a):a});
    return {...DB,users,accounts,videos:DB.videos.filter(v=>!(ids.has(v.author)&&this.isDraft(v)))};
  },
  stub:(a)=>({publicName:a.publicName,role:a.role,registered:true,name:'',surname:'',email:'',phone:''}),
  isDraft:(v)=>v.status==='draft'||v.status==='error',
  publicUI(){return this.session?{acc:UI.acc,guestId:UI.guestId,v3:true,flags:UI.flags,feedTab:UI.feedTab}:UI},

  /* ── зашифрований запис особистих даних ── */
  persist(){
    const s=this.session;if(!s||!DB.users[s.id]||!DB.accounts[s.id])return this.queue;
    const a=DB.accounts[s.id];
    const text=JSON.stringify({account:{name:a.name,surname:a.surname,email:a.email,phone:a.phone},prefs:DB.users[s.id],videos:DB.videos.filter(v=>v.author===s.id&&this.isDraft(v))});
    const publicName=a.publicName,role=a.role;
    this.queue=this.queue.then(async()=>{
      const sealed=await Crypt.seal(s.key,text,'vault|'+s.id);
      const store=Store.read(),u=store.users[s.id];if(!u||u.epoch!==s.epoch)return; /* акаунт видалено або пароль змінено в іншій вкладці */
      localStorage.setItem(VAULT(s.id),sealed);
      if(u.publicName!==publicName||u.role!==role){u.publicName=publicName;u.role=role;Store.write(store)}
    }).catch(()=>toast('Не вдалося зберегти особисті дані в цьому браузері.'));
    return this.queue;
  },

  /* ── захист від перебору ── */
  checkTries(idx){const t=Store.read().tries[idx];if(t&&t.until>Date.now())throw new AuthError(`Забагато спроб. Повторіть через ${Math.ceil((t.until-Date.now())/1000)} с.`)},
  fail(idx){Store.update(s=>{const t=s.tries[idx]||{n:0,until:0};t.n++;if(t.n>=FREE_TRIES)t.until=Date.now()+Math.min(30e3*2**(t.n-FREE_TRIES),IDLE_MS);s.tries[idx]=t})},
  passed(idx){Store.update(s=>{delete s.tries[idx]})},
  /* Повертає ключ даних, якщо пароль (або код) правильний. Для невідомої пошти витрачає стільки ж часу. */
  async prove(idx,secret,kind,extractable,message){
    Crypt.ready();this.checkTries(idx);
    const found=this.findByIndex(idx);
    try{
      if(!found){await Crypt.kek(secret,rnd(16),ITER);throw 0}
      const [id,u]=found;const dek=await Crypt.unwrap(u[kind],secret,kind+'|'+id,extractable);
      this.passed(idx);return {id,u,dek};
    }catch(e){this.fail(idx);throw new AuthError(message||'Неправильна пошта або пароль.')}
  },
  reprove(password){const s=this.session;if(!s)throw new AuthError('Увійдіть в акаунт.');return this.prove(Store.read().users[s.id].idx,password,'pw',true,'Неправильний пароль.')},

  async register({name,email,password,invite,remember}){
    Crypt.ready();const mail=normMail(email),publicName=name.trim();
    const problem=passwordProblem(password,mail,publicName);if(problem)throw new AuthError(problem);
    if(!publicName)throw new AuthError('Вкажіть ім’я автора.');
    const idx=await Crypt.index(mail);
    if(this.findByIndex(idx))throw new AuthError('Акаунт із цією поштою вже є в цьому браузері. Увійдіть або відновіть пароль.');
    /* акаунт із попередньої версії без пароля: його дані переходять під захист */
    const legacy=Object.keys(DB.accounts).find(k=>!SEED_IDS.has(k)&&!this.isRegistered(k)&&!DB.accounts[k].registered&&DB.accounts[k].email===mail);
    const id=legacy||'u'+b64(rnd(9)).replace(/[^a-z0-9]/gi,'').toLowerCase()+Date.now().toString(36);
    const dek=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);
    const code=randomCode(24);
    const rec={idx,epoch:1,publicName,role:'Користувач',pw:await Crypt.wrap(dek,password,'pw|'+id),rc:await Crypt.wrap(dek,normCode(code),'rc|'+id)};
    const old=legacy&&DB.accounts[legacy];
    const account={name:old?.name||'',surname:old?.surname||'',email:mail,phone:old?.phone||''};
    DB.accounts[id]={...account,publicName,role:old?.role||'Користувач'};rec.role=DB.accounts[id].role;
    /* Доступ працівника дає лише пошта разом з одноразовим кодом запрошення */
    const inv=invite&&DB.invites.find(i=>i.email===mail&&i.code&&normCode(i.code)===normCode(invite));
    if(inv){DB.team.push({acc:id,branches:inv.branches,role:'staff'});DB.accounts[id].role=rec.role='Працівник ресторану';DB.invites=DB.invites.filter(i=>i!==inv)}
    const prefs_=DB.users[id]||JSON.parse(JSON.stringify(prefs(id)));delete DB.users[id];
    const sealed=await Crypt.seal(dek,JSON.stringify({account,prefs:prefs_,videos:DB.videos.filter(v=>v.author===id&&this.isDraft(v))}),'vault|'+id);
    Store.update(s=>{s.users[id]=rec});
    try{localStorage.setItem(VAULT(id),sealed)}catch(e){Store.update(s=>{delete s.users[id]});delete DB.accounts[id];throw new AuthError('Не вдалося зберегти акаунт: бракує місця в браузері.')}
    await this.open(id,await Crypt.unwrap(rec.pw,password,'pw|'+id),remember);
    return {code,invited:!!inv,inviteIgnored:!!invite&&!inv};
  },
  async login({email,password,remember}){
    const idx=await Crypt.index(email);
    const {id,u}=await this.prove(idx,password,'pw');
    await this.open(id,await Crypt.unwrap(u.pw,password,'pw|'+id),remember);
  },
  async recover({email,code,password,remember}){
    const problem=passwordProblem(password,email);if(problem)throw new AuthError(problem);
    const idx=await Crypt.index(email);
    const {id,dek}=await this.prove(idx,normCode(code),'rc',true,'Пошта або код відновлення не підходять.');
    const next=randomCode(24),pw=await Crypt.wrap(dek,password,'pw|'+id),rc=await Crypt.wrap(dek,normCode(next),'rc|'+id);
    Store.update(s=>{Object.assign(s.users[id],{pw,rc});s.users[id].epoch++});
    await this.open(id,await Crypt.unwrap(pw,password,'pw|'+id),remember);
    return {code:next};
  },

  /* Розшифровує дані та входить */
  async open(id,key,remember){
    const raw=localStorage.getItem(VAULT(id));let data;
    try{data=JSON.parse(await Crypt.open(key,raw,'vault|'+id))}catch(e){throw new AuthError('Дані акаунта пошкоджені або змінені, їх неможливо розшифрувати.')}
    if(this.session)this.close();
    const u=Store.read().users[id];
    DB.accounts[id]={...data.account,publicName:u.publicName,role:u.role};
    DB.users[id]=data.prefs;
    data.videos.forEach(v=>{if(!video(v.id))DB.videos.unshift(v)});
    this.session={id,key,epoch:u.epoch,remember:!!remember,until:Date.now()+REMEMBER_MS};this.activeAt=Date.now();
    signIn(id);
    /* сповіщення, які з’явилися, поки акаунт був закритий */
    const p=prefs();Object.keys(p.waits||{}).forEach(did=>{if(dish(did)?.state==='ok'){delete p.waits[did];(p.inbox=p.inbox||[]).unshift({id:uid('n'),dish:did,at:new Date().toISOString(),read:false})}});
    save();await this.queue;
    if(remember){if(!await Keep.set({id,key,epoch:u.epoch,until:this.session.until})){this.session.remember=false;toast('Браузер не дозволяє запам’ятати вхід. Після оновлення сторінки введіть пароль.')}}
    else await Keep.clear();
  },
  /* Прибирає розшифровані дані з пам’яті */
  close(){
    const s=this.session;if(!s)return;
    this.persist();this.session=null;
    const a=DB.accounts[s.id];if(a)DB.accounts[s.id]=this.stub(a);
    delete DB.users[s.id];
    DB.videos=DB.videos.filter(v=>!(v.author===s.id&&this.isDraft(v)));
    if(UI.acc===s.id)UI.acc=null;
    this.cleanUI();
    const d=$('#dlg');if(d){closeDialog();d.innerHTML=''}
    const t=$('#toast');if(t)t.hidden=true;
  },
  cleanUI(){Object.assign(UI,{compare:[],pick:[],viewed:[],filters:{},tab:{},similar:null,editDish:null,editVar:null,formVer:null,listPlay:null,geo:null,feedAt:null,subs:false})},
  /* вихід за бажанням людини: закриває акаунт у всіх вкладках */
  logout(){signIn(null);Keep.clear()},
  /* закриває лише цю вкладку: бездіяльність тут не має виганяти з іншої */
  drop(message){this.close();save();render();toast(message)},

  async changePassword(current,next){
    const {id,dek}=await this.reprove(current);
    const problem=passwordProblem(next,DB.accounts[id].email,DB.accounts[id].publicName);if(problem)throw new AuthError(problem);
    const pw=await Crypt.wrap(dek,next,'pw|'+id);await this.queue;
    this.session.epoch++; /* інші вкладки та запам’ятовані входи стають недійсними */
    Store.update(s=>{s.users[id].pw=pw;s.users[id].epoch=this.session.epoch});
    if(this.session.remember)await Keep.set({id,key:this.session.key,epoch:this.session.epoch,until:this.session.until});else await Keep.clear();
  },
  async newCode(password){
    const {id,dek}=await this.reprove(password);const code=randomCode(24),rc=await Crypt.wrap(dek,normCode(code),'rc|'+id);
    Store.update(s=>{s.users[id].rc=rc});return code;
  },
  async changeEmail(password,email){
    const {id}=await this.reprove(password);const mail=normMail(email),idx=await Crypt.index(mail),other=this.findByIndex(idx);
    if(other&&other[0]!==id)throw new AuthError('Ця пошта вже використовується іншим акаунтом у цьому браузері.');
    Store.update(s=>{s.users[id].idx=idx});DB.accounts[id].email=mail;save();await this.queue;
  },
  async remove(password){
    const {id}=await this.reprove(password);await this.queue;
    this.session=null;
    Store.update(s=>{delete s.users[id]});localStorage.removeItem(VAULT(id));await Keep.clear();
    eraseAccount(id);Auth.cleanUI();
  },

  /* ── запуск, інші вкладки, бездіяльність ── */
  boot(){
    const was=UI.acc,legacy=was&&!SEED_IDS.has(was);
    if(legacy){UI.acc=null;this.cleanUI()}
    Keep.get().then(async(k)=>{
      if(!k)return false;
      const u=Store.read().users[k.id];
      if(!u||u.epoch!==k.epoch||k.until<Date.now()){await Keep.clear();return false}
      if(UI.acc&&UI.acc!==k.id)return false; /* у цій вкладці вибрано тестову роль */
      await this.open(k.id,k.key,true);this.session.until=k.until;await Keep.set(k);render(true);return true;
    }).catch(()=>false).then(ok=>{if(!ok&&legacy&&this.isRegistered(was))toast('Для безпеки введіть пароль ще раз.')});
    ['pointerdown','keydown'].forEach(e=>document.addEventListener(e,()=>this.activeAt=Date.now(),true));
    setInterval(()=>this.tick(),15000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)this.tick()});
    addEventListener('storage',(e)=>{if(e.key!==AUTH_KEY&&e.key!==null)return;const s=this.session;if(!s)return;const u=Store.read().users[s.id];
      if(!u||u.epoch!==s.epoch||u.out>(s.since||0)){s.epoch=-1;this.drop('Акаунт закрито в іншій вкладці.')}});
  },
  tick(){
    const s=this.session;if(!s)return;
    const idle=!s.remember&&Date.now()-this.activeAt>IDLE_MS, expired=s.remember&&Date.now()>s.until;
    if(expired)Keep.clear();
    if(idle||expired)this.drop(idle?'Ви вийшли через 15 хвилин бездіяльності.':'Термін входу минув. Увійдіть знову.');
  }
};

/* Видаляє все, що належить акаунту */
function eraseAccount(a){
  forgetAccount(a);
  DB.videos=DB.videos.filter(v=>v.author!==a);delete DB.users[a];delete DB.accounts[a];DB.team=DB.team.filter(t=>t.acc!==a);
  const lists=Object.keys(DB.lists).filter(k=>DB.lists[k].owner===a);lists.forEach(k=>delete DB.lists[k]);Object.values(DB.votes).forEach(v=>delete v[a]);
  DB.claims=DB.claims.filter(c=>c.by!==a);[...DB.complaints,...DB.suggestions].forEach(c=>{if(c.by===a){c.by=null;c.text&&(c.text='')}});
  Cloud.deleteLists(lists);
}

function signIn(a){
  /* у зареєстрований акаунт можна потрапити лише з паролем */
  if(a&&Auth.isRegistered(a)&&Auth.session?.id!==a)return false;
  if(Auth.session&&Auth.session.id!==a){
    const id=Auth.session.id;Auth.close();Keep.clear();
    Store.update(s=>{if(s.users[id])s.users[id].out=Date.now()});
  }
  const g=DB.users.guest;UI.acc=a;
  if(a&&g){const p=prefs(a);if(!p.district)p.district=g.district;if(!p.chats.length){p.chats=g.chats;p.chatId=g.chatId;g.chats=[];g.chatId=null}}
  if(Auth.session&&Auth.session.id===a)Auth.session.since=Date.now();
  UI.compare=[];UI.pick=[];save();return true;
}

/* ───── Форми ───── */
let afterLogin=null;
const passField=(name,label,auto,extra)=>`<label>${label}<input type="password" name="${name}" required maxlength="${PASS_MAX}" autocomplete="${auto}" autocapitalize="off" spellcheck="false" ${extra||''}></label>`;
const showPass=`<label class="check"><input type="checkbox" data-ch="showPass">Показати пароль</label>`;
CH.showPass=(el)=>$$('input[data-pass],input[type=password]',el.closest('form')).forEach(i=>{i.dataset.pass='1';i.type=el.checked?'text':'password'});
const rememberField=`<label class="check"><input type="checkbox" name="remember">Запам’ятати мене на цьому пристрої на 14 днів</label><p class="muted small">Не вмикайте на чужому чи спільному комп’ютері. Без цієї позначки пароль потрібен після кожного оновлення сторінки.</p>`;
const errorBox='<p class="form-error" role="alert" hidden></p>';
const privacyLink='<a href="#privacy" data-act="close">Як захищені дані</a>';
const mailField=(v)=>`<label>Електронна пошта<input type="email" name="email" required maxlength="120" autocomplete="username" autocapitalize="off" value="${esc(v||'')}"></label>`;

function loginDialog(why,mail){
  dialog(`<p>${esc(why||'Увійдіть, щоб продовжити.')}</p>
  <form data-form="login" class="auth-form">${mailField(mail)}${passField('password','Пароль','current-password')}${showPass}${rememberField}${errorBox}<button class="btn primary block">Увійти</button></form>
  <div class="row"><button class="btn" data-act="toRegister">Створити акаунт</button><button class="link" data-act="toRecover">Забули пароль?</button></div><p class="muted small">${privacyLink}</p>`,'Вхід');
}
function registerDialog(){
  dialog(`<form data-form="register" class="auth-form"><label>Ім’я автора (його бачать інші)<input name="name" required maxlength="40" autocomplete="nickname"></label>${mailField()}
  ${passField('password',`Пароль, щонайменше ${PASS_MIN} символів`,'new-password',`minlength="${PASS_MIN}"`)}${passField('again','Повторіть пароль','new-password')}${showPass}
  <details><summary>Маю код запрошення працівника</summary><label>Код запрошення<input name="invite" maxlength="20" autocomplete="off"></label></details>
  <label class="check"><input type="checkbox" name="consent" required>Погоджуюся, що дані зберігаються в цьому браузері</label>${rememberField}${errorBox}<button class="btn primary block">Створити акаунт</button></form>
  <div class="row"><button class="link" data-act="toLogin">Уже є акаунт? Увійти</button></div><p class="muted small">Це прототип: акаунт існує лише в цьому браузері, листи не надсилаються. ${privacyLink}</p>`,'Новий акаунт');
}
function recoverDialog(){
  dialog(`<p>Введіть код відновлення, який ви отримали після реєстрації, і новий пароль.</p>
  <form data-form="recover" class="auth-form">${mailField()}<label>Код відновлення<input name="code" required maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
  ${passField('password','Новий пароль','new-password',`minlength="${PASS_MIN}"`)}${passField('again','Повторіть новий пароль','new-password')}${showPass}${rememberField}${errorBox}<button class="btn primary block">Змінити пароль і увійти</button></form>
  <p class="muted small">Без пароля та коду відновити дані неможливо: ми їх не маємо й не можемо розшифрувати.</p><button class="link" data-act="toLogin">Повернутися до входу</button>`,'Відновлення доступу');
}
function codeDialog(code){
  dialog(`<p><b>Збережіть код відновлення.</b> Він показується лише зараз і потрібен, якщо ви забудете пароль.</p><p class="recovery-code" id="rc-code">${esc(code)}</p>
  <button class="btn" data-act="copyCode">Скопіювати</button><form data-form="codeSaved" class="auth-form"><label class="check"><input type="checkbox" required>Я зберегла або зберіг код у надійному місці</label><button class="btn primary block">Продовжити</button></form>`,'Код відновлення');
}
ACT.toRegister=()=>registerDialog();
ACT.toLogin=()=>loginDialog();
ACT.toRecover=()=>recoverDialog();
ACT.registerBtn=()=>{afterLogin=()=>render();registerDialog()};
ACT.copyCode=()=>copyText($('#rc-code').textContent,'Код скопійовано');
FORM.codeSaved=()=>{closeDialog();finishLogin()};
function needLogin(then,why){
  if(me()){then&&then();return true}
  afterLogin=then||null;loginDialog(why);return false;
}
function finishLogin(){const fn=afterLogin;afterLogin=null;render(true);fn&&fn()}
/* Пропонує вбудованому менеджеру паролів браузера зберегти пароль. Сайт його не зберігає. */
function offerSave(email,password){try{if(window.PasswordCredential)navigator.credentials.store(new PasswordCredential({id:normMail(email),password,name:normMail(email)})).catch(()=>{})}catch(e){}}
async function authSubmit(f,job){
  const btn=$('button.primary',f),box=$('.form-error',f),label=btn.textContent;if(btn.disabled)return;
  btn.disabled=true;btn.textContent='Перевіряємо…';box.hidden=true;
  try{await job()}
  catch(e){if(!(e instanceof AuthError))console.error(e);if(f.isConnected){box.textContent=e instanceof AuthError?e.message:'Не вдалося виконати дію. Спробуйте ще раз.';box.hidden=false}else toast(e.message)}
  finally{btn.disabled=false;btn.textContent=label}
}
const same=(d)=>{if(d.password!==d.again)throw new AuthError('Паролі не збігаються.')};
FORM.login=(f,d)=>authSubmit(f,async()=>{await Auth.login(d);offerSave(d.email,d.password);f.reset();closeDialog();finishLogin();toast('Ви увійшли')});
FORM.register=(f,d)=>authSubmit(f,async()=>{same(d);const r=await Auth.register(d);offerSave(d.email,d.password);f.reset();render(true);codeDialog(r.code);
  if(r.inviteIgnored)toast('Код запрошення не підійшов: акаунт створено без доступу працівника.')});
FORM.recover=(f,d)=>authSubmit(f,async()=>{same(d);const r=await Auth.recover(d);offerSave(d.email,d.password);f.reset();render(true);codeDialog(r.code)});

/* ── налаштування безпеки в профілі ── */
const hiddenUser=()=>`<input type="email" autocomplete="username" value="${esc(DB.accounts[me()].email)}" readonly hidden>`;
function securitySection(){
  return `<section class="section"><h2>Безпека</h2><p class="muted">Особисті дані зашифровані вашим паролем. ${Auth.session.remember?'Вхід запам’ятано на цьому пристрої.':'Після 15 хвилин бездіяльності або оновлення сторінки пароль знадобиться знову.'}</p>
  <div class="row"><button class="btn" data-act="secPass">Змінити пароль</button><button class="btn" data-act="secMail">Змінити пошту</button><button class="btn" data-act="secCode">Новий код відновлення</button><button class="btn" data-act="secExport">Мої дані</button><a class="btn" href="#privacy">Як захищені дані</a></div></section>`;
}
ACT.secPass=()=>dialog(`<form data-form="secPass" class="auth-form">${hiddenUser()}${passField('current','Поточний пароль','current-password')}${passField('password','Новий пароль','new-password',`minlength="${PASS_MIN}"`)}${passField('again','Повторіть новий пароль','new-password')}${showPass}${errorBox}<button class="btn primary block">Змінити пароль</button></form>`,'Зміна пароля');
FORM.secPass=(f,d)=>authSubmit(f,async()=>{same(d);await Auth.changePassword(d.current,d.password);offerSave(DB.accounts[me()].email,d.password);f.reset();closeDialog();toast('Пароль змінено. Інші входи закрито.')});
ACT.secMail=()=>dialog(`<form data-form="secMail" class="auth-form"><label>Нова пошта<input type="email" name="email" required maxlength="120" autocomplete="off"></label>${passField('current','Пароль для підтвердження','current-password')}${errorBox}<button class="btn primary block">Змінити пошту</button></form>`,'Зміна пошти');
FORM.secMail=(f,d)=>authSubmit(f,async()=>{await Auth.changeEmail(d.current,d.email);f.reset();closeDialog();render(true);toast('Пошту змінено')});
ACT.secCode=()=>dialog(`<p>Старий код перестане працювати.</p><form data-form="secCode" class="auth-form">${hiddenUser()}${passField('current','Пароль для підтвердження','current-password')}${errorBox}<button class="btn primary block">Створити новий код</button></form>`,'Код відновлення');
FORM.secCode=(f,d)=>authSubmit(f,async()=>{const code=await Auth.newCode(d.current);f.reset();afterLogin=null;codeDialog(code)});
ACT.secExport=()=>dialog(`<p>Копія всіх даних вашого акаунта. Вона не зашифрована, тож зберігайте її обережно.</p><form data-form="secExport" class="auth-form">${hiddenUser()}${passField('current','Пароль для підтвердження','current-password')}${errorBox}<button class="btn primary block">Показати дані</button></form>`,'Мої дані');
FORM.secExport=(f,d)=>authSubmit(f,async()=>{const {id}=await Auth.reprove(d.current);f.reset();
  const data={account:DB.accounts[id],settings:DB.users[id],videos:DB.videos.filter(v=>v.author===id),lists:Object.values(DB.lists).filter(l=>l.owner===id),likes:Object.keys(DB.likes).filter(v=>DB.likes[v][id]),complaints:DB.complaints.filter(c=>c.by===id),claims:DB.claims.filter(c=>c.by===id)};
  dialog(`<textarea id="export-area" readonly rows="10">${esc(JSON.stringify(data,null,2))}</textarea><button class="btn primary" data-act="copyExport">Скопіювати</button>`,'Мої дані')});
ACT.copyExport=()=>copyText($('#export-area').value,'Дані скопійовано');
function deleteDialog(){
  dialog(`<p>Буде видалено особисті дані, алергени, історію, чернетки та ваші публікації. Ця дія незворотна.</p><form data-form="secDelete" class="auth-form">${hiddenUser()}${passField('current','Пароль для підтвердження','current-password')}${errorBox}<button class="btn primary block">Видалити акаунт назавжди</button></form>`,'Видалити акаунт?');
}
FORM.secDelete=(f,d)=>authSubmit(f,async()=>{await Auth.remove(d.current);f.reset();closeDialog();UI.acc=null;save();location.hash='feed';render();toast('Акаунт видалено')});

VIEWS.privacy=()=>({title:'Захист даних',html:`${backBtn()}<h1>Як захищені дані</h1>
 <section class="section"><h2>Що зашифровано</h2><p>У зареєстрованому акаунті паролем шифруються: пошта, ім’я, прізвище, телефон, алергени, збережене, підписки, історія пошуку та чату, сповіщення й чернетки відео. Шифрування AES-GCM 256, ключ із пароля отримується через PBKDF2-SHA-256 (600 000 повторень).</p></section>
 <section class="section"><h2>Пароль</h2><p>Сайт не зберігає ваш пароль і код відновлення. Запам’ятати пароль може менеджер паролів вашого браузера. «Запам’ятати мене» зберігає на 14 днів ключ, який не можна вивантажити, але будь-хто з доступом до цього профілю браузера зможе відкрити акаунт.</p></section>
 <section class="section"><h2>Що видно без пароля</h2><p>Ім’я автора й роль, опубліковані та надіслані на перевірку відео, лайки, спільні добірки «Що беремо?», а також скарги й заявки, які ви надіслали модератору. Дані гостя без акаунта не шифруються.</p></section>
 <section class="section"><h2>Що передається назовні</h2><p>Якщо увімкнено ШІ, текст вашого запиту в чаті надсилається моделі Claude. Список алергенів із профілю не надсилається. Не пишіть у чаті особисті дані. Шрифти завантажуються з Google Fonts.</p></section>
 <section class="section"><h2>Обмеження прототипу</h2><ul><li>Акаунт існує лише в цьому браузері й не переноситься на інші пристрої.</li><li>Пошта не підтверджується листом.</li><li>Пауза після невдалих спроб не зупинить того, хто скопіював дані з пристрою: тут захищає лише надійний пароль.</li><li>Якщо очистити дані браузера, акаунт зникне.</li><li>Права ресторану й модератора перевіряються в браузері. Справжній сервіс потребує сервера.</li><li>Шифрування не захистить від шкідливої програми чи розширення браузера, поки акаунт відкритий.</li></ul></section>`});
