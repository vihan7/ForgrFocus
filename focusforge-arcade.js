/* FocusForger arcade feedback, daily board, quests, and bonus wave. */
(() => {
 "use strict";
 const $=id=>document.getElementById(id);
 let streak=0,lastCorrectAt=0,multiplier=1,ghostBest=0;
 let audioContext=null,bonusTimer=null,bonusOverlay=null,bonusHits=0,bonusTargets=5,ghostEnabled=true;
 function sound(freq,duration=0.09,type="sine",volume=0.035){
  if($("soundToggle")?.getAttribute("aria-pressed")==="false")return;
  try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;audioContext ||= new C();if(audioContext.state==="suspended")audioContext.resume();
   const osc=audioContext.createOscillator(),gain=audioContext.createGain();osc.type=type;osc.frequency.value=freq;gain.gain.setValueAtTime(volume,audioContext.currentTime);gain.gain.exponentialRampToValueAtTime(0.001,audioContext.currentTime+duration);osc.connect(gain);gain.connect(audioContext.destination);osc.start();osc.stop(audioContext.currentTime+duration);
  }catch(_){}
 }
 function paintCombo(){
  const hud=$("comboHud");if(!hud)return;hud.hidden=true;
  if(!window.FocusForgeGame?.isActive?.())return;hud.hidden=false;
  $("comboMultiplier").textContent=multiplier+"×";
  $("comboLabel").textContent=multiplier===5?"FEVER MODE!":streak>0?streak+" match streak":"Build a streak";
  hud.classList.toggle("fever",multiplier===5);
  document.body.classList.toggle("combo-glow",multiplier>=2);
  document.body.classList.toggle("fever-glow",multiplier===5);
 }
 function onCorrect(){
  const now=performance.now();streak=now-lastCorrectAt<=1700?streak+1:1;lastCorrectAt=now;
  multiplier=streak>=10?5:streak>=6?3:streak>=3?2:1;
  sound(460+Math.min(streak,10)*65,0.1,"sine",0.035);paintCombo();return multiplier;
 }
 function onWrong(){
  streak=0;multiplier=1;lastCorrectAt=0;paintCombo();
  document.body.classList.remove("game-hit");void document.body.offsetWidth;document.body.classList.add("game-hit");
  sound(105,0.18,"triangle",0.07);
  setTimeout(()=>document.body.classList.remove("game-hit"),190);
 }
 function progress(percent,world,level){
  const current=Math.max(0,Math.min(100,percent));
  const key="focusforge-ghost-best-"+world+"-"+level;
  try{ghostBest=Number(localStorage.getItem(key))||0;}catch(_){ghostBest=0;}
  const hud=$("ghostHud");if(hud)hud.hidden=!ghostEnabled;
  if($("ghostCurrentBar"))$("ghostCurrentBar").style.width=current+"%";
  if($("ghostBestBar"))$("ghostBestBar").style.width=ghostBest+"%";
  if(current>ghostBest){ghostBest=current;try{localStorage.setItem(key,String(current));}catch(_){}}
 }
 function particle(button){
  if(!button||window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)return;
  button.style.position="relative";
  for(let i=0;i<7;i++){
   const dot=document.createElement("span");const angle=(Math.PI*2*i)/7,dist=18+Math.random()*14;
   dot.setAttribute("aria-hidden","true");dot.style.cssText="position:absolute;left:50%;top:50%;width:6px;height:6px;border-radius:50%;background:#9fffe1;pointer-events:none;z-index:5;transform:translate(-50%,-50%);transition:transform .34s ease-out,opacity .34s ease-out;";
   button.appendChild(dot);requestAnimationFrame(()=>{dot.style.transform="translate(calc(-50% + "+Math.cos(angle)*dist+"px),calc(-50% + "+Math.sin(angle)*dist+"px))";dot.style.opacity="0";});setTimeout(()=>dot.remove(),380);
  }
 }
 function reset(){
  streak=0;lastCorrectAt=0;multiplier=1;paintCombo();
  if($("ghostHud"))$("ghostHud").hidden=true;
  if($("ghostCurrentBar"))$("ghostCurrentBar").style.width="0%";
  if($("ghostBestBar"))$("ghostBestBar").style.width="0%";
 }
 function renderQuests(){
  const list=$("dailyQuestList");if(!list||!window.FocusForgeGame?.getDailyQuests)return;
  list.replaceChildren();
  window.FocusForgeGame.getDailyQuests().forEach(q=>{
   const row=document.createElement("div");row.className="daily-quest"+(q.done?" done":"");
   const title=document.createElement("span");title.textContent=(q.done?"✓ ":"")+q.label;
   const reward=document.createElement("small");reward.textContent=q.done?"CLAIMED":"+"+q.reward+" XP · "+q.progress+"/"+q.target;
   row.append(title,reward);list.appendChild(row);
  });
 }
 function openDailyLeaderboard(){
  let overlay=$("dailyLeaderboardOverlay");
  if(!overlay){
   overlay=document.createElement("div");overlay.id="dailyLeaderboardOverlay";overlay.className="overlay";
   overlay.innerHTML='<section class="modal" style="width:min(550px,100%)"><div class="big">🌟</div><h2>Daily Challenge Leaderboard</h2><p id="dailyLeaderboardDate"></p><div id="dailyLeaderboardRows" style="max-height:360px;overflow:auto;text-align:left">Loading…</div><div class="actions"><button class="btn secondary" id="closeDailyLeaderboard">Close</button></div></section>';
   document.body.appendChild(overlay);$("closeDailyLeaderboard").onclick=()=>overlay.classList.remove("show");
  }
  const host=$("dailyLeaderboardRows");
  const date=new Date().toISOString().slice(0,10);
  $("dailyLeaderboardDate").textContent="UTC date: "+date;
  host.textContent="Loading today’s scores…";overlay.classList.add("show");
  (async()=>{
   try{
    const client=window.FocusForgeSupabase;
    if(!client)throw new Error("Supabase client is not initialized. Please refresh and try again.");
    const {data,error}=await client.from("daily_challenge_entries")
     .select("user_id,username,score,level_number")
     .eq("challenge_date",date).order("score",{ascending:false}).limit(25);
    if(error)throw error;
    host.replaceChildren();
    if(!data?.length){host.textContent="No scores yet today. Be the first to complete the daily challenge!";return;}
    const ids=data.map(x=>x.user_id);
    const {data:profiles,error:profileError}=await client.from("profile_customizations")
     .select("user_id,display_name,avatar,badge").in("user_id",ids);
    const map=new Map((profileError?[]:(profiles||[])).map(x=>[x.user_id,x]));
    data.forEach((entry,i)=>{
     const p=map.get(entry.user_id)||{},row=document.createElement("div");row.className="room-player";
     const name=document.createElement("span");name.textContent=(i+1)+". "+(p.avatar||"🧠")+" "+(p.display_name||entry.username||"Player")+(p.badge?" · "+p.badge:"");
     const score=document.createElement("b");score.textContent=Number(entry.score).toLocaleString()+" pts";row.append(name,score);host.appendChild(row);
    });
   }catch(error){
    console.error("Daily leaderboard load failed:",error);
    host.textContent="Couldn’t load today’s leaderboard. "+(error?.message||"Please refresh and try again.");
   }
  })();
 }
 function closeBonus(message){
  clearInterval(bonusTimer);bonusTimer=null;
  if(bonusOverlay){bonusOverlay.remove();bonusOverlay=null;}
  const btn=$("bonusRoundStart");if(btn)btn.hidden=true;
  if(message&&$("resultText"))$("resultText").textContent+=" "+message;
 }
 function startBonus(){
  if(bonusOverlay||!window.FocusForgeGame?.getLastLevelXp?.())return;
  bonusHits=0;bonusTargets=5;
  bonusOverlay=document.createElement("div");bonusOverlay.className="overlay show";bonusOverlay.style.zIndex="12000";
  const panel=document.createElement("section");panel.className="modal";panel.style.width="min(520px,100%)";
  const heading=document.createElement("h2");heading.textContent="⚡ 5-Second Bonus Wave";
  const copy=document.createElement("p");copy.textContent="Catch all 5 golden sparks before time runs out to double the XP from your level!";
  const timer=document.createElement("strong");timer.textContent="5.0s";timer.style.cssText="display:block;font-size:2rem;color:var(--gold);margin:12px";
  const field=document.createElement("div");field.style.cssText="position:relative;height:220px;margin-top:12px;border:1px solid var(--line);border-radius:18px;overflow:hidden;background:#0b1428";
  panel.append(heading,copy,timer,field);bonusOverlay.appendChild(panel);document.body.appendChild(bonusOverlay);
  const symbols=["✦","✧","★","✦","✧","●","◆","●","◆"];
  symbols.sort(()=>Math.random()-.5).forEach((symbol,index)=>{
   const b=document.createElement("button");b.type="button";b.textContent=symbol;b.style.cssText="position:absolute;width:42px;height:42px;border:0;border-radius:50%;font-size:1.5rem;cursor:pointer;left:"+ (4+Math.random()*86)+"%;top:"+(5+Math.random()*72)+"%;background:"+(index<5?"#ffe27a":"#263858")+";color:"+(index<5?"#3b2600":"#a9bad7");
   b.dataset.target=String(index<5);b.onclick=()=>{
    if(b.disabled)return;b.disabled=true;b.style.opacity=".25";
    if(b.dataset.target==="true"){bonusHits++;sound(650+bonusHits*80,.08);copy.textContent="Golden sparks: "+bonusHits+"/5";}
    else sound(120,.1,"triangle",.04);
    if(bonusHits>=5){const amount=window.FocusForgeGame.getLastLevelXp();window.FocusForgeGame.addXP(amount);closeBonus("Bonus wave cleared! +"+amount+" XP — your level XP was doubled.");renderQuests();}
   };field.appendChild(b);
  });
  let ends=Date.now()+5000;
  bonusTimer=setInterval(()=>{const left=Math.max(0,ends-Date.now());timer.textContent=(left/1000).toFixed(1)+"s";if(left<=0)closeBonus("Bonus wave ended. Your original level rewards are safe—try again after your next clear.");},50);
 }
 $("ghostToggle")?.addEventListener("click",()=>{ghostEnabled=!ghostEnabled;$("ghostToggle").textContent=ghostEnabled?"👻 Ghost: On":"👻 Ghost: Off";$("ghostToggle").setAttribute("aria-pressed",String(ghostEnabled));if($("ghostHud"))$("ghostHud").hidden=!ghostEnabled;});
 $("bonusRoundStart")?.addEventListener("click",startBonus);
 $("dailyLeaderboardBtn")?.addEventListener("click",openDailyLeaderboard);
 window.addEventListener("focusforge:quests-updated",renderQuests);
 window.FocusForgeArcade=Object.freeze({onCorrect,onWrong,progress,particle,reset,renderQuests,showBonus:()=>{const b=$("bonusRoundStart"),available=window.FocusForgeGame?.getLastLevelXp?.()>0;if(b)b.hidden=!available;if(available&&Math.random()<0.3){b.textContent="⚡ Bonus wave!";setTimeout(()=>{if(b&&!b.hidden&&!bonusOverlay&&!window.focusForgeRoomWaitingForResults&&!window.focusForgeRoomResultsActive&&$("overlay")?.classList.contains("show"))startBonus();},700);}}});
 renderQuests();
})();