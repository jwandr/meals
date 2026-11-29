const TABLES=['events','dishes','menu_dishes','shop_state','task_state','pantry'];
const DIETS=['Vegetarian','Vegan','Gluten-free','Dairy-free','Nut-free','Egg-free','Sesame-free'];
const COURSES=['Snacks & starters','Mains','Sides','Desserts','Drinks'];
const cfg=window.MP_CONFIG||{}, cloud=!!(cfg.supabaseUrl&&cfg.supabaseAnonKey);
let sb=null, DB=Object.fromEntries(TABLES.map(t=>[t,[]]));
let view={page:'home',id:null,tab:'menu'}, earlier=0, lastCourse='Mains', lastSitting='';
const $=s=>document.querySelector(s), app=$('#app'), dlg=$('#dlg');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>crypto.randomUUID();
const safeLink=u=>/^https?:\/\//i.test(u||'')?u:'';
const opts=(list,sel)=>list.map(o=>{const [v,l]=Array.isArray(o)?o:[o,o];return `<option value="${esc(v)}" ${String(v)===String(sel)?'selected':''}>${esc(l)}</option>`}).join('');

/* ---------- storage: Supabase, or this browser when not configured ---------- */
function saveLocal(){try{localStorage.setItem('tableplan',JSON.stringify(DB))}catch(e){alert('This browser could not save. Export a backup from Data.')}}
async function loadAll(){
  if(!cloud){try{Object.assign(DB,JSON.parse(localStorage.getItem('tableplan')||'{}'))}catch(e){}return}
  await Promise.all(TABLES.map(async t=>{
    let rows=[],from=0;
    while(true){const {data,error}=await sb.from('mp_'+t).select('*').order('id').range(from,from+999);
      if(error)throw error;rows.push(...data);if(data.length<1000)break;from+=1000}
    DB[t]=rows}));
}
function fail(e){alert('Could not save: '+e.message);throw e}
async function put(t,row){
  if(cloud){const {error}=await sb.from('mp_'+t).upsert(row);if(error)fail(error)}
  const i=DB[t].findIndex(r=>r.id===row.id); i<0?DB[t].push(row):DB[t][i]=row;
  if(!cloud)saveLocal();
}
async function del(t,id){
  if(cloud){const {error}=await sb.from('mp_'+t).delete().eq('id',id);if(error)fail(error)}
  DB[t]=DB[t].filter(r=>r.id!==id);
  // mirror the database cascades
  if(t==='events')for(const c of ['menu_dishes','shop_state','task_state'])DB[c]=DB[c].filter(r=>r.event_id!==id);
  if(t==='dishes')DB.menu_dishes=DB.menu_dishes.filter(r=>r.dish_id!==id);
  if(!cloud)saveLocal();
}
const ev=()=>DB.events.find(e=>e.id===view.id);
const menuOf=id=>DB.menu_dishes.filter(m=>m.event_id===id).sort((a,b)=>a.position-b.position);
const dish=id=>DB.dishes.find(d=>d.id===id);

