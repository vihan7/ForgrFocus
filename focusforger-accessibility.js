/* FocusForger optional audio, language, and voice support. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const language=$("missionLanguage"),readButton=$("readMission"),soundButton=$("soundToggle");
  if(!language||!readButton||!soundButton)return;
  const dictionary={
    es:[[/Find every /g,"Encuentra todas las figuras "],[/Find /g,"Encuentra "],[/ AND /g," Y "],[/Avoid decoys marked !/g,"Evita los señuelos marcados con !"],[/MEMORIZE: /g,"MEMORIZA: "],[/ rotated /g," girado "],[/° clockwise/g,"° en sentido horario"],[/BLUE/g,"AZUL"],[/GOLD/g,"DORADO"],[/PINK/g,"ROSA"],[/GREEN/g,"VERDE"],[/PURPLE/g,"MORADO"],[/CIRCLE/g,"CÍRCULO"],[/SQUARE/g,"CUADRADO"],[/TRIANGLE/g,"TRIÁNGULO"],[/DIAMOND/g,"ROMBO"]],
    fr:[[/Find every /g,"Trouve toutes les formes "],[/Find /g,"Trouve "],[/ AND /g," ET "],[/Avoid decoys marked !/g,"Évite les leurres marqués par !"],[/MEMORIZE: /g,"MÉMORISE : "],[/ rotated /g," tourné de "],[/° clockwise/g,"° dans le sens horaire"],[/BLUE/g,"BLEU"],[/GOLD/g,"DORÉ"],[/PINK/g,"ROSE"],[/GREEN/g,"VERT"],[/PURPLE/g,"VIOLET"],[/CIRCLE/g,"CERCLE"],[/SQUARE/g,"CARRÉ"],[/TRIANGLE/g,"TRIANGLE"],[/DIAMOND/g,"LOSANGE"]]
  };
  const translate=value=>(dictionary[language.value]||[]).reduce((s,[p,r])=>s.replace(p,r),value);
  const rule=$("ruleText");let renderedInstruction="";
  function updateInstruction(){
    if(!rule)return;
    const original=rule.dataset.sourceInstruction||rule.textContent;
    rule.dataset.sourceInstruction=original;
    renderedInstruction=translate(original);
    rule.textContent=renderedInstruction;
  }
  if(rule)new MutationObserver(()=>{
    if(rule.textContent!==renderedInstruction){
      rule.dataset.sourceInstruction=rule.textContent;
      updateInstruction();
    }
  }).observe(rule,{childList:true,characterData:true,subtree:true});
  language.addEventListener("change",updateInstruction);
  readButton.addEventListener("click",()=>{
    if(!("speechSynthesis"in window)){readButton.textContent="Voice not supported";return;}
    const utterance=new SpeechSynthesisUtterance([$("ruleText")?.textContent,$("status")?.textContent].filter(Boolean).join(". "));
    utterance.lang=({en:"en-US",es:"es-ES",fr:"fr-FR"})[language.value]||"en-US";
    const voice=speechSynthesis.getVoices().find(v=>v.lang.toLowerCase().startsWith(language.value));
    if(voice)utterance.voice=voice;
    speechSynthesis.cancel();speechSynthesis.speak(utterance);
  });
  let enabled=localStorage.getItem("focusforger-sound")!=="off",context=null;
  function play(kind){
    if(!enabled)return;
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
      context ||=new Audio();if(context.state==="suspended")context.resume();
      const osc=context.createOscillator(),gain=context.createGain(),now=context.currentTime;
      osc.connect(gain);gain.connect(context.destination);osc.type="sine";
      osc.frequency.setValueAtTime(kind==="correct"?660:190,now);
      osc.frequency.exponentialRampToValueAtTime(kind==="correct"?990:130,now+.11);
      gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.1,now+.012);
      gain.gain.exponentialRampToValueAtTime(.0001,now+.15);osc.start(now);osc.stop(now+.16);
    }catch(error){console.debug("Optional game audio unavailable.",error);}
  }
  function renderButton(){soundButton.textContent=enabled?"🔔 Sound: On":"🔕 Sound: Off";soundButton.setAttribute("aria-pressed",String(enabled));}
  soundButton.addEventListener("click",()=>{enabled=!enabled;localStorage.setItem("focusforger-sound",enabled?"on":"off");renderButton();if(enabled)play("correct");});
  renderButton();window.FocusForgeFeedback=Object.freeze({play});
  window.addEventListener("beforeunload",()=>{if("speechSynthesis"in window)speechSynthesis.cancel();});
})();
