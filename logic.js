// Pure functions: parsing, shopping maths, timeline and clash checks. No DOM, no database.
const UNITS = {g:'g',gram:'g',grams:'g',kg:'kg',ml:'ml',l:'l',litre:'l',litres:'l',liter:'l',liters:'l',
 tsp:'tsp',teaspoon:'tsp',teaspoons:'tsp',tbsp:'tbsp',tbs:'tbsp',tablespoon:'tbsp',tablespoons:'tbsp',
 cup:'cup',cups:'cup',oz:'oz',ounce:'oz',ounces:'oz',lb:'lb',lbs:'lb',pound:'lb',pounds:'lb',
 can:'can',cans:'can',tin:'can',tins:'can',jar:'jar',jars:'jar',bunch:'bunch',bunches:'bunch',
 clove:'clove',cloves:'clove',pinch:'pinch',sprig:'sprig',sprigs:'sprig',packet:'packet',packets:'packet',pack:'packet'};
const AISLES = ['Fruit & veg','Bakery','Dairy, eggs & chilled','Frozen','Pantry','Herbs & spices','Drinks','Other'];
const AISLE_RULES = [
 ['Frozen',/frozen|ice ?cream/],
 ['Pantry',/\boil\b|vinegar|molasses|tahini|paste|stock|passata|coconut (milk|cream)|peanut butter|\bcan(ned)?\b|chickpea|lentil|dried (fruit|apricot|fig|date|cranberr)|olives/],
 ['Herbs & spices',/cumin|paprika|cinnamon|sumac|za'?atar|turmeric|cardamom|nutmeg|dried |ground |flakes|\bsalt\b|black pepper|peppercorn|spice|dukkah|saffron|vanilla/],
 ['Dairy, eggs & chilled',/milk|butter\b|cream|cheese|halloumi|brie|feta|stracciatella|burrata|parmesan|yogh?urt|\beggs?\b|hummus/],
 ['Bakery',/bread|pita|baguette|sourdough|cracker|pastry/],
 ['Fruit & veg',/lemon|lime|orange|garlic|onion|shallot|carrot|pumpkin|broccoli|potato|sprout|eggplant|capsicum|tomato|cucumber|parsley|coriander|mint|basil|dill|chive|thyme|rosemary|pomegranate|cherr|peach|nectarine|plum|apricot|chilli|ginger|lettuce|rocket|kale|herb|zucchini|avocado|apple|berr/],
 ['Drinks',/wine|juice|soda|tonic|sparkling/],
 ['Pantry',/flour|sugar|honey|nut|almond|pistachio|walnut|seed|rice|chocolate|cocoa|olive|halva|syrup|water|yeast|baking|couscous|quinoa/]];
const guessAisle = n => (AISLE_RULES.find(([,r]) => r.test(n.toLowerCase())) || ['Other'])[0];

const FRAC = {'½':.5,'⅓':1/3,'⅔':2/3,'¼':.25,'¾':.75,'⅛':.125,'⅜':.375,'⅝':.625,'⅞':.875};
function toNum(s){
  return s.trim().split(/\s+/).reduce((t,p)=>{
    if(p.includes('/')){const [a,b]=p.split('/');return t+a/b}
    return t+parseFloat(p.replace(',','.'))},0);
}
function parseLine(line){
  let s=line.replace(/^[\s•*▢\-–]+/,'')
    .replace(/(\d+)?\s*([½⅓⅔¼¾⅛⅜⅝⅞])/g,(m,d,f)=>' '+String((+d||0)+FRAC[f])).trim()
    .replace(/^(\d{1,3}),(\d{3})\b/,'$1$2');
  let qty=null,unit='',note='',m;
  // "2 x 400g cans chickpeas"
  if((m=s.match(/^(\d+)(?:\s*[x×]\s*|\s+)(\d+(?:\.\d+)?)\s*(g|ml|kg|l)\b\s*(cans?\b|tins?\b|jars?\b|packets?\b)?\s*(.*)$/i))){
    qty=+m[1];unit=m[4]?UNITS[m[4].toLowerCase()]:'packet';const [item,...rest]=m[5].split(',');s=[`${item.trim()} (${m[2]}${m[3].toLowerCase()})`,...rest].join(',');
  } else {
    const N='(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?)';
    m=s.match(new RegExp(`^(${N})(?:\\s*(?:-|–|to\\b)\\s*(${N}))?\\s*`));
    if(m){qty=toNum(m[2]||m[1]);s=s.slice(m[0].length)}   // ranges use the upper amount
    const u=s.match(/^([a-zA-Z]+)\.?(?=\s|$)/);
    if(u&&qty!==null&&UNITS[u[1].toLowerCase()]){unit=UNITS[u[1].toLowerCase()];s=s.slice(u[0].length).trim().replace(/^of\s+/i,'')}
  }
  const c=s.search(/,(?![^(]*\))/);
  if(c>0){note=s.slice(c+1).trim();s=s.slice(0,c)}
  return {qty,unit,name:s.trim(),note,aisle:unit==='can'?'Pantry':guessAisle(s)};
}
const keyName = n => n.toLowerCase().replace(/\s+/g,' ').trim()
  .replace(/(tomato|potato)es$/,'$1').replace(/berries$/,'berry').replace(/cherries$/,'cherry')
  .replace(/(lemon|lime|orange|onion|carrot|egg|eggplant|clove|shallot|apple|peach|nectarine|plum|cucumber|capsicum|chickpea)s$/,'$1');
// Only metric weight and volume are converted. Spoons and cups stay separate (tbsp sizes differ by country).
const base = (q,u) => u==='kg'?[q*1000,'g']:u==='l'?[q*1000,'ml']:[q,u];
const round = q => Math.round(q*100)/100;
function fmtAmount(q,u){
  if(u==='g'&&q>=1000)return round(q/1000)+' kg';
  if(u==='ml'&&q>=1000)return round(q/1000)+' l';
  return (round(q)+' '+u).trim();
}
function shoppingList(menu,dishes){
  const map=new Map();
  for(const md of menu){
    const d=dishes.find(x=>x.id===md.dish_id); if(!d||+md.servings<=0)continue;
    const f=md.servings/(d.serves||1);
    for(const i of d.ingredients){
      if(!i.name)continue;
      const k=keyName(i.name);
      if(!map.has(k))map.set(k,{key:k,name:i.name,aisle:i.aisle||guessAisle(i.name),amounts:{},unspecified:false,uses:new Set()});
      const e=map.get(k); e.uses.add(d.name);
      if(i.qty===null||i.qty===''||i.qty===undefined)e.unspecified=true;
      else{const [q,u]=base(i.qty*f,(i.unit||'').trim().toLowerCase());e.amounts[u]=(e.amounts[u]||0)+q}
    }
  }
  return [...map.values()].map(e=>{
    const a=Object.entries(e.amounts).map(([u,q])=>fmtAmount(q,u));
    if(e.unspecified)a.push(a.length?'extra':'as needed');
    return {...e,amount:a.join(' + '),uses:[...e.uses]};
  }).sort((a,b)=>a.name.localeCompare(b.name));
}
// Times are minutes from midnight on the event day (negative = earlier days).
const SLOTS={Morning:540,'Any time':720,Afternoon:840,Evening:1080};
const hm = t => {const [h,m]=(t||'18:00').split(':').map(Number);return h*60+m};
function timeline(ev,menu,dishes){
  const out=[];
  for(const md of menu){
    const d=dishes.find(x=>x.id===md.dish_id); if(!d)continue;
    const sit=ev.sittings.find(s=>s.id===md.sitting_id)||ev.sittings[0]||{name:'Meal',time:'18:00'};
    for(const s of d.steps){
      const ahead=s.when==='ahead';
      const start=ahead?-(+s.days||0)*1440+(SLOTS[s.slot]??720):hm(sit.time)-(+s.before||0);
      out.push({id:md.id+'|'+s.id,dish:d.name,title:s.title,ahead,slot:s.slot,start,end:start+(+s.mins||0),
        day:Math.floor(start/1440),span:ahead?Math.max(1,+s.span||1):1,mins:+s.mins||0,equipment:ahead?'':(s.equipment||''),temp:+s.temp||null,sitting:sit.name});
    }
  }
  return out.sort((a,b)=>a.start-b.start||a.dish.localeCompare(b.dish));
}
// Ovens within 10°C of each other can share. Other equipment: one job per unit. Shelf space isn't checked.
function clashes(ev,tasks){
  const res=[],seen=new Set();
  const timed=tasks.filter(t=>t.equipment&&t.mins>0);
  for(const t of timed){
    const name=t.equipment.toLowerCase();
    const have=ev.equipment.filter(e=>e.name.trim().toLowerCase()===name).reduce((n,e)=>n+(+e.count||0),0);
    const live=timed.filter(o=>o.equipment===t.equipment&&o.start<=t.start&&o.end>t.start);
    let need=live.length;
    if(/\boven\b/i.test(t.equipment)){
      const temps=live.map(o=>o.temp).filter(x=>x).sort((a,b)=>a-b);let g=0,low=-999;
      for(const x of temps)if(x-low>10){g++;low=x}
      need=Math.max(g,1);
    }
    const k=t.equipment+'@'+t.start;
    if(need>have&&!seen.has(k)){seen.add(k);res.push({at:t.start,equipment:t.equipment,need,have,
      jobs:live.map(o=>o.dish+(o.temp?` (${o.temp}°C)`:''))})}
  }
  return res;
}
function dietCheck(ev,dish){
  const vegan=['Vegetarian','Dairy-free','Egg-free'];
  return ev.dietary.map(p=>{
    const missing=(p.needs||[]).filter(n=>!dish.suits.includes(n)&&!(dish.suits.includes('Vegan')&&vegan.includes(n)));
    const avoid=(p.avoid||'').split(',').map(a=>a.trim().toLowerCase()).filter(Boolean);
    const hay=[dish.name,...dish.ingredients.map(i=>i.name+' '+(i.note||''))].join(' | ').toLowerCase();
    const found=avoid.filter(a=>hay.includes(a));
    return {who:p.who,ok:!missing.length&&!found.length,missing,found,unchecked:avoid.length>0&&!dish.ingredients.length};
  });
}
// Planner columns: at least the week before, stretched to fit any earlier or later job.
function planRange(tasks,extra=0){
  return {first:Math.min(-6,...tasks.map(t=>t.day))-extra,last:Math.max(0,...tasks.map(t=>t.day))};
}
// Stack jobs for one dish so bars that share a day don't overlap. Multi-day jobs stop at the event day.
function layoutLanes(tasks,last){
  const ends=[],items=[...tasks].sort((a,b)=>a.start-b.start).map(t=>{
    const from=t.day,to=Math.max(from,Math.min(from+t.span-1,from<=0?0:last));
    let lane=ends.findIndex(end=>end<from);if(lane<0)lane=ends.length;
    ends[lane]=to;return {...t,from,to,lane}});
  return {items,count:ends.length};
}
// Move a job to another day. An on-the-day job keeps its timing if it's moved back.
function moveStep(s,day){
  if(!s||day>0)return s;
  if(s.when==='ahead'&&day===-(+s.days||0))return s;
  if(s.when==='day'&&day===0)return s;
  if(day<0){if(s.when==='day'){s.wasDay=true;s.when='ahead'}s.days=-day}
  else if(s.wasDay){s.when='day';delete s.wasDay}
  else{s.when='ahead';s.days=0}
  return s;
}
if(typeof module!=='undefined')module.exports={planRange,layoutLanes,moveStep,fmtAmount,parseLine,shoppingList,timeline,clashes,dietCheck,keyName,guessAisle};
