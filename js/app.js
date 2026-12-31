const SET_NAMES=Object.keys(SETS).concat(MY);
const DEF_SETTINGS={sound:true,bgm:false,autoSpeak:false,notify:false,diff:'normal',goal:10,theme:'auto'};
const DIFF={easy:{hp:7,speed:0.7,spawn:1.25,max:4,label:'쉬움'},normal:{hp:5,speed:1,spawn:1,max:5,label:'보통'},hard:{hp:3,speed:1.35,spawn:0.8,max:6,label:'어려움'}};
const DIFF_KEYS=['easy','normal','hard'];
const GOALS=[5,10,20];
const THEMES=['auto','light','dark'];
const LIST_STEP=60;
const WEEK='일월화수목금토';

const $=id=>document.getElementById(id);
const tabs=document.querySelectorAll('#nav button');
const segBtns=document.querySelectorAll('#seg button');
const sections={study:$('tab-study'),game:$('tab-game'),words:$('tab-words'),stats:$('tab-stats'),settings:$('tab-settings')};
const reduceMotion=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function exOf(w){return w.ex||EX[w.en]||'';}

function makeDefaults(){
  const out=[];
  for(const name in SETS){
    const arr=SETS[name];
    for(let i=0;i<arr.length;i++){
      const p=arr[i].split('|');
      out.push({en:p[0],ko:p[1],box:1,right:0,wrong:0,due:0,set:name});
    }
  }
  return out;
}

let state={words:makeDefaults(),best:0,active:['수능',MY],settings:Object.assign({},DEF_SETTINGS),onb:false,tut:{done:false,swipe:false,game:false},daily:{last:'',days:0,count:0},hist:{},lastBackup:0,backupAsk:0,ver:3};
let act=[];

function rebuildAct(){
  act=state.words.filter(w=>state.active.indexOf(w.set)!==-1);
  if(!act.length&&state.words.length){
    state.active=SET_NAMES.slice();
    act=state.words.slice();
  }
}

function migrate(s){
  if(!s||!Array.isArray(s.words))return null;
  const words=[];
  const seen={};
  for(let i=0;i<s.words.length;i++){
    const w=s.words[i];
    if(!w||typeof w.en!=='string'||typeof w.ko!=='string'||!w.en.trim()||!w.ko.trim())continue;
    let set=typeof w.set==='string'&&w.set?w.set:'수능';
    if(SET_NAMES.indexOf(set)===-1)set=MY;
    const nw={en:w.en,ko:w.ko,box:Math.min(5,Math.max(1,Number(w.box)||1)),right:Number(w.right)||0,wrong:Number(w.wrong)||0,due:Number(w.due)||0,set:set};
    if(typeof w.ex==='string'&&w.ex)nw.ex=w.ex;
    words.push(nw);
    seen[w.en.toLowerCase()]=1;
  }
  if(!words.length)return null;
  if(!s.ver||s.ver<3){
    const defs=makeDefaults();
    for(let i=0;i<defs.length;i++){
      if(!seen[defs[i].en.toLowerCase()])words.push(defs[i]);
    }
  }
  let active=Array.isArray(s.active)?s.active.filter(n=>SET_NAMES.indexOf(n)!==-1):[];
  if(!active.length)active=['수능',MY];
  const settings=Object.assign({},DEF_SETTINGS,s.settings||{});
  if(!DIFF[settings.diff])settings.diff='normal';
  if(GOALS.indexOf(settings.goal)===-1)settings.goal=10;
  const legacy=s.onb===undefined;
  const tut=s.tut&&typeof s.tut==='object'?{done:!!s.tut.done,swipe:!!s.tut.swipe,game:!!s.tut.game}:(legacy?{done:true,swipe:true,game:true}:{done:false,swipe:false,game:false});
  const daily=s.daily&&typeof s.daily==='object'?{last:String(s.daily.last||''),days:Number(s.daily.days)||0,count:Number(s.daily.count)||0}:{last:'',days:0,count:0};
  const hist={};
  if(s.hist&&typeof s.hist==='object'){
    for(const k in s.hist){const n=Number(s.hist[k]);if(n>0&&/^\d+-\d+-\d+$/.test(k))hist[k]=n;}
  }
  if(THEMES.indexOf(settings.theme)===-1)settings.theme='auto';
  return {hist:hist,words:words,best:Number(s.best)||0,active:active,settings:settings,onb:legacy?true:!!s.onb,tut:tut,daily:daily,lastBackup:Number(s.lastBackup)||0,backupAsk:Number(s.backupAsk)||0,ver:3};
}

function load(){
  try{
    const s=migrate(JSON.parse(localStorage.getItem(KEY)));
    if(s)state=s;
  }catch(e){}
  rebuildAct();
}

function save(){
  try{localStorage.setItem(KEY,JSON.stringify(state));}catch(e){}
}

function D(){
  if(firstGame)return DIFF.easy;
  return DIFF[state.settings.diff]||DIFF.normal;
}

function shuffle(a){
  for(let i=a.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    const t=a[i];a[i]=a[j];a[j]=t;
  }
  return a;
}

function applyResult(w,ok,soft){
  if(ok){w.box=Math.min(5,w.box+1);w.right++;}
  else{w.box=soft?Math.max(1,w.box-1):1;w.wrong++;}
  w.due=ok?Date.now()+DAY*DAYS[w.box]:0;
}

const toastEl=$('toast');
let toastT=0;
function toast(m,label,fn){
  toastEl.textContent=m;
  toastEl.classList.toggle('act',!!fn);
  if(fn){
    const b=document.createElement('button');
    b.textContent=label;
    b.addEventListener('click',()=>{toastEl.classList.remove('on','act');fn();});
    toastEl.appendChild(b);
  }
  toastEl.classList.add('on');
  clearTimeout(toastT);
  toastT=setTimeout(()=>toastEl.classList.remove('on','act'),fn?5000:1800);
}

let ac=null;
function audio(){
  if(!ac){
    try{ac=new (window.AudioContext||window.webkitAudioContext)();}catch(e){ac=null;}
  }
  if(ac&&ac.state==='suspended')ac.resume();
  return ac;
}

function tone(freq,dur,type,vol,when,slide){
  if(!state.settings.sound)return;
  const a=audio();
  if(!a)return;
  const t=a.currentTime+(when||0);
  const o=a.createOscillator();
  const g=a.createGain();
  o.type=type||'sine';
  o.frequency.setValueAtTime(freq,t);
  if(slide)o.frequency.exponentialRampToValueAtTime(slide,t+dur);
  g.gain.setValueAtTime(vol||0.15,t);
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g);
  g.connect(a.destination);
  o.start(t);
  o.stop(t+dur+0.02);
}

const SFX={
  ok(){tone(660,0.12,'triangle',0.18);tone(990,0.18,'triangle',0.18,0.09);},
  no(){tone(240,0.25,'sawtooth',0.13,0,110);},
  flip(){tone(420,0.07,'square',0.06,0,700);},
  boom(){tone(200,0.3,'sawtooth',0.16,0,45);tone(880,0.1,'square',0.07,0,220);},
  hurt(){tone(140,0.38,'square',0.16,0,50);},
  combo(){tone(523,0.1,'triangle',0.16);tone(659,0.1,'triangle',0.16,0.08);tone(784,0.18,'triangle',0.16,0.16);},
  level(){tone(392,0.1,'square',0.1);tone(523,0.1,'square',0.1,0.1);tone(659,0.1,'square',0.1,0.2);tone(784,0.25,'square',0.1,0.3);},
  star(i){tone(600+(i||0)*220,0.2,'triangle',0.2);},
  win(){tone(523,0.12,'triangle',0.18);tone(659,0.12,'triangle',0.18,0.12);tone(784,0.12,'triangle',0.18,0.24);tone(1047,0.35,'triangle',0.18,0.36);},
  over(){tone(330,0.2,'sawtooth',0.14,0,200);tone(220,0.4,'sawtooth',0.14,0.2,110);}
};

function sfx(n,a){
  const f=SFX[n];
  if(f)f(a);
}

const BGM_NOTES=[523,587,659,784,659,587,523,392,440,523,587,659,587,523,440,392];
const BGM_BASS=[131,175,196,165];
let bgmTimer=0,bgmStep=0;

function bgmTick(){
  tone(BGM_NOTES[bgmStep%BGM_NOTES.length],0.22,'sine',0.04);
  if(bgmStep%4===0)tone(BGM_BASS[(bgmStep/4|0)%BGM_BASS.length],0.55,'triangle',0.055);
  bgmStep++;
}

function bgmUpdate(){
  clearInterval(bgmTimer);
  bgmTimer=0;
  if(state.settings.bgm&&state.settings.sound&&!document.hidden){
    audio();
    bgmTimer=setInterval(bgmTick,280);
  }
}

document.addEventListener('pointerdown',()=>{audio();bgmUpdate();},{once:true});

const hasTTS='speechSynthesis' in window&&'SpeechSynthesisUtterance' in window;
let voiceEn=null;
function pickVoice(){
  const v=speechSynthesis.getVoices();
  for(let i=0;i<v.length;i++){
    if(v[i].lang==='en-US'||v[i].lang==='en_US'){voiceEn=v[i];return;}
  }
}
if(hasTTS){
  pickVoice();
  if(speechSynthesis.addEventListener)speechSynthesis.addEventListener('voiceschanged',pickVoice);
}

function speak(t){
  if(!hasTTS)return;
  speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(t);
  u.lang='en-US';
  if(voiceEn)u.voice=voiceEn;
  speechSynthesis.speak(u);
}

