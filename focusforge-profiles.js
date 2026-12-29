/* FocusForger player profile customization. */
(() => {
 "use strict";
 const $p=id=>document.getElementById(id);
 const avatars=["🧠","🚀","🦊","🐼","🐸","🐙","🦉","🐲","👾","🌟","💎","🔥"];
 const themes=[
  {id:"midnight",label:"Midnight",min:0,colors:["#091020","#67e8f9"]},
  {id:"ocean",label:"Ocean",min:300,colors:["#062a3b","#53d8e8"]},
  {id:"violet",label:"Violet",min:750,colors:["#21123f","#c4a2ff"]},
  {id:"ember",label:"Ember",min:1300,colors:["#351a22","#ffad72"]},
  {id:"cosmic",label:"Cosmic",min:2000,colors:["#101a3c","#a9b5ff"]}
 ];
 const badges=[{id:"ROOKIE",label:"Rookie",min:0},{id:"BRONZE",label:"Bronze",min:300},{id:"SILVER",label:"Silver",min:750},{id:"GOLD",label:"Gold",min:1300},{id:"PLATINUM",label:"Platinum",min:2000},{id:"DIAMOND",label:"Diamond",min:2600}];
 let profile={display_name:"",avatar:"🧠",theme:"midnight",badge:"ROOKIE"},selectedAvatar="🧠";
 const xp=()=>window.FocusForgeGame?.getXP?.()||0, unlocked=list=>list.filter(item=>xp()>=item.min);
 function status(message,error=false){const el=$p("profileStatus");if(el){el.textContent=message;el.className="profile-status"+(error?" error":"");}}
 function applyTheme(id){const t=themes.find(x=>x.id===id)||themes[0];document.documentElement.style.setProperty("--bg",t.colors[0]);document.documentElement.style.setProperty("--cyan",t.colors[1]);document.body.dataset.profileTheme=t.id;}
 function renderAvatars(){const wrap=$p("profileAvatarChoices");if(!wrap)return;wrap.replaceChildren();avatars.forEach(a=>{const b=document.createElement("button");b.type="button";b.className="profile-avatar-choice"+(selectedAvatar===a?" selected":"");b.textContent=a;b.setAttribute("aria-label","Choose avatar "+a);b.setAttribute("aria-pressed",String(selectedAvatar===a));b.onclick=()=>{selectedAvatar=a;renderAvatars();preview();};wrap.appendChild(b);});}
 function renderOptions(){
  const t=$p("profileTheme"),b=$p("profileBadge");if(!t||!b)return;t.replaceChildren();b.replaceChildren();
  themes.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.label+(xp()<x.min?" · unlock at "+x.min+" XP":"");o.disabled=xp()<x.min;t.appendChild(o);});
  unlocked(badges).forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.label+" badge";b.appendChild(o);});
  t.value=themes.some(x=>x.id===profile.theme&&xp()>=x.min)?profile.theme:"midnight";
  b.value=unlocked(badges).some(x=>x.id===profile.badge)?profile.badge:"ROOKIE";
 }
 function preview(){const name=($p("profileDisplayName")?.value||profile.display_name||window.FocusForgeAccount?.username||"Player").trim(),theme=$p("profileTheme")?.value||profile.theme,badge=$p("profileBadge")?.value||profile.badge;
  if($p("profileAvatarPreview"))$p("profileAvatarPreview").textContent=selectedAvatar;
  if($p("profileNamePreview"))$p("profileNamePreview").textContent=name||"Player";
  if($p("profileBadgePreview"))$p("profileBadgePreview").textContent=badge;
  const box=$p("profilePreview");if(box)box.style.borderColor=(themes.find(x=>x.id===theme)||themes[0]).colors[1];
 }
 async function load(){if(!window.FocusForgeAccount?.user)return;const {data,error}=await window.FocusForgeSupabase.from("profile_customizations").select("display_name,avatar,theme,badge").eq("user_id",window.FocusForgeAccount?.user.id).maybeSingle();if(error){console.warn("Profile lookup:",error.message);return;}
  if(data)profile={...profile,...data};selectedAvatar=profile.avatar||"🧠";if($p("profileDisplayName"))$p("profileDisplayName").value=profile.display_name||window.FocusForgeAccount?.username||"";
  renderAvatars();renderOptions();$p("profileTheme").value=profile.theme||"midnight";$p("profileBadge").value=profile.badge||"ROOKIE";applyTheme(profile.theme);preview();
  const chip=$p("profileHeaderChip");if(chip)chip.textContent=selectedAvatar+" "+(profile.display_name||window.FocusForgeAccount?.username||"Player");
 }
 async function save(){if(!window.FocusForgeAccount?.user){status("Sign in to save your profile. Guest progress will transfer when you create an account.",true);return;}
  const display_name=$p("profileDisplayName").value.trim(),theme=$p("profileTheme").value,badge=$p("profileBadge").value;
  if(!/^[A-Za-z0-9_ -]{3,20}$/.test(display_name)){status("Display name must be 3–20 characters and use letters, numbers, spaces, _ or -.",true);return;}
  if(!unlocked(themes).some(x=>x.id===theme)||!unlocked(badges).some(x=>x.id===badge)){status("That cosmetic is not unlocked yet.",true);return;}
  const button=$p("saveProfileBtn");button.disabled=true;status("Saving your profile…");
  try{const {error}=await window.FocusForgeSupabase.from("profile_customizations").upsert({user_id:window.FocusForgeAccount?.user.id,display_name,avatar:selectedAvatar,theme,badge,updated_at:new Date().toISOString()},{onConflict:"user_id"});if(error)throw error;
   profile={display_name,avatar:selectedAvatar,theme,badge};applyTheme(theme);preview();$p("profileHeaderChip").textContent=selectedAvatar+" "+display_name;status("Profile saved! Your public profile is ready.");
  }catch(error){console.error(error);status(error.message||"Could not save. Run the PR #57 SQL setup first.",true);}finally{button.disabled=false;}
 }
 function setTab(name){
  document.querySelectorAll("[data-profile-tab]").forEach(function(button){const active=button.dataset.profileTab===name;button.classList.toggle("active",active);button.setAttribute("aria-selected",String(active));});
  document.querySelectorAll("[data-profile-panel]").forEach(function(panel){panel.hidden=panel.dataset.profilePanel!==name;});
 }
 function refreshStats(){
  const target=$p("profileStatsSnapshot");if(!target)return;
  const ids=[["Total stars","stars"],["Best score","best"],["Current score","currentScore"],["Accuracy","accuracy"],["Total XP","xpTotal"],["Current rank","xpRank"],["Campaign progress","clearedCount"]];
  target.replaceChildren();
  ids.forEach(function(pair){const source=$p(pair[1]);const card=document.createElement("div");card.className="profile-stat-card";const title=document.createElement("span");title.textContent=pair[0];const value=document.createElement("strong");value.textContent=source&&source.textContent.trim()?source.textContent.trim():"—";card.append(title,value);target.appendChild(card);});
 }
 function refreshHistory(){
  const target=$p("profileHistoryList");if(!target)return;
  const user=window.FocusForgeAccount?.user;
  if(!user){target.textContent="Sign in to view your play history.";return;}
  target.replaceChildren();
  const loading=document.createElement("p");loading.className="muted";loading.textContent="Loading your recent plays…";target.appendChild(loading);
  window.FocusForgeSupabase.from("play_history")
   .select("id,mode,result,world_number,level_number,level_name,score,accuracy,attempts,correct_answers,rounds_completed,duration_seconds,stars_awarded,xp_earned,first_clear,played_at")
   .eq("user_id",user.id)
   .order("played_at",{ascending:false})
   .limit(50)
   .then(function({data,error}){
    if(window.FocusForgeAccount?.user?.id!==user.id)return;
    target.replaceChildren();
    if(error){
     const message=document.createElement("p");message.className="muted";
     message.textContent=/play_history|schema cache|does not exist/i.test(error.message||"")
      ?"Play history is not set up yet. Run supabase/play_history.sql in the Supabase SQL Editor."
      :"Your play history could not be loaded: "+(error.message||"Unknown database error");
     target.appendChild(message);return;
    }
    if(!data||!data.length){
     const empty=document.createElement("p");empty.className="muted";
     empty.textContent="No finished plays yet. Complete or finish a level and your result will appear here.";
     target.appendChild(empty);return;
    }
    data.forEach(function(play){
     const card=document.createElement("article");card.className="profile-history-card";
     const top=document.createElement("div");top.className="profile-history-top";
     const title=document.createElement("strong");
     title.textContent="World "+play.world_number+" · Level "+play.level_number+" — "+play.level_name;
     const result=document.createElement("span");
     result.className="profile-history-result "+(play.result==="completed"?"is-complete":"is-failed");
     result.textContent=play.result==="completed"?"Completed":"Not cleared";
     top.append(title,result);
     const date=document.createElement("p");date.className="profile-history-date";
     const playedDate=new Date(play.played_at);
     date.textContent=(Number.isNaN(playedDate.getTime())?"Date unavailable":playedDate.toLocaleString())+
      " · "+(play.mode==="daily"?"Daily challenge":play.mode==="multiplayer"?"Multiplayer":"Campaign")+
      " · "+Math.floor(Math.max(0,Number(play.duration_seconds)||0)/60)+"m "+(Math.max(0,Number(play.duration_seconds)||0)%60)+"s";
     const metrics=document.createElement("div");metrics.className="profile-history-metrics";
     const accuracy=Math.max(0,Math.min(100,Number(play.accuracy)||0));
     const items=[
      ["Score",(Number(play.score)||0).toLocaleString()],
      ["Accuracy",accuracy.toFixed(1)+"%"],
      ["Stars",String(Number(play.stars_awarded)||0)+"/3"],
      ["XP","+"+(Number(play.xp_earned)||0)],
      ["Rounds",String(Number(play.rounds_completed)||0)+"/5"]
     ];
     items.forEach(function(item){const metric=document.createElement("span");metric.textContent=item[0]+": "+item[1];metrics.appendChild(metric);});
     card.append(top,date,metrics);target.appendChild(card);
    });
   })
   .catch(function(error){
    if(window.FocusForgeAccount?.user?.id!==user.id)return;
    target.replaceChildren();const message=document.createElement("p");message.className="muted";
    message.textContent="Your play history could not be loaded: "+(error?.message||"Please try again.");
    target.appendChild(message);console.warn("Past Plays load failed:",error);
   });
 }
 function mountDashboardSections(){
  const guild=$p("rpgHub"),guildSlot=$p("profileGuildSlot"),fallback=$p("profileGuildFallback");
  if(guild&&guildSlot){guildSlot.appendChild(guild);guild.hidden=false;if(fallback)fallback.hidden=true;}
  const settings=$p("accessibilityPanel"),settingsSlot=$p("profileSettingsSlot");
  if(settings&&settingsSlot)settingsSlot.appendChild(settings);
 }
 function open(){if(window.location.hostname!=="dash.focusforger.com"){window.location.assign("https://dash.focusforger.com/");return;}if(!window.FocusForgeAccount?.user){return;}const modal=$p("profileOverlay");mountDashboardSections();modal.classList.add("show");modal.setAttribute("aria-hidden","false");setTab("guild");renderAvatars();renderOptions();preview();refreshStats();load();}
 function close(){$p("profileOverlay").classList.remove("show");$p("profileOverlay").setAttribute("aria-hidden","true");}
 $p("editProfileBtn")?.addEventListener("click",open);$p("closeProfileBtn")?.addEventListener("click",close);$p("closeProfileBtn2")?.addEventListener("click",close);
 $p("profileOverlay")?.addEventListener("click",e=>{if(e.target===$p("profileOverlay"))close();});
 document.querySelectorAll("[data-profile-tab]").forEach(function(button){button.addEventListener("click",function(){setTab(button.dataset.profileTab);if(button.dataset.profileTab==="stats")refreshStats();if(button.dataset.profileTab==="history")refreshHistory();});});
 $p("saveProfileBtn")?.addEventListener("click",save);
 $p("refreshPastPlaysBtn")?.addEventListener("click",function(){refreshHistory();});
 ["profileDisplayName","profileTheme","profileBadge"].forEach(id=>$p(id)?.addEventListener("input",preview));
 window.addEventListener("focusforge:account-ready",load);
 window.addEventListener("focusforge:play-history-updated",function(){if($p("profileHistoryPanel")&&!$p("profileHistoryPanel").hidden)refreshHistory();});
 window.addEventListener("focusforge:account-changed",function(){
  if(window.FocusForgeAccount?.user){refreshStats();return;}
  // Never leave a signed-in account's dashboard visible after logout.
  close();
  profile={display_name:"",avatar:"🧠",theme:"midnight",badge:"ROOKIE"};
  selectedAvatar="🧠";
  const snapshot=$p("profileStatsSnapshot");if(snapshot)snapshot.replaceChildren();
  const chip=$p("profileHeaderChip");if(chip)chip.textContent="";
  applyTheme("midnight");
  if($p("profileDisplayName"))$p("profileDisplayName").value="";
  if($p("profileStatus"))$p("profileStatus").textContent="";
  renderAvatars();renderOptions();preview();
 });
 window.FocusForgeProfiles=Object.freeze({load,open,close,getProfile:()=>({...profile})});
 if(window.FocusForgeAccount?.user)load();
})();