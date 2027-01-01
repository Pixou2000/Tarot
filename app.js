"use strict";
const $=id=>document.getElementById(id);
const suits=[{name:"Pique",symbol:"♠"},{name:"Cœur",symbol:"♥",red:true},{name:"Trèfle",symbol:"♣"},{name:"Carreau",symbol:"♦",red:true}];
const courts={11:["V","Valet","♜"],12:["C","Cavalier","♞"],13:["D","Dame","♛"],14:["R","Roi","♚"]};
const ranks=Array.from({length:14},(_,i)=>i+1);
const deck=[...suits.flatMap((s,si)=>ranks.map(n=>({id:s.symbol+n,suit:si,n,rank:courts[n]?.[0]||String(n),name:(courts[n]?.[1]||n)+" de "+s.name,symbol:s.symbol,red:!!s.red}))),...Array.from({length:21},(_,i)=>({id:"T"+(i+1),suit:4,n:i+1,rank:String(i+1),name:"Atout "+(i+1),symbol:"★"})),{id:"E",suit:5,n:0,rank:"E",name:"Excuse",symbol:"✦"}];
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
let hands=[],dog=[],selected=null,played=[],round=0,trumpFirst=false,busy=false,epoch=0,playerCount=4,turn=0,leader=0,phase="human",won=[],lastWinner=null,trickExpanded=false,collectAnimating=false;
function card(c,interactive=false){const el=document.createElement(interactive?"button":"div");el.className="card"+(c.red?" red":"")+(c.suit===4?" trump":c.suit===5?" excuse":"");el.setAttribute("aria-label",c.name);el.title=c.name;
const index='<span class="index">'+c.rank+'<span class="symbol">'+c.symbol+'</span></span>';
const tile=c.suit===4?55+c.n:c.suit===5?77:c.suit*14+(c.n-1);
const col=tile%10,row=Math.floor(tile/10);
const position=(col*100/9)+"% "+(row*100/7)+"%";
el.classList.add("historical");
const corners=index+index.replace('class="index"','class="index top-right"')+index.replace('class="index"','class="index bottom bottom-left"')+index.replace('class="index"','class="index bottom"');
const ornament=c.suit===4
 ? '<span aria-hidden="true" class="trump-mosaic upper"><span class="mosaic-scan" style="--sprite-pos:'+position+'"></span></span><span aria-hidden="true" class="trump-mosaic lower"><span class="mosaic-scan" style="--sprite-pos:'+position+'"></span></span>'
 : '';
el.innerHTML='<span class="historical-face" style="--sprite-pos:'+position+'"></span>'+ornament+corners;
if(interactive){el.type="button";el.dataset.id=c.id;el.setAttribute("aria-pressed",String(selected===c.id));if(selected===c.id)el.classList.add("selected");el.addEventListener("click",()=>{if(!canHumanPlay()||!legalCards(hands[0],played).some(x=>x.id===c.id))return;if(selected===c.id)play();else{selected=c.id;updateSelection()}})}
return el}
// Les sièges sont numérotés depuis le Sud en sens antihoraire.
// Le sens horaire demandé parcourt donc les numéros dans l'ordre décroissant.
const nextSeat=seat=>(seat+playerCount-1)%playerCount;
function seatName(seat){return seat===0?"Christophe":playerCount===5?["","Est","Nord-Est","Nord-Ouest","Ouest"][seat]:["","Est","Nord","Ouest"][seat]}
function seatId(seat){return seat===0?"playerStatus":playerCount===5?["","east","north","northwest","west"][seat]:["","east","north","west"][seat]}
function askedSuit(trick){return trick.find(x=>x.c.suit!==5)?.c.suit??null}
function legalCards(hand,trick){
  const asked=askedSuit(trick);
  if(asked===null)return [...hand];
  const excuse=hand.filter(c=>c.suit===5);
  const same=hand.filter(c=>c.suit===asked);
  if(asked!==4&&same.length)return [...same,...excuse];
  const trumps=hand.filter(c=>c.suit===4);
  if(!trumps.length)return [...hand];
  const highest=Math.max(0,...trick.filter(x=>x.c.suit===4).map(x=>x.c.n));
  const higher=trumps.filter(c=>c.n>highest);
  return [...(higher.length?higher:trumps),...excuse];
}
function winnerOf(trick){
  const asked=askedSuit(trick);
  if(asked===null)return trick[0].seat;
  const trumps=trick.filter(x=>x.c.suit===4);
  const candidates=trumps.length?trumps:trick.filter(x=>x.c.suit===asked);
  return candidates.reduce((a,b)=>a.c.n>b.c.n?a:b).seat;
}
function canHumanPlay(){return turn===0&&!busy&&phase==="human"&&hands[0]?.length>0}
function updateSelection(){
  const allowed=new Set(canHumanPlay()?legalCards(hands[0],played).map(c=>c.id):[]);
  if(selected&&!allowed.has(selected))selected=null;
  for(const el of $("hand").children){
    const yes=el.dataset.id===selected;
    el.classList.toggle("selected",yes);
    el.classList.toggle("unplayable",canHumanPlay()&&!allowed.has(el.dataset.id));
    el.setAttribute("aria-pressed",String(yes));
    el.setAttribute("aria-disabled",String(!allowed.has(el.dataset.id)));
  }
  const c=hands[0].find(c=>c.id===selected);
  $("play").disabled=!c||!canHumanPlay();
  if(phase==="done")$("hint").textContent="Donne terminée · "+won[0]+" pli"+(won[0]===1?"":"s")+" remporté"+(won[0]===1?"":"s");
  else if(phase==="collect")$("hint").textContent=(lastWinner===0?"Tu remportes le pli !":seatName(lastWinner)+" remporte le pli")+(trickExpanded?" · toucher le pli pour reprendre":"");
  else if(!canHumanPlay())$("hint").textContent=seatName(turn)+" joue…";
  else if(c)$("hint").textContent=c.name+" sélectionné";
  else {const asked=askedSuit(played);$("hint").textContent=asked===null?"À toi d'entamer":("À toi · "+(asked===4?"Atout":suits[asked].name)+" demandé");}
}
function renderHand(){
  const sorted=[...hands[0]].sort((a,b)=>{const order=c=>trumpFirst?(c.suit===4?0:c.suit===5?1:c.suit+2):c.suit;return order(a)-order(b)||a.n-b.n});
  $("hand").replaceChildren(...sorted.map(c=>card(c,true)));
  $("count").textContent=hands[0].length+" carte"+(hands[0].length!==1?"s":"");
  $("landscapeCount").textContent="Christophe · "+$("count").textContent;
  updateSelection();
}
function pileContents(n){return '<i class="back pile-back" aria-hidden="true"></i><span>'+n+'</span>'}
function renderSeats(){
  const seats=playerCount===5?[["east",1,"Est","E"],["north",2,"Nord-Est","NE"],["northwest",3,"Nord-Ouest","NO"],["west",4,"Ouest","O"]]:[["east",1,"Est","E"],["north",2,"Nord","N"],["west",3,"Ouest","O"]];
  $("northwest").hidden=playerCount!==5;
  if(playerCount!==5)$("northwest").replaceChildren();
  for(const [id,n,label,initial] of seats){
    const count=hands[n].length,el=$(id);
    el.classList.toggle("is-turn",phase!=="collect"&&phase!=="done"&&turn===n);
    el.classList.toggle("is-winner",phase==="collect"&&lastWinner===n);
    el.innerHTML='<div class="seat-info"><span class="avatar">'+initial+'</span><div class="seat-name"><strong>'+label+'</strong><small>'+count+' carte'+(count!==1?'s':'')+'</small></div></div><div class="opponent-hand" aria-hidden="true">'+Array.from({length:Math.min(count,9)},()=>'<i class="back"></i>').join('')+'</div><div id="won'+n+'" class="won-pile '+(won[n]?"":"empty")+'" aria-label="'+won[n]+' plis remportés">'+pileContents(won[n])+'</div>';
  }
  $("won0").innerHTML=pileContents(won[0]);$("won0").classList.toggle("empty",!won[0]);$("won0").setAttribute("aria-label",won[0]+" plis remportés");
  $("playerStatus").classList.toggle("is-turn",canHumanPlay());
  $("playerStatus").classList.toggle("is-winner",phase==="collect"&&lastWinner===0);
}
function updateTrickView(){
  const el=$("trick");
  el.classList.toggle("expanded",trickExpanded);
  el.setAttribute("aria-expanded",String(trickExpanded));
  el.setAttribute("aria-label",trickExpanded?"Refermer le pli et reprendre le jeu":"Aligner les cartes du pli");
  el.title=trickExpanded?"Toucher pour reprendre":"Toucher pour aligner les cartes";
  el.tabIndex=played.length&&!collectAnimating?0:-1;
}
function toggleTrick(){
  if(!played.length||collectAnimating)return;
  trickExpanded=!trickExpanded;updateTrickView();updateSelection();
}
function renderTrick(){
  $("trick").classList.remove("collecting");
  $("trick").replaceChildren(...played.map(({c,seat})=>{const el=card(c);el.classList.add("played");el.dataset.seat=seat;el.setAttribute("aria-label",seatName(seat)+" : "+c.name);return el}));
  $("trick").classList.toggle("active",played.length>0);
  updateTrickView();
}
function hideDog(){$("dog").classList.remove("revealed");$("dogFaces").hidden=true;$("dogFaces").replaceChildren()}
function deal(){
  epoch++;
  document.querySelectorAll(".collect-fly").forEach(el=>el.remove());
  const a=shuffle(deck),handSize=playerCount===5?15:18;
  hands=Array.from({length:playerCount},(_,i)=>a.slice(i*handSize,(i+1)*handSize));
  dog=a.slice(playerCount*handSize);
  $("dogCount").textContent="Chien · "+dog.length+" cartes";
  selected=null;played=[];round=0;busy=false;turn=leader=0;phase="human";won=Array(playerCount).fill(0);lastWinner=null;trickExpanded=false;collectAnimating=false;
  hideDog();renderHand();renderSeats();renderTrick();$("next").hidden=true;$("play").hidden=false;
}
function addPlay(seat,c){
  if(seat!==turn||!legalCards(hands[seat],played).some(x=>x.id===c.id))throw Error("Coup non autorisé");
  hands[seat]=hands[seat].filter(x=>x.id!==c.id);
  played.push({c,seat});
  turn=nextSeat(seat);
  if(seat===0)renderHand();
  renderTrick();renderSeats();updateSelection();
}
const PACE={ai:950,showTrick:2200,collect:800,between:450};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function collectAnimation(winner,e){
  const source=$("trick"),target=$("won"+winner);
  const a=source.getBoundingClientRect(),b=target?.getBoundingClientRect();
  if(!b||!a.width)return;
  const fly=document.createElement("div");fly.className="collect-fly";fly.setAttribute("aria-hidden","true");
  fly.innerHTML='<i class="back"></i><i class="back"></i><i class="back"></i>';
  const x=a.left+a.width/2,y=a.top+a.height/2,dx=b.left+b.width/2-x,dy=b.top+b.height/2-y;
  fly.style.left=x+"px";fly.style.top=y+"px";
  document.body.append(fly);source.classList.add("collecting");
  if(fly.animate)fly.animate([{transform:"translate(-50%,-50%) scale(1)"},{transform:"translate(-50%,-50%) translate("+dx+"px,"+dy+"px) scale(.38)"}],{duration:PACE.collect,easing:"ease-in-out",fill:"forwards"});
  await wait(PACE.collect+20);fly.remove();
}
async function finishTrick(e){
  lastWinner=winnerOf(played);phase="collect";busy=true;
  renderSeats();updateSelection();
  await wait(PACE.showTrick);if(epoch!==e)return false;
  while(trickExpanded&&epoch===e)await wait(100);
  if(epoch!==e)return false;
  collectAnimating=true;updateTrickView();
  await collectAnimation(lastWinner,e);if(epoch!==e)return false;
  collectAnimating=false;trickExpanded=false;
  won[lastWinner]++;round++;played=[];leader=turn=lastWinner;renderTrick();
  if(!hands.some(h=>h.length)){phase="done";busy=false;renderSeats();updateSelection();return false;}
  phase=turn===0?"human":"bots";busy=true;
  renderSeats();updateSelection();
  await wait(PACE.between);return epoch===e;
}
async function advance(e){
  while(epoch===e){
    if(played.length===playerCount){if(!await finishTrick(e))return;}
    if(turn===0){busy=false;phase="human";renderSeats();updateSelection();return;}
    busy=true;phase="bots";renderSeats();updateSelection();
    await wait(PACE.ai);if(epoch!==e)return;
    const legal=legalCards(hands[turn],played);
    if(!legal.length)return;
    const c=legal[Math.floor(Math.random()*legal.length)];
    addPlay(turn,c);
  }
}
function play(){
  if(!canHumanPlay()||!selected)return;
  const c=legalCards(hands[0],played).find(x=>x.id===selected);if(!c)return;
  busy=true;phase="bots";selected=null;const e=epoch;addPlay(0,c);return advance(e);
}
function setMode(n){if(n===playerCount)return;playerCount=n;$("game").classList.toggle("five",n===5);$("mode4").setAttribute("aria-pressed",String(n===4));$("mode5").setAttribute("aria-pressed",String(n===5));deal()}
$("trick").addEventListener("click",toggleTrick);
$("trick").addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();toggleTrick()}});
$("mode4").addEventListener("click",()=>setMode(4));
$("mode5").addEventListener("click",()=>setMode(5));
$("deal").addEventListener("click",deal);$("play").addEventListener("click",play);
$("sort").addEventListener("click",()=>{trumpFirst=!trumpFirst;$("sort").innerHTML="⇅ <span>Tri : "+(trumpFirst?"atouts":"couleurs")+"</span>";renderHand()});
$("dogButton").addEventListener("click",()=>{const f=$("dogFaces");f.className="dog-faces";f.replaceChildren(...dog.map(c=>card(c)));const b=document.createElement("button");b.className="secondary";b.textContent="Masquer";b.style.gridColumn="1 / -1";b.addEventListener("click",hideDog);f.append(b);f.hidden=false;$("dog").classList.add("revealed")});
deal();