function retrigger(el,cls){
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function moveSeg(seg,idx){
  const ind=seg.querySelector('i');
  ind.style.transform='translateX('+(idx*100)+'%)';
  const bs=seg.querySelectorAll('button');
  for(let i=0;i<bs.length;i++)bs[i].classList.toggle('on',i===idx);
}

const fxCv=$('fx'),fxCtx=fxCv.getContext('2d');
const FX_N=140;
const fxP=[];
for(let i=0;i<FX_N;i++)fxP.push({a:false,x:0,y:0,vx:0,vy:0,w:0,h:0,rot:0,vr:0,c:'',life:0});
const FX_COLORS=['#4f6bff','#ff7a59','#19c37d','#ffc533','#b36bff','#ff5470'];
let fxRun=false,fxLast=0;

function fxResize(){
  fxCv.width=window.innerWidth;
  fxCv.height=window.innerHeight;
}

function confetti(x,y,n){
  if(reduceMotion)return;
  let c=0;
  for(let i=0;i<FX_N&&c<n;i++){
    const p=fxP[i];
    if(p.a)continue;
    p.a=true;
    const ang=-Math.PI/2+(Math.random()-0.5)*1.8;
    const sp=300+Math.random()*520;
    p.x=x;p.y=y;
    p.vx=Math.cos(ang)*sp;p.vy=Math.sin(ang)*sp;
    p.w=6+Math.random()*6;p.h=4+Math.random()*5;
    p.rot=Math.random()*6;p.vr=(Math.random()-0.5)*14;
    p.c=FX_COLORS[(Math.random()*FX_COLORS.length)|0];
    p.life=1.5+Math.random()*0.8;
    c++;
  }
  if(!fxRun){fxRun=true;fxLast=performance.now();requestAnimationFrame(fxFrame);}
}

function fxFrame(t){
  const dt=Math.min(0.05,(t-fxLast)/1000);
  fxLast=t;
  fxCtx.clearRect(0,0,fxCv.width,fxCv.height);
  let alive=0;
  for(let i=0;i<FX_N;i++){
    const p=fxP[i];
    if(!p.a)continue;
    p.vy+=900*dt;p.vx*=0.99;
    p.x+=p.vx*dt;p.y+=p.vy*dt;
    p.rot+=p.vr*dt;p.life-=dt;
    if(p.life<=0||p.y>fxCv.height+20){p.a=false;continue;}
    alive++;
    fxCtx.save();
    fxCtx.translate(p.x,p.y);
    fxCtx.rotate(p.rot);
    fxCtx.globalAlpha=Math.min(1,p.life);
    fxCtx.fillStyle=p.c;
    fxCtx.fillRect(-p.w/2,-p.h/2,p.w,p.h);
    fxCtx.restore();
  }
  if(alive>0)requestAnimationFrame(fxFrame);
  else{fxRun=false;fxCtx.clearRect(0,0,fxCv.width,fxCv.height);}
}

function confettiAt(el,n){
  const r=el.getBoundingClientRect();
  confetti(r.left+r.width/2,r.top+r.height/2,n);
}

window.addEventListener('resize',fxResize);
fxResize();

const card=$('card'),flip=$('flip'),cFront=$('cFront'),cBack=$('cBack'),cTag=$('cTag');
const stYes=$('stYes'),stNo=$('stNo');
const sInfo=$('sInfo'),sBox=$('sBox'),sBar=$('sBar'),sDone=$('sDone'),sSummary=$('sSummary');
const streakEl=$('streak'),navInd=$('navInd'),seg=$('seg');
const panels={flash:$('panFlash'),recall:$('panRecall'),spell:$('panSpell')};
const cEx=$('cEx'),rEx=$('rEx'),spEx=$('spEx'),btnSpeakEx=$('btnSpeakEx');
const rQ=$('rQ'),rOpts=$('rOpts'),recOpts=rOpts.querySelectorAll('.opt');
const spQ=$('spQ'),spHint=$('spHint'),spIn=$('spIn'),spMsg=$('spMsg');
let mode='flash';
let queue=[],qi=0,busy=false,sessionRight=0,sessionWrong=0,streak=0,locked=false,dueCount=0;
let nearUsed=false;
let tutFlow=false,priWords=[],firstGame=false,lastStudy=null,lastGame=null;
let dragging=false,sx=0,dx=0,moved=false;
let nextTimer=0,undoData=null;
const btnUndo=$('btnUndo');

function setStreak(v){
  streak=v;
  renderDays();
}

function renderDays(){
  const d=state.daily;
  const now=Date.now();
  const live=d.last===dayStr(now)||d.last===dayStr(now-DAY);
  const t='🔥 '+(live?d.days:0)+'일';
  if(streakEl.textContent===t)return;
  streakEl.textContent=t;
  retrigger(streakEl,'pop');
}

function setUndo(d){
  undoData=d;
  btnUndo.disabled=!d;
}

function undoLast(){
  const u=undoData;
  if(!u||busy)return;
  const w=u.w;
  w.box=u.box;w.right=u.right;w.wrong=u.wrong;w.due=u.due;
  state.daily=u.daily;
  if(u.count)state.hist[u.day]=u.count;
  else delete state.hist[u.day];
  sessionRight=u.sr;sessionWrong=u.sw;
  qi=u.qi;
  setUndo(null);
  setStreak(u.streak);
  save();
  showCard();
  sfx('flip');
}

function goalN(){
  return GOALS.indexOf(state.settings.goal)!==-1?state.settings.goal:10;
}

function wrongList(){
  const out=[];
  for(let i=0;i<act.length;i++){
    const w=act[i];
    if(w.wrong>0&&(w.wrong>w.right||w.box<=2))out.push(w);
  }
  out.sort((a,b)=>(b.wrong-b.right)-(a.wrong-a.right));
  return out;
}

const segWrong=segBtns[3];
function updateWrongCount(){
  const n=wrongList().length;
  segWrong.textContent=n?'오답 '+n:'오답';
  segWrong.classList.toggle('wr',n>0);
}

function renderEx(el,w){
  el.textContent='';
  const s=exOf(w);
  if(!s)return;
  const stem=w.en.toLowerCase().slice(0,Math.min(w.en.length,Math.max(3,w.en.length-2)));
  let i=s.toLowerCase().indexOf(stem);
  if(i<0){el.textContent=s;return;}
  while(i>0&&/[A-Za-z]/.test(s.charAt(i-1)))i--;
  let j=i+stem.length;
  while(j<s.length&&/[A-Za-z]/.test(s.charAt(j)))j++;
  const b=document.createElement('b');
  b.textContent=s.slice(i,j);
  el.appendChild(document.createTextNode(s.slice(0,i)));
  el.appendChild(b);
  el.appendChild(document.createTextNode(s.slice(j)));
}

function buildQueue(){
  clearTimeout(nextTimer);
  setUndo(null);
  if(mode==='wrong'){
    queue=wrongList().slice(0,goalN());
    dueCount=0;tutFlow=false;
    qi=0;sessionRight=0;sessionWrong=0;locked=false;busy=false;
    setStreak(0);
    return;
  }
  const now=Date.now();
  const pool=shuffle(act.slice());
  const due=[],rest=[];
  for(let i=0;i<pool.length;i++){
    ((pool[i].due||0)<=now?due:rest).push(pool[i]);
  }
  due.sort((a,b)=>a.box-b.box);
  rest.sort((a,b)=>(a.due||0)-(b.due||0));
  dueCount=due.filter(w=>w.right+w.wrong>0).length;
  const goal=GOALS.indexOf(state.settings.goal)!==-1?state.settings.goal:10;
  queue=due.concat(rest).slice(0,Math.min(goal,pool.length));
  if(!state.tut.done)queue.sort((a,b)=>a.en.length-b.en.length);
  tutFlow=!state.tut.done&&mode==='flash';
  qi=0;sessionRight=0;sessionWrong=0;locked=false;busy=false;
  setStreak(0);
}

function dayStr(ms){
  const d=new Date(ms);
  return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();
}

function touchDaily(){
  const td=dayStr(Date.now());
  const d=state.daily;
  if(d.last!==td){
    d.days=d.last===dayStr(Date.now()-DAY)?d.days+1:1;
    d.last=td;
    d.count=0;
  }
  d.count++;
  state.hist[td]=(state.hist[td]||0)+1;
  const old=dayStr(Date.now()-60*DAY);
  if(state.hist[old])delete state.hist[old];
}

function grade(w,ok){
  const recheck=tutFlow&&mode==='recall';
  if(recheck&&ok)w.right++;
  else applyResult(w,ok,false);
  if(!recheck)touchDaily();
  if(ok){sessionRight++;setStreak(streak+1);}
  else{sessionWrong++;setStreak(0);}
  sfx(ok?'ok':'no');
  save();
}

function countUp(el,target){
  if(reduceMotion){el.textContent=target+'%';return;}
  const t0=performance.now();
  function step(t){
    const k=Math.min(1,(t-t0)/800);
    el.textContent=Math.round(target*(1-Math.pow(1-k,3)))+'%';
    if(k<1)requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function finish(){
  if(tutFlow&&mode==='flash'&&queue.length){
    mode='recall';
    moveSeg(seg,1);
    qi=0;sessionRight=0;sessionWrong=0;
    toast('방금 외운 단어로 퀴즈!');
    showCard();
    return;
  }
  for(const k in panels)panels[k].hidden=true;
  sDone.hidden=false;
  $('dExtra').textContent='';
  $('btnToGame').hidden=!queue.length;
  retrigger(sDone,'enter');
  sBar.style.width='100%';
  sInfo.textContent=queue.length+' / '+queue.length;
  sBox.textContent='';
  const stars=sDone.querySelectorAll('.star');
  for(let i=0;i<stars.length;i++)stars[i].classList.remove('on');
  $('btnShare').hidden=!queue.length;
  if(!queue.length){
    $('dTitle').textContent=mode==='wrong'?'오답이 없어요!':'단어가 없어요';
    $('dAcc').textContent='-';
    sSummary.textContent=mode==='wrong'?'틀린 단어가 쌓이면 여기서 다시 풀어볼 수 있어요.':'단어장에서 세트를 선택하거나 단어를 추가해 주세요.';
    return;
  }
  const total=sessionRight+sessionWrong;
  const acc=total?Math.round(sessionRight/total*100):0;
  const n=acc>=90?3:acc>=60?2:1;
  $('dTitle').textContent=acc>=90?'완벽해요!':acc>=60?'잘했어요!':'조금만 더 힘내요!';
  sSummary.textContent='맞음 '+sessionRight+' · 틀림 '+sessionWrong;
  const nowMs=Date.now();
  let tomorrow=0;
  for(let i=0;i<act.length;i++){
    const du=act[i].due||0;
    if(du>nowMs&&du<=nowMs+DAY)tomorrow++;
  }
  $('dExtra').textContent='오늘 '+state.daily.count+'개 학습 · 연속 '+state.daily.days+'일째 · 내일 복습 '+tomorrow+'개';
  lastStudy={acc:acc,right:sessionRight,wrong:sessionWrong,days:state.daily.days,count:state.daily.count,wrongMode:mode==='wrong'};
  if(tutFlow&&mode==='recall'){
    state.tut.done=true;
    tutFlow=false;
    save();
    mode='flash';
    moveSeg(seg,0);
  }
  countUp($('dAcc'),acc);
  for(let i=0;i<n;i++){
    setTimeout(()=>{stars[i].classList.add('on');sfx('star',i);},300+i*260);
  }
  if(acc>=60){
    setTimeout(()=>{confetti(window.innerWidth/2,window.innerHeight*0.55,acc>=90?120:70);sfx('win');},300+n*260);
  }
}

function showCard(){
  updateWrongCount();
  for(const k in panels)panels[k].hidden=true;
  if(!queue.length||qi>=queue.length){finish();return;}
  sDone.hidden=true;
  const w=queue[qi];
  const left=dueCount;
  sInfo.textContent=(qi+1)+' / '+queue.length+(left?' · 오늘 복습 '+left:'');
  sBox.textContent=streak>1?streak+'개 연속 정답':'기억 '+w.box+'단계';
  sBar.style.width=(qi/queue.length*100)+'%';
  const pk=mode==='wrong'?'flash':mode;
  const p=panels[pk];
  p.hidden=false;
  retrigger(p,'enter');
  if(pk==='flash'){
    flip.style.transition='none';
    flip.classList.remove('flipped');
    void flip.offsetWidth;
    flip.style.transition='';
    card.style.transition='none';
    card.style.transform='';
    stYes.style.opacity=0;stNo.style.opacity=0;
    cFront.textContent=w.en;
    cBack.textContent=w.ko;
    renderEx(cEx,w);
    btnSpeakEx.hidden=!hasTTS||!exOf(w);
    cTag.textContent=w.box+'단계';
    const tutorial=!state.tut.swipe;
    card.classList.toggle('nudge',tutorial);
    $('swHint').hidden=!tutorial;
    if(state.settings.autoSpeak)speak(w.en);
  }else if(pk==='recall'){
    rQ.textContent=w.ko;
    rEx.textContent='';
    const opts=[w.en];
    let guard=0;
    while(opts.length<4&&guard<200&&act.length>=4){
      guard++;
      const c=act[Math.floor(Math.random()*act.length)];
      if(opts.indexOf(c.en)===-1&&c.ko!==w.ko)opts.push(c.en);
    }
    shuffle(opts);
    for(let i=0;i<recOpts.length;i++){
      recOpts[i].className='opt';
      recOpts[i].textContent=opts[i]||'-';
      recOpts[i].disabled=!opts[i];
    }
    locked=false;
  }else{
    spQ.textContent=w.ko;
    spHint.textContent=w.en.charAt(0).toUpperCase()+' '+'_ '.repeat(Math.max(0,w.en.length-1)).trim();
    spIn.value='';spIn.className='';
    spMsg.textContent='';spMsg.className='msg';
    spEx.textContent='';
    nearUsed=false;
    locked=false;
    try{spIn.focus({preventScroll:true});}catch(e){}
  }
}

function nextCard(delay){
  clearTimeout(nextTimer);
  nextTimer=setTimeout(()=>{qi++;locked=false;busy=false;showCard();},delay);
}

function answer(known){
  if(busy||qi>=queue.length)return;
  busy=true;
  if(!state.tut.swipe){
    state.tut.swipe=true;
    card.classList.remove('nudge');
    $('swHint').hidden=true;
  }
  const uw=queue[qi];
  const day=dayStr(Date.now());
  setUndo({w:uw,box:uw.box,right:uw.right,wrong:uw.wrong,due:uw.due,daily:Object.assign({},state.daily),day:day,count:state.hist[day]||0,sr:sessionRight,sw:sessionWrong,streak:streak,qi:qi});
  grade(uw,known);
  card.style.transition='transform .28s cubic-bezier(.5,0,.8,.5)';
  card.style.transform='translateX('+(known?150:-150)+'%) rotate('+(known?22:-22)+'deg)';
  if(known)confettiAt(card,14);
  nextCard(260);
}

function flipCard(){
  flip.classList.toggle('flipped');
  sfx('flip');
}

card.addEventListener('pointerdown',e=>{
  if(busy)return;
  dragging=true;moved=false;sx=e.clientX;dx=0;
  card.classList.remove('nudge');
  card.style.transition='none';
  card.setPointerCapture(e.pointerId);
});
card.addEventListener('pointermove',e=>{
  if(!dragging)return;
  dx=e.clientX-sx;
  if(Math.abs(dx)>8)moved=true;
  if(!moved)return;
  const a=Math.min(1,Math.abs(dx)/90);
  card.style.transform='translateX('+dx+'px) rotate('+(dx/18)+'deg)';
  stYes.style.opacity=dx>0?a:0;
  stNo.style.opacity=dx<0?a:0;
});
function endDrag(){
  if(!dragging)return;
  dragging=false;
  if(!moved){flipCard();return;}
  if(dx>90)answer(true);
  else if(dx<-90)answer(false);
  else{
    card.style.transition='transform .35s cubic-bezier(.3,1.5,.5,1)';
    card.style.transform='';
    stYes.style.opacity=0;stNo.style.opacity=0;
  }
}
card.addEventListener('pointerup',endDrag);
card.addEventListener('pointercancel',endDrag);

$('btnYes').addEventListener('click',()=>answer(true));
$('btnNo').addEventListener('click',()=>answer(false));
if(!hasTTS){
  $('btnSpeak').hidden=true;
  $('swSpeak').closest('.trow').hidden=true;
}
$('btnSpeak').addEventListener('click',()=>{if(queue[qi])speak(queue[qi].en);});
btnSpeakEx.addEventListener('click',()=>{if(queue[qi])speak(exOf(queue[qi]));});
$('btnNext').addEventListener('click',()=>{buildQueue();showCard();});
$('btnToGame').addEventListener('click',()=>{
  priWords=queue.slice();
  showTab('game');
  startGame();
});

function pickRecall(btn){
  if(locked||qi>=queue.length||btn.disabled)return;
  locked=true;
  const w=queue[qi];
  const ok=btn.textContent===w.en;
  grade(w,ok);
  for(let i=0;i<recOpts.length;i++){
    if(recOpts[i].textContent===w.en)recOpts[i].classList.add('ok');
  }
  if(!ok)btn.classList.add('no');
  else confettiAt(btn,16);
  renderEx(rEx,w);
  if(state.settings.autoSpeak)speak(w.en);
  nextCard(exOf(w)?(ok?1600:2300):(ok?700:1100));
}

for(let i=0;i<recOpts.length;i++){
  recOpts[i].addEventListener('click',()=>pickRecall(recOpts[i]));
}

function edit1(a,b){
  const la=a.length,lb=b.length;
  if(la===lb&&a===b)return false;
  if(Math.abs(la-lb)>1)return false;
  let i=0;
  while(i<la&&i<lb&&a.charAt(i)===b.charAt(i))i++;
  if(la===lb){
    if(a.slice(i+1)===b.slice(i+1))return true;
    return a.charAt(i)===b.charAt(i+1)&&a.charAt(i+1)===b.charAt(i)&&a.slice(i+2)===b.slice(i+2);
  }
  return la>lb?a.slice(i+1)===b.slice(i):a.slice(i)===b.slice(i+1);
}

function checkSpell(skip){
  if(locked||qi>=queue.length)return;
  locked=true;
  const w=queue[qi];
  const v=spIn.value.trim().toLowerCase();
  let ok=!skip&&v===w.en.toLowerCase();
  if(!ok&&!skip&&v){
    for(let i=0;i<act.length;i++){
      if(act[i].ko===w.ko&&act[i].en.toLowerCase()===v){ok=true;break;}
    }
  }
  if(!ok&&!skip&&!nearUsed&&v&&w.en.length>=5&&edit1(v,w.en.toLowerCase())){
    nearUsed=true;
    locked=false;
    spMsg.textContent='거의 맞아요! 한 번만 더 확인해 보세요';
    spMsg.className='msg';
    spIn.select();
    return;
  }
  grade(w,ok);
  spIn.classList.add(ok?'ok':'no');
  spMsg.textContent=ok?'정답!':'정답: '+w.en;
  spMsg.className='msg '+(ok?'ok':'no');
  if(ok)confettiAt(spIn,18);
  if(state.settings.autoSpeak)speak(w.en);
  renderEx(spEx,w);
  nextCard(exOf(w)?(ok?1700:2400):(ok?750:1500));
}

$('spOk').addEventListener('click',()=>checkSpell(false));
$('spSkip').addEventListener('click',()=>checkSpell(true));
spIn.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();checkSpell(false);}});

