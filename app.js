"use strict";
const $=id=>document.getElementById(id);
const suits=[{name:"Pique",symbol:"♠"},{name:"Cœur",symbol:"♥",red:true},{name:"Trèfle",symbol:"♣"},{name:"Carreau",symbol:"♦",red:true}];
const courts={11:["V","Valet","♜"],12:["C","Cavalier","♞"],13:["D","Dame","♛"],14:["R","Roi","♚"]};
const ranks=Array.from({length:14},(_,i)=>i+1);
const deck=[...suits.flatMap((s,si)=>ranks.map(n=>({id:s.symbol+n,suit:si,n,rank:courts[n]?.[0]||String(n),name:(courts[n]?.[1]||n)+" de "+s.name,symbol:s.symbol,red:!!s.red}))),...Array.from({length:21},(_,i)=>({id:"T"+(i+1),suit:4,n:i+1,rank:String(i+1),name:"Atout "+(i+1),symbol:"★"})),{id:"E",suit:5,n:0,rank:"E",name:"Excuse",symbol:"✦"}];
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
let hands=[],dog=[],selected=null,played=[],round=0,trumpFirst=false,busy=false,epoch=0,playerCount=4;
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
if(interactive){el.type="button";el.dataset.id=c.id;el.setAttribute("aria-pressed",String(selected===c.id));if(selected===c.id)el.classList.add("selected");el.addEventListener("click",()=>{if(busy||played.length)return;if(selected===c.id)play();else{selected=c.id;updateSelection()}})}
return el}
function updateSelection(){for(const el of $("hand").children){const yes=el.dataset.id===selected;el.classList.toggle("selected",yes);el.setAttribute("aria-pressed",String(yes))}const c=hands[0].find(c=>c.id===selected);$("play").disabled=!c||busy||played.length>0;$("hint").textContent=c?c.name+" sélectionné":hands[0].length?"Sélectionnez une carte":"Donne terminée";}
function renderHand(){const sorted=[...hands[0]].sort((a,b)=>{const order=c=>trumpFirst?(c.suit===4?0:c.suit===5?1:c.suit+2):c.suit;return order(a)-order(b)||a.n-b.n});$("hand").replaceChildren(...sorted.map(c=>card(c,true)));$("count").textContent=hands[0].length+" carte"+(hands[0].length!==1?"s":"");$("landscapeCount").textContent="Christophe · "+$("count").textContent;updateSelection()}
function renderSeats(){
const seats=playerCount===5?[["east",1,"Est","E"],["north",2,"Nord-Est","NE"],["northwest",3,"Nord-Ouest","NO"],["west",4,"Ouest","O"]]:[["east",1,"Est","E"],["north",2,"Nord","N"],["west",3,"Ouest","O"]];
$("northwest").hidden=playerCount!==5;
for(const [id,n,label,initial] of seats){const count=hands[n].length;$(id).innerHTML='<div class="seat-info"><span class="avatar">'+initial+'</span><div class="seat-name"><strong>'+label+'</strong><small>'+count+' carte'+(count!==1?'s':'')+'</small></div></div><div class="opponent-hand" aria-hidden="true">'+Array.from({length:Math.min(count,9)},()=>'<i class="back"></i>').join('')+'</div>'}
}
function renderTrick(){$("trick").replaceChildren(...played.map(({c,seat})=>{const el=card(c);el.classList.add("played");el.dataset.seat=seat;return el}));$("trick").classList.toggle("active",played.length>0)}
function hideDog(){$("dog").classList.remove("revealed");$("dogFaces").hidden=true;$("dogFaces").replaceChildren()}
function deal(){epoch++;const a=shuffle(deck);const handSize=playerCount===5?15:18;hands=Array.from({length:playerCount},(_,i)=>a.slice(i*handSize,(i+1)*handSize));dog=a.slice(playerCount*handSize);$("dogCount").textContent="Chien · "+dog.length+" cartes";selected=null;played=[];round=0;busy=false;hideDog();renderHand();renderSeats();renderTrick();$("next").hidden=true;$("play").hidden=false}
function addPlay(seat,c){hands[seat]=hands[seat].filter(x=>x.id!==c.id);played.push({c,seat});renderTrick();renderSeats()}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function play(){if(busy||played.length||!selected)return;const c=hands[0].find(x=>x.id===selected);if(!c)return;busy=true;const e=epoch;selected=null;addPlay(0,c);renderHand();$("hint").textContent="Les autres joueurs posent leur carte…";for(let seat=1;seat<playerCount;seat++){await wait(430);if(e!==epoch)return;const choices=hands[seat];if(choices.length)addPlay(seat,choices[Math.floor(Math.random()*choices.length)])}busy=false;round++;$("hint").textContent="Pli "+round+" · "+(hands[0].length?"Simulation libre":"Donne terminée");$("play").hidden=true;$("next").hidden=!hands[0].length}
$("next").addEventListener("click",()=>{played=[];renderTrick();$("next").hidden=true;$("play").hidden=false;updateSelection()});
function setMode(n){if(n===playerCount)return;playerCount=n;$("game").classList.toggle("five",n===5);$("mode4").setAttribute("aria-pressed",String(n===4));$("mode5").setAttribute("aria-pressed",String(n===5));deal()}
$("mode4").addEventListener("click",()=>setMode(4));
$("mode5").addEventListener("click",()=>setMode(5));
$("deal").addEventListener("click",deal);$("play").addEventListener("click",play);
$("sort").addEventListener("click",()=>{trumpFirst=!trumpFirst;$("sort").innerHTML="⇅ <span>Tri : "+(trumpFirst?"atouts":"couleurs")+"</span>";renderHand()});
$("dogButton").addEventListener("click",()=>{const f=$("dogFaces");f.className="dog-faces";f.replaceChildren(...dog.map(c=>card(c)));const b=document.createElement("button");b.className="secondary";b.textContent="Masquer";b.style.gridColumn="1 / -1";b.addEventListener("click",hideDog);f.append(b);f.hidden=false;$("dog").classList.add("revealed")});
deal();
