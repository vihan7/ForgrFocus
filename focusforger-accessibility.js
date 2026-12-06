/* FocusForger optional audio, 10-language mission instructions, and voice support. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const language=$("missionLanguage"),readButton=$("readMission"),soundButton=$("soundToggle");
  if(!language||!readButton||!soundButton)return;
  const words={
    en:{colors:{BLUE:"blue",GOLD:"gold",PINK:"pink",GREEN:"green",PURPLE:"purple"},shapes:{CIRCLE:"circle",SQUARE:"square",TRIANGLE:"triangle",DIAMOND:"diamond"},find:"Find every {color} {shape}",decoy:" and avoid decoys marked with !",rotate:" rotated {degrees}° clockwise",dual:"Find {color1} {shape1} and {color2} {shape2}",memory:"MEMORIZE: "},
    es:{colors:{BLUE:"azul",GOLD:"dorado",PINK:"rosa",GREEN:"verde",PURPLE:"morado"},shapes:{CIRCLE:"círculo",SQUARE:"cuadrado",TRIANGLE:"triángulo",DIAMOND:"rombo"},find:"Encuentra todos los {shape} de color {color}",decoy:" y evita los señuelos marcados con !",rotate:" girados {degrees}° en sentido horario",dual:"Encuentra {shape1} de color {color1} y {shape2} de color {color2}",memory:"MEMORIZA: "},
    fr:{colors:{BLUE:"bleu",GOLD:"doré",PINK:"rose",GREEN:"vert",PURPLE:"violet"},shapes:{CIRCLE:"cercle",SQUARE:"carré",TRIANGLE:"triangle",DIAMOND:"losange"},find:"Trouve tous les {shape} de couleur {color}",decoy:" et évite les leurres marqués par !",rotate:" tournés de {degrees}° dans le sens horaire",dual:"Trouve les {shape1} {color1} et les {shape2} {color2}",memory:"MÉMORISE : "},
    de:{colors:{BLUE:"blauen",GOLD:"goldenen",PINK:"pinken",GREEN:"grünen",PURPLE:"lila"},shapes:{CIRCLE:"Kreise",SQUARE:"Quadrate",TRIANGLE:"Dreiecke",DIAMOND:"Rauten"},find:"Finde alle {color} {shape}",decoy:" und vermeide Täuschungen mit !",rotate:" um {degrees}° im Uhrzeigersinn gedreht",dual:"Finde {color1} {shape1} und {color2} {shape2}",memory:"MERKE DIR: "},
    pt:{colors:{BLUE:"azul",GOLD:"dourado",PINK:"rosa",GREEN:"verde",PURPLE:"roxo"},shapes:{CIRCLE:"círculos",SQUARE:"quadrados",TRIANGLE:"triângulos",DIAMOND:"losangos"},find:"Encontre todos os {shape} {color}",decoy:" e evite os falsos alvos marcados com !",rotate:" girados {degrees}° no sentido horário",dual:"Encontre {shape1} {color1} e {shape2} {color2}",memory:"MEMORIZE: "},
    it:{colors:{BLUE:"blu",GOLD:"dorato",PINK:"rosa",GREEN:"verde",PURPLE:"viola"},shapes:{CIRCLE:"cerchi",SQUARE:"quadrati",TRIANGLE:"triangoli",DIAMOND:"rombi"},find:"Trova tutti i {shape} {color}",decoy:" ed evita i falsi bersagli contrassegnati con !",rotate:" ruotati di {degrees}° in senso orario",dual:"Trova {shape1} {color1} e {shape2} {color2}",memory:"MEMORIZZA: "},
    hi:{colors:{BLUE:"नीले",GOLD:"सुनहरे",PINK:"गुलाबी",GREEN:"हरे",PURPLE:"बैंगनी"},shapes:{CIRCLE:"वृत्त",SQUARE:"वर्ग",TRIANGLE:"त्रिभुज",DIAMOND:"हीरे"},find:"सभी {color} {shape} खोजें",decoy:" और ! से चिह्नित भ्रामक टाइलों से बचें",rotate:" {degrees}° दक्षिणावर्त घुमाए गए",dual:"{color1} {shape1} और {color2} {shape2} खोजें",memory:"याद रखें: "},
    ja:{colors:{BLUE:"青い",GOLD:"金色の",PINK:"ピンクの",GREEN:"緑の",PURPLE:"紫の"},shapes:{CIRCLE:"円",SQUARE:"四角形",TRIANGLE:"三角形",DIAMOND:"ひし形"},find:"すべての{color}{shape}を見つけてください",decoy:"、! マークのあるダミーを避けてください",rotate:"、時計回りに{degrees}°回転したもの",dual:"{color1}{shape1}と{color2}{shape2}を見つけてください",memory:"覚えてください: "},
    ko:{colors:{BLUE:"파란색",GOLD:"금색",PINK:"분홍색",GREEN:"초록색",PURPLE:"보라색"},shapes:{CIRCLE:"원",SQUARE:"정사각형",TRIANGLE:"삼각형",DIAMOND:"마름모"},find:"모든 {color} {shape}을(를) 찾으세요",decoy:" 그리고 ! 표시가 있는 가짜 타일은 피하세요",rotate:" 시계 방향으로 {degrees}° 회전한",dual:"{color1} {shape1}과(와) {color2} {shape2}을(를) 찾으세요",memory:"기억하세요: "},
    zh:{colors:{BLUE:"蓝色",GOLD:"金色",PINK:"粉色",GREEN:"绿色",PURPLE:"紫色"},shapes:{CIRCLE:"圆形",SQUARE:"正方形",TRIANGLE:"三角形",DIAMOND:"菱形"},find:"找出所有{color}{shape}",decoy:"，并避开带有 ! 标记的干扰项",rotate:"，顺时针旋转 {degrees}°",dual:"找出{color1}{shape1}和{color2}{shape2}",memory:"请记住： "}
  };
  const locales={en:"en-US",es:"es-ES",fr:"fr-FR",de:"de-DE",pt:"pt-BR",it:"it-IT",hi:"hi-IN",ja:"ja-JP",ko:"ko-KR",zh:"zh-CN"};
  const fill=(template,values)=>template.replace(/\{(\w+)\}/g,(_,key)=>values[key]??"");
  function translate(source,code){
    const d=words[code]||words.en;
    let text=source.trim(),prefix="";
    if(text.startsWith("MEMORIZE: ")){prefix=d.memory;text=text.slice(10);}
    const dual=text.match(/^Find ([A-Z]+) ([A-Z]+) AND ([A-Z]+) ([A-Z]+)$/);
    if(dual)return prefix+fill(d.dual,{color1:d.colors[dual[1]],shape1:d.shapes[dual[2]],color2:d.colors[dual[3]],shape2:d.shapes[dual[4]]});
    const match=text.match(/^Find every ([A-Z]+) ([A-Z]+)(?: rotated (\d+)° clockwise)?(?:\. Avoid decoys marked !)?$/);
    if(!match)return prefix+text;
    const [,color,shape,degrees]=match;
    let result=fill(d.find,{color:d.colors[color],shape:d.shapes[shape],degrees});
    if(degrees)result+=fill(d.rotate,{degrees});
    if(text.includes("Avoid decoys marked !"))result+=d.decoy;
    return prefix+result;
  }
  const rule=$("ruleText");let sourceInstruction="",renderedInstruction="";
  function renderInstruction(){
    if(!rule)return;
    renderedInstruction=translate(sourceInstruction,language.value);
    rule.textContent=renderedInstruction;
  }
  if(rule)new MutationObserver(()=>{
    const current=rule.textContent;
    if(current!==renderedInstruction){sourceInstruction=current;renderInstruction();}
  }).observe(rule,{childList:true,characterData:true,subtree:true});
  language.addEventListener("change",renderInstruction);
  readButton.addEventListener("click",()=>{
    if(!("speechSynthesis"in window)){readButton.textContent="Voice not supported";return;}
    const utterance=new SpeechSynthesisUtterance([rule?.textContent,$("status")?.textContent].filter(Boolean).join(". "));
    utterance.lang=locales[language.value]||"en-US";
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