btnUndo.addEventListener('click',undoLast);

function setMode(m){
  mode=m;
  let idx=0;
  for(let i=0;i<segBtns.length;i++){if(segBtns[i].dataset.m===m)idx=i;}
  moveSeg(seg,idx);
  buildQueue();
  showCard();
}
for(let i=0;i<segBtns.length;i++){
  segBtns[i].addEventListener('click',()=>setMode(segBtns[i].dataset.m));
}

const stage=$('stage'),cv=$('cv'),ctx=cv.getContext('2d');
const overlay=$('overlay'),oTitle=$('oTitle'),oText=$('oText'),hpEl=$('hp'),scoreEl=$('score');
const btnPause=$('btnPause'),btnResume=$('btnResume'),btnStart=$('btnStart');
const choiceBtns=document.querySelectorAll('.choice');
const MAX_E=6,GP_N=90,FT_N=8,ST_N=36;
const ENEMY_COL=['#ff5470','#ff8a4c','#ffc533','#7bd88f','#6c8cff'];
const enemies=[];
for(let i=0;i<MAX_E;i++)enemies.push({alive:false,x:0,y:0,speed:0,word:null,ph:0,tw:0});
const gp=[];
for(let i=0;i<GP_N;i++)gp.push({a:false,x:0,y:0,vx:0,vy:0,life:0,max:1,c:'',s:3});
const fts=[];
for(let i=0;i<FT_N;i++)fts.push({a:false,x:0,y:0,life:0,txt:'',c:''});
const stars=[];
for(let i=0;i<ST_N;i++)stars.push({x:0,y:0,s:1,sp:5});
let W=300,H=300,dpr=1,bgGrad=null;
let running=false,paused=false,raf=0,lastT=0,ts=0,hp=5,hpMax=5,score=0,combo=0,kills=0,level=1,spawnT=0,shake=0,recoil=0,tAng=-Math.PI/2;
let target=null,correctKo='',fxT=0,fxX=0,fxY=0,fxOk=true;
function sprite(name){
  const im=new Image();
  im.onload=()=>{if(!running&&!paused)drawIdle();};
  im.src='img/'+name+'.webp';
  return im;
}
function ready(im){return im.complete&&im.naturalWidth>0;}
const imSpace=sprite('space'),imBase=sprite('base'),imBarrel=sprite('barrel'),imBoom=sprite('boom');
const imPods=[];
for(let i=0;i<ENEMY_COL.length;i++)imPods.push(sprite('pod'+i));
const BM_N=4,BM_T=0.32;
const booms=[];
for(let i=0;i<BM_N;i++)booms.push({t:0,x:0,y:0});
const HEART_ON='img/heart.webp',HEART_OFF='img/heartoff.webp';
const hearts=[];
function boom(x,y){
  for(let i=0;i<BM_N;i++){
    const b=booms[i];
    if(b.t>0)continue;
    b.t=BM_T;b.x=x;b.y=y;
    return;
  }
}