/* ---------- pages ---------- */
function render(){
  const p={home:pageHome,event:pageEvent,library:pageLibrary,pantry:pagePantry,settings:pageSettings}[view.page];
  app.classList.toggle('wide',view.page==='event'&&view.tab==='plan');
  const oldScroll=$('.gantt')?.scrollLeft;
  app.innerHTML=(cloud?'':'<p class="mut noprint">Local mode: saved in this browser only. See the README to connect Supabase.</p>')+p();
  const g=$('.gantt');
  if(g){if(oldScroll!==undefined)g.scrollLeft=oldScroll;
    else{const jobs=[...g.querySelectorAll('.job')];if(jobs.length)g.scrollLeft=Math.min(...jobs.map(j=>j.offsetLeft))-g.querySelector('.gl').offsetWidth-6}}
}
const fmtDate=d=>d?new Date(d+'T12:00').toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short',year:'numeric'}):'No date yet';
function pageHome(){
  const list=[...DB.events].sort((a,b)=>(b.event_date||'9999').localeCompare(a.event_date||'9999'));
  return `<h1>Your menus</h1><button class="p" data-a="newEvent">New menu</button>`+
  (list.length?list.map(e=>`<div class="card row mid"><div class="grow"><b>${esc(e.name)}</b><div class="mut">${fmtDate(e.event_date)} · ${e.guests} guests · ${menuOf(e.id).length} dishes</div></div><button data-a="open" data-id="${e.id}">Open</button><button data-a="copyEvent" data-id="${e.id}">Duplicate</button></div>`).join('')
  :'<div class="card">Start with <b>New menu</b>. Set guests, serving times and equipment, then paste in your dish ideas.</div>');
}
function pageEvent(){
  const e=ev(); if(!e){view.page='home';return pageHome()}
  const tabs=[['setup','Setup'],['menu','Menu'],['plan','Planner'],['shop','Shopping'],['time','Timeline']];
  return `<h1>${esc(e.name)}</h1><div class="mut">${fmtDate(e.event_date)} · ${e.guests} guests</div><nav>${tabs.map(([k,l])=>`<button data-a="tab" data-id="${k}" class="${view.tab===k?'on':''}">${l}</button>`).join('')}</nav>`+
  {setup:tabSetup,menu:tabMenu,plan:tabPlan,shop:tabShop,time:tabTime}[view.tab](e);
}
function tabSetup(e){
  return `<div class="card row">
  <label class="grow">Menu name<input data-ev="name" value="${esc(e.name)}"></label>
  <label>Date<input type="date" data-ev="event_date" value="${esc(e.event_date||'')}"></label>
  <label>Guests<input class="n" type="number" min="1" data-ev="guests" value="${e.guests}"></label></div>
  <p class="mut">Changing guests doesn't change servings you've already set. <button data-a="allServings">Set every dish to ${e.guests} servings</button></p>
  <h2>Serving times</h2><p class="mut">One for a sit-down dinner, or several for grazing, mains and dessert.</p>
  ${e.sittings.map((s,i)=>`<div class="row" style="margin:6px 0"><input class="grow" data-list="sittings" data-i="${i}" data-f="name" value="${esc(s.name)}" aria-label="Serving name"><input type="time" data-list="sittings" data-i="${i}" data-f="time" value="${esc(s.time)}" aria-label="Serving time"><button class="x" data-a="rm" data-list="sittings" data-id="${i}" aria-label="Remove">✕</button></div>`).join('')}
  <button data-a="add" data-id="sittings">Add serving time</button>
  <h2>Dietary needs</h2><p class="mut">Add a person or group. "Avoid" takes comma-separated words, such as dislikes or allergens.</p>
  ${e.dietary.map((p,i)=>`<div class="card"><div class="row"><label class="grow">Who<input data-list="dietary" data-i="${i}" data-f="who" value="${esc(p.who)}"></label><label class="grow">Avoid<input data-list="dietary" data-i="${i}" data-f="avoid" value="${esc(p.avoid||'')}"></label><button class="x" data-a="rm" data-list="dietary" data-id="${i}" aria-label="Remove">✕</button></div><div class="row mid" style="margin-top:8px">${DIETS.map(n=>`<label class="in"><input type="checkbox" data-need="${i}" value="${n}" ${p.needs.includes(n)?'checked':''}>${n}</label>`).join('')}</div></div>`).join('')}
  <button data-a="add" data-id="dietary">Add dietary need</button>
  <h2>Equipment available</h2><p class="mut">Used to flag clashes. Change this for each menu. Include the word "oven" in oven names.</p>
  ${e.equipment.map((q,i)=>`<div class="row" style="margin:6px 0"><input class="grow" data-list="equipment" data-i="${i}" data-f="name" value="${esc(q.name)}" aria-label="Equipment"><input class="n" type="number" min="0" data-list="equipment" data-i="${i}" data-f="count" value="${q.count}" aria-label="How many"><button class="x" data-a="rm" data-list="equipment" data-id="${i}" aria-label="Remove">✕</button></div>`).join('')}
  <button data-a="add" data-id="equipment">Add equipment</button>
  <h2>Notes</h2><textarea data-ev="notes">${esc(e.notes)}</textarea>
  <p><button data-a="delEvent">Delete this menu</button></p>`;
}
function tabMenu(e){
  const menu=menuOf(e.id), sits=e.sittings.map(s=>[s.id,s.name]);
  let h=`<details class="card" ${menu.length?'':'open'}><summary><b>Add dishes</b></summary>
  <p class="mut">One per line, a course at a time. Recipes can come later.</p><textarea id="bulk"></textarea>
  <div class="row"><label>Course<select id="bcourse">${opts(COURSES,lastCourse)}</select></label><label>Serving time<select id="bsit">${opts(sits,lastSitting)}</select></label><button class="p" data-a="bulk">Add</button></div>
  ${DB.dishes.length?`<div class="row" style="margin-top:12px"><label class="grow">Or reuse a saved dish (uses the course and time above)<select id="reuse">${opts([...DB.dishes].sort((a,b)=>a.name.localeCompare(b.name)).map(d=>[d.id,d.name]))}</select></label><button data-a="reuse">Attach</button></div>`:''}</details>`;
  if(menu.length){
    const n=menu.filter(m=>{const d=dish(m.dish_id);return d&&!d.ingredients.length}).length;
    if(n)h+=`<p class="card warn">${n} dish${n>1?'es have':' has'} no ingredients yet, so the shopping list is incomplete.</p>`;
    if(e.dietary.length)h+=`<h3>What each person can eat</h3>`+e.dietary.map((p,i)=>{
      const per=e.sittings.map(s=>{const ds=menu.filter(m=>m.sitting_id===s.id).map(m=>dish(m.dish_id)).filter(Boolean);if(!ds.length)return null;
        const ok=ds.filter(d=>{const r=dietCheck(e,d)[i];return r.ok&&!r.unchecked}).length;return `${esc(s.name)}: ${ok} of ${ds.length} dishes`}).filter(Boolean);
      return `<div class="card"><b>${esc(p.who)}</b><div class="mut">${per.join(' · ')}</div></div>`}).join('')+'<p class="mut">Based on your tags and ingredient names. For allergies, always check labels and recipes yourself.</p>';
  }
  for(const c of COURSES){
    const items=menu.filter(m=>m.course===c); if(!items.length)continue;
    h+=`<h2>${c}</h2>`+items.map(m=>{const d=dish(m.dish_id); if(!d)return '';
      const flags=dietCheck(e,d).filter(r=>!r.ok||r.unchecked).map(r=>`${esc(r.who)}: ${[r.found.length?'contains '+esc(r.found.join(', ')):'',r.missing.length?'not tagged '+r.missing.join(', '):'',r.unchecked?'ingredients not checked':''].filter(Boolean).join('; ')}`);
      return `<div class="card"><div class="row mid">${thumb(d,'thumb')}<div class="grow"><b>${esc(d.name)}</b> ${safeLink(d.url)?`<a href="${esc(d.url)}" target="_blank" rel="noopener">Source ↗</a>`:''}</div>${hasRecipe(d)?`<button data-a="recipe" data-id="${m.id}">View recipe</button>`:''}<button data-a="edit" data-id="${d.id}">Plan dish</button></div>
      <div class="mut">${d.ingredients.length?`Ingredients: ${d.ingredients.length}`:'Needs ingredients'} · ${d.steps.length?`Prep steps: ${d.steps.length}`:'No prep steps'}${safeLink(d.url)?'':' · No recipe link'}</div>
      <div class="row" style="margin-top:6px"><label>Servings<input class="n" type="number" min="0" data-md="servings" data-id="${m.id}" value="${m.servings}"></label><label>Course<select data-md="course" data-id="${m.id}">${opts(COURSES,m.course)}</select></label><label>Serve at<select data-md="sitting_id" data-id="${m.id}">${opts(e.sittings.map(s=>[s.id,s.name+' '+s.time]),m.sitting_id)}</select></label><button class="x" data-a="detach" data-id="${m.id}">Remove</button></div>
      ${flags.length?`<div class="card warn mut">${flags.join('<br>')}</div>`:''}</div>`}).join('');
  }
  return h;
}
function shopRows(e){
  return shoppingList(menuOf(e.id),DB.dishes).map(i=>{
    const saved=DB.shop_state.find(s=>s.id===e.id+'|'+i.key);
    const staple=DB.pantry.some(p=>keyName(p.name)===i.key);
    let state=saved?saved.state:(staple?'check':'buy'), changed=false;
    if(saved&&saved.state!=='buy'&&saved.amount!==i.amount){changed=true;state='check'}
    return {...i,state,changed,was:saved?.amount};
  });
}
function tabShop(e){
  const rows=shopRows(e);
  const missing=menuOf(e.id).map(m=>dish(m.dish_id)).filter(d=>d&&!d.ingredients.length);
  const warn=missing.length?`<p class="card warn">Not on this list yet: ${esc(missing.map(d=>d.name).join(', '))}</p>`:'';
  if(!rows.length)return warn+'<div class="card">Add ingredients to your dishes and the combined list appears here.</div>';
  const groups=[['check','Check the cupboard'],['buy','To buy'],['have','Already have'],['bought','Bought']];
  return warn+`<div class="row"><button class="p" data-a="copyList">Copy shopping list</button><button data-a="print">Print</button></div>
  <p class="mut">Amounts are scaled to each dish's servings. Round up when you shop.</p>`+groups.map(([k,l])=>{
    const g=rows.filter(r=>r.state===k); if(!g.length)return '';
    return `<h2>${l} (${g.length})</h2>`+AISLES.map(a=>{const x=g.filter(r=>r.aisle===a);if(!x.length)return '';
      return `<h3>${a}</h3>`+x.map(r=>`<div class="card row mid ${r.changed?'warn':''}"><div class="grow"><b>${esc(r.name)}</b>: ${esc(r.amount)}<div class="mut">${esc(r.uses.join(', '))}${r.changed?`<br>Amount changed since you ticked it (was ${esc(r.was)})`:''}</div></div>
      ${[['buy','Buy'],['have','Have'],['bought','Bought']].map(([s,t])=>`<button data-a="shop" data-id="${esc(r.key)}" data-s="${s}" class="${r.state===s?'on':''}">${t}</button>`).join('')}</div>`).join('')}).join('')}).join('');
}
const clock=m=>{const t=((m%1440)+1440)%1440,h=Math.floor(t/60);return `${h%12||12}:${String(t%60).padStart(2,'0')} ${h<12?'am':'pm'}`};
function dayLabel(e,day){
  const rel=day===0?'On the day':day===-1?'1 day before':day<0?-day+' days before':'After the day';
  if(!e.event_date)return rel;
  const d=new Date(e.event_date+'T12:00');d.setDate(d.getDate()+day);
  return rel+' · '+d.toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'short'});
}
function tabTime(e){
  const menu=menuOf(e.id), tasks=timeline(e,menu,DB.dishes);
  const none=menu.map(m=>dish(m.dish_id)).filter(d=>d&&!d.steps.length);
  const warn=none.length?`<p class="card warn">Not in the timeline yet: ${esc(none.map(d=>d.name).join(', '))}</p>`:'';
  if(!tasks.length)return warn+'<div class="card">Open a dish with <b>Plan dish</b> and add prep steps. They are ordered here automatically.</div>';
  let h='<button data-a="print">Print</button>';
  h+=clashes(e,tasks).map(c=>`<div class="card bad"><b>Clash at ${clock(c.at)}, ${esc(dayLabel(e,Math.floor(c.at/1440)))}:</b> ${esc(c.equipment)} needs ${c.need}, you have ${c.have}.<div class="mut">${esc(c.jobs.join(', '))}</div></div>`).join('')+warn;
  let day=null;
  for(const t of tasks){
    if(t.day!==day){day=t.day;h+=`<h2>${esc(dayLabel(e,day))}</h2>`}
    const done=DB.task_state.find(s=>s.id===t.id)?.done;
    h+=`<label class="card task"><input type="checkbox" data-task="${t.id}" ${done?'checked':''}><span class="${done?'done':''}"><b>${t.ahead?esc(t.slot):clock(t.start)}</b> · ${esc(t.title)}<br><span class="mut">${esc(t.dish)}${t.mins?` · ${t.mins} min`:''}${t.equipment?' · '+esc(t.equipment):''}${t.temp?' '+t.temp+'°C':''}${t.ahead?'':' · for '+esc(t.sitting)}</span></span></label>`;
  }
  return h;
}
function pageLibrary(){
  return `<h1>Saved dishes</h1><p class="mut">Each dish keeps its link, ingredients and steps, ready to attach to another menu.</p>`+
  [...DB.dishes].sort((a,b)=>a.name.localeCompare(b.name)).map(d=>{const used=DB.menu_dishes.filter(m=>m.dish_id===d.id).length;
    return `<div class="card row mid">${thumb(d,'thumb')}<div class="grow"><b>${esc(d.name)}</b><div class="mut">Used on menus: ${used}</div></div><button data-a="edit" data-id="${d.id}">Edit</button><button class="x" data-a="delDish" data-id="${d.id}">Delete</button></div>`}).join('');
}
function pagePantry(){
  return `<h1>Pantry staples</h1><p class="mut">Things you usually have. They show under "Check the cupboard" instead of "To buy". Use the same name as the ingredient.</p>
  <textarea id="pan" placeholder="olive oil&#10;salt&#10;ground cumin"></textarea><button class="p" data-a="addPantry">Add</button>`+
  [...DB.pantry].sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<div class="card row mid"><span class="grow">${esc(p.name)}</span><button class="x" data-a="delPantry" data-id="${p.id}" aria-label="Remove">✕</button></div>`).join('');
}
function pageSettings(){
  return `<h1>Data</h1><div class="card"><p>${cloud?'Connected to Supabase.':'Local mode.'}</p><div class="row mid"><button data-a="export">Export backup</button><label>Import a backup (adds to or updates what's here)<input type="file" id="imp" accept=".json"></label>${cloud?'<button data-a="signout">Sign out</button>':''}</div></div>`;
}

/* ---------- planner (gantt) ---------- */
const thumb=(d,cls)=>safeLink(d.image)?`<img class="${cls}" src="${esc(d.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:'';
const hasRecipe=d=>!!(d.method?.length||d.ingredients.length||safeLink(d.image));
function tabPlan(e){
  const menu=menuOf(e.id);
  if(!menu.length)return '<div class="card">Add dishes on the <b>Menu</b> tab first.</div>';
  const tasks=timeline(e,menu,DB.dishes);
  const {first,last}=planRange(tasks,earlier);
  const days=Array.from({length:last-first+1},(_,i)=>first+i);
  const date=n=>{if(!e.event_date)return null;const d=new Date(e.event_date+'T12:00');d.setDate(d.getDate()+n);return d};
  const head=n=>{const d=date(n),rel=n===0?'The day':n<0?`${-n} day${n===-1?'':'s'} before`:'After';
    return `<div class="gh ${n===0?'dday':''}"><b>${d?d.toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short'}):rel}</b>${d?`<span>${rel}</span>`:''}</div>`};
  const cols=`min-width:calc(var(--label) + ${days.length*112+78}px);grid-template-columns:var(--label) ${days.map(n=>n===0?'minmax(0,1.7fr)':'minmax(0,1fr)').join(' ')}`;
  let h=`<div class="row noprint"><button data-a="earlier">Show earlier days</button>${earlier?'<button data-a="fewer">Hide extra days</button>':''}<button data-a="print">Print</button></div>
  <p class="mut noprint">Press ＋ to add a job. Press a job to edit it, tick it off or open the recipe. With a mouse, you can drag a job to another day.</p>`;
  h+=clashes(e,tasks).map(c=>`<div class="card bad">Clash at ${clock(c.at)}, ${esc(dayLabel(e,Math.floor(c.at/1440)))}: ${esc(c.equipment)} needs ${c.need}, you have ${c.have} (${esc(c.jobs.join(', '))})</div>`).join('');
  h+=`<div class="gantt"><div class="grow-r" style="${cols}"><div class="gl gh"><b>Dish</b></div>${days.map(head).join('')}</div>`;
  for(const c of COURSES){
    const items=menu.filter(m=>m.course===c);if(!items.length)continue;
    h+=`<div class="gcourse" style="${cols.split(';')[0]}"><span>${c}</span></div>`;
    for(const m of items){
      const d=dish(m.dish_id);if(!d)continue;
      const lanes=layoutLanes(tasks.filter(t=>t.id.startsWith(m.id+'|')),last);
      const rows=Math.max(1,lanes.count);
      h+=`<div class="grow-r" style="${cols};grid-template-rows:repeat(${rows},auto) auto">
      <div class="gl" style="grid-area:1/1/${rows+2}/2">${thumb(d,'gthumb')}<button class="link" data-a="recipe" data-id="${m.id}">${esc(d.name)}</button>${safeLink(d.url)?`<a class="mut" href="${esc(d.url)}" target="_blank" rel="noopener">Source ↗</a>`:''}</div>`+
      days.map((n,i)=>`<div class="gc ${n===0?'dday':''}" data-day="${n}" data-md="${m.id}" style="grid-area:1/${i+2}/${rows+2}/${i+3}"></div><button class="add noprint" data-a="newJob" data-id="${m.id}" data-day="${n}" aria-label="Add job for ${esc(d.name)}" style="grid-area:${rows+1}/${i+2}">＋</button>`).join('')+
      lanes.items.map(t=>{const done=DB.task_state.find(s=>s.id===t.id)?.done;
        return `<button class="job ${t.ahead?'':'onday'} ${done?'done':''}" draggable="true" data-a="job" data-id="${t.id}" style="grid-area:${t.lane+1}/${t.from-first+2}/${t.lane+2}/${t.to-first+3}"><b>${t.ahead?esc(t.slot):clock(t.start)}</b> ${esc(t.title)}</button>`}).join('')+`</div>`;
    }
  }
  return h+`<div class="gend" style="${cols}"></div></div>`;
}

/* ---------- recipe view ---------- */
const dur=m=>m>=60?`${Math.floor(m/60)} h${m%60?' '+m%60+' min':''}`:m+' min';
const methodList=lines=>{let h='',open=false;for(const l of lines){
  if(l.endsWith(':')&&l.length<80){if(open){h+='</ol>';open=false}h+=`<h4>${esc(l.slice(0,-1))}</h4>`}
  else{if(!open){h+='<ol>';open=true}h+=`<li>${esc(l)}</li>`}}return h+(open?'</ol>':'')};
function showRecipe(mdId){
  const md=DB.menu_dishes.find(m=>m.id===mdId),d=dish(md.dish_id),f=md.servings/(d.serves||1);
  const times=Object.entries(d.times||{}).filter(([,v])=>v).map(([k,v])=>`${k[0].toUpperCase()+k.slice(1)}: ${dur(v)}`);
  mode='view';
  dlg.innerHTML=`<div class="row"><h2 class="grow" style="margin:0">${esc(d.name)}</h2><button data-a="close">Close</button></div>
  ${thumb(d,'hero')}
  <p class="mut">${[`Scaled for ${md.servings} servings (recipe serves ${d.serves})`,...times].map(esc).join(' · ')}</p>
  <div class="row">${safeLink(d.url)?`<a class="btn" href="${esc(d.url)}" target="_blank" rel="noopener">Original recipe ↗</a>`:''}<button data-a="edit" data-id="${d.id}">Plan dish</button></div>
  <h3>Ingredients</h3>${d.ingredients.length?`<ul>${d.ingredients.map(i=>`<li>${i.qty===null||i.qty===''?'':esc(fmtAmount(i.qty*f,i.unit||''))+' '}${esc(i.name)}${i.note?', '+esc(i.note):''}</li>`).join('')}</ul>`:'<p class="mut">None yet.</p>'}
  <h3>Method</h3>${d.method?.length?methodList(d.method)+(f!==1?'<p class="mut">Quantities, tin sizes and times written in the method are for the original recipe.</p>':''):'<p class="mut">None yet.</p>'}
  ${d.notes?`<h3>Notes</h3><p style="white-space:pre-wrap">${esc(d.notes)}</p>`:''}`;
  if(!dlg.open)dlg.showModal();dlg.scrollTop=0;
}

/* ---------- dish editor ---------- */
let draft=null, mode='edit', job=null;
const stepDefault=()=>({id:uid(),title:'',when:'day',days:1,slot:'Afternoon',before:60,mins:30,equipment:'',temp:''});
function stepCard(s,i,eqNames,removable){
  return `<div class="card"><div class="row"><label class="grow">Job<input data-step="${i}" data-f="title" value="${esc(s.title)}"></label>${removable?`<button class="x" data-a="rmStep" data-id="${i}" aria-label="Remove">✕</button>`:''}</div><div class="row" style="margin-top:8px"><label>When<select data-step="${i}" data-f="when">${opts([['ahead','Make ahead'],['day','On the day']],s.when)}</select></label>
  ${s.when==='ahead'?`<label>Days before<input class="n" type="number" min="0" data-step="${i}" data-f="days" value="${s.days}"></label><label>Time of day<select data-step="${i}" data-f="slot">${opts(Object.keys(SLOTS),s.slot)}</select></label><label>Spread over (days)<input class="n" type="number" min="1" data-step="${i}" data-f="span" value="${s.span||1}"></label>`:`<label>Start (min before)<input class="n" type="number" data-step="${i}" data-f="before" value="${s.before}"></label>`}
  <label>Takes (min)<input class="n" type="number" min="0" data-step="${i}" data-f="mins" value="${s.mins}"></label>
  ${s.when==='day'?`<label>Uses<select data-step="${i}" data-f="equipment">${opts([['','Nothing special'],...[...new Set([...eqNames,'Oven','Stovetop burner','Air fryer','BBQ',s.equipment].filter(Boolean))].map(n=>[n,n])],s.equipment)}</select></label><label>°C<input class="n" type="number" data-step="${i}" data-f="temp" value="${s.temp}"></label>`:''}</div></div>`;
}
const equipmentNames=()=>[...new Set(DB.events.flatMap(e=>e.equipment.map(q=>q.name)))];
/* one job, edited from the planner */
function jobEditor(){
  const i=draft.steps.findIndex(s=>s.id===job.stepId),d=draft;
  const key=job.mdId+'|'+job.stepId,done=DB.task_state.find(s=>s.id===key)?.done;
  const shared=new Set(DB.menu_dishes.filter(m=>m.dish_id===d.id).map(m=>m.event_id)).size;
  dlg.innerHTML=`<h2 style="margin-top:0">${job.isNew?'New job':'Prep job'}: ${esc(d.name)}</h2>
  ${hasRecipe(d)?`<button data-a="recipe" data-id="${job.mdId}">View recipe</button> `:''}${safeLink(d.url)?`<a class="btn" href="${esc(d.url)}" target="_blank" rel="noopener">Original recipe ↗</a>`:''}
  ${stepCard(d.steps[i],i,equipmentNames(),false)}
  ${d.method?.length?`<details class="card"><summary>Recipe method</summary>${methodList(d.method)}</details>`:''}
  ${shared>1?'<p class="card warn">This dish is on more than one menu. Changes to its jobs apply to all of them.</p>':''}
  <div class="row"><button class="p" data-a="saveJob">Save</button><button data-a="close">Cancel</button>${job.isNew?'':`<button data-a="toggleJob">${done?'Mark not done':'Mark done'}</button><button data-a="deleteJob">Delete job</button>`}</div>`;
}
function editor(){
  const d=draft, eqNames=equipmentNames();
  dlg.innerHTML=`<h2 style="margin-top:0">Plan dish</h2>
  <div class="row"><label class="grow">Name<input data-d="name" value="${esc(d.name)}"></label><label>Recipe serves<input class="n" type="number" min="1" step="any" data-d="serves" value="${d.serves}"></label></div>
  <div class="row" style="margin-top:8px"><label class="grow">Recipe link<input type="url" data-d="url" value="${esc(d.url)}" placeholder="https://"></label><button data-a="openLink">Open ↗</button><button class="p" data-a="import">Get recipe from link</button></div>
  <p class="mut" id="impmsg" role="status"></p>
  <div class="row"><label class="grow">Photo link<input type="url" data-d="image" value="${esc(d.image||'')}" placeholder="https://"></label></div>
  ${thumb(d,'hero')}
  <div class="row mid">${DIETS.map(n=>`<label class="in"><input type="checkbox" data-suit value="${n}" ${d.suits.includes(n)?'checked':''}>${n}</label>`).join('')}</div>
  <h3>Ingredients</h3><textarea id="paste" placeholder="Paste ingredient lines, one per line, e.g.&#10;2 x 400g cans chickpeas, drained&#10;1 ½ tbsp tahini"></textarea>
  <div class="row"><button data-a="parse">Add pasted ingredients</button><button data-a="ready">Buying it ready-made</button></div>
  <p class="mut">Check amounts after adding. Each row: amount, unit, ingredient, note, aisle.</p>
  ${d.ingredients.map((x,i)=>`<div class="ing"><input type="number" step="any" min="0" data-ing="${i}" data-f="qty" value="${x.qty===null?'':Math.round(x.qty*1000)/1000}" aria-label="Amount" placeholder="Amount"><input data-ing="${i}" data-f="unit" value="${esc(x.unit)}" aria-label="Unit" placeholder="Unit"><input data-ing="${i}" data-f="name" value="${esc(x.name)}" aria-label="Ingredient" placeholder="Ingredient"><input data-ing="${i}" data-f="note" value="${esc(x.note)}" aria-label="Note" placeholder="Note"><select data-ing="${i}" data-f="aisle" aria-label="Aisle">${opts(AISLES,x.aisle)}</select><button class="x" data-a="rmIng" data-id="${i}" aria-label="Remove">✕</button></div>`).join('')}
  <button data-a="addIng">Add ingredient</button>
  <h3>Method</h3><textarea id="method" data-d="methodText" style="min-height:160px" placeholder="One step per line. Filled in when you get a recipe from a link.">${esc((d.method||[]).join('\n'))}</textarea>
  <h3>Prep and cooking jobs (for the planner)</h3><p class="mut">Make-ahead jobs use days before. On-the-day jobs start a number of minutes before serving: a 45 min roast that rests 15 min starts 60 before.</p>
  ${d.steps.map((s,i)=>stepCard(s,i,eqNames,true)).join('')}
  <button data-a="addStep">Add step</button>
  <h3>Notes</h3><textarea data-d="notes">${esc(d.notes)}</textarea>
  <p class="mut">Changes to a dish apply to every menu that uses it.</p>
  <div class="row"><button class="p" data-a="saveDish">Save</button><button data-a="close">Cancel</button><button data-a="variant">Save as a new copy</button></div>`;
}
function redraw(){const y=dlg.scrollTop,p=$('#paste')?.value;if(mode==='job'){jobEditor();dlg.scrollTop=y;return}editor();if(p)$('#paste').value=p;dlg.scrollTop=y}
const addLines=t=>t.split('\n').map(l=>l.trim()).filter(l=>l&&!l.endsWith(':')).forEach(l=>draft.ingredients.push({id:uid(),...parseLine(l)}));

/* ---------- actions ---------- */
async function attach(eventId,dishId,course,sitting){
  await put('menu_dishes',{id:uid(),event_id:eventId,dish_id:dishId,course,sitting_id:sitting,servings:DB.events.find(e=>e.id===eventId).guests,position:Date.now()});
}
const pick=()=>{lastCourse=$('#bcourse').value;lastSitting=$('#bsit').value;return [lastCourse,lastSitting]};
const A={
  home(){view={page:'home'}},library(){view={page:'library'}},pantry(){view={page:'pantry'}},settings(){view={page:'settings'}},
  open(id){view={page:'event',id,tab:'menu'}},tab(id){view.tab=id},print(){window.print();return false},
  async newEvent(){const e={id:uid(),name:'New menu',event_date:null,guests:6,sittings:[{id:uid(),name:'Dinner',time:'18:00'}],dietary:[],equipment:[{id:uid(),name:'Oven',count:1},{id:uid(),name:'Stovetop burner',count:4}],notes:''};await put('events',e);view={page:'event',id:e.id,tab:'setup'}},
  async copyEvent(id){const o=DB.events.find(e=>e.id===id),e={...structuredClone(o),id:uid(),name:o.name+' (copy)',event_date:null};delete e.created_at;await put('events',e);
    for(const m of menuOf(id))await put('menu_dishes',{...m,id:uid(),event_id:e.id});view={page:'event',id:e.id,tab:'setup'}},
  async delEvent(){if(confirm('Delete this menu? Saved dishes are kept.')){await del('events',view.id);view={page:'home'}}},
  async add(list){const e=structuredClone(ev());e[list].push({sittings:{id:uid(),name:'New serving',time:'18:00'},dietary:{id:uid(),who:'Guest',needs:[],avoid:''},equipment:{id:uid(),name:'Air fryer',count:1}}[list]);await put('events',e)},
  async rm(i,el){const e=structuredClone(ev()),l=el.dataset.list;if(l==='sittings'&&e.sittings.length===1){alert('Keep at least one serving time.');return}
    const [gone]=e[l].splice(+i,1);await put('events',e);
    if(l==='sittings')for(const m of menuOf(e.id).filter(m=>m.sitting_id===gone.id))await put('menu_dishes',{...m,sitting_id:e.sittings[0].id})},
  async allServings(){for(const m of menuOf(view.id))await put('menu_dishes',{...m,servings:ev().guests})},
  async bulk(){const names=$('#bulk').value.split('\n').map(s=>s.replace(/^\s*(\d+[.)]|[•*\-])\s*/,'').trim()).filter(Boolean),[c,s]=pick();
    for(const name of names){const d={id:uid(),name,url:'',image:'',method:[],times:{},serves:4,suits:[],ingredients:[],steps:[],notes:''};await put('dishes',d);await attach(view.id,d.id,c,s)}},
  async reuse(){const [c,s]=pick();await attach(view.id,$('#reuse').value,c,s)},
  async detach(id){await del('menu_dishes',id)},
  edit(id){mode='edit';draft=structuredClone(dish(id));editor();if(!dlg.open)dlg.showModal();dlg.scrollTop=0;return false},
  recipe(id){showRecipe(id);return false},
  earlier(){earlier+=7},fewer(){earlier=0},
  job(id){openJob(...id.split('|'));return false},
  newJob(mdId,el){const day=+el.dataset.day,s={...stepDefault(),id:uid()};
    if(day<0){s.when='ahead';s.days=-day}else if(day>0){s.when='day';s.before=-day*1440}
    openJob(mdId,s.id,s);return false},
  async saveJob(){const s=draft.steps.find(x=>x.id===job.stepId);if(!s.title.trim()){alert('Give the job a name.');return false}
    await saveSteps(draft.id,steps=>{const i=steps.findIndex(x=>x.id===s.id);i<0?steps.push(s):steps[i]=s});dlg.close()},
  async deleteJob(){if(!confirm('Delete this job?'))return false;await saveSteps(draft.id,steps=>{const i=steps.findIndex(x=>x.id===job.stepId);if(i>=0)steps.splice(i,1)});dlg.close()},
  async toggleJob(){const id=job.mdId+'|'+job.stepId;await put('task_state',{id,event_id:view.id,done:!DB.task_state.find(s=>s.id===id)?.done});dlg.close()},
  close(){dlg.close();return false},
  openLink(){const u=safeLink(draft.url.trim());u?window.open(u,'_blank','noopener'):alert('Add a link starting with https://');return false},
  parse(){addLines($('#paste').value);$('#paste').value='';redraw();return false},
  ready(){draft.ingredients.push({id:uid(),qty:null,unit:'',name:draft.name,note:'ready-made',aisle:guessAisle(draft.name)});redraw();return false},
  addIng(){draft.ingredients.push({id:uid(),qty:null,unit:'',name:'',note:'',aisle:'Other'});redraw();return false},
  rmIng(i){draft.ingredients.splice(+i,1);redraw();return false},
  addStep(){draft.steps.push(stepDefault());redraw();return false},
  rmStep(i){draft.steps.splice(+i,1);redraw();return false},
  async import(){const msg=$('#impmsg'),url=(draft.url||'').trim(),target=draft;
    if(!/^https:\/\//i.test(url)){msg.textContent='Add a recipe link starting with https:// first.';return false}
    if(!cloud){msg.textContent='Getting a recipe from a link needs Supabase connected and the import-recipe function deployed (see README). For now, paste the ingredients, method and photo link.';return false}
    msg.textContent='Getting the recipe…';
    const {data,error}=await sb.functions.invoke('import-recipe',{body:{url}});
    if(draft!==target||!dlg.open||mode!=='edit')return false;
    if(error||data?.error){msg.textContent=(data?.error||await importError(error))+' You can paste the details below.';return false}
    if((draft.ingredients.length||draft.method?.length)&&!confirm('Replace the current recipe details with the imported ones?')){msg.textContent='';return false}
    const missing=applyImport(data);redraw();
    $('#impmsg').textContent=missing.length?`Imported, but the page didn't supply: ${missing.join(', ')}. Add anything you need below, then Save.`:'Recipe imported. Check the amounts and "Recipe serves", then Save.';return false},
  async saveDish(){await saveDraft();dlg.close()},
  async variant(){const original=dish(draft.id);draft.id=uid();delete draft.created_at;if(draft.name===original.name)draft.name+=' (copy)';await saveDraft();dlg.close();alert('Copy saved under Dishes. Attach it from any menu.')},
  async delDish(id){if(confirm('Delete this dish? It will be removed from every menu.'))await del('dishes',id)},
  async shop(key,el){const row=shopRows(ev()).find(r=>r.key===key);await put('shop_state',{id:view.id+'|'+key,event_id:view.id,state:el.dataset.s,amount:row.amount})},
  async copyList(){const rows=shopRows(ev()).filter(r=>r.state==='buy'||r.state==='check');
    const text=AISLES.map(a=>{const x=rows.filter(r=>r.aisle===a);return x.length?a.toUpperCase()+'\n'+x.map(r=>`- ${r.name}: ${r.amount}${r.state==='check'?' (check cupboard)':''}`).join('\n'):''}).filter(Boolean).join('\n\n');
    try{await navigator.clipboard.writeText(text);alert('Copied.')}catch(e){prompt('Copy your list:',text)}return false},
  async addPantry(){for(const name of $('#pan').value.split('\n').map(s=>s.trim()).filter(Boolean))if(!DB.pantry.some(p=>keyName(p.name)===keyName(name)))await put('pantry',{id:uid(),name})},
  async delPantry(id){await del('pantry',id)},
  export(){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(DB,null,1)],{type:'application/json'}));a.download='table-plan-backup.json';a.click();return false},
  async signout(){await sb.auth.signOut();location.reload()}
};
// Show what Supabase or the function actually said, with the status code.
async function importError(error){
  const res=error?.context;let why='';
  try{const body=await res.clone().json();why=body.error||body.message||body.msg||''}catch(e){}
  return `Import failed${res?.status?` (${res.status})`:''}: ${why||error?.message||'unknown error'}.`;
}
// Only replaces what the page actually supplied. Returns the names of anything missing.
function applyImport(data){
  const missing=[];
  if(data.ingredients?.length){draft.ingredients=[];addLines(data.ingredients.join('\n'))}else missing.push('ingredients');
  if(data.method?.length){draft.method=data.method;draft.methodText=undefined}else missing.push('method');
  if(data.image)draft.image=data.image;else missing.push('photo');
  if(data.serves)draft.serves=data.serves;else missing.push('number of servings');
  draft.times=data.times||{};
  return missing;
}
function openJob(mdId,stepId,newStep){
  mode='job';job={mdId,stepId,isNew:!!newStep};
  draft=structuredClone(dish(DB.menu_dishes.find(m=>m.id===mdId).dish_id));
  if(newStep)draft.steps.push(newStep);
  jobEditor();if(!dlg.open)dlg.showModal();dlg.scrollTop=0;
}
async function saveSteps(dishId,change){const d=structuredClone(dish(dishId));change(d.steps);await put('dishes',d)}
async function saveDraft(){
  const {methodText,...d}=draft;
  if(methodText!==undefined)d.method=methodText.split('\n').map(l=>l.trim()).filter(Boolean);
  d.method=d.method||[];d.image=(d.image||'').trim();d.times=d.times||{};
  d.serves=+d.serves>0?+d.serves:1;d.name=d.name.trim()||'Untitled dish';d.url=(d.url||'').trim();
  d.ingredients=d.ingredients.filter(i=>i.name.trim());d.steps=d.steps.filter(s=>s.title.trim());
  await put('dishes',d);
}
let busy=false;
document.addEventListener('click',async e=>{
  const el=e.target.closest('[data-a]');if(!el||busy)return;busy=true;
  try{const r=await A[el.dataset.a](el.dataset.id,el);if(r!==false)render()}catch(err){console.error(err)}finally{busy=false}
});
dlg.addEventListener('input',e=>{
  const t=e.target,ds=t.dataset;
  if(ds.d)draft[ds.d]=t.value;
  if(ds.ing!==undefined){const x=draft.ingredients[ds.ing];x[ds.f]=ds.f==='qty'?(t.value===''?null:+t.value):t.value;
    if(ds.f==='name'&&x.aisle==='Other'){x.aisle=guessAisle(t.value);t.parentNode.querySelector('select').value=x.aisle}}
  if(ds.step!==undefined)draft.steps[ds.step][ds.f]=t.value;
  if(ds.suit!==undefined)draft.suits=[...dlg.querySelectorAll('[data-suit]:checked')].map(c=>c.value);
});
dlg.addEventListener('change',e=>{if(e.target.dataset.f==='when'||e.target.dataset.d==='image'){
  if(e.target.dataset.f==='when')redraw();
  else{dlg.querySelector('.hero')?.remove();e.target.closest('.row').insertAdjacentHTML('afterend',thumb(draft,'hero'))}}});
