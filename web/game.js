const $ = selector => document.querySelector(selector);
const app = $('#app'), modal = $('dialog'), bank = Object.values(questions);
const cats = Object.keys(labels);
const levels = ['Random','Primer','Foundation','Collegiate','Honors','Scholar'];
const symbols = 'earth landmark flask-conical sun moon-star brain scroll-text feather palette drama gamepad-2 clapperboard music newspaper shirt cooking-pot trophy medal languages radio'.split(' ');
const esc = str => String(str).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon = (name,size=19) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const button = (act,label,cl='subtle',attrs='') => `<button type="button" data-action="${act}" class="${cl}" ${attrs}>${label}</button>`;
const option = (key,v,label,cl='option') => button(key+' '+v,label,cl,'aria-pressed="'+(state.setup[key]===v)+'"');
const key = 'scholar-trivia:offline:v1';
let state = {setup:{mode:'exam',length:10,level:0,cats:[]},seen:[],ledger:[],session:null};
let volatile = false;
try {
  const data = JSON.parse(localStorage.getItem(key));
  if(data?.setup && Array.isArray(data.seen) && Array.isArray(data.ledger)) state = data;
  if(state.session && !questions[state.session.id]) state.session = null;
} catch { volatile=true; }
const seen = new Set(state.seen.filter(id=>questions[id]));
function save(){
  state.seen = [...seen];
  try {localStorage.setItem(key,JSON.stringify(state));}
  catch {volatile=true;}
}
function shuffle(items){
  const a = [...items];
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
function normalize(s){
  return s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’']/g,'').replace(/&/g,' and ')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/^(?:the|a|an) /,'').replace(/^st /,'saint ')
    .replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|twenty|hundred)\b/g,
      w=>({zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,twenty:20,hundred:100})[w]).replaceAll(' ','');
}
function near(a,b){
  if(a===b) return true;
  if(/\d/.test(a+b)||b.length<5||Math.abs(a.length-b.length)>1) return false;
  let i=0;
  while(a[i]===b[i]) i++;
  if(a.length===b.length) return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2));
  return a.length>b.length ? a.slice(i+1)===b.slice(i) : b.slice(i+1)===a.slice(i);
}
function grade(q,response){
  const a=normalize(response);
  return !!a && !q.wrong.some(x=>normalize(x)===a) && [q.a,...q.aliases].some(x=>near(a,normalize(x)));
}
function pool(){
  const s=state.setup;
  return bank.filter(q=>(!s.level || q.level===s.level)&&(!s.cats.length || s.cats.includes(q.cat)));
}
const unseen = list=>list.filter(q=>!seen.has(q.id));
const tally = rows=>rows.reduce((sum,r)=>{
  sum.total++;sum.correct+=Number(r.ok);sum.points+=r.points;sum.possible+=r.level;
  sum.help+=Number(r.help);sum.helpCorrect+=Number(r.help && r.ok);
  return sum;
},{total:0,correct:0,points:0,possible:0,help:0,helpCorrect:0});
const title = s=>s.mode==='exam'?'Examination':'Endless practice';
const stamp = ms=>new Date(ms).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
let view='home', selected=[], detail=0;
$('#brand').innerHTML=icon('book-open',32)+'Scholar Trivia';
function draw(){
  const now = state.session?'game':view;
  $('nav').innerHTML=state.session ? button('end','End session') :
    [['home','graduation-cap','Play'],['ledger','notebook-text','Ledger'],['bank','library-big','Bank']].map(([page,i,t])=>button(page,icon(i)+t,'',now===page?'aria-current="page"':'')).join('');
  app.innerHTML=({home,game,ledger,results,bank:library})[now]()+
    (volatile?'<p class="stage" role="alert">Storage unavailable. This session may not survive a reload.</p>':'');
  if($('canvas')) landscape();
  if(now==='game' && $('input') && !matchMedia('(pointer:coarse)').matches) $('input').focus({preventScroll:true});
}
function go(where){
  view=where;
  save();
  app.focus({preventScroll:true});
  draw();
  window.scrollTo(0,0);
}
function banner(heading,body){
  return `<section class="banner"><canvas aria-hidden="true"></canvas><div class="bannerInner"><h1>${heading}</h1><p>${body}</p></div></section>`;
}
function home(){
  const s=state.setup, left=unseen(pool()).length;
  const selectedNames=s.cats.map(k=>labels[k]);
  const subject=selectedNames.length>3?s.cats.length+' disciplines':selectedNames.join(', ')||'All disciplines';
  return banner('New game','Type your answer for full credit, or reveal four choices for half the points.')+
  `<div class="stage"><section class="panel">
  <div class="grid two"><div><h3>Format</h3><div class="choices">
    ${option('mode','exam',icon('flag')+'Examination')}${option('mode','practice',icon('infinity')+'Practice')}
  </div></div><div>${s.mode==='exam'?'<h3>Questions</h3><div class="choices">'+[10,20,30].map(n=>option('length',n,n)).join('')+'</div>':
  '<h3>Endless practice</h3><p style="margin-top:12px">End whenever you like. Your score goes in the ledger.</p>'}</div></div>
  <hr class="rule"><div class="line"><h3>Difficulty</h3><span class="value">${s.level?'Level '+s.level+' of 5':'Mix all levels'}</span></div>
  <div class="grid levels">${[1,2,3,4,5,0].map(i=>option('level',i,(i?'<b>'+i+'</b>':icon('shuffle',22))+levels[i],'tile')).join('')}</div>
  <hr class="rule"><h3>Disciplines</h3>
  ${button('subjects',icon('layers',23)+'<span>'+esc(subject)+'</span><small>'+(s.cats.length||cats.length)+' of '+cats.length+'</small>'+icon('chevron-right'),'subject')}
  </section><div class="action"><small class="meta">${icon('book-open')}${left} unseen question${left===1?'':'s'} in this selection</small>
  ${button('start',(s.mode==='exam'?'Start game':'Start practice')+icon('arrow-right'),'primary')}</div></div>`;
}
function promptBox(heading,info,cta,id){
  modal.innerHTML=`<h2 id="dialogTitle">${heading}</h2><p>${info}</p><div class="action">${button('cancel','Cancel')}${button(id,cta,'primary')}</div>`;
  modal.showModal();
}
function subjects(){
  const offset=modal.scrollTop;
  modal.innerHTML=`<div class="line"><h2 id="dialogTitle">Disciplines</h2>${button('cancel',icon('x'),'subtle','aria-label="Close"')}</div>
    <div class="toolbar">${button('all','All disciplines','subtle','aria-pressed="'+(!selected.length)+'"')}<small>${selected.length?selected.length+' selected':'All selected'}</small></div>
    <div class="grid">${cats.map((k,i)=>button('cat '+k,icon(symbols[i])+'<span>'+esc(labels[k])+'</span>'+(selected.includes(k)?icon('check',16):''),'chip','aria-pressed="'+selected.includes(k)+'"')).join('')}</div>
    <div class="action">${button('cancel','Cancel')}${button('apply','Apply selection','primary')}</div>`;
  if(!modal.open)modal.showModal();
  modal.scrollTop=offset;
}
function next(){
  const s=state.session;
  const available=unseen(pool());
  // Cross-category prompts sometimes ask for the same answer. Space them
  // apart without excluding questions from a narrow selection.
  const recent=new Set([...seen].slice(-30).map(id=>normalize(questions[id].a)));
  const fresh=available.filter(q=>!recent.has(normalize(q.a)));
  const choices=fresh.length ? fresh : available;
  if(!choices.length){
    if(s) {s.waiting=true;go('game');}
    else promptBox('All questions seen','You’ve seen every question in this selection. Start a new cycle for this selection only? Your ledger stays intact.','Start new cycle','cycle');
    return;
  }
  const round=s||{records:[],setup:structuredClone(state.setup)};
  state.session=round;
  const last=round.records.at(-1);
  const categories=[...new Set(choices.map(q=>q.cat))];
  const cat=shuffle(categories.filter(k=>categories.length===1||k!==last?.cat))[0];
  const same=choices.filter(q=>q.cat===cat);
  const weighted=[1,2,2,2,3,3,3,3,4,4,4,5].filter(n=>same.some(q=>q.level===n));
  const level=shuffle(weighted)[0];
  const pick=shuffle(same.filter(q=>q.level===level && q.id!==last?.id))[0]||shuffle(same)[0];
  Object.assign(round,{id:pick.id,choices:null,answered:false,waiting:false});
  seen.add(pick.id);
  go('game');
}
function finish(){
  const s=state.session;
  state.session=null;
  if(!s.records.length){go('home');return;}
  state.ledger.unshift({date:Date.now(),setup:s.setup,records:s.records});
  state.ledger.length=Math.min(50,state.ledger.length);
  detail=0;go('results');
}
function answer(response,skip=false){
  const s=state.session;
  if(!s||s.answered||s.waiting||(!skip&&!response.trim())) return;
  const q=questions[s.id],help=!!s.choices;
  const ok=!skip && (help?response===q.a:grade(q,response));
  s.records.push({id:q.id,cat:q.cat,level:q.level,ok,help,response:response.trim(),points:ok?q.level/(help?2:1):0});
  s.answered=true;
  go('game');
}
function stats(rows){
  const t=tally(rows);
  return '<div class="stats">'+[[t.correct+' / '+t.total,'Correct'],[t.points+' / '+t.possible,'Points'],[t.help,'Assisted']].map(([v,k])=>'<div><strong>'+v+'</strong><small>'+k+'</small></div>').join('')+'</div>';
}
function explanation(q){
  return q.explanation ? '<p class="explanation">'+esc(q.explanation)+'</p>' : '';
}
function game(){
  const s=state.session,q=questions[s.id],r=s.records.at(-1);
  const fixed=s.setup.mode==='exam',n=s.records.length;
  if(s.waiting)return `<section class="stage narrow"><h2>Selection complete</h2>${stats(s.records)}<p>You’ve seen every matching question. Continue with a new cycle, or finish and save your result.</p><div class="action">${button('finish','Finish session')}${button('cycle','Continue with repeats','primary')}</div></section>`;
  const last=fixed&&n>=s.setup.length;
  let content='';
  if(s.answered)content=`<div role="status" class="notice ${r.ok?'':'miss'}">
    <div class="line"><strong>${r.ok?'Correct':r.response?'Incorrect':'Skipped'}</strong><b>+${r.points} / ${r.level} pts</b></div>
    ${!r.ok&&r.response?'<p>Your answer: '+esc(r.response)+'</p>':''}<p>Answer: <b>${esc(q.a)}</b></p>${explanation(q)}
    </div><div class="action"><small>${r.help?'Four choices · half credit':'Free recall · full credit'}</small>${button(last?'finish':'next',(last?'See results':'Next question')+icon('arrow-right'),'primary')}</div>`;
  else if(s.choices)content=`<div class="grid">${s.choices.map((x,i)=>button('pick '+i,'<i>'+('ABCD'[i])+'</i>'+esc(x),'answer')).join('')}</div>
    <div class="line" style="margin-top:12px"><small>Half credit · ${q.level/2} points available</small>${button('skip','Skip '+icon('skip-forward',15))}</div>`;
  else content=`<form><input type="text" aria-label="Your answer" placeholder="Your answer" maxlength="160" required autocomplete="off" autocorrect="off" spellcheck="false"><button class="primary">Submit ${icon('arrow-right')}</button></form>
    <div class="line" style="margin-top:12px">${button('reveal',icon('eye')+'Show 4 choices · half credit')}${button('skip','Skip '+icon('skip-forward',15))}</div>`;
  return `<div class="stage narrow"><div class="line"><h3>${title(s.setup)}</h3><small>Question ${n+Number(!s.answered)}${fixed?' of '+s.setup.length:''}</small></div>
  ${stats(s.records)}<section class="panel"><div class="line"><b class="eyebrow">${esc(labels[q.cat])}</b><small>Level ${q.level} · ${levels[q.level]}</small></div>
  <h2 class="question">${esc(q.q)}</h2>${content}</section></div>`;
}
function ledger(){
  return banner('Ledger','Your last 50 completed sessions on this device.')+`<div class="stage"><section class="panel">
  ${state.ledger.length?state.ledger.map((s,i)=>{
    const t=tally(s.records);
    return button('review '+i,`<span><b>${title(s.setup)} · ${levels[s.setup.level]}</b><small>${stamp(s.date)}</small></span><span>${t.correct}/${t.total} correct<small>${t.points}/${t.possible} points</small></span>${icon('chevron-right')}`,'row');
  }).join(''):'<h3>No sessions yet</h3><p>Finish a game or practice session to record your score.</p>'}
  </section><div class="action">${button('home','New game '+icon('arrow-right'),'primary')}${state.ledger.length?button('erase','Clear ledger'):''}</div></div>`;
}
function results(){
  const s=state.ledger[detail],t=tally(s.records);
  return `<div class="stage narrow"><div class="toolbar">${button('ledger',icon('arrow-left')+'Ledger')}<small>${stamp(s.date)}</small></div>
  <section class="panel"><h2>${title(s.setup)} results</h2>${stats(s.records)}
  <p>Free recall: ${t.correct-t.helpCorrect}/${t.total-t.help} correct · Four choices: ${t.helpCorrect}/${t.help} correct</p>
  <div class="action">${button('home','Change settings')}${button('again','Play again '+icon('arrow-right'),'primary')}</div></section>
  <h3 style="margin-top:26px">Answer review</h3>
  ${s.records.map(r=>{const q=questions[r.id];return q?`<div class="review"><div class="line"><small>${esc(labels[q.cat])} · Level ${r.level}${r.help?' · Assisted':''}</small><b>${r.points}/${r.level} pts</b></div>
    <p>${esc(q.q)}</p><b>${r.ok?'✓ ':''}${esc(q.a)}</b>${r.ok?'':'<small>'+(r.response?'You answered: '+esc(r.response) :'Skipped')+'</small>'}${explanation(q)}</div>`:''}).join('')}</div>`;
}
function library(){
  return banner('Question bank',bank.length+' questions across '+cats.length+' disciplines, saved for offline play.')+
    `<div class="stage"><div class="toolbar"><h3>${seen.size} of ${bank.length} seen</h3>${button('reset',icon('rotate-ccw',15)+'Reset seen')}</div>
    <section class="panel">${cats.map((k,i)=>{
      const items=bank.filter(x=>x.cat===k);
      return `<details class="row"><summary>${esc(labels[k])} · ${items.length-unseen(items).length}/${items.length} seen</summary>
      <div style="padding:12px"><small>Unseen questions</small>${levels.slice(1).map((name,n)=>{
        const atLevel=items.filter(x=>x.level===n+1);
        return `<div class="line"><span>${n+1} · ${name}</span><span>${unseen(atLevel).length} / ${atLevel.length}</span></div>`;
      }).join('')}${button('focus '+k,'Practice this discipline '+icon('arrow-right'))}</div></details>`;
    }).join('')}</section><p style="margin-top:16px">Progress stays in this browser. Clearing site data erases it.</p></div>`;
}
document.addEventListener('submit',e=>{
  e.preventDefault();
  if(!state.session?.choices) answer($('input').value);
});
document.addEventListener('click',e=>{
  const node=e.target.closest('button[data-action]');
  if(!node)return;
  const [a,v]=node.dataset.action.split(' ');
  const s=state.session,c=state.setup;
  if(modal.open && !modal.contains(node))return;
  if(['cancel','apply','cycle','finish','clearLedger','clearSeen'].includes(a))modal.close();
  if(['home','ledger','bank'].includes(a))go(a);
  if(['length','level','mode'].includes(a)){
    c[a]=a==='mode'?v:Number(v);
    save();draw();document.querySelector('[data-action="'+a+' '+v+'"]').focus({preventScroll:true});
  }
  if(a==='subjects'){selected=[...c.cats];modal.scrollTop=0;subjects();}
  if(a==='cat'||a==='all'){
    selected=a==='all'?[]:selected.includes(v)?selected.filter(k=>k!==v):[...selected,v];
    if(selected.length===cats.length)selected=[];
    subjects();modal.querySelector('[data-action="'+node.dataset.action+'"]').focus({preventScroll:true});
  }
  if(a==='apply'){c.cats=selected;save();draw();$('[data-action=subjects]').focus({preventScroll:true});}
  if(a==='focus'){c.cats=[v];c.mode='practice';c.level=0;go('home');}
  if(a==='start'||a==='next')next();
  if(a==='reveal'&&s&&!s.answered&&!s.choices){
    const q=questions[s.id];s.choices=shuffle([q.a,...q.wrong]);save();draw();$('.answer').focus();
  }
  if(a==='pick'&&s?.choices)answer(s.choices[Number(v)]);
  if(a==='skip')answer('',true);
  if(a==='end')promptBox('End session?',s.records.length?'Save your answered questions in the ledger and return to your results?':'Leave this question and return to setup?','End session','finish');
  if(a==='finish')finish();
  if(a==='cycle'){pool().forEach(q=>seen.delete(q.id));next();}
  if(a==='again'){state.setup=structuredClone(state.ledger[detail].setup);go('home');next();}
  if(a==='review'){detail=Number(v);go('results');}
  if(a==='erase')promptBox('Clear ledger?','This removes your saved scores and answer reviews. Your seen questions will stay marked.','Clear ledger','clearLedger');
  if(a==='clearLedger'){state.ledger=[];go('ledger');}
  if(a==='reset')promptBox('Reset question history?','All questions will be available again. Your ledger will stay intact.','Reset seen','clearSeen');
  if(a==='clearSeen'){seen.clear();go('bank');}
});

// A seeded landscape drawn locally so the banner needs no remote image.
function landscape(){
  const canvas=$('canvas');
  if(!canvas)return;
  const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(2,devicePixelRatio);
  canvas.width=w*d;canvas.height=h*d;
  const ctx=canvas.getContext('2d');
  ctx.scale(d,d);
  let seed=7319;
  function rand(){seed=seed*16807%2147483647;return seed/2147483647;}
  const scale=Math.min(1.4,w/1030),right=w*.5+Math.min(w*.31,342);
  const sx=x=>right+x*scale;
  const sky=ctx.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#e5e6d6');sky.addColorStop(1,'#ffefc8');
  ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#e8b660';
  ctx.beginPath();ctx.arc(sx(-44),h*.42,Math.min(54*scale,h*.29),0,7);ctx.fill();
  for(let i=0;i<120;i++){
    ctx.fillStyle='rgba(255,255,244,.45)';
    ctx.fillRect(sx(rand()*630-460),h*rand()*.67,rand()*126*scale,rand()*1.4);
  }
  function pine(x,y,size){
    ctx.beginPath();ctx.moveTo(x,y-size);
    for(const side of [-1,1]){
      for(let b=1;b<=9;b++){
        const p=side===-1?b:10-b;
        const z=size*p/10;
        const width=z*(.12+rand()*.1)*side;
        ctx.lineTo(x+width*(side<0?.35:1),y-size+z);
        ctx.lineTo(x+width*(side<0?1:.35),y-size+z+size*.08*(-side));
      }
      if(side<0)ctx.lineTo(x,y+size*.05);
    }
    ctx.fill();
  }
  const ridges=[
    [.55,'#c7c9af',.12],[.63,'#9caf9a',.16],[.75,'#779482',.12],[.84,'#466e60',.10],[.98,'#204c41',.13]
  ];
  ridges.forEach(([base,color,amp],i)=>{
    let noise=0;
    ctx.fillStyle=color;
    for(let x=0;x<w+2;x++){
      const u=(x-right)/scale;
      noise=noise*.95+rand()-.5;
      const y=h*(base+amp*(Math.sin(u/88+i*2.15)+.55*Math.cos(u/47+i)+.23*Math.sin(u/21+3*i)+.10*Math.sin(u/9+i))-.20*Math.max(0,Math.min(1,u/170)))+noise*1.6;
      ctx.fillRect(x,y,1.2,h);
      if(i>1&&rand()<.38)pine(x,y+2,5+rand()*(i-1)*7*scale);
    }
    if(i===4)for(let j=0;j<62;j++){
      const u=rand()*310+10;pine(sx(u),h+5,(.11+.47*rand()+.13*Math.sin(u/18))*h);
    }
  });
  ctx.strokeStyle='#3b5645';ctx.lineWidth=1.4;
  for(const [u,y,b] of [[-205,.28,10],[-178,.22,7],[-151,.32,6],[-226,.34,5]]){
    const x=sx(u),yy=y*h;ctx.beginPath();ctx.moveTo(x-b,yy-3);ctx.quadraticCurveTo(x-3,yy-3,x,yy+2);ctx.quadraticCurveTo(x+2,yy-2,x+b,yy-4);ctx.stroke();
  }
  const mist=ctx.createLinearGradient(0,0,w,0);
  mist.addColorStop(0,'#f4f0e2');mist.addColorStop(w<650?.50:.36,'#f4f0e2');mist.addColorStop(w<650?.82:.69,'#f4f0e200');
  ctx.fillStyle=mist;ctx.fillRect(0,0,w,h);
  for(let i=0;i<w*h*.18;i++){
    ctx.fillStyle=rand()>.5?'#ffffff18':'#3b38200d';ctx.fillRect(rand()*w,rand()*h,1,1);
  }
}
let timer;
window.addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(landscape,100);});
if(location.protocol!=='file:'){
  for(const [rel,href] of [['manifest','./app.webmanifest'],['icon','./mark.svg']]){
    const link=document.createElement('link');link.rel=rel;link.href=href;document.head.append(link);
  }
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
draw();