function resize(){
  const r=stage.getBoundingClientRect();
  if(!r.width)return;
  dpr=Math.min(window.devicePixelRatio||1,2);
  W=r.width;H=r.height;
  cv.width=Math.floor(W*dpr);
  cv.height=Math.floor(H*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  bgGrad=ctx.createLinearGradient(0,0,0,H);
  bgGrad.addColorStop(0,'#12163a');
  bgGrad.addColorStop(1,'#2b1f5c');
  for(let i=0;i<ST_N;i++){
    const s=stars[i];
    s.x=Math.random()*W;s.y=Math.random()*H;
    s.s=Math.random()<0.2?2:1;
    s.sp=4+Math.random()*14;
  }
}
window.addEventListener('resize',()=>{resize();if(!running)drawIdle();});

function setHud(){
  while(hearts.length<hpMax){
    const h=document.createElement('img');
    h.alt='';
    hpEl.appendChild(h);
    hearts.push(h);
  }
  for(let i=0;i<hearts.length;i++){
    const h=hearts[i];
    h.hidden=i>=hpMax;
    const src=i<hp?HEART_ON:HEART_OFF;
    if(h.getAttribute('src')!==src)h.src=src;
  }
  scoreEl.textContent='점수 '+score+(combo>1?' · '+combo+'콤보':'');
}

function clearChoices(){
  for(let i=0;i<choiceBtns.length;i++){
    choiceBtns[i].className='choice';
    choiceBtns[i].textContent='-';
    choiceBtns[i].disabled=true;
  }
}

function buildChoices(){
  const w=target.word;
  correctKo=w.ko;
  const opts=[w.ko];
  let guard=0;
  while(opts.length<4&&guard<200){
    guard++;
    const c=act[Math.floor(Math.random()*act.length)];
    if(opts.indexOf(c.ko)===-1)opts.push(c.ko);
  }
  shuffle(opts);
  for(let i=0;i<choiceBtns.length;i++){
    choiceBtns[i].textContent=opts[i]||'-';
    choiceBtns[i].disabled=!opts[i];
  }
}

function pickTarget(){
  let best=null;
  for(let i=0;i<MAX_E;i++){
    const e=enemies[i];
    if(e.alive&&(!best||e.y>best.y))best=e;
  }
  if(best!==target){
    target=best;
    if(target)buildChoices();else clearChoices();
  }
}

function burst(x,y,c,n){
  let k=0;
  for(let i=0;i<GP_N&&k<n;i++){
    const p=gp[i];
    if(p.a)continue;
    p.a=true;
    const ang=Math.random()*6.2832;
    const sp=60+Math.random()*220;
    p.x=x;p.y=y;
    p.vx=Math.cos(ang)*sp;p.vy=Math.sin(ang)*sp;
    p.life=p.max=0.4+Math.random()*0.4;
    p.c=c;p.s=2+Math.random()*3;
    k++;
  }
}

function floatText(x,y,txt,c){
  for(let i=0;i<FT_N;i++){
    const f=fts[i];
    if(f.a)continue;
    f.a=true;f.x=x;f.y=y;f.txt=txt;f.c=c;f.life=0.9;
    return;
  }
}

function ex(e){
  return e.x+Math.sin(ts*2+e.ph)*6;
}

function spawn(){
  let slot=null;
  for(let i=0;i<MAX_E;i++){if(!enemies[i].alive){slot=enemies[i];break;}}
  if(!slot)return;
  let pick=null;
  const src=priWords.length&&Math.random()<0.7?priWords:act;
  for(let t=0;t<6;t++){
    const a=src[Math.floor(Math.random()*src.length)];
    const b=src[Math.floor(Math.random()*src.length)];
    const c=a.box<=b.box?a:b;
    let dup=false;
    for(let i=0;i<MAX_E;i++){if(enemies[i].alive&&enemies[i].word===c){dup=true;break;}}
    if(!dup){pick=c;break;}
  }
  if(!pick)return;
  ctx.font='800 17px sans-serif';
  slot.alive=true;
  slot.word=pick;
  slot.x=W*0.2+Math.random()*W*0.6;
  slot.y=-20;
  slot.ph=Math.random()*6.28;
  slot.tw=ctx.measureText(pick.en).width+30;
  slot.speed=(26+level*6)*(H/420)*D().speed;
}

function overlayIntro(){
  oTitle.textContent='단어 디펜스';
  oText.innerHTML=state.tut.game?'내려오는 단어의 뜻을 맞혀 격추하세요.<br>난이도 '+D().label+' · 키보드 1~4 · 일시정지 P':'내려오는 단어의 뜻을 아래 4개 중에서 골라 격추하세요.<br>첫 판은 쉬움 난이도로 시작해요.';
}

function setPauseBtn(){
  btnPause.hidden=!running;
}

function startGame(){
  $('btnShareGame').hidden=true;
  if(act.length<4){
    oTitle.textContent='단어 부족';
    oText.textContent='게임은 단어가 4개 이상 필요해요.';
    return;
  }
  resize();
  for(let i=0;i<MAX_E;i++)enemies[i].alive=false;
  for(let i=0;i<GP_N;i++)gp[i].a=false;
  for(let i=0;i<BM_N;i++)booms[i].t=0;
  for(let i=0;i<FT_N;i++)fts[i].a=false;
  firstGame=!state.tut.game;
  $('oExtra').hidden=true;
  $('btnGoSet').hidden=true;
  hpMax=D().hp;hp=hpMax;
  score=0;combo=0;kills=0;level=1;spawnT=0.4;shake=0;recoil=0;fxT=0;target=null;tAng=-Math.PI/2;
  paused=false;
  btnResume.hidden=true;
  clearChoices();
  setHud();
  overlay.hidden=true;
  running=true;
  setPauseBtn();
  lastT=performance.now();
  cancelAnimationFrame(raf);
  raf=requestAnimationFrame(frame);
  floatText(W/2,H*0.35,'LEVEL 1','#ffc533');
  if(firstGame)floatText(W/2,H*0.55,'뜻을 골라 격추!','#ffffff');
}

function stopGame(){
  running=false;
  cancelAnimationFrame(raf);
  setPauseBtn();
}

function pauseGame(){
  if(!running)return;
  stopGame();
  paused=true;
  oTitle.textContent='일시정지';
  oText.innerHTML='점수 '+score+' · 레벨 '+level;
  btnResume.hidden=false;
  btnStart.textContent='새로 시작';
  overlay.hidden=false;
}

function resumeGame(){
  if(!paused)return;
  paused=false;
  btnResume.hidden=true;
  overlay.hidden=true;
  running=true;
  setPauseBtn();
  lastT=performance.now();
  cancelAnimationFrame(raf);
  raf=requestAnimationFrame(frame);
}

function endGame(){
  const wasFirst=firstGame;
  stopGame();
  paused=false;
  btnResume.hidden=true;
  const newBest=score>state.best;
  if(newBest){state.best=score;}
  save();
  clearChoices();
  oTitle.textContent=newBest?'신기록!':'게임 오버';
  oText.innerHTML='점수 '+score+' · 격추 '+kills+'<br>최고점 '+state.best;
  btnStart.textContent='다시 시작';
  lastGame={score:score,kills:kills,level:level,best:state.best,newBest:newBest};
  $('btnShareGame').hidden=false;
  if(wasFirst){
    state.tut.game=true;
    firstGame=false;
    save();
    const nowMs=Date.now();
    let tm=0;
    for(let i=0;i<act.length;i++){
      const du=act[i].due||0;
      if(du>nowMs&&du<=nowMs+DAY)tm++;
    }
    $('oExtra').textContent='내일 복습할 단어 '+tm+'개 · 학습 기록은 이 기기에 저장돼요';
    $('oExtra').hidden=false;
    $('btnGoSet').hidden=false;
  }
  overlay.hidden=false;
  if(newBest&&score>0){confettiAt(stage,100);sfx('win');}
  else sfx('over');
}

function flash(btn,cls){
  btn.classList.add(cls);
  setTimeout(()=>btn.classList.remove(cls),280);
}

function choose(text){
  if(!running||!target)return;
  const e=target;
  const dxp=ex(e);
  if(text===correctKo){
    applyResult(e.word,true,true);
    combo++;kills++;
    const gain=10+Math.min(combo,10)*2;
    score+=gain;
    const nl=1+Math.floor(kills/(firstGame?4:8));
    fxT=0.15;fxX=dxp;fxY=e.y;fxOk=true;
    recoil=9;
    burst(dxp,e.y,ENEMY_COL[e.word.box-1]||'#fff',22);
    burst(dxp,e.y,'#ffffff',8);
    boom(dxp,e.y);
    floatText(dxp,e.y-20,'+'+gain,'#7bd88f');
    sfx('boom');
    if(combo>=3&&combo%3===0){floatText(W/2,H*0.3,'COMBO x'+combo,'#ffc533');sfx('combo');}
    if(nl>level){level=nl;floatText(W/2,H*0.4,'LEVEL '+level,'#ffc533');sfx('level');}
    e.alive=false;
    retrigger(scoreEl,'pop');
  }else{
    applyResult(e.word,false,true);
    combo=0;
    e.y+=H*0.08;
    shake=0.2;
    fxT=0.15;fxX=dxp;fxY=e.y;fxOk=false;
    burst(dxp,e.y,'#ff5470',10);
    floatText(dxp,e.y-20,'MISS','#ff5470');
    sfx('no');
  }
  setHud();
  pickTarget();
}

for(let i=0;i<choiceBtns.length;i++){
  choiceBtns[i].addEventListener('click',()=>{
    if(choiceBtns[i].disabled||!running)return;
    const t=choiceBtns[i].textContent;
    flash(choiceBtns[i],t===correctKo?'ok':'no');
    choose(t);
  });
}

function update(dt){
  ts+=dt;
  spawnT-=dt;
  const dm=D();
  if(spawnT<=0){
    let n=0;
    for(let i=0;i<MAX_E;i++)if(enemies[i].alive)n++;
    if(n<Math.min(dm.max,2+Math.floor(level/2)))spawn();
    spawnT=Math.max(1.1,2.6-level*0.15)*dm.spawn;
  }
  const baseY=H-44;
  for(let i=0;i<MAX_E;i++){
    const e=enemies[i];
    if(!e.alive)continue;
    e.y+=e.speed*dt;
    if(e.y>=baseY){
      e.alive=false;
      applyResult(e.word,false,true);
      hp--;combo=0;shake=0.3;
      burst(ex(e),baseY,'#ff5470',18);
      boom(ex(e),baseY);
      floatText(ex(e),baseY-24,'-1','#ff5470');
      sfx('hurt');
      retrigger(hpEl,'hurt');
      retrigger(stage,'dmg');
      setHud();
    }
  }
  for(let i=0;i<ST_N;i++){
    const s=stars[i];
    s.y+=s.sp*dt;
    if(s.y>H){s.y=0;s.x=Math.random()*W;}
  }
  for(let i=0;i<GP_N;i++){
    const p=gp[i];
    if(!p.a)continue;
    p.vy+=320*dt;
    p.x+=p.vx*dt;p.y+=p.vy*dt;
    p.life-=dt;
    if(p.life<=0)p.a=false;
  }
  for(let i=0;i<FT_N;i++){
    const f=fts[i];
    if(!f.a)continue;
    f.y-=45*dt;f.life-=dt;
    if(f.life<=0)f.a=false;
  }
  for(let i=0;i<BM_N;i++)if(booms[i].t>0)booms[i].t-=dt;
  if(fxT>0)fxT-=dt;
  if(shake>0)shake-=dt;
  if(recoil>0)recoil=Math.max(0,recoil-60*dt);
  pickTarget();
  if(target){
    const want=Math.atan2(target.y-(H-44),ex(target)-W/2);
    tAng+=(want-tAng)*Math.min(1,dt*12);
  }
  if(hp<=0){save();endGame();}
}

function roundRect(x,y,w,h,r){
  ctx.beginPath();
  ctx.moveTo(x+r,y);
  ctx.arcTo(x+w,y,x+w,y+h,r);
  ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);
  ctx.arcTo(x,y,x+w,y,r);
  ctx.closePath();
}