// drag a job to another day (mouse only; touch users edit the job instead)
let dragged=null;
app.addEventListener('dragstart',e=>{const j=e.target.closest?.('.job');if(!j)return;dragged=j.dataset.id;e.dataTransfer.setData('text/plain',dragged);setTimeout(()=>{if(dragged)app.classList.add('dragging')})});
const dropCell=e=>{const c=e.target.closest?.('.gc, button.add');return c&&dragged?.startsWith((c.dataset.md||c.dataset.id)+'|')?c:null};
app.addEventListener('dragend',()=>{dragged=null;app.classList.remove('dragging')});
app.addEventListener('dragover',e=>{if(dropCell(e))e.preventDefault()});
app.addEventListener('drop',async e=>{
  const c=dropCell(e);if(!c)return;e.preventDefault();
  const [mdId,stepId]=dragged.split('|'),dishId=DB.menu_dishes.find(m=>m.id===mdId).dish_id;
  app.classList.remove('dragging');dragged=null;
  try{await saveSteps(dishId,steps=>moveStep(steps.find(s=>s.id===stepId),+c.dataset.day));render()}catch(err){console.error(err)}
});
app.addEventListener('change',async e=>{
  const t=e.target,ds=t.dataset;
  try{
    if(ds.ev){const v=ds.ev==='guests'?Math.max(1,parseInt(t.value)||1):ds.ev==='event_date'?(t.value||null):t.value;await put('events',{...ev(),[ds.ev]:v});
      // Only the heading and button labels depend on these; redraw after focus has moved.
      if(ds.ev!=='notes')setTimeout(()=>{if(!app.contains(document.activeElement)||document.activeElement===t)render()},200)}
    else if(ds.list){const x=structuredClone(ev());x[ds.list][ds.i][ds.f]=ds.f==='count'?+t.value:t.value;await put('events',x)}
    else if(ds.need!==undefined){const x=structuredClone(ev());x.dietary[ds.need].needs=[...app.querySelectorAll(`[data-need="${ds.need}"]:checked`)].map(c=>c.value);await put('events',x)}
    else if(ds.md){await put('menu_dishes',{...DB.menu_dishes.find(m=>m.id===ds.id),[ds.md]:ds.md==='servings'?Math.max(0,+t.value||0):t.value});render()}
    else if(ds.task){await put('task_state',{id:ds.task,event_id:view.id,done:t.checked});render()}
    else if(t.id==='imp'){const data=JSON.parse(await t.files[0].text());
      for(const tb of TABLES)for(const row of data[tb]||[])await put(tb,row);alert('Backup imported.');render()}
  }catch(err){console.error(err);alert('That did not work: '+err.message)}
});

/* ---------- start ---------- */
function signIn(msg=''){
  app.innerHTML=`<div class="card"><h2 style="margin-top:0">Sign in</h2><form id="login" class="row"><label class="grow">Email<input type="email" name="email" required></label><label class="grow">Password<input type="password" name="password" required></label><button class="p">Sign in</button></form><p class="mut">${esc(msg)}</p></div>`;
  $('#login').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const {error}=await sb.auth.signInWithPassword({email:f.get('email'),password:f.get('password')});error?signIn(error.message):start()};
}
async function start(){
  try{
    if(cloud){
      if(!sb){const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');sb=createClient(cfg.supabaseUrl,cfg.supabaseAnonKey)}
      const {data}=await sb.auth.getSession();if(!data.session)return signIn();
      const {data:ok,error}=await sb.rpc('mp_is_member');if(error)throw error;
      if(!ok){await sb.auth.signOut();return signIn('This email is not in mp_members yet.')}
    }
    await loadAll();render();
  }catch(e){app.textContent='Could not load: '+e.message}
}
start();
