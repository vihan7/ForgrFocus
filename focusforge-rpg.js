(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const game = () => window.FocusForgeGame;
  if (!game) return;
  const worlds = [
    {name:"Training Grounds",icon:"🎯",npc:"Elder Orin",avatar:"🧙",line:"The atlas begins here. Learn the patterns, and the old road will open.",boss:"The Trial Keeper",bossLine:"A guardian tests the explorer's first lessons."},
    {name:"Distraction City",icon:"🌆",npc:"Mira the Courier",avatar:"🦊",line:"The city is full of decoys. A careful explorer can find the true path.",boss:"The Signal Warden",bossLine:"Follow the right signals through the city's shifting maze."},
    {name:"Mastermind Galaxy",icon:"🚀",npc:"Captain Sol",avatar:"👩‍🚀",line:"Beyond the stars, memory and observation guide every step.",boss:"The Nebula Sage",bossLine:"A cosmic trial awaits among the stars."},
    {name:"Crystal Caverns",icon:"💎",npc:"Gemkeeper Nix",avatar:"🧝",line:"The crystals echo every move. Keep your scan steady.",boss:"The Prism Guardian",bossLine:"The cavern guardian protects the deepest geode."},
    {name:"Neon Summit",icon:"🌌",npc:"Summit Guide Aya",avatar:"🦉",line:"One last climb. The summit rewards patience and precision.",boss:"The Summit Sentinel",bossLine:"The final guardian stands at the top of the atlas."}
  ];
  const gear = [
    {id:"trail-map",name:"Guild Trail Map",icon:"🗺️",type:"companion",value:"🧭",desc:"Your trusty starter companion.",unlock:"start"},
    {id:"spark-fox",name:"Spark Fox",icon:"🦊",type:"companion",value:"🦊",desc:"A bright guide from Distraction City.",unlock:"world1"},
    {id:"orbit-drone",name:"Orbit Drone",icon:"🛸",type:"companion",value:"🛸",desc:"A tiny helper from the galaxy.",unlock:"world2"},
    {id:"crystal-wisp",name:"Crystal Wisp",icon:"💠",type:"companion",value:"💠",desc:"A glowing cavern companion.",unlock:"world3"},
    {id:"summit-owl",name:"Summit Owl",icon:"🦉",type:"companion",value:"🦉",desc:"A wise companion from the summit.",unlock:"world4"},
    {id:"rookie",name:"Rookie Explorer",icon:"🎒",type:"title",value:"Rookie Explorer",desc:"Your first guild title.",unlock:"start"},
    {id:"pathfinder",name:"Pathfinder",icon:"🧭",type:"title",value:"Pathfinder",desc:"For explorers who clear a world.",unlock:"world1"},
    {id:"star-seeker",name:"Star Seeker",icon:"🌠",type:"title",value:"Star Seeker",desc:"For explorers who master the galaxy.",unlock:"world2"},
    {id:"crystal-keeper",name:"Crystal Keeper",icon:"💎",type:"title",value:"Crystal Keeper",desc:"A title earned in the caverns.",unlock:"world3"},
    {id:"summit-legend",name:"Summit Legend",icon:"🏔️",type:"title",value:"Summit Legend",desc:"A title for completing the final world.",unlock:"world4"}
  ];
  const skills = [
    {id:"cartographer",name:"Cartographer",icon:"🗺️",desc:"Unlock extra atlas lore and reveal the next region's guide.",cost:1},
    {id:"archivist",name:"Archivist",icon:"📚",desc:"Unlock a collection of story notes from the guild.",cost:1},
    {id:"companion",name:"Companion Bond",icon:"🐾",desc:"Unlock companion display reactions and extra profile flair.",cost:1}
  ];
  const dailyDefs = [
    {id:"daily-clear",title:"Clear a level",desc:"Complete any campaign level.",target:1,reward:60,kind:"clear"},
    {id:"daily-boss",title:"Face a guardian",desc:"Complete a world's final-level challenge.",target:1,reward:90,kind:"boss"},
    {id:"daily-accurate",title:"Sharp-eyed explorer",desc:"Finish a level with at least 90% accuracy.",target:1,reward:70,kind:"accurate"}
  ];
  const storyDefs = [
    {id:"story-first",title:"The First Map",desc:"Clear the Training Grounds guardian.",world:0,reward:100},
    {id:"story-city",title:"Signals in the City",desc:"Clear the Distraction City guardian.",world:1,reward:150},
    {id:"story-galaxy",title:"Echoes of the Galaxy",desc:"Clear the Mastermind Galaxy guardian.",world:2,reward:200},
    {id:"story-cavern",title:"The Crystal Atlas",desc:"Clear the Crystal Caverns guardian.",world:3,reward:250},
    {id:"story-summit",title:"The Last Beacon",desc:"Clear the Neon Summit guardian.",world:4,reward:350}
  ];
  const dayKey = () => new Date().toISOString().slice(0,10);
  const read = () => game().getRpgData();
  const write = data => game().updateRpgData(data);
  const status = message => { if ($("rpgStatus")) $("rpgStatus").textContent=message; };
  const levelForXp = xp => Math.floor(Math.max(0,xp)/250)+1;
  const campaign = () => game().getCampaignState();
  const worldCleared = (index, state=campaign()) => [0,1,2,3,4].every(i => !!state.cleared[index+"-"+i]);
  const worldUnlocked = index => index===0 || (!!window.FocusForgeAccount?.user && worldCleared(index-1));
  function ensureDaily(data) {
    const today=dayKey();
    if(data.dailyDate!==today){data.dailyDate=today;data.dailyProgress={};data.dailyClaimed={};}
    dailyDefs.forEach(q=>{if(!data.dailyProgress[q.id])data.dailyProgress[q.id]=0;});
    return data;
  }
  function addProgress(data,id,amount=1){const def=dailyDefs.find(q=>q.id===id);if(!def||data.dailyClaimed[id])return;data.dailyProgress[id]=Math.min(def.target,(Number(data.dailyProgress[id])||0)+amount);}
  function unlockGear(data,id){if(!data.unlockedItems.includes(id))data.unlockedItems.push(id);}
  function render() {
    const hub=$("rpgHub");
    if(hub)hub.hidden=!window.FocusForgeAccount?.user;
    const data=ensureDaily(read()), state=campaign(), xp=Number(state.xp)||0, level=levelForXp(xp);
    const progress=xp%250, equipped=data.equipped||{};
    const companion=gear.find(item=>item.id===equipped.companion)||gear[0];
    $("rpgHeroAvatar").textContent=companion.value+(data.skills.companion?"✨":"");
    $("rpgCharacterTitle").textContent=gear.find(item=>item.id===equipped.title)?.value||"Rookie Explorer";
    $("rpgCharacterLevel").textContent="Level "+level+" · "+progress+" / 250 XP";
    $("rpgCharacterXp").style.width=(progress/250*100)+"%";
    const grid=$("rpgWorldGrid");grid.replaceChildren();
    worlds.forEach((world,index)=>{
      const unlocked=worldUnlocked(index),cleared=worldCleared(index,state),card=document.createElement("div");
      card.className="rpg-world-card"+(unlocked?" unlocked":"")+(cleared?" current":"");
      card.innerHTML='<span class="world-icon"></span><strong></strong><small></small>';
      card.querySelector(".world-icon").textContent=world.icon;
      card.querySelector("strong").textContent=world.name;
      card.querySelector("small").textContent=cleared?"Atlas restored":unlocked?"Region open":"🔒 Locked";
      grid.appendChild(card);
    });
    const currentWorld=worlds.findIndex((_,i)=>worldUnlocked(i)&&!worldCleared(i,state));
    const highestOpen=worlds.reduce((highest,_,i)=>worldUnlocked(i)?i:highest,0);
    const active=currentWorld===-1?highestOpen:currentWorld;
    $("rpgNpcName").textContent=worlds[active].npc;
    $("rpgNpcCard").querySelector(".rpg-npc-avatar").textContent=worlds[active].avatar;
    $("rpgNpcDialogue").textContent=worlds[active].line;
    $("rpgMapNote").textContent=data.skills.cartographer?("Cartographer’s Insight: The next region is "+(worlds.find((_,i)=>i>0&&!worldUnlocked(i))?.name||"the completed atlas")+". Its guide is "+(worlds.find((_,i)=>i>0&&!worldUnlocked(i))?.npc||"the Guild")+"."):"World guardians use the campaign’s existing final-level challenges. Your campaign progress determines which trials are available.";
    $("rpgBossName").textContent=worlds[active].boss;
    $("rpgBossDescription").textContent=worlds[active].bossLine+" Complete the earlier levels to unlock this trial.";
    const bossButton=$("rpgBossButton"),bossAvailable=worldUnlocked(active)&&!!state.cleared[active+"-3"];
    bossButton.disabled=!bossAvailable;
    bossButton.textContent=bossAvailable?"⚔️ Enter boss trial":"🔒 Boss trial locked";
    bossButton.onclick=()=>{if(game().startBossLevel(active)){status("Boss trial started: "+worlds[active].boss+".");}else status("Clear the earlier levels first.");};
    const daily=$("rpgDailyQuests");daily.replaceChildren();
    dailyDefs.forEach(def=>{
      const progress=Math.min(def.target,Number(data.dailyProgress[def.id])||0),done=progress>=def.target,claimed=!!data.dailyClaimed[def.id],card=document.createElement("article");
      card.className="rpg-quest"+(done?" done":"");
      const top=document.createElement("div");top.className="rpg-quest-top";top.textContent=def.title;
      const reward=document.createElement("span");reward.textContent="+"+def.reward+" XP";top.appendChild(reward);
      const desc=document.createElement("p");desc.textContent=def.desc+" ("+progress+"/"+def.target+")";
      const bar=document.createElement("div");bar.className="rpg-quest-progress";const fill=document.createElement("span");fill.style.width=(progress/def.target*100)+"%";bar.appendChild(fill);
      card.append(top,desc,bar);
      if(done&&!claimed){const btn=document.createElement("button");btn.className="btn primary";btn.textContent="Claim reward";btn.onclick=()=>claimDaily(def.id);card.appendChild(btn);}
      else if(claimed){const label=document.createElement("span");label.className="claimed";label.textContent="✓ Reward claimed";card.appendChild(label);}
      daily.appendChild(card);
    });
    const stories=$("rpgStoryQuests");stories.replaceChildren();
    storyDefs.forEach(def=>{
      const done=!!data.storyCompleted[def.id],available=!!state.cleared[def.world+"-4"],card=document.createElement("article");card.className="rpg-quest"+(done?" done":"");
      const top=document.createElement("div");top.className="rpg-quest-top";top.textContent=def.title;
      const reward=document.createElement("span");reward.textContent="+"+def.reward+" XP";top.appendChild(reward);
      const desc=document.createElement("p");desc.textContent=def.desc;
      const button=document.createElement("button");button.className="btn "+(done?"secondary":"primary");button.textContent=done?"✓ Completed":available?"Claim chapter":"🔒 Complete the boss level";button.disabled=done||!available;
      button.onclick=()=>claimStory(def);card.append(top,desc,button);stories.appendChild(card);
    });
    const spent=Number(data.spentSkillPoints)||0,earned=Math.max(0,Math.floor((level-1)/2)),availablePoints=Math.max(0,earned-spent);
    $("rpgSkillPoints").textContent=availablePoints+" skill point"+(availablePoints===1?"":"s")+" available";
    const skillGrid=$("rpgSkillTree");skillGrid.replaceChildren();
    skills.forEach(skill=>{
      const unlocked=!!data.skills[skill.id],card=document.createElement("article");card.className="rpg-skill"+(unlocked?" unlocked":"");
      const name=document.createElement("strong");name.textContent=skill.icon+" "+skill.name;
      const desc=document.createElement("p");desc.textContent=skill.desc;
      const button=document.createElement("button");button.className="btn "+(unlocked?"secondary":"primary");button.textContent=unlocked?"✓ Learned":"Learn · 1 point";button.disabled=unlocked||availablePoints<1;
      button.onclick=()=>learnSkill(skill.id);card.append(name,desc,button);skillGrid.appendChild(card);
    });
    const archive=$("rpgArchive");archive.hidden=!data.skills.archivist;archive.replaceChildren();if(data.skills.archivist){const heading=document.createElement("strong");heading.textContent="📚 Guild Archive";archive.appendChild(heading);worlds.forEach((world,index)=>{if(!worldUnlocked(index)&&!worldCleared(index,state))return;const note=document.createElement("p");note.textContent=world.name+": "+world.line;archive.appendChild(note);});}
    const gearGrid=$("rpgGearGrid");gearGrid.replaceChildren();
    gear.forEach(item=>{
      const owned=data.unlockedItems.includes(item.id),equippedNow=equipped[item.type]===item.id,card=document.createElement("article");card.className="rpg-gear"+(equippedNow?" equipped":"");
      const icon=document.createElement("div");icon.className="gear-icon";icon.textContent=item.icon;
      const name=document.createElement("strong");name.textContent=item.name;
      const desc=document.createElement("p");desc.textContent=item.desc;
      const button=document.createElement("button");button.className="btn "+(equippedNow?"secondary":"primary");button.textContent=equippedNow?"Equipped":owned?"Equip":item.unlock==="start"?"Available":"🔒 Unlock by exploring";
      button.disabled=!owned||equippedNow;
      button.onclick=()=>equip(item);
      card.append(icon,name,desc,button);gearGrid.appendChild(card);
    });
    write(data);
  }
  function claimDaily(id){const data=ensureDaily(read()),def=dailyDefs.find(q=>q.id===id);if(!def||data.dailyClaimed[id]||(Number(data.dailyProgress[id])||0)<def.target)return;data.dailyClaimed[id]=true;write(data);game().grantXP(def.reward);status("Quest claimed: +"+def.reward+" XP!");render();}
  function claimStory(def){const data=read(),state=campaign();if(data.storyCompleted[def.id]||!state.cleared[def.world+"-4"])return;data.storyCompleted[def.id]=true;const rewards=["spark-fox","orbit-drone","crystal-wisp","summit-owl"];if(def.world<4)unlockGear(data,rewards[def.world]);if(def.world===0)unlockGear(data,"pathfinder");if(def.world===2)unlockGear(data,"star-seeker");if(def.world===3)unlockGear(data,"crystal-keeper");if(def.world===4)unlockGear(data,"summit-legend");write(data);game().grantXP(def.reward);status("Chapter complete: "+def.title+" · +"+def.reward+" XP and a new keepsake!");render();}
  function learnSkill(id){const data=read(),level=levelForXp(game().getXP()),earned=Math.floor((level-1)/2),available=earned-(Number(data.spentSkillPoints)||0);if(available<1||data.skills[id])return;data.skills[id]=true;data.spentSkillPoints=(Number(data.spentSkillPoints)||0)+1;write(data);status("Skill learned! Your adventure atlas has expanded.");render();}
  function equip(item){const data=read();if(!data.unlockedItems.includes(item.id))return;data.equipped[item.type]=item.id;write(data);status(item.name+" equipped.");render();}
  function setTab(name){document.querySelectorAll("[data-rpg-tab]").forEach(button=>{const active=button.dataset.rpgTab===name;button.classList.toggle("active",active);button.setAttribute("aria-selected",String(active));});document.querySelectorAll("[data-rpg-view]").forEach(view=>view.hidden=view.dataset.rpgView!==name);}
  document.querySelectorAll("[data-rpg-tab]").forEach(button=>button.addEventListener("click",()=>setTab(button.dataset.rpgTab)));
  window.addEventListener("focusforge:level-complete",event=>{
    const detail=event.detail||{},data=ensureDaily(read());
    if(detail.firstClear)addProgress(data,"daily-clear");
    if(detail.boss)addProgress(data,"daily-boss");
    if(detail.accuracy>=.9)addProgress(data,"daily-accurate");
    if(detail.worldCompleted){
      const ids=["spark-fox","orbit-drone","crystal-wisp","summit-owl"];
      if(detail.worldIndex<4)unlockGear(data,ids[detail.worldIndex]);
    }
    write(data);
    render();
    if(detail.boss)status("Guardian defeated! Visit Quests to claim your story chapter reward.");else if(data.skills.companion)status("Your companion celebrates your progress!");
  });
  window.addEventListener("focusforge:quests-updated",render);
  window.addEventListener("focusforge:account-changed",render);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)render();});
  render();
})();