function drawBg(){
  ctx.fillStyle=bgGrad||'#12163a';
  ctx.fillRect(0,0,W,H);
  if(ready(imSpace)){
    const k=Math.max(W/imSpace.naturalWidth,(H-44)/imSpace.naturalHeight);
    const dw=imSpace.naturalWidth*k,dh=imSpace.naturalHeight*k;
    ctx.drawImage(imSpace,(W-dw)/2,H-44-dh,dw,dh);
  }
  ctx.fillStyle='#ffffff';
  for(let i=0;i<ST_N;i++){
    const s=stars[i];
    ctx.globalAlpha=0.25+0.5*(0.5+0.5*Math.sin(ts*3+s.x));
    ctx.fillRect(s.x,s.y,s.s,s.s);
  }
  ctx.globalAlpha=1;
}

function drawBase(){
  const by=H-44;
  ctx.fillStyle='#1a1f4d';
  ctx.fillRect(0,by,W,44);
  ctx.strokeStyle='#ff5470';
  ctx.globalAlpha=0.55;
  ctx.setLineDash([6,6]);
  ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(0,by);ctx.lineTo(W,by);ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha=1;
  if(ready(imBase)&&ready(imBarrel)){
    ctx.drawImage(imBase,W/2-46,by-31.6,92,55.2);
    ctx.save();
    ctx.translate(W/2,by);
    ctx.rotate(tAng);
    ctx.drawImage(imBarrel,-6-recoil,-10,48,20);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(W/2,by);
  ctx.rotate(tAng);
  ctx.fillStyle='#9db0ff';
  ctx.fillRect(-recoil,-6,38,12);
  ctx.restore();
  ctx.fillStyle='#4f6bff';
  ctx.beginPath();ctx.arc(W/2,by,17,0,6.2832);ctx.fill();
  ctx.fillStyle='#ffffff';
  ctx.beginPath();ctx.arc(W/2,by,6,0,6.2832);ctx.fill();
}

function drawIdle(){
  drawBg();
  drawBase();
}

function draw(){
  ctx.save();
  if(shake>0)ctx.translate((Math.random()-0.5)*7,(Math.random()-0.5)*7);
  drawBg();
  drawBase();
  ctx.font='800 17px sans-serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  for(let i=0;i<MAX_E;i++){
    const e=enemies[i];
    if(!e.alive)continue;
    const x=ex(e);
    const col=ENEMY_COL[e.word.box-1]||'#fff';
    const isT=e===target;
    ctx.globalAlpha=0.25;
    ctx.strokeStyle=col;
    ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(x-8,e.y-20);ctx.lineTo(x-8,e.y-44);ctx.moveTo(x+8,e.y-20);ctx.lineTo(x+8,e.y-36);ctx.stroke();
    ctx.globalAlpha=1;
    const pod=imPods[e.word.box-1];
    if(pod&&ready(pod)){
      const dw=e.tw+18,l=x-dw/2,t=e.y-21;
      ctx.drawImage(pod,0,0,64,112,l,t,24,42);
      ctx.drawImage(pod,64,0,256,112,l+23.5,t,dw-47,42);
      ctx.drawImage(pod,320,0,64,112,l+dw-24,t,24,42);
      if(isT){
        ctx.shadowColor='#ffc533';ctx.shadowBlur=16;
        roundRect(l,t,dw,42,21);
        ctx.lineWidth=3;
        ctx.strokeStyle='#ffc533';
        ctx.stroke();
        ctx.shadowBlur=0;
      }
    }else{
      if(isT){ctx.shadowColor=col;ctx.shadowBlur=16;}
      roundRect(x-e.tw/2,e.y-19,e.tw,38,14);
      ctx.fillStyle='#232a66';
      ctx.fill();
      ctx.lineWidth=isT?3:2;
      ctx.strokeStyle=isT?'#ffc533':col;
      ctx.stroke();
      ctx.shadowBlur=0;
    }
    ctx.fillStyle='#ffffff';
    ctx.fillText(e.word.en,x,e.y+1);
  }
  if(fxT>0){
    const a=fxT/0.15;
    ctx.strokeStyle=fxOk?'#7bd88f':'#ff5470';
    ctx.globalAlpha=0.3*a;
    ctx.lineWidth=14;
    ctx.beginPath();ctx.moveTo(W/2,H-44);ctx.lineTo(fxX,fxY);ctx.stroke();
    ctx.globalAlpha=a;
    ctx.lineWidth=4;
    ctx.beginPath();ctx.moveTo(W/2,H-44);ctx.lineTo(fxX,fxY);ctx.stroke();
    ctx.globalAlpha=1;
  }
  for(let i=0;i<GP_N;i++){
    const p=gp[i];
    if(!p.a)continue;
    ctx.globalAlpha=p.life/p.max;
    ctx.fillStyle=p.c;
    ctx.fillRect(p.x,p.y,p.s,p.s);
  }
  if(ready(imBoom)){
    for(let i=0;i<BM_N;i++){
      const bm=booms[i];
      if(bm.t<=0)continue;
      const k=1-bm.t/BM_T,sz=50+90*k;
      ctx.globalAlpha=1-k*k;
      ctx.drawImage(imBoom,bm.x-sz/2,bm.y-sz/2,sz,sz);
    }
  }
  ctx.globalAlpha=1;
  ctx.font='800 20px sans-serif';
  for(let i=0;i<FT_N;i++){
    const f=fts[i];
    if(!f.a)continue;
    ctx.globalAlpha=Math.min(1,f.life*2);
    ctx.fillStyle=f.c;
    ctx.fillText(f.txt,f.x,f.y);
  }
  ctx.globalAlpha=1;
  ctx.restore();
}

function frame(t){
  if(!running)return;
  const dt=Math.min(0.05,(t-lastT)/1000);
  lastT=t;
  update(dt);
  if(running)draw();
  if(running)raf=requestAnimationFrame(frame);
}

btnStart.addEventListener('click',startGame);
btnResume.addEventListener('click',resumeGame);
btnPause.addEventListener('click',pauseGame);

const list=$('list'),listTitle=$('listTitle');

function renderSets(){
  const box=$('setChips');
  box.textContent='';
  for(let i=0;i<SET_NAMES.length;i++){
    const name=SET_NAMES[i];
    let n=0;
    for(let j=0;j<state.words.length;j++)if(state.words[j].set===name)n++;
    const b=document.createElement('button');
    b.className='chip'+(state.active.indexOf(name)!==-1?' on':'');
    b.textContent=name+' '+n;
    b.dataset.name=name;
    box.appendChild(b);
  }
}

$('setChips').addEventListener('click',e=>{
  const t=e.target;
  if(t.tagName!=='BUTTON')return;
  const name=t.dataset.name;
  const next=state.active.slice();
  const i=next.indexOf(name);
  if(i===-1)next.push(name);
  else next.splice(i,1);
  let n=0;
  for(let j=0;j<state.words.length;j++)if(next.indexOf(state.words[j].set)!==-1)n++;
  if(!n){toast('사용할 단어가 하나 이상 있어야 해요');return;}
  state.active=next;
  save();
  rebuildAct();
  renderSets();
  renderList();
});

const inFind=$('inFind'),btnMore=$('btnMore'),filterEl=$('listFilter');
let listMax=LIST_STEP,listFilter='all',editing=null;

function inFilter(w){
  if(listFilter==='wrong')return w.wrong>0&&(w.wrong>w.right||w.box<=2);
  if(listFilter==='master')return w.box===5;
  if(listFilter==='mine')return w.set===MY;
  return true;
}

function renderList(){
  listTitle.textContent='단어 목록 ('+state.words.length+') · 사용 '+act.length;
  list.textContent='';
  const q=inFind.value.trim().toLowerCase();
  const frag=document.createDocumentFragment();
  let hit=0;
  for(let i=0;i<state.words.length;i++){
    const w=state.words[i];
    if(!inFilter(w)||(q&&w.en.toLowerCase().indexOf(q)===-1&&w.ko.indexOf(q)===-1))continue;
    hit++;
    if(hit>listMax)continue;
    const row=document.createElement('div');row.className='item';row.dataset.i=i;
    const b=document.createElement('b');b.textContent=w.en;
    const s=document.createElement('span');s.textContent=w.ko;
    const tg=document.createElement('small');tg.textContent=w.set;
    const d=document.createElement('div');d.className='dots';
    for(let k=1;k<=5;k++){const dot=document.createElement('i');if(k<=w.box)dot.className='on';d.appendChild(dot);}
    const x=document.createElement('button');x.textContent='×';x.setAttribute('aria-label',w.en+' 삭제');
    row.appendChild(b);row.appendChild(s);row.appendChild(tg);row.appendChild(d);row.appendChild(x);
    frag.appendChild(row);
  }
  if(!hit){
    const e=document.createElement('div');
    e.className='note';
    e.textContent='찾는 단어가 없어요';
    frag.appendChild(e);
  }
  list.appendChild(frag);
  btnMore.hidden=hit<=listMax;
  btnMore.textContent='더 보기 ('+Math.min(hit,listMax)+' / '+hit+')';
}

function refreshWords(){
  save();
  rebuildAct();
  renderSets();
  renderList();
}

function setEditing(w){
  editing=w;
  $('inEn').value=w?w.en:'';
  $('inKo').value=w?w.ko:'';
  $('inEx').value=w?exOf(w):'';
  $('addTitle').textContent=w?'단어 수정':'단어 추가';
  $('btnAdd').textContent=w?'저장':'추가';
  $('btnEditX').hidden=!w;
}

inFind.addEventListener('input',()=>{listMax=LIST_STEP;renderList();});
btnMore.addEventListener('click',()=>{listMax+=LIST_STEP;renderList();});
filterEl.addEventListener('click',e=>{
  const t=e.target.closest('button');
  if(!t)return;
  listFilter=t.dataset.f;
  listMax=LIST_STEP;
  const bs=filterEl.children;
  for(let i=0;i<bs.length;i++)bs[i].classList.toggle('on',bs[i]===t);
  renderList();
});
$('btnEditX').addEventListener('click',()=>setEditing(null));

list.addEventListener('click',e=>{
  const row=e.target.closest('.item');
  if(!row)return;
  const i=Number(row.dataset.i);
  const w=state.words[i];
  if(!w)return;
  if(e.target.tagName!=='BUTTON'){
    setEditing(w);
    $('addCard').scrollIntoView({block:'center',behavior:reduceMotion?'auto':'smooth'});
    return;
  }
  if(state.words.length<=1){toast('마지막 단어는 삭제할 수 없어요');return;}
  if(editing===w)setEditing(null);
  state.words.splice(i,1);
  refreshWords();
  toast(w.en+' 삭제함','되돌리기',()=>{
    state.words.splice(Math.min(i,state.words.length),0,w);
    refreshWords();
  });
});

function addWord(en,ko,ex){
  en=en.trim();ko=ko.trim();ex=(ex||'').trim();
  if(!en||!ko)return false;
  for(let i=0;i<state.words.length;i++){
    if(state.words[i].en.toLowerCase()===en.toLowerCase()){state.words[i].ko=ko;if(ex)state.words[i].ex=ex;return true;}
  }
  const nw={en:en,ko:ko,box:1,right:0,wrong:0,due:0,set:MY};
  if(ex)nw.ex=ex;
  state.words.push(nw);
  if(state.active.indexOf(MY)===-1)state.active.push(MY);
  return true;
}

$('btnAdd').addEventListener('click',()=>{
  if(editing){
    const en=$('inEn').value.trim(),ko=$('inKo').value.trim(),ex=$('inEx').value.trim();
    if(!en||!ko){toast('영단어와 뜻을 모두 입력해 주세요');return;}
    for(let i=0;i<state.words.length;i++){
      if(state.words[i]!==editing&&state.words[i].en.toLowerCase()===en.toLowerCase()){toast('이미 있는 단어예요');return;}
    }
    editing.en=en;editing.ko=ko;
    if(ex)editing.ex=ex;else delete editing.ex;
    setEditing(null);
    refreshWords();
    toast('단어를 수정했어요');
    return;
  }
  if(addWord($('inEn').value,$('inKo').value,$('inEx').value)){
    $('inEn').value='';$('inKo').value='';$('inEx').value='';
    save();rebuildAct();renderSets();renderList();
    toast('단어를 추가했어요');
  }else toast('영단어와 뜻을 모두 입력해 주세요');
});

