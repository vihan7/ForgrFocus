(() => {
"use strict";
const SUPABASE_URL="https://vrtwvzatlnymtuqvzevj.supabase.co";
const SUPABASE_KEY="sb_publishable_oGGExMam7TwvMqYsLDbZww_ZQxM_raA";
// Match the main site's shared cookie-backed Supabase session storage.
const ffAuthCookie={
 read(name){const prefix=name+"=";const item=document.cookie.split(";").map(part=>part.trim()).find(part=>part.startsWith(prefix));return item?item.slice(prefix.length):"";},
 write(name,value,maxAge=60*60*24*30){document.cookie=name+"="+value+"; Domain=.focusforger.com; Path=/; Max-Age="+maxAge+"; SameSite=Lax; Secure";}
};
const ffSharedAuthStorage={
 getItem(key){
  const count=Number(ffAuthCookie.read("ff_auth_count"))||0;
  if(count>0){const chunks=Array.from({length:count},(_,i)=>ffAuthCookie.read("ff_auth_"+i));if(chunks.some(chunk=>!chunk))return null;const encoded=chunks.join("");try{return decodeURIComponent(encoded);}catch(_){return null;}}
  try{const legacy=localStorage.getItem(key);if(legacy){this.setItem(key,legacy);localStorage.removeItem(key);return legacy;}}catch(_){}
  return null;
 },
 setItem(key,value){
  const encoded=encodeURIComponent(value),chunks=encoded.match(/.{1,3000}/g)||[""],oldCount=Number(ffAuthCookie.read("ff_auth_count"))||0;
  chunks.forEach((chunk,i)=>ffAuthCookie.write("ff_auth_"+i,chunk));
  for(let i=chunks.length;i<oldCount;i++)ffAuthCookie.write("ff_auth_"+i,"",0);
  ffAuthCookie.write("ff_auth_count",String(chunks.length));
 },
 removeItem(key){
  const count=Number(ffAuthCookie.read("ff_auth_count"))||0;
  for(let i=0;i<Math.max(count,8);i++)ffAuthCookie.write("ff_auth_"+i,"",0);
  ffAuthCookie.write("ff_auth_count","",0);
  try{localStorage.removeItem(key);}catch(_){}
 }
};
const client=window.FocusForgeSupabase||window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{storage:ffSharedAuthStorage,storageKey:"sb-vrtwvzatlnymtuqvzevj-auth-token",persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const KEY="ff-student-tools-v2";
const $=id=>document.getElementById(id);
let state={sessions:0,minutes:0,days:[],tasks:[],examName:"",examDate:""};
try{state=Object.assign(state,JSON.parse(localStorage.getItem(KEY)||"{}"));}catch(_){}
let seconds=1200,duration=1200,active=false,clock=null,deadline=0,card=null;
const routes=[["/studentstuff/","⌂","Overview"],["/studentstuff/study-timer/","ϟ","Focus timer"],["/studentstuff/exam-countdown/","◎","Exam countdown"],["/studentstuff/study-planner/","▱","Study planner"],["/studentstuff/progress/","★","Progress"]];
const route=location.pathname||"/studentstuff/";
const dateKey=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const streak=()=>{let n=0,d=new Date();if(!state.days.includes(dateKey(d)))d.setDate(d.getDate()-1);while(state.days.includes(dateKey(d))){n++;d.setDate(d.getDate()-1);}return n;};
const save=()=>localStorage.setItem(KEY,JSON.stringify(state));
function shell(username){$("ffRoot").innerHTML='<div class="ff-shell"><aside class="ff-sidebar"><a class="ff-brand" href="/" aria-label="FocusForger home"><span class="ff-brand-mark">F</span><span>FocusForger</span></a><div class="ff-side-label">STUDENT WORKSPACE</div><nav class="ff-side-nav" aria-label="Student tools">'+routes.map(r=>'<a href="'+r[0]+'" class="'+(route===r[0].replace(/\/$/,"")||route==="/studentstuff"&&r[0]==="/studentstuff/"?"active":"")+'"><span class="ico">'+r[1]+'</span>'+r[2]+'</a>').join("")+'</nav><div class="ff-side-bottom"><a class="ff-back" href="/">← Back to FocusForge game</a><div class="ff-muted" style="padding:0 12px;font-size:.8rem">Signed in as '+escapeHtml(username||"Player")+'</div></div></aside><main class="ff-main"><div class="ff-topline"><div class="ff-greeting"><h1 id="ffGreeting">Student workspace</h1><p>'+new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"})+'</p></div><div class="ff-topchips"><span class="ff-chip">🔥 '+streak()+' day streak</span><span class="ff-chip">◷ '+state.minutes+' focus min</span></div></div><div id="ffContent"></div><p class="ff-footer">Your study tools are private to this browser. Progress does not measure intelligence or prove that everyday attention has improved.</p></main></div>';renderRoute();}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function cardLink(icon,title,desc,path){return '<a class="ff-tool-card" href="'+path+'"><div class="ff-icon">'+icon+'</div><h2>'+title+'</h2><p>'+desc+'</p></a>';}
function renderRoute(){
 const host=$("ffContent");if(!host)return;
 if(route==="/studentstuff"||route==="/studentstuff/"){
 host.innerHTML='<section class="ff-card"><div class="ff-muted" style="font-weight:850;letter-spacing:2px;font-size:.72rem">YOUR STUDY SPACE</div><h2 style="font-size:1.8rem;margin-top:8px">Make room for what matters.</h2><p class="ff-muted">Choose a tool to focus, keep an upcoming date in view, and track your own progress. The study planner will be added after you share its PDF.</p></section><div class="ff-tool-grid">'+cardLink("ϟ","Focus timer","Start a focused work session with short and long session options.","/studentstuff/study-timer/")+cardLink("◎","Exam countdown","Keep an upcoming test or goal date in view.","/studentstuff/exam-countdown/")+cardLink("▱","Study planner","Waiting for your study planner PDF.","/studentstuff/study-planner/")+cardLink("★","Progress & achievements","Review completed sessions, focus minutes, and milestones.","/studentstuff/progress/")+'</div>';
 }else if(route==="/studentstuff/study-timer/"){
 host.innerHTML='<section class="ff-card"><div class="ff-muted">FOCUS SESSION</div><h2>Focus timer</h2><p class="ff-muted">Choose a session length, then start when you are ready. You can pause or reset at any time.</p><div class="ff-timer-wrap"><div class="ff-clock-ring"><div><div class="ff-clock" id="ffClock">20:00</div><div class="ff-clock-state" id="ffClockState">READY</div></div></div><div class="ff-session-meta" id="ffSessionMeta">Session '+(state.sessions+1)+' · '+state.sessions+' completed</div><div class="ff-progress-track"><span id="ffTimerProgress"></span></div><div class="ff-actions"><button class="ff-btn primary" id="ffStart">▷ Start focus</button><button class="ff-btn" id="ffReset">↻ Reset</button></div><div class="ff-actions"><button class="ff-btn" data-duration="1200">20 min focus</button><button class="ff-btn" data-duration="1500">25 min focus</button><button class="ff-btn" data-duration="300">5 min break</button></div></div><div class="ff-status" id="ffTimerStatus">Ready when you are.</div></section>';
 bindTimer();
 }else if(route==="/studentstuff/exam-countdown/"){
 host.innerHTML='<section class="ff-card"><div class="ff-muted">PLAN AHEAD</div><h2>Exam countdown</h2><p class="ff-muted">Save one upcoming exam, project deadline, or personal goal date.</p><label class="ff-field">Exam or goal name<input id="ffExamName" maxlength="60" placeholder="e.g. Science test"></label><label class="ff-field">Date<input id="ffExamDate" type="date"></label><button class="ff-btn primary" id="ffSaveExam">Save countdown</button><div class="ff-countdown" id="ffCountdown"></div><p class="ff-status" id="ffExamStatus"></p></section>';
 $("ffExamName").value=state.examName;$("ffExamDate").value=state.examDate;$("ffExamDate").min=dateKey(new Date());paintExam();$("ffSaveExam").onclick=()=>{const name=$("ffExamName").value.trim(),date=$("ffExamDate").value;if(!date){$("ffExamStatus").textContent="Choose a date first.";return;}if(date<dateKey(new Date())){$("ffExamStatus").textContent="Choose today or a future date.";return;}state.examName=name;state.examDate=date;save();paintExam();$("ffExamStatus").textContent="Countdown saved on this device.";};
 }else if(route==="/studentstuff/study-planner/"){
 renderStudyPlanner();
 }else if(route==="/studentstuff/progress/"){
 host.innerHTML='<section class="ff-card"><div class="ff-muted">YOUR ACTIVITY</div><h2>Progress & achievements</h2><p class="ff-muted">A record of sessions you completed in this browser.</p><div class="ff-stats" id="ffStats"></div><div class="ff-achievements" id="ffAchievements"></div><div class="ff-actions" style="justify-content:flex-start;margin-top:22px"><button class="ff-btn primary" id="ffShare">Create progress card</button><button class="ff-btn" id="ffDownload" hidden>Download card</button></div><div id="ffPreview"></div><p class="ff-muted" style="font-size:.82rem">Sharing is optional. The card contains totals and streak only, not your name, email, or exam details.</p></section>';
 renderStats();$("ffShare").onclick=shareCard;$("ffDownload").onclick=downloadCard;
 }else{host.innerHTML='<section class="ff-card"><h2>Page not found</h2><p class="ff-muted">That student tool does not exist.</p><a class="ff-btn primary" href="/studentstuff/">Back to Student Stuff</a></section>';}
}
let plannerDate=dateKey(new Date());
function plannerKey(){return "ff-study-planner-v1-"+plannerDate;}
function plannerLoad(){try{return Object.assign({tasks:Array.from({length:8},()=>({subject:"",goal:"",minutes:"",done:false})),blocks:Array.from({length:4},()=>({focus:"",focusDone:false,breakText:"",breakDone:false})),micro:["","",""],drop:false,levelStars:Array.from({length:5},()=>[0,0,0,0,0]),shields:[false,false,false,false,false,false,false],xpToday:0,totalXP:0,reflection:{}},JSON.parse(localStorage.getItem(plannerKey())||"{}"));}catch(_){return {tasks:[],blocks:[],micro:["","",""],drop:false,levelStars:Array.from({length:5},()=>[0,0,0,0,0]),shields:[],xpToday:0,totalXP:0,reflection:{}};}}
let planner=plannerLoad();
function plannerSave(){localStorage.setItem(plannerKey(),JSON.stringify(planner));}
function plannerEsc(v){return escapeHtml(v??"");}
function renderStudyPlanner(){
 const host=$("ffContent");
 host.innerHTML='<section class="ff-planner-head"><div class="ff-muted">FOCUSFORGE QUEST</div><h2>Daily Study Planner</h2><p>Homework quests, focus sessions and your adventure progress, all in one place.</p><div class="ff-planner-actions"><button type="button" class="ff-btn primary ff-planner-print-btn" id="plPrint">Print / Save as PDF</button></div><div class="ff-planner-meta"><label>Name<input id="plName" maxlength="40" placeholder="Your name"></label><label>Date<input id="plDate" type="date"></label><div class="ff-weekdays">M　T　W　T　F　S　S</div></div></section><section class="ff-card ff-planner-section"><h2>⭐ Today’s Homework & Study Quests</h2><p class="ff-muted">Rank your quests by priority. Start with the hardest or most urgent one, then tick it off.</p><div class="ff-table-wrap"><table class="ff-planner-table"><thead><tr><th>#</th><th>Subject</th><th>Assignment / study goal</th><th>Est. time</th><th>Done</th></tr></thead><tbody id="plTasks"></tbody></table></div><div class="ff-planner-total">Total study time: <strong id="plTotal">0 min</strong></div></section><section class="ff-card ff-planner-section"><h2>⭐ Focus & Brain Warm-Up Tracker</h2><p class="ff-muted">Study for 25 minutes, then take a 5-minute FocusForge brain break. Check each block as you finish it.</p><div class="ff-table-wrap"><table class="ff-planner-table ff-block-table"><thead><tr><th>Round</th><th>25-min study block: my focus</th><th>Done</th><th>5-min brain break: game & score</th><th>Done</th></tr></thead><tbody id="plBlocks"></tbody></table></div><div class="ff-planner-total">Focus minutes today: <strong id="plFocus">0 min</strong></div></section><div class="ff-planner-bottom"><section class="ff-card ff-planner-section"><h2>Daily Micro-Quests</h2><div id="plMicro"></div></section><section class="ff-card ff-planner-section ff-drop"><h2>The Daily Drop</h2><p>Open today’s drop in FocusForge to claim your bonus.</p><strong>+250 XP</strong><label><input id="plDrop" type="checkbox"> Claimed today</label></section></div><section class="ff-card ff-planner-section"><h2>⭐ Campaign & Star Progress</h2><p class="ff-muted">Color one star for every star you earn. Three per level, 75 in total. Enter your stars for each level.</p><div class="ff-world-grid" id="plWorlds"></div><div class="ff-planner-total">Total stars: <strong id="plStarTotal">0 / 75</strong></div></section><section class="ff-card ff-planner-section"><h2>⭐ Streak Shields</h2><p class="ff-muted">Finished all your homework? Mark each day’s shield.</p><div class="ff-shields" id="plShields"></div><p class="ff-muted" id="plShieldCount"></p></section><section class="ff-card ff-planner-section"><h2>⭐ XP Rank & Daily Reflection</h2><p class="ff-muted">Track your XP and see how close you are to Diamond.</p><div class="ff-xp-labels"><span>Rookie</span><span>Diamond</span></div><div class="ff-xp-bar"><span id="plXpBar"></span></div><div class="ff-xp-inputs"><label>Today’s XP<input id="plXpToday" type="number" min="0" max="2600"></label><label>Total XP<input id="plXpTotal" type="number" min="0" max="2600"></label><label>Rank<strong id="plRank">Rookie</strong></label></div><div class="ff-reflection"><h3>Daily Reflection</h3><label>Best accuracy (%)<input id="plAccuracy" type="number" min="0" max="100"></label><label>Hardest subject I tackled today<input id="plHardest" maxlength="80"></label><label>Tomorrow’s top priority<textarea id="plPriority" rows="3" maxlength="500"></textarea></label></div></section><p class="ff-planner-note">Planner entries are saved in this browser on this device. Campaign stars and XP are entered here manually; they do not automatically change your game account.</p>';
 $("plPrint").onclick=()=>window.print();
 $("plName").value=localStorage.getItem("ff-planner-name")||"";$("plDate").value=plannerDate;$("plName").onchange=()=>localStorage.setItem("ff-planner-name",$("plName").value);$("plDate").onchange=()=>{plannerDate=$("plDate").value||dateKey(new Date());planner=plannerLoad();renderStudyPlanner();};
 $("plTasks").innerHTML=planner.tasks.map((t,i)=>'<tr><td>'+(i+1)+'</td><td><input data-task="'+i+'" data-field="subject" value="'+plannerEsc(t.subject)+'"></td><td><input data-task="'+i+'" data-field="goal" value="'+plannerEsc(t.goal)+'"></td><td><input data-task="'+i+'" data-field="minutes" type="number" min="0" max="1440" value="'+plannerEsc(t.minutes)+'"></td><td><input data-task="'+i+'" data-field="done" type="checkbox" '+(t.done?"checked":"")+'></td></tr>').join("");
 $("plTasks").querySelectorAll("input").forEach(el=>el.onchange=()=>{let t=planner.tasks[+el.dataset.task],f=el.dataset.field;t[f]=f==="done"?el.checked:el.value;plannerSave();paintPlannerTotals();});
 $("plBlocks").innerHTML=planner.blocks.map((b,i)=>'<tr><td>'+(i+1)+'</td><td><input data-block="'+i+'" data-field="focus" value="'+plannerEsc(b.focus)+'" placeholder="Focus goal"></td><td><input type="checkbox" data-block="'+i+'" data-field="focusDone" '+(b.focusDone?"checked":"")+'></td><td><input data-block="'+i+'" data-field="breakText" value="'+plannerEsc(b.breakText)+'" placeholder="Game & score"></td><td><input type="checkbox" data-block="'+i+'" data-field="breakDone" '+(b.breakDone?"checked":"")+'></td></tr>').join("");
 $("plBlocks").querySelectorAll("input").forEach(el=>el.onchange=()=>{let b=planner.blocks[+el.dataset.block],f=el.dataset.field;b[f]=el.type==="checkbox"?el.checked:el.value;plannerSave();paintPlannerTotals();});
 $("plMicro").innerHTML=planner.micro.map((v,i)=>'<label class="ff-micro"><input type="checkbox"><input data-micro="'+i+'" value="'+plannerEsc(v)+'" placeholder="Write a small quest"></label>').join("");
 $("plMicro").querySelectorAll("[data-micro]").forEach(el=>el.onchange=()=>{planner.micro[+el.dataset.micro]=el.value;plannerSave();});
 $("plDrop").checked=!!planner.drop;$("plDrop").onchange=()=>{planner.drop=$("plDrop").checked;plannerSave();};
 $("plWorlds").innerHTML=planner.levelStars.map((levels,i)=>'<div class="ff-world-row"><strong>World '+(i+1)+'</strong><div class="ff-star-picks">'+levels.map((n,j)=>'<label>Level '+(j+1)+'<select data-world="'+i+'" data-level="'+j+'">'+[0,1,2,3].map(x=>'<option value="'+x+'" '+(x===n?"selected":"")+'>'+x+' ★</option>').join("")+'</select></label>').join("")+'</div><span id="plWorldScore'+i+'">'+levels.reduce((a,b)=>a+b,0)+'/15</span></div>').join("");
 $("plWorlds").querySelectorAll("select").forEach(el=>el.onchange=()=>{planner.levelStars[+el.dataset.world][+el.dataset.level]=+el.value;plannerSave();paintPlannerRewards();});
 $("plShields").innerHTML=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((d,i)=>'<label><input type="checkbox" data-shield="'+i+'" '+(planner.shields[i]?"checked":"")+'> <span>♢<small>'+d+'</small></span></label>').join("");
 $("plShields").querySelectorAll("input").forEach(el=>el.onchange=()=>{planner.shields[+el.dataset.shield]=el.checked;plannerSave();paintPlannerRewards();});
 $("plXpToday").value=planner.xpToday||0;$("plXpTotal").value=planner.totalXP||0;
 ["plXpToday","plXpTotal"].forEach(id=>$(id).onchange=()=>{planner[id==="plXpToday"?"xpToday":"totalXP"]=Math.max(0,Math.min(2600,+$(id).value||0));plannerSave();paintPlannerRewards();});
 let rf=planner.reflection||{};$("plAccuracy").value=rf.accuracy||"";$("plHardest").value=rf.hardest||"";$("plPriority").value=rf.priority||"";
 [["plAccuracy","accuracy"],["plHardest","hardest"],["plPriority","priority"]].forEach(([id,k])=>$(id).onchange=()=>{planner.reflection[k]=$(id).value;plannerSave();});
 paintPlannerTotals();paintPlannerRewards();
}
function paintPlannerTotals(){$("plTotal").textContent=planner.tasks.reduce((s,t)=>s+(+t.minutes||0),0)+" min";$("plFocus").textContent=planner.blocks.reduce((s,b)=>s+(b.focusDone?25:0),0)+" min";}
function paintPlannerRewards(){let stars=0;planner.levelStars.forEach((a,i)=>{let n=a.reduce((x,y)=>x+y,0);stars+=n;$("plWorldScore"+i).textContent=n+"/15";});$("plStarTotal").textContent=stars+" / 75";$("plShieldCount").textContent=planner.shields.filter(Boolean).length+" shields banked";let xp=Math.min(2600,planner.totalXP||0);$("plXpBar").style.width=(xp/2600*100)+"%";$("plRank").textContent=xp>=2600?"Diamond":xp>=1950?"Platinum":xp>=1300?"Gold":xp>=650?"Silver":"Rookie";}

function bindTimer(){
 $("ffStart").onclick=()=>{if(active){pause();return;}if(seconds<=0){seconds=duration;paintTimer();}active=true;deadline=Date.now()+seconds*1000;clock=setInterval(tick,200);$("ffStart").textContent="Ⅱ Pause";$("ffClockState").textContent=duration===300?"BREAKING":"FOCUSING";};
 $("ffReset").onclick=()=>{pause();seconds=duration;paintTimer();$("ffClockState").textContent=duration===300?"BREAK READY":"READY";$("ffTimerStatus").textContent="Timer reset.";};
 document.querySelectorAll("[data-duration]").forEach(b=>b.onclick=()=>{pause();duration=Number(b.dataset.duration);seconds=duration;paintTimer();document.querySelectorAll("[data-duration]").forEach(x=>x.classList.toggle("selected",x===b));$("ffClockState").textContent=duration===300?"BREAK READY":"READY";$("ffTimerStatus").textContent="Session length updated.";});
 paintTimer();
}
function pause(){if(active)seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000));active=false;clearInterval(clock);clock=null;if($("ffStart"))$("ffStart").textContent="▷ Resume";paintTimer();}
function paintTimer(){if(!$("ffClock"))return;$("ffClock").textContent=String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");$("ffTimerProgress").style.width=((duration-seconds)/duration*100)+"%";}
function tick(){seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000));paintTimer();if(seconds===0){pause();$("ffStart").textContent="↻ Start again";$("ffClockState").textContent="COMPLETE";$("ffTimerStatus").textContent=duration===300?"Break complete. Ready when you are.":"Focus session complete. Take a short break if you need one.";if(duration!==300){state.sessions++;state.minutes+=Math.round(duration/60);const today=dateKey(new Date());if(!state.days.includes(today))state.days.push(today);save();$("ffSessionMeta").textContent="Session "+state.sessions+" · "+state.sessions+" completed";const chips=document.querySelector(".ff-topchips");if(chips)chips.innerHTML='<span class="ff-chip">🔥 '+streak()+' day streak</span><span class="ff-chip">◷ '+state.minutes+' focus min</span>';}}}
function paintExam(){if(!$("ffCountdown"))return;if(!state.examDate){$("ffCountdown").textContent="Add a date to start your countdown.";return;}const today=new Date();today.setHours(0,0,0,0);const target=new Date(state.examDate+"T00:00:00");const n=Math.round((target-today)/86400000);$("ffCountdown").textContent=n<0?"That date has passed.":n===0?"Today is the day!":n+" day"+(n===1?"":"s")+" to go"+(state.examName?" until "+state.examName:"") +"."; }
function paintTasks(){const h=$("ffTasks");if(!h)return;h.replaceChildren();state.tasks.forEach((t,i)=>{const row=document.createElement("label");row.className="ff-task";const c=document.createElement("input");c.type="checkbox";c.checked=!!t.done;c.onchange=()=>{state.tasks[i].done=c.checked;save();paintTasks();};const span=document.createElement("span");span.textContent=t.text;if(t.done)span.style.textDecoration="line-through";const rm=document.createElement("button");rm.className="ff-btn";rm.textContent="Remove";rm.onclick=()=>{state.tasks.splice(i,1);save();paintTasks();};row.append(c,span,rm);h.append(row);});if(!state.tasks.length)h.innerHTML='<div class="ff-empty">No tasks yet. Add one above to get started.</div>';}
function addTask(){const v=$("ffTaskInput").value.trim();if(!v)return;state.tasks.push({text:v,done:false});$("ffTaskInput").value="";save();paintTasks();}
function renderStats(){const stats=$("ffStats");if(!stats)return;stats.innerHTML="";[["Focus sessions",state.sessions],["Focus minutes",state.minutes],["Current streak",streak()+" days"]].forEach(v=>{const d=document.createElement("div");d.className="ff-stat";d.innerHTML="<strong>"+v[1]+"</strong><span>"+v[0]+"</span>";stats.append(d);});const badges=[["First session",state.sessions>=1],["Five sessions",state.sessions>=5],["One hour focused",state.minutes>=60],["Three-day streak",streak()>=3]];$("ffAchievements").innerHTML="";badges.forEach(b=>{const item=document.createElement("span");item.className="ff-achievement"+(b[1]?" earned":"");item.textContent=(b[1]?"★ ":"🔒 ")+b[0];$("ffAchievements").append(item);});}
function shareCard(){const c=document.createElement("canvas");c.width=1000;c.height=560;const x=c.getContext("2d");const grad=x.createLinearGradient(0,0,1000,560);grad.addColorStop(0,"#24242b");grad.addColorStop(1,"#090909");x.fillStyle=grad;x.fillRect(0,0,1000,560);x.fillStyle="#dedee2";x.font="bold 34px system-ui";x.fillText("FOCUSFORGER · STUDY REPORT",60,80);x.fillStyle="#fff";x.font="bold 62px system-ui";x.fillText(state.sessions+" focus sessions",60,205);x.font="42px system-ui";x.fillText(state.minutes+" focus minutes",60,285);x.fillText(streak()+" day streak",60,365);x.fillStyle="#ffd43b";x.font="bold 30px system-ui";x.fillText("Build your own study rhythm · focusforger.com",60,480);card=c;$("ffPreview").replaceChildren(c);c.style.maxWidth="100%";c.style.borderRadius="14px";$("ffDownload").hidden=false;}
function downloadCard(){if(!card)return;card.toBlob(blob=>{const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download="focusforger-study-report.png";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});}
function authStorageDiagnostic(){const count=Number(ffAuthCookie.read("ff_auth_count"))||0;let present=0;for(let i=0;i<count;i++){if(ffAuthCookie.read("ff_auth_"+i))present++;}return "Shared sign-in cookies: "+present+" of "+count+" chunks visible on this page.";}\nasync function start(){
 const renderVerifyError=(message)=>{
  $("ffRoot").innerHTML='<div class="ff-lock"><div class="ff-lock-icon">⚠️</div><h1>Sign-in check timed out</h1><p class="ff-muted">'+escapeHtml(message)+'</p><p class="ff-muted" style="font-size:.82rem">'+escapeHtml(authStorageDiagnostic())+'</p><div class="ff-actions" style="justify-content:center"><button class="ff-btn primary" id="ffRetryAuth" type="button">Try again</button><a class="ff-btn" href="/?studentstuff=1">Return to sign in</a></div><p><a href="/">← Back to FocusForge</a></p></div>';
  const retry=$("ffRetryAuth");if(retry)retry.onclick=()=>{retry.disabled=true;retry.textContent="Checking…";start();};
 };
 try{
  const result=await Promise.race([
   client.auth.getSession(),
   new Promise((_,reject)=>setTimeout(()=>reject(new Error("The account service did not respond within 10 seconds. Check your connection and try again.")),10000))
  ]);
  const {data,error}=result;if(error)throw error;
  if(!data.session?.user){
   $("ffRoot").innerHTML='<div class="ff-lock"><div class="ff-lock-icon">🔒</div><h1>Student Stuff is for members</h1><p class="ff-muted">Create a free FocusForger account or sign in to access your student workspace.</p><p class="ff-muted" style="font-size:.82rem;border:1px solid #526587;border-radius:10px;padding:10px">'+escapeHtml(authStorageDiagnostic())+'</p><a class="ff-btn primary" href="/?studentstuff=1">Sign in or create account</a><p><a href="/">← Back to FocusForge</a></p></div>';
   return;
  }
  const user=data.session.user;const username=user.user_metadata?.username||user.email?.split("@")[0]||"Player";
  shell(username);
  client.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"&&!session?.user)location.replace("/");});
 }catch(e){
  renderVerifyError(e?.message||"Unknown session error");
  console.error("Student Stuff session check failed:",e);
 }
}
start();
})();