function splitCsv(ln){
  const out=[];
  let cur='',q=false;
  for(let i=0;i<ln.length;i++){
    const c=ln.charAt(i);
    if(q){
      if(c==='"'){
        if(ln.charAt(i+1)==='"'){cur+='"';i++;}
        else q=false;
      }else cur+=c;
    }else if(c==='"')q=true;
    else if(c===','){out.push(cur);cur='';}
    else cur+=c;
  }
  out.push(cur);
  return out;
}

const HEAD_RE=/^(en|english|word|영단어|단어)$/i;
const EX_RE=/[A-Za-z]{2,}\s+[A-Za-z]{2,}/;

function importText(text){
  const lines=text.replace(/^﻿/,'').split(/\r?\n/);
  let n=0;
  for(let i=0;i<lines.length;i++){
    const ln=lines[i];
    if(!ln.trim())continue;
    let en,ko,ex='';
    if(ln.indexOf('|')!==-1){
      const m=ln.split('|');
      en=m[0];ko=m[1]||'';ex=m.slice(2).join('|');
    }else if(ln.indexOf('\t')!==-1){
      const m=ln.split('\t');
      en=m[0];ko=m[1]||'';ex=m.slice(2).join(' ');
    }else{
      const m=splitCsv(ln);
      en=m[0];
      if(m.length>=3&&EX_RE.test(m[m.length-1])){
        ex=m[m.length-1];
        ko=m.slice(1,-1).join(',');
      }else ko=m.slice(1).join(',');
    }
    if(i===0&&HEAD_RE.test(en.trim()))continue;
    if(addWord(en,ko,ex))n++;
  }
  save();rebuildAct();renderSets();renderList();
  return n;
}

$('btnBulk').addEventListener('click',()=>{
  const n=importText($('inBulk').value);
  $('inBulk').value='';
  toast(n+'개 추가됨');
});

$('btnCsv').addEventListener('click',()=>$('csvIn').click());

$('csvIn').addEventListener('change',e=>{
  const f=e.target.files&&e.target.files[0];
  e.target.value='';
  if(!f)return;
  const r=new FileReader();
  r.onload=()=>{
    let text;
    try{
      text=new TextDecoder('utf-8',{fatal:true}).decode(r.result);
    }catch(err){
      try{text=new TextDecoder('euc-kr').decode(r.result);}
      catch(err2){toast('파일 인코딩을 읽지 못했어요');return;}
    }
    toast(importText(text)+'개 추가됨');
  };
  r.onerror=()=>toast('파일을 읽지 못했어요');
  r.readAsArrayBuffer(f);
});

$('btnResetProg').addEventListener('click',()=>{
  if(!confirm('모든 단어의 진도를 초기화할까요?'))return;
  for(let i=0;i<state.words.length;i++){
    const w=state.words[i];
    w.box=1;w.right=0;w.wrong=0;w.due=0;
  }
  setUndo(null);
  save();renderList();
});

$('btnResetAll').addEventListener('click',()=>{
  if(!confirm('기본 단어로 복원하면 추가한 단어와 진도가 삭제돼요. 계속할까요?'))return;
  state.words=makeDefaults();
  state.active=['수능',MY];
  save();rebuildAct();renderSets();renderList();
});

function renderWeek(){
  const box=$('stWeek');
  box.textContent='';
  const now=Date.now();
  let max=1,sum=0;
  const vals=[];
  for(let i=6;i>=0;i--){
    const n=state.hist[dayStr(now-i*DAY)]||0;
    vals.push(n);
    sum+=n;
    if(n>max)max=n;
  }
  for(let i=0;i<7;i++){
    const col=document.createElement('div');
    const n=document.createElement('span');n.textContent=vals[i]||'';
    const bar=document.createElement('i');bar.style.height=(vals[i]/max*100)+'%';
    const wrap=document.createElement('div');wrap.appendChild(bar);
    const lb=document.createElement('small');lb.textContent=i===6?'오늘':WEEK[new Date(now-(6-i)*DAY).getDay()];
    col.appendChild(n);col.appendChild(wrap);col.appendChild(lb);
    box.appendChild(col);
  }
  $('stWeekSum').textContent='최근 7일 학습 '+sum+'개';
}

function renderStats(){
  renderWeek();
  const counts=[0,0,0,0,0,0];
  const now=Date.now();
  let due=0;
  for(let i=0;i<act.length;i++){
    counts[act[i].box]++;
    if((act[i].due||0)<=now&&act[i].right+act[i].wrong>0)due++;
  }
  $('stTotal').textContent=act.length;
  $('stMaster').textContent=counts[5];
  $('stDue').textContent=due;
  $('stBest').textContent=state.best;
  const box=$('stBoxes');
  box.textContent='';
  const h=document.createElement('h3');h.textContent='기억 단계별 단어 수';box.appendChild(h);
  const total=Math.max(1,act.length);
  const fills=[];
  for(let k=1;k<=5;k++){
    const r=document.createElement('div');r.className='stat';
    const em=document.createElement('em');em.textContent=k+'단계';
    const bar=document.createElement('div');bar.className='bar';
    const fill=document.createElement('i');
    bar.appendChild(fill);
    const n=document.createElement('span');n.textContent=counts[k];
    r.appendChild(em);r.appendChild(bar);r.appendChild(n);
    box.appendChild(r);
    fills.push(fill);
  }
  setTimeout(()=>{for(let k=0;k<5;k++)fills[k].style.width=(counts[k+1]/total*100)+'%';},40);
}

const darkMq=window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme(){
  const t=state.settings.theme;
  const dark=t==='dark'||(t==='auto'&&darkMq.matches);
  document.documentElement.dataset.theme=dark?'dark':'light';
  document.querySelector('meta[name=theme-color]').content=dark?'#12152a':'#4f6bff';
}
darkMq.addEventListener('change',applyTheme);
const themeBtns=$('themeSeg').querySelectorAll('button');
for(let i=0;i<themeBtns.length;i++){
  themeBtns[i].addEventListener('click',()=>{
    state.settings.theme=themeBtns[i].dataset.v;
    save();applySettingsUI();
  });
}

const diffSeg=$('diffSeg');
const DIFF_INFO={easy:'HP 7 · 느린 속도 · 적 최대 4',normal:'HP 5 · 기본 속도 · 적 최대 5',hard:'HP 3 · 빠른 속도 · 적 최대 6'};

function applySettingsUI(){
  applyTheme();
  moveSeg($('themeSeg'),Math.max(0,THEMES.indexOf(state.settings.theme)));
  $('swSound').checked=!!state.settings.sound;
  $('swBgm').checked=!!state.settings.bgm;
  $('swSpeak').checked=!!state.settings.autoSpeak;
  const idx=Math.max(0,DIFF_KEYS.indexOf(state.settings.diff));
  moveSeg(diffSeg,idx);
  $('diffInfo').textContent=DIFF_INFO[DIFF_KEYS[idx]];
  moveSeg($('goalSeg'),Math.max(0,GOALS.indexOf(state.settings.goal)));
  $('swNotify').checked=!!state.settings.notify;
  $('notifyCard').hidden=!('Notification' in window&&'serviceWorker' in navigator);
  $('bkInfo').textContent=state.lastBackup?'마지막 백업: '+new Date(state.lastBackup).toLocaleDateString('ko-KR'):'아직 백업한 적이 없어요.';
}

function dueList(){
  const out=[];
  for(let i=0;i<act.length;i++){
    if(act[i].right+act[i].wrong>0)out.push(act[i].due||0);
  }
  return out;
}

function postDue(){
  if(!('serviceWorker' in navigator))return;
  navigator.serviceWorker.ready.then(r=>{
    if(r.active)r.active.postMessage({type:'due',list:dueList()});
  }).catch(()=>{});
}

$('swNotify').addEventListener('change',async e=>{
  const box=e.target;
  if(!box.checked){
    state.settings.notify=false;
    save();
    try{
      const r=await navigator.serviceWorker.ready;
      if(r.periodicSync)await r.periodicSync.unregister('review');
    }catch(err){}
    return;
  }
  if(!('Notification' in window)||!('serviceWorker' in navigator)){
    box.checked=false;
    toast('이 브라우저는 알림을 지원하지 않아요');
    return;
  }
  try{
    const perm=await Notification.requestPermission();
    if(perm!=='granted'){box.checked=false;toast('알림 권한이 필요해요');return;}
    const r=await navigator.serviceWorker.ready;
    if(!r.periodicSync){box.checked=false;toast('이 기기는 백그라운드 알림을 지원하지 않아요');return;}
    await r.periodicSync.register('review',{minInterval:12*3600*1000});
  }catch(err){
    box.checked=false;
    toast('알림 등록에 실패했어요. 앱을 설치했는지 확인해 주세요');
    return;
  }
  state.settings.notify=true;
  save();
  postDue();
  toast('복습 알림을 켰어요');
});

$('swSound').addEventListener('change',e=>{
  state.settings.sound=e.target.checked;
  save();bgmUpdate();
  if(e.target.checked)sfx('ok');
});
$('swBgm').addEventListener('change',e=>{
  state.settings.bgm=e.target.checked;
  save();bgmUpdate();
});
$('swSpeak').addEventListener('change',e=>{
  state.settings.autoSpeak=e.target.checked;
  save();
});

const diffBtns=diffSeg.querySelectorAll('button');
for(let i=0;i<diffBtns.length;i++){
  diffBtns[i].addEventListener('click',()=>{
    state.settings.diff=diffBtns[i].dataset.d;
    save();applySettingsUI();
  });
}

const goalBtns=$('goalSeg').querySelectorAll('button');
for(let i=0;i<goalBtns.length;i++){
  goalBtns[i].addEventListener('click',()=>{
    state.settings.goal=Number(goalBtns[i].dataset.g);
    save();applySettingsUI();
  });
}

$('btnTutorial').addEventListener('click',()=>{
  state.onb=false;
  state.tut={done:false,swipe:false,game:false};
  save();
  showOnb();
});

$('btnGoSet').addEventListener('click',()=>showTab('settings'));

$('btnExport').addEventListener('click',()=>{
  try{
    const blob=new Blob([JSON.stringify(state)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download='vocaloop-backup.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    state.lastBackup=Date.now();
    save();
    applySettingsUI();
    toast('백업 파일을 저장했어요');
  }catch(err){
    toast('내보내기에 실패했어요');
  }
});

$('btnImport').addEventListener('click',()=>$('fileIn').click());

$('fileIn').addEventListener('change',e=>{
  const f=e.target.files&&e.target.files[0];
  if(!f)return;
  const r=new FileReader();
  r.onload=()=>{
    try{
      const s=migrate(JSON.parse(r.result));
      if(!s){toast('올바른 백업 파일이 아니에요');return;}
      state=s;
      save();rebuildAct();applySettingsUI();bgmUpdate();
      toast('불러오기 완료 ('+s.words.length+'개)');
    }catch(err){
      toast('올바른 백업 파일이 아니에요');
    }
  };
  r.onerror=()=>toast('파일을 읽지 못했어요');
  r.readAsText(f);
  e.target.value='';
});

let deferredInstall=null;
window.addEventListener('beforeinstallprompt',e=>{
  e.preventDefault();
  deferredInstall=e;
  $('installCard').hidden=false;
});
$('btnInstall').addEventListener('click',()=>{
  if(!deferredInstall)return;
  deferredInstall.prompt();
  deferredInstall.userChoice.then(()=>{
    deferredInstall=null;
    $('installCard').hidden=true;
  });
});

function showTab(name){
  clearTimeout(nextTimer);
  busy=false;locked=false;
  if(hasTTS)speechSynthesis.cancel();
  if(name!=='words')setEditing(null);
  if(name!=='game'){stopGame();paused=false;firstGame=false;priWords=[];}
  let idx=0;
  for(const k in sections)sections[k].hidden=(k!==name);
  for(let i=0;i<tabs.length;i++){
    const on=tabs[i].dataset.tab===name;
    tabs[i].classList.toggle('on',on);
    if(on)idx=i;
  }
  navInd.style.transform='translateX('+(idx*100)+'%)';
  retrigger(sections[name],'enter');
  if(name==='study'){buildQueue();showCard();}
  if(name==='game'){
    clearChoices();
    paused=false;
    firstGame=false;
    btnResume.hidden=true;
    $('oExtra').hidden=true;
    $('btnGoSet').hidden=true;
    $('btnShareGame').hidden=true;
    overlay.hidden=false;
    overlayIntro();
    btnStart.textContent='시작';
    resize();drawIdle();
    hpMax=D().hp;hp=hpMax;score=0;combo=0;setHud();
  }
  if(name==='words'){renderSets();renderList();}
  if(name==='stats')renderStats();
  if(name==='settings')applySettingsUI();
}

for(let i=0;i<tabs.length;i++){
  tabs[i].addEventListener('click',()=>showTab(tabs[i].dataset.tab));
}

function shareImage(d){
  const c=document.createElement('canvas');
  c.width=1080;c.height=1080;
  const g=c.getContext('2d');
  const gr=g.createLinearGradient(0,0,1080,1080);
  gr.addColorStop(0,'#4f6bff');
  gr.addColorStop(1,'#7a5cff');
  g.fillStyle=gr;
  g.fillRect(0,0,1080,1080);
  g.fillStyle='rgba(255,255,255,.12)';
  g.beginPath();g.arc(900,180,260,0,Math.PI*2);g.fill();
  g.beginPath();g.arc(120,960,200,0,Math.PI*2);g.fill();
  const F='system-ui,-apple-system,"Noto Sans KR","Malgun Gothic",sans-serif';
  g.textAlign='center';
  g.fillStyle='#fff';
  g.font='800 56px '+F;
  g.fillText('VOCA LOOP',540,150);
  g.font='700 44px '+F;
  g.fillText(d.head,540,340);
  g.font='800 260px '+F;
  g.fillText(d.big,540,640);
  g.font='700 48px '+F;
  for(let i=0;i<d.lines.length;i++)g.fillText(d.lines[i],540,760+i*70);
  g.font='600 36px '+F;
  g.fillStyle='rgba(255,255,255,.8)';
  g.fillText(new Date().toLocaleDateString('ko-KR'),540,1010);
  c.toBlob(b=>{
    if(!b)return;
    const f=new File([b],'vocaloop.png',{type:'image/png'});
    if(navigator.canShare&&navigator.canShare({files:[f]})){
      navigator.share({files:[f],title:'VOCA LOOP'}).catch(()=>{});
      return;
    }
    const a=document.createElement('a');
    a.href=URL.createObjectURL(b);
    a.download='vocaloop.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),4000);
    toast('이미지를 저장했어요');
  },'image/png');
}

$('btnShare').addEventListener('click',()=>{
  if(!lastStudy)return;
  shareImage({
    head:lastStudy.wrongMode?'오답노트 복습 정확도':'오늘의 학습 정확도',
    big:lastStudy.acc+'%',
    lines:['맞음 '+lastStudy.right+' · 틀림 '+lastStudy.wrong,'오늘 '+lastStudy.count+'개 · 연속 '+lastStudy.days+'일째']
  });
});

$('btnShareGame').addEventListener('click',()=>{
  if(!lastGame)return;
  shareImage({
    head:lastGame.newBest?'단어 디펜스 신기록!':'단어 디펜스 점수',
    big:String(lastGame.score),
    lines:['격추 '+lastGame.kills+' · 레벨 '+lastGame.level,'최고점 '+lastGame.best]
  });
});

document.addEventListener('keydown',e=>{
  const tag=e.target.tagName;
  if(tag==='INPUT'||tag==='TEXTAREA')return;
  if(!sections.study.hidden){
    if(mode==='flash'||mode==='wrong'){
      if(e.key===' '||e.key==='Enter'){e.preventDefault();if(queue[qi])flipCard();}
      else if(e.key==='ArrowRight')answer(true);
      else if(e.key==='ArrowLeft')answer(false);
      else if(e.key==='z'||e.key==='Z')undoLast();
    }else if(mode==='recall'){
      const n=Number(e.key);
      if(n>=1&&n<=4)pickRecall(recOpts[n-1]);
    }
  }else if(!sections.game.hidden){
    if(e.key==='Escape'||e.key==='p'||e.key==='P'){
      if(running)pauseGame();
      else if(paused)resumeGame();
      return;
    }
    if(!running)return;
    const n=Number(e.key);
    if(n>=1&&n<=4&&!choiceBtns[n-1].disabled)choiceBtns[n-1].click();
  }
});

document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&running)pauseGame();
  if(document.hidden&&state.settings.notify)postDue();
  bgmUpdate();
});

const onbEl=$('onb'),onbGoal=$('onbGoal'),onbSets=$('onbSets');
let onbSet='수능',onbG=10;

function renderOnbSets(){
  onbSets.textContent='';
  for(const name in SETS){
    const b=document.createElement('button');
    b.className='chip'+(name===onbSet?' on':'');
    b.textContent=name+' '+SETS[name].length;
    b.dataset.name=name;
    onbSets.appendChild(b);
  }
}

function showOnb(){
  onbSet='수능';
  onbG=GOALS.indexOf(state.settings.goal)!==-1?state.settings.goal:10;
  renderOnbSets();
  moveSeg(onbGoal,GOALS.indexOf(onbG));
  onbEl.hidden=false;
}

onbSets.addEventListener('click',e=>{
  const t=e.target;
  if(t.tagName!=='BUTTON')return;
  onbSet=t.dataset.name;
  renderOnbSets();
  sfx('flip');
});

const onbGoalBtns=onbGoal.querySelectorAll('button');
for(let i=0;i<onbGoalBtns.length;i++){
  onbGoalBtns[i].addEventListener('click',()=>{
    onbG=Number(onbGoalBtns[i].dataset.g);
    moveSeg(onbGoal,i);
    sfx('flip');
  });
}

$('onbGo').addEventListener('click',()=>{
  state.active=[onbSet,MY];
  state.settings.goal=onbG;
  state.onb=true;
  save();
  rebuildAct();
  onbEl.hidden=true;
  audio();
  bgmUpdate();
  sfx('ok');
  mode='flash';
  moveSeg(seg,0);
  showTab('study');
});

load();
applySettingsUI();
showTab('study');
if(!state.onb){state.onb=true;save();}

function backupNag(){
  if(!state.tut.done)return;
  let total=0;
  for(let i=0;i<state.words.length;i++)total+=state.words[i].right+state.words[i].wrong;
  if(total<30)return;
  const now=Date.now();
  if(now-state.lastBackup<7*DAY||now-state.backupAsk<7*DAY)return;
  state.backupAsk=now;
  save();
  setTimeout(()=>toast('백업한 지 오래됐어요. 설정에서 내보내기를 해두세요'),1500);
}
backupNag();

if('serviceWorker' in navigator&&location.protocol.indexOf('http')===0){
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  });
}
