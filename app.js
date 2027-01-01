"use strict";
const $=id=>document.getElementById(id);
const suits=[{name:"Pique",symbol:"♠"},{name:"Cœur",symbol:"♥",red:true},{name:"Trèfle",symbol:"♣"},{name:"Carreau",symbol:"♦",red:true}];
const courts={11:["V","Valet","♜"],12:["C","Cavalier","♞"],13:["D","Dame","♛"],14:["R","Roi","♚"]};
const ranks=Array.from({length:14},(_,i)=>i+1);
const deck=[...suits.flatMap((s,si)=>ranks.map(n=>({id:s.symbol+n,suit:si,n,rank:courts[n]?.[0]||String(n),name:(courts[n]?.[1]||n)+" de "+s.name,symbol:s.symbol,red:!!s.red}))),...Array.from({length:21},(_,i)=>({id:"T"+(i+1),suit:4,n:i+1,rank:String(i+1),name:"Atout "+(i+1),symbol:"★"})),{id:"E",suit:5,n:0,rank:"E",name:"Excuse",symbol:"✦"}];
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
let hands=[],dog=[],selected=null,played=[],round=0,trumpFirst=false,busy=false,epoch=0,playerCount=4,turn=0,leader=0,phase="human",won=[],lastWinner=null,trickExpanded=false,collectAnimating=false,lastCompleted=null,reviewOpen=false;
const BIDS=["Passe","Petite","Garde","Garde sans","Garde contre"];
let dealer=null,firstLead=0,highestBid=0,taker=null,bids=[],bidCount=0,petitSecSeat=null;
let called=null,partner=null,partnerPublic=false,reserve=null,discardIds=new Set(),captured=[],shownTrumps=[];
let sheetOpen=false,recordedEpoch=null,ledgerConfirm=false,ledgerSaveError=false;
const LEDGER_KEY="tarot.feuille-de-marque.v2",LEGACY_LEDGER_KEY="tarot.feuille-de-marque.v1",LEVEL_KEY="tarot.difficulte.v1";
const LEVELS={debutant:"Débutant",intermediaire:"Intermédiaire",avance:"Avancé"};
function validLedger(data){
 const blank={4:[],5:[]};
 if(data)for(const n of [4,5])if(Array.isArray(data[n]))blank[n]=data[n].filter(r=>r&&Number.isInteger(r.taker)&&r.taker>=0&&r.taker<n&&Number.isInteger(r.bid)&&r.bid>=1&&r.bid<=4&&Array.isArray(r.scores)&&r.scores.length===n&&r.scores.every(Number.isFinite)&&r.scores.reduce((a,b)=>a+b,0)===0);
 return blank;
}
function loadLevel(){try{const v=localStorage.getItem(LEVEL_KEY);if(Object.hasOwn(LEVELS,v))return v}catch(e){}return "intermediaire"}
let gameLevel=loadLevel();
function loadLedgers(){
 const blank={debutant:validLedger(null),intermediaire:validLedger(null),avance:validLedger(null)};
 try{
  const data=JSON.parse(localStorage.getItem(LEDGER_KEY)||"null");
  if(data)for(const level of Object.keys(LEVELS))blank[level]=validLedger(data[level]);
  else blank.intermediaire=validLedger(JSON.parse(localStorage.getItem(LEGACY_LEDGER_KEY)||"null"));
 }catch(e){if(typeof localStorage!=="undefined")ledgerSaveError=true}
 return blank;
}
let ledgers=loadLedgers(),ledger=ledgers[gameLevel];
function saveLedger(){
 try{localStorage.setItem(LEDGER_KEY,JSON.stringify(ledgers));localStorage.setItem(LEVEL_KEY,gameLevel);ledgerSaveError=false}
 catch(e){ledgerSaveError=true}
}
function setLevel(level,confirmed=false){
 if(!Object.hasOwn(LEVELS,level)||level===gameLevel)return false;
 if(!confirmed&&!["done","void","allpass"].includes(phase)&&!window.confirm("Changer de niveau abandonne la donne en cours. Les scores terminés sont conservés. Continuer ?")){$("difficulty").value=gameLevel;return false}
 gameLevel=level;ledger=ledgers[level];$("difficulty").value=level;dealer=null;saveLedger();deal();return true;
}
function recordCompletedScore(result){
 if(!result||recordedEpoch===epoch)return false;
 const scores=[...result.scores];
 if(scores.length!==playerCount||!scores.every(Number.isFinite)||scores.reduce((a,b)=>a+b,0)!==0)return false;
 ledger[playerCount].push({bid:highestBid,taker,partner,success:result.success,scores});
 recordedEpoch=epoch;saveLedger();renderLedgerBadge();if(sheetOpen)renderLedger();return true;
}
function ledgerTotals(n=playerCount){
 return ledger[n].reduce((tot,row)=>tot.map((v,i)=>v+row.scores[i]),Array(n).fill(0));
}
function scoreClass(v){return v>0?"score-positive":v<0?"score-negative":""}
function renderLedgerBadge(){
 const n=ledger[playerCount].length;
 $("ledgerCount").textContent=n?String(n):"";
 $("ledgerCount").hidden=!n;
}
function renderLedger(){
 const rows=ledger[playerCount],totals=ledgerTotals();
 const names=Array.from({length:playerCount},(_,i)=>seatName(i));
 $("ledgerTitle").textContent="Feuille de marque · "+playerCount+" joueurs · "+LEVELS[gameLevel];
 $("ledgerSub").textContent=rows.length+" donne"+(rows.length===1?"":"s")+" terminée"+(rows.length===1?"":"s");
 $("ledgerHead").innerHTML='<tr><th scope="col">Donne / contrat</th>'+names.map(name=>'<th scope="col">'+name+'</th>').join("")+'</tr>';
 $("ledgerBody").innerHTML=rows.map((r,i)=>'<tr><th scope="row"><strong>'+String(i+1)+' · '+BIDS[r.bid]+'</strong><small>'+seatName(r.taker)+(r.partner!==null&&Number.isInteger(r.partner)?" + "+seatName(r.partner):"")+' · '+(r.success?"réussie":"chutée")+'</small></th>'+r.scores.map(v=>'<td class="'+scoreClass(v)+'">'+signed(v)+'</td>').join("")+'</tr>').join("");
 $("ledgerFoot").innerHTML='<tr><th scope="row">TOTAL</th>'+totals.map(v=>'<td class="'+scoreClass(v)+'">'+signed(v)+'</td>').join("")+'</tr>';
 $("ledgerEmpty").hidden=rows.length>0;
 $("ledgerWarning").hidden=!ledgerSaveError;
 $("ledgerReset").hidden=ledgerConfirm;
 $("ledgerConfirm").hidden=!ledgerConfirm;
}
function openLedger(){
 sheetOpen=true;ledgerConfirm=false;renderLedger();$("ledgerOverlay").hidden=false;
 const scroll=$("ledgerScroll");scroll.scrollTop=scroll.scrollHeight;
 updateSelection();
}
function closeLedger(){
 sheetOpen=false;ledgerConfirm=false;$("ledgerOverlay").hidden=true;
 if(hands[0])updateSelection();
}
function requestLedgerReset(){ledgerConfirm=true;renderLedger()}
function cancelLedgerReset(){ledgerConfirm=false;renderLedger()}
function resetLedger(){
 if(!ledgerConfirm)return;
 ledger[playerCount]=[];saveLedger();renderLedgerBadge();closeLedger();dealer=null;deal();
}
let lastScore=null,chelemAnnounced=false,chelemAsked=false,handfuls=[],handfulChecked=[],pendingHandful=null;
const HANDFUL_NAMES=["Simple poignée","Double poignée","Triple poignée"];
const HANDFUL_PRIMES=[20,30,40];
const handfulThresholds=n=>n===5?[8,10,13]:[10,13,15];
function handfulOption(hand,n,level,forced=[]){
 const count=handfulThresholds(n)[level];
 if(!count)return null;
 const trumps=hand.filter(c=>c.suit===4);
 const extra=level===2?forced:[];
 const pool=[...trumps,...extra].sort((a,b)=>a.n-b.n);
 // Excuse only when all other available trumps must be shown.
 if(pool.length===count-1&&hand.some(c=>c.id==="E"))pool.push(hand.find(c=>c.id==="E"));
 if(pool.length<count)return null;
 return {level,count,pool,required:extra.map(c=>c.id)};
}
function availableHandfuls(seat){
 const forced=seat===taker?shownTrumps:[];
 return [0,1,2].map(level=>handfulOption(hands[seat],playerCount,level,forced)).filter(Boolean);
}
function defaultHandful(opt){
 const ids=new Set(opt.required);
 for(const c of opt.pool){if(ids.size===opt.count)break;ids.add(c.id)}
 return ids;
}
function validHandful(opt,ids){return ids.size===opt.count&&opt.required.every(id=>ids.has(id))&&[...ids].every(id=>opt.pool.some(c=>c.id===id))}
function announcementButton(label,action,primary=false){
 const b=document.createElement("button");b.type="button";b.className=primary?"primary":"secondary";b.textContent=label;b.addEventListener("click",action);return b;
}
function renderAnnouncement(){
 const p=pendingHandful;
 $("annOverlay").hidden=!p;
 if(!p)return;
 $("annCards").replaceChildren();$("annActions").replaceChildren();
 if(p.kind==="chelem"){
   $("annTitle").textContent="Annoncer un chelem ?";
   $("annNote").textContent="Remporter tous les plis. Réussi : +400 pts ; échoué : −200 pts. Tu prendras l’entame.";
   $("annActions").append(announcementButton("Jouer sans chelem",()=>resolveChelem(false)),announcementButton("Annoncer le chelem",()=>resolveChelem(true),true));return;
 }
 if(p.kind==="offer"){
   $("annTitle").textContent="Présenter une poignée ?";
   $("annNote").textContent="Facultatif, avant ta première carte.";
   for(const opt of p.options)$("annActions").append(announcementButton(HANDFUL_NAMES[opt.level]+" · "+opt.count+" atouts",()=>selectHandful(opt.level),true));
   $("annActions").append(announcementButton("Ne pas annoncer",resumeAnnouncement));return;
 }
 if(p.kind==="select"){
   $("annTitle").textContent=HANDFUL_NAMES[p.opt.level]+" · "+p.ids.size+" / "+p.opt.count;
   $("annNote").textContent="Choisis les atouts à montrer. Les atouts écartés obligatoires ne peuvent pas être retirés.";
   for(const c of p.opt.pool){
    const el=card(c);el.classList.toggle("ann-selected",p.ids.has(c.id));el.setAttribute("role","button");el.setAttribute("aria-pressed",String(p.ids.has(c.id)));el.tabIndex=0;
    const toggle=()=>{if(p.opt.required.includes(c.id))return;if(p.ids.has(c.id))p.ids.delete(c.id);else if(p.ids.size<p.opt.count)p.ids.add(c.id);renderAnnouncement()};
    el.addEventListener("click",toggle);el.addEventListener("keydown",ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();toggle()}});
    $("annCards").append(el);
   }
   const confirm=announcementButton("Présenter",()=>recordHandful(p.seat,p.opt,p.ids),true);confirm.disabled=!validHandful(p.opt,p.ids);
   $("annActions").append(announcementButton("Retour",()=>{pendingHandful={kind:"offer",seat:p.seat,options:availableHandfuls(p.seat)};renderAnnouncement()}),confirm);return;
 }
 $("annTitle").textContent=seatName(p.seat)+" · "+HANDFUL_NAMES[p.level];
 $("annNote").textContent=p.cards.length+" atouts présentés · prime de "+HANDFUL_PRIMES[p.level]+" points au camp gagnant";
 $("annCards").replaceChildren(...p.cards.map(c=>card(c)));
 $("annActions").append(announcementButton("Continuer",resumeAnnouncement,true));
}
function selectHandful(level){
 const p=pendingHandful;if(p?.kind!=="offer")return;
 const opt=p.options.find(o=>o.level===level);if(!opt)return;
 pendingHandful={kind:"select",seat:p.seat,opt,ids:defaultHandful(opt)};renderAnnouncement();
}
function recordHandful(seat,opt,ids){
 if(!validHandful(opt,ids)||handfuls.some(h=>h.seat===seat))return false;
 const cards=opt.pool.filter(c=>ids.has(c.id));
 handfuls.push({seat,level:opt.level,amount:HANDFUL_PRIMES[opt.level]});
 pendingHandful={kind:"show",seat,level:opt.level,cards};phase="announce";busy=true;renderAnnouncement();renderSeats();updateSelection();return true;
}
function resumeAnnouncement(){
 if(!pendingHandful||pendingHandful.kind==="chelem")return;
 pendingHandful=null;renderAnnouncement();phase=turn===0?"human":"bots";busy=turn!==0;
 renderSeats();updateSelection();return advance(epoch);
}
function maybeHandful(seat){
 if(handfulChecked[seat])return false;
 handfulChecked[seat]=true;
 const options=availableHandfuls(seat);if(!options.length)return false;
 phase="announce";busy=true;
 if(seat===0){pendingHandful={kind:"offer",seat,options};renderAnnouncement();renderSeats();updateSelection()}
 else{const opt=options.at(-1);recordHandful(seat,opt,defaultHandful(opt))}
 return true;
}
function resolveChelem(yes){
 if(pendingHandful?.kind!=="chelem")return;
 chelemAnnounced=!!yes;pendingHandful=null;renderAnnouncement();return launchCardPlay();
}

const isOpener=seat=>!["void","allpass","done"].includes(phase)&&seat===leader;
const dogSize=()=>playerCount===5?3:6;
const ordinary=c=>c.suit<4&&c.n!==14;
const discardableTrump=c=>c.suit===4&&c.n!==1&&c.n!==21;
function isAttack(seat){return seat===taker||seat===partner}
function grouped(){return taker!==null&&(playerCount===4||partnerPublic)}
function defenseSeat(){
  for(let i=0;i<playerCount;i++){const seat=(taker+Math.floor(playerCount/2)+i)%playerCount;if(!isAttack(seat))return seat}
}
function pileSeat(seat){return grouped()?(isAttack(seat)?taker:defenseSeat()):seat}
function reserveSeat(){return !reserve?null:reserve.attack?taker:grouped()?defenseSeat():null}
function pileTricks(seat){return won.reduce((total,n,i)=>total+(pileSeat(i)===seat?n:0),0)}
function pileCount(seat){return pileTricks(seat)+(reserveSeat()===seat?1:0)}
function pileLabel(seat){return pileTricks(seat)+" pli(s)"+(reserveSeat()===seat?" + "+reserve.label:"") }
function callChoices(){const hand=hands[taker];for(const n of [14,13,12,11]){const cards=deck.filter(c=>c.suit<4&&c.n===n);if(n===11||cards.some(c=>!hand.some(x=>x.id===c.id)))return cards}return []}
function chooseCall(id){
 if(phase!=="call")return;
 const c=callChoices().find(c=>c.id===id);if(!c)return;
 called=c;const holder=hands.findIndex(h=>h.some(x=>x.id===id));partner=holder>=0&&holder!==taker?holder:null;
 prepareDog();
}
function humanDiscard(){return phase==="discard"&&taker===0}
function discardAllowed(c){
 if(discardIds.has(c.id))return true;
 if(discardIds.size>=dogSize())return false;
 if(ordinary(c))return true;
 const normals=hands[taker].filter(ordinary);
 return discardableTrump(c)&&normals.length<dogSize()&&normals.every(x=>discardIds.has(x.id));
}
function toggleDiscard(c){
 if(!humanDiscard()||!discardAllowed(c))return;
 if(discardIds.has(c.id)){discardIds.delete(c.id);if(ordinary(c))for(const x of hands[taker].filter(discardableTrump))discardIds.delete(x.id)}
 else discardIds.add(c.id);
 updateSelection();renderPreparation();
}
function playableCards(hand,trick){
 const legal=legalCards(hand,trick);
 if(playerCount===5&&called&&round===0&&trick.length===0){
   const filtered=legal.filter(c=>c.suit!==called.suit||c.id===called.id);
   if(filtered.length)return filtered;
 }
 return legal;
}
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
if(interactive){el.type="button";el.dataset.id=c.id;el.setAttribute("aria-pressed",String(selected===c.id));if(selected===c.id)el.classList.add("selected");el.addEventListener("click",()=>{if(humanDiscard()){toggleDiscard(c);return}if(!canHumanPlay()||!playableCards(hands[0],played).some(x=>x.id===c.id))return;if(selected===c.id)play();else{selected=c.id;updateSelection()}})}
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
const BOUT_IDS=new Set(["T1","T21","E"]);
function cardHalfPoints(c){return BOUT_IDS.has(c.id)||c.suit<4&&c.n===14?9:c.suit<4&&c.n===13?7:c.suit<4&&c.n===12?5:c.suit<4&&c.n===11?3:1}
function scoreDeal(tricks,res,bid,attacker,ally,n,bonuses=[],announced=false){
  const attack=seat=>seat===attacker||seat===ally;
  let attackHalf=0,bouts=0,excuseNote="",excuseFinalSweep=false;
  const add=(c,side)=>{if(side){attackHalf+=cardHalfPoints(c);if(BOUT_IDS.has(c.id))bouts++}};
  for(const c of res.cards)add(c,res.attack);
  tricks.forEach((tr,i)=>{
    const winningSide=attack(tr.winner);
    for(const {c,seat} of tr.cards){
      if(c.id!=="E"){add(c,winningSide);continue}
      const originalSide=attack(seat),last=i===tricks.length-1;
      if(last){
        // A final Excuse belongs to the opposite camp, except when its camp sweeps all tricks.
        const sweep=winningSide===originalSide&&tricks.every(t=>attack(t.winner)===originalSide);
        add(c,sweep?originalSide:!originalSide);
        excuseFinalSweep=sweep;
        excuseNote=sweep?"Excuse au dernier pli · chelem":"Excuse au dernier pli · change de camp";
      }else{
        add(c,originalSide);
        if(originalSide!==winningSide){
          attackHalf+=originalSide?-1:1;
          excuseNote="Excuse récupérée · compensation de 0,5 point";
        }
      }
    }
  });
  const raw=attackHalf/2,target=[56,51,41,36][bouts],success=raw>=target;
  const points=n===5?(success?Math.ceil(raw):Math.floor(raw)):raw;
  const gap=points-target,mult=[0,1,2,4,6][bid];
  const base=(success?1:-1)*(25+Math.abs(gap))*mult;
  const last=tricks.at(-1),penultimate=tricks.at(-2);
  let petitTrick=last?.cards.some(x=>x.c.id==="T1")?last:null;
  if(!petitTrick&&excuseFinalSweep&&penultimate?.cards.some(x=>x.c.id==="T1"))petitTrick=penultimate;
  const petit=petitTrick?(attack(petitTrick.winner)?1:-1)*10*mult:0;
  const sweepAttack=tricks.every(t=>attack(t.winner)),sweepDefense=tricks.every(t=>!attack(t.winner));
  const chelem=announced?(sweepAttack?400:-200):sweepAttack?200:sweepDefense?-200:0;
  const handful=(success?1:-1)*bonuses.reduce((sum,h)=>sum+h.amount,0);
  const unit=base+petit+chelem+handful;
  const scores=Array.from({length:n},(_,i)=>i===attacker?unit*(ally===null?n-1:2):i===ally?unit:-unit);
  return {raw,points,defense:91-points,bouts,target,success,gap,mult,base,petit,chelem,handful,bonuses,announced,unit,scores,excuseNote};
}
const formatPoints=n=>n.toLocaleString("fr-FR",{maximumFractionDigits:1});
const signed=n=>n>0?"+"+formatPoints(n):formatPoints(n);
function renderScore(){
  if(!lastScore)return;
  const r=lastScore;
  $("scoreTitle").textContent=r.success?"Contrat réussi":"Contrat chuté";
  $("scoreTitle").className=r.success?"score-positive":"score-negative";
  $("scoreContract").textContent=BIDS[highestBid]+" · "+seatName(taker)+(partner!==null?" et "+seatName(partner):"");
  $("scoreAttack").textContent=formatPoints(r.points)+" / 91";
  $("scoreDefense").textContent=formatPoints(r.defense)+" / 91";
  $("scoreTarget").textContent=r.bouts+" bout"+(r.bouts===1?"":"s")+" · objectif "+r.target+" pts · "+(r.gap===0?"juste fait":signed(r.gap)+" pts");
  $("scoreDetails").innerHTML='<div><span>Contrat : (25 + '+formatPoints(Math.abs(r.gap))+') × '+r.mult+'</span><strong>'+signed(r.base)+'</strong></div>'+(r.petit?'<div><span>Petit au bout</span><strong>'+signed(r.petit)+'</strong></div>':'')+(r.bonuses.map(h=>'<div><span>'+HANDFUL_NAMES[h.level]+' · '+seatName(h.seat)+'</span><strong>'+signed((r.success?1:-1)*h.amount)+'</strong></div>').join(""))+(r.chelem?'<div><span>Chelem'+(r.announced?" annoncé":" non annoncé")+'</span><strong>'+signed(r.chelem)+'</strong></div>':'')+'<div class="score-total"><span>Valeur du contrat, primes comprises</span><strong>'+signed(r.unit)+'</strong></div>';
  $("scoreNote").textContent=[r.raw!==r.points?"Avant arrondi : "+formatPoints(r.raw)+" pts. Le demi-point revient au camp gagnant.":"",r.excuseNote].filter(Boolean).join(" · ");
  $("scorePlayers").innerHTML=r.scores.map((value,i)=>'<div class="score-player"><span>'+seatName(i)+' <small>'+(i===taker?"Preneur":i===partner?"Partenaire":"Défense")+'</small></span><strong class="'+(value>=0?"score-positive":"score-negative")+'">'+signed(value)+'</strong></div>').join("");
}
function openScore(){if(phase!=="done"||!lastScore)return;renderScore();$("scoreOverlay").hidden=false}
function closeScore(){$("scoreOverlay").hidden=true}
function canHumanBid(){return !sheetOpen&&phase==="auction"&&turn===0&&!busy&&bids[0]===null}
function canHumanPlay(){return !sheetOpen&&!reviewOpen&&turn===0&&!busy&&phase==="human"&&hands[0]?.length>0}
function updateSelection(){
  if(!$("updateOverlay").hidden)renderUpdateStatus();
  const allowed=new Set(humanDiscard()?hands[0].filter(discardAllowed).map(c=>c.id):canHumanPlay()?playableCards(hands[0],played).map(c=>c.id):[]);
  if(selected&&!reviewOpen&&!sheetOpen&&!allowed.has(selected))selected=null;
  for(const el of $("hand").children){
    const yes=humanDiscard()?discardIds.has(el.dataset.id):el.dataset.id===selected;
    el.classList.toggle("selected",yes);
    el.classList.toggle("unplayable",(canHumanPlay()||humanDiscard())&&!allowed.has(el.dataset.id));
    el.setAttribute("aria-pressed",String(yes));
    el.setAttribute("aria-disabled",String(!allowed.has(el.dataset.id)));
  }
  const c=hands[0].find(c=>c.id===selected);
  $("play").textContent=humanDiscard()?"Valider l’écart":"Jouer la carte";
  $("play").hidden=!humanDiscard()&&!["human","bots","collect"].includes(phase);
  $("next").hidden=phase!=="done";$("next").textContent="Résultat";
  $("play").disabled=humanDiscard()?discardIds.size!==dogSize():!c||!canHumanPlay();
  if(sheetOpen)$("hint").textContent="Feuille de marque · jeu en pause";
  else if(phase==="announce")$("hint").textContent="Annonce avant le jeu";
  else if(reviewOpen)$("hint").textContent="Dernier pli · jeu en pause";
  else if(humanDiscard())$("hint").textContent="Écart : "+discardIds.size+" / "+dogSize()+" cartes";
  else if(["call","dog","forced"].includes(phase))$("hint").textContent=phase==="call"?"Appel au roi":phase==="dog"?"Chien retourné":"Atouts écartés montrés";
  else if(phase==="auction")$("hint").textContent=canHumanBid()?"À toi de parler":seatName(turn)+" parle…";
  else if(phase==="contract")$("hint").textContent=seatName(taker)+" · "+BIDS[highestBid];
  else if(phase==="allpass")$("hint").textContent="Tous les joueurs ont passé";
  else if(phase==="void")$("hint").textContent="Petit sec · donne annulée";
  else if(phase==="done")$("hint").textContent=lastScore?"Donne terminée · "+signed(lastScore.scores[0])+" pts":"Donne terminée";
  else if(phase==="collect")$("hint").textContent=(lastWinner===0?"Tu remportes le pli !":seatName(lastWinner)+" remporte le pli")+(trickExpanded?" · toucher le pli pour reprendre":"");
  else if(!canHumanPlay())$("hint").textContent=seatName(turn)+" joue…";
  else if(c)$("hint").textContent=c.name+" sélectionné";
  else {const asked=askedSuit(played);$("hint").textContent=asked===null?"À toi d'entamer":("À toi · "+(asked===4?"Atout":suits[asked].name)+" demandé");}
}
function renderHand(){
  $("game").classList.toggle("making-discard",humanDiscard());
  const sorted=[...hands[0]].sort((a,b)=>{const order=c=>trumpFirst?(c.suit===4?0:c.suit===5?1:c.suit+2):c.suit;return order(a)-order(b)||a.n-b.n});
  $("hand").replaceChildren(...sorted.map(c=>card(c,true)));
  $("count").textContent=hands[0].length+" carte"+(hands[0].length!==1?"s":"");
  $("landscapeCount").innerHTML="Christophe · "+$("count").textContent+$("selfRole").innerHTML;
  updateSelection();
}
function pileContents(n){return '<i class="back pile-back" aria-hidden="true"></i><span>'+n+'</span>'}
function renderSeats(){
  const seats=playerCount===5?[["east",1,"Est","E"],["north",2,"Nord-Est","NE"],["northwest",3,"Nord-Ouest","NO"],["west",4,"Ouest","O"]]:[["east",1,"Est","E"],["north",2,"Nord","N"],["west",3,"Ouest","O"]];
  $("northwest").hidden=playerCount!==5;
  if(playerCount!==5)$("northwest").replaceChildren();
  for(const [id,n,label,initial] of seats){
    const count=hands[n].length,el=$(id);
    el.classList.toggle("is-turn",["auction","human","bots"].includes(phase)&&turn===n);
    el.classList.toggle("is-winner",phase==="collect"&&lastWinner===n);el.classList.toggle("is-taker",taker===n&&phase!=="auction");el.classList.toggle("is-opener",isOpener(n));el.classList.toggle("is-partner",partnerPublic&&partner===n);
    el.innerHTML='<div class="seat-info"><span class="avatar">'+initial+'</span><div class="seat-name"><strong>'+label+(isOpener(n)?' <span class="opener-mark" title="Entame du pli">↗</span>':'')+(taker===n&&phase!=="auction"?' <span class="taker-mark" title="Preneur">P</span>':'')+(partnerPublic&&partner===n?' <span class="taker-mark" title="Partenaire">A</span>':'')+(handfuls.some(h=>h.seat===n)?' <span class="handful-mark" title="Poignée annoncée">'+(handfuls.find(h=>h.seat===n).level+1)+'P</span>':'')+'</strong><small>'+count+' carte'+(count!==1?'s':'')+'</small></div></div><div class="opponent-hand" aria-hidden="true">'+Array.from({length:Math.min(count,9)},()=>'<i class="back"></i>').join('')+'</div><div id="won'+n+'" class="won-pile '+(pileCount(n)?"":"empty")+'" aria-label="'+pileLabel(n)+'">'+pileContents(pileCount(n))+'</div>';
  }
  $("won0").innerHTML=pileContents(pileCount(0));$("won0").classList.toggle("empty",!pileCount(0));$("won0").setAttribute("aria-label",pileLabel(0));
  const selfTaker=taker===0&&phase!=="auction",selfPartner=partnerPublic&&partner===0;
  const selfBadges=(isOpener(0)?' <span class="opener-mark" title="Entame du pli">↗</span>':'')+(selfTaker?' <span class="taker-mark" title="Preneur">P</span>':'')+(selfPartner?' <span class="taker-mark" title="Partenaire">A</span>':'')+(handfuls.some(h=>h.seat===0)?' <span class="handful-mark" title="Poignée annoncée">'+(handfuls.find(h=>h.seat===0).level+1)+'P</span>':'');
  $("selfRole").innerHTML=selfBadges;
  $("landscapeCount").innerHTML="Christophe · "+$("count").textContent+selfBadges;
  for(const el of [$("playerStatus"),$("landscapeCount")]){el.classList.toggle("is-taker",selfTaker);el.classList.toggle("is-opener",isOpener(0));el.classList.toggle("is-partner",selfPartner)}
  $("contractInfo").textContent=taker===null?"":BIDS[highestBid]+" · "+seatName(taker)+(chelemAnnounced?" · Chelem":"")+(called?" · "+called.name:"")+(partnerPublic&&playerCount===5?(partner===null?" · seul":" · "+seatName(partner)):"");
  $("dog").hidden=phase==="discard"||phase==="dog"||!!reserve&&reserveSeat()!==null;
  if(reserve&&reserveSeat()===null)$("dogCount").textContent="Chien · défense";
  $("playerStatus").classList.toggle("is-turn",canHumanPlay()||canHumanBid());
  $("playerStatus").classList.toggle("is-winner",phase==="collect"&&lastWinner===0);
  updateReviewTargets();
}
function updateReviewTargets(){
  for(let seat=0;seat<playerCount;seat++){
    const el=$("won"+seat);if(!el)continue;
    const available=!!lastCompleted&&pileSeat(lastCompleted.winner)===seat&&!collectAnimating;
    el.classList.toggle("reviewable",available);
    el.setAttribute("role",available?"button":"img");
    el.tabIndex=available?0:-1;
    el.setAttribute("aria-label",pileLabel(seat)+(available?" · consulter le dernier pli":""));
    el.title=pileLabel(seat)+(available?" · Consulter le dernier pli":"");
    el.dataset.reviewSeat=String(seat);
  }
}
function renderReview(){
  $("reviewPanel").hidden=!reviewOpen;
  $("playCenter").classList.toggle("reviewing",reviewOpen);
  if(!reviewOpen){$("reviewCards").replaceChildren();return;}
  $("reviewTitle").textContent="Pli "+lastCompleted.number+" · "+seatName(lastCompleted.winner);
  $("reviewCards").replaceChildren(...lastCompleted.cards.map(({c,seat})=>{
    const col=document.createElement("div");col.className="review-card-col";
    const name=document.createElement("span");name.className="review-seat";name.textContent=seatName(seat);
    col.append(name,card(c));return col;
  }));
}
function openReview(seat){
  if(!lastCompleted||pileSeat(lastCompleted.winner)!==seat||collectAnimating)return false;
  reviewOpen=!reviewOpen;renderReview();updateSelection();return true;
}
function closeReview(){
  if(!reviewOpen)return;
  reviewOpen=false;renderReview();updateSelection();
}
async function waitForReview(e){
  while((reviewOpen||sheetOpen)&&epoch===e)await wait(100);
  return epoch===e;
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
  if(!played.length||collectAnimating||reviewOpen)return;
  trickExpanded=!trickExpanded;updateTrickView();updateSelection();
}
function renderTrick(){
  $("trick").classList.remove("collecting");
  $("trick").replaceChildren(...played.map(({c,seat})=>{const el=card(c);el.classList.add("played");el.dataset.seat=seat;el.setAttribute("aria-label",seatName(seat)+" : "+c.name);return el}));
  $("trick").classList.toggle("active",played.length>0);
  updateTrickView();
}
function hideDog(){$("dog").classList.remove("revealed");$("dogFaces").hidden=true;$("dogFaces").replaceChildren()}
function petitSec(hand){
  const trumps=hand.filter(c=>c.suit===4);
  return trumps.length===1&&trumps[0].n===1&&!hand.some(c=>c.suit===5);
}
function renderAuction(){
  const auctionPhases=["auction","contract","allpass","void"];
  const active=auctionPhases.includes(phase);
  $("auctionPanel").hidden=!active;
  $("contractInfo").hidden=active||taker===null;
  
  if(!active)return;
  const isAuction=phase==="auction";
  $("bidActions").hidden=!isAuction;
  $("auctionContinue").hidden=isAuction;
  $("bidHistory").innerHTML=Array.from({length:playerCount},(_,i)=>(firstLead+playerCount-i)%playerCount).filter(seat=>bids[seat]!==null).map(seat=>({seat,bid:bids[seat]})).map(({bid,seat})=>'<span class="bid-chip '+(taker===seat&&bid===highestBid?"leading":"")+'">'+seatName(seat)+' : '+BIDS[bid]+'</span>').join("");
  for(let bid=0;bid<BIDS.length;bid++){
    const el=$("bid"+bid);el.disabled=!canHumanBid()||(bid>0&&bid<=highestBid);
  }
  $("auctionNote").textContent="";
  if(isAuction){
    $("auctionStatus").textContent=canHumanBid()?"À toi de parler":seatName(turn)+" parle…";
    $("auctionNote").textContent=highestBid?BIDS[highestBid]+" · "+seatName(taker):"Donneur : "+seatName(dealer);
  }else if(phase==="contract"){
    $("auctionStatus").textContent=seatName(taker)+" prend · "+BIDS[highestBid];
    $("auctionNote").textContent=playerCount===5?"Appel au roi avant le chien":highestBid<=2?"Le chien va être retourné":"Chien fermé";
    $("auctionContinue").textContent=playerCount===5?"Appel au roi":highestBid<=2?"Retourner le chien":"Jouer la donne";
  }else{
    $("auctionStatus").textContent=phase==="void"?"Petit sec chez "+seatName(petitSecSeat):"Tous les joueurs ont passé";
    $("auctionNote").textContent="Donne annulée, nouvelle distribution.";
    $("auctionContinue").textContent="Redistribuer";
  }
}
function applyBid(seat,bid){
  if(phase!=="auction"||seat!==turn||bids[seat]!==null||!Number.isInteger(bid)||bid<0||bid>4||(bid>0&&bid<=highestBid))return false;
  bids[seat]=bid;bidCount++;
  if(bid>highestBid){highestBid=bid;taker=seat;}
  if(bidCount===playerCount){phase=highestBid?"contract":"allpass";busy=false;}
  else {turn=nextSeat(seat);busy=turn!==0;}
  renderSeats();renderAuction();updateSelection();
  return true;
}
function estimateBid(hand){
  const trumps=hand.filter(c=>c.suit===4);
  const bouts=hand.filter(c=>c.suit===5||c.id==="T1"||c.id==="T21").length;
  const kings=hand.filter(c=>c.suit<4&&c.n===14).length;
  const queens=hand.filter(c=>c.suit<4&&c.n===13).length;
  const high=trumps.filter(c=>c.n>=16).length;
  const voids=suits.filter((s,i)=>!hand.some(c=>c.suit===i)).length;
  const value=trumps.length*1.35+bouts*3.1+kings*1.7+queens*.65+high*.85+voids*.6+(Math.random()-.5)*1.5+(playerCount===5?1.5:0);
  return value>=29?4:value>=24?3:value>=19?2:value>=15?1:0;
}
async function runAuction(e){
  while(epoch===e&&phase==="auction"&&turn!==0){
    busy=true;renderAuction();updateSelection();
    await wait(PACE.bid);if(epoch!==e||phase!=="auction"||!await waitForReview(e))return;
    const bid=estimateBid(hands[turn]);
    applyBid(turn,bid>highestBid?bid:0);
  }
}
function humanBid(bid){
  if(!canHumanBid()||!applyBid(0,bid))return;
  return runAuction(epoch);
}
function renderPreparation(){
 const active=["call","dog","discard","forced"].includes(phase);
 $("prepPanel").hidden=!active;
 $("prepCards").replaceChildren();
 $("prepActions").replaceChildren();
 $("prepNext").hidden=true;
 if(!active)return;
 $("prepNote").textContent="";
 if(phase==="call"){
  $("prepTitle").textContent=seatName(taker)+" · appel au roi";
  if(taker===0){
   $("prepNote").textContent="Choisis la carte appelée";
   for(const c of callChoices()){
    const b=card(c);b.setAttribute("role","button");b.tabIndex=0;
    b.addEventListener("click",()=>chooseCall(c.id));
    b.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();chooseCall(c.id)}});
    $("prepCards").append(b);
   }
  }else {$("prepNote").textContent="Le preneur choisit son partenaire";}
 }else if(phase==="dog"){
  $("prepTitle").textContent="Chien · "+seatName(taker);
  $("prepCards").replaceChildren(...dog.map(c=>card(c)));
  $("prepNext").hidden=false;$("prepNext").textContent=taker===0?"Prendre le chien":"Continuer";
 }else if(phase==="discard"){
  $("prepTitle").textContent="Constitue ton écart";
  $("prepNote").textContent="Choisis "+dogSize()+" cartes · "+discardIds.size+" / "+dogSize()+" · ni roi ni bout";
 }else{
  $("prepTitle").textContent="Atouts écartés par "+seatName(taker);
  $("prepCards").replaceChildren(...shownTrumps.map(c=>card(c)));
  $("prepNote").textContent="Atouts écartés faute de cartes de couleur";
  $("prepNext").hidden=false;$("prepNext").textContent="Jouer";
 }
}
function refreshPreparation(){renderAuction();renderPreparation();renderHand();renderSeats();updateSelection()}
function startPlay(){
 if(phase!=="contract")return;
 if(playerCount===5){
  phase="call";refreshPreparation();
  if(taker!==0){
   const choices=callChoices().filter(c=>!hands[taker].some(x=>x.id===c.id));
   return chooseCall((choices[0]||callChoices()[0]).id);
  }
  return;
 }
 return prepareDog();
}
function prepareDog(){
 if(highestBid<=2){
  if(called&&dog.some(c=>c.id===called.id)){partner=null;partnerPublic=true}
  phase="dog";refreshPreparation();return;
 }
 reserve={cards:[...dog],attack:highestBid===3,label:"Chien"};
 dog=[];return launchCardPlay();
}
function takeDog(){
 if(phase!=="dog")return;
 hands[taker]=[...hands[taker],...dog];dog=[];discardIds.clear();
 if(taker===0){phase="discard";refreshPreparation();return}
 const options=hands[taker].filter(ordinary).sort((a,b)=>a.n-b.n);
 const chosen=[...options,...hands[taker].filter(discardableTrump).sort((a,b)=>a.n-b.n)].slice(0,dogSize());
 return finishDiscard(chosen);
}
function finishDiscard(cards){
 const hand=hands[taker],normalCount=hand.filter(ordinary).length;
 if(cards.length!==dogSize()||new Set(cards.map(c=>c.id)).size!==dogSize()||cards.some(c=>!hand.includes(c)||!(ordinary(c)||discardableTrump(c)))||cards.filter(discardableTrump).length!==Math.max(0,dogSize()-normalCount))return false;
 reserve={cards:[...cards],attack:true,label:"Écart"};
 hands[taker]=hand.filter(c=>!cards.includes(c));discardIds.clear();shownTrumps=cards.filter(discardableTrump);
 if(shownTrumps.length){phase="forced";refreshPreparation();return}
 return launchCardPlay();
}
function confirmDiscard(){if(humanDiscard()&&discardIds.size===dogSize())return finishDiscard(hands[0].filter(c=>discardIds.has(c.id)))}
function launchCardPlay(){
 if(taker===0&&!chelemAsked){
  chelemAsked=true;phase="announce";busy=true;pendingHandful={kind:"chelem"};refreshPreparation();renderAnnouncement();return;
 }
 turn=leader=chelemAnnounced?taker:firstLead;busy=turn!==0;phase=turn===0?"human":"bots";
 refreshPreparation();return advance(epoch);
}
function deal(){
  if(epoch>0&&pendingVersion&&safeToUpdate()&&!ledgerSaveError&&applyUpdate())return;
  epoch++;lastScore=null;closeScore();closeLedger();$("difficulty").value=gameLevel;renderLedgerBadge();chelemAnnounced=false;chelemAsked=false;handfuls=[];handfulChecked=Array(playerCount).fill(false);pendingHandful=null;renderAnnouncement();
  document.querySelectorAll(".collect-fly").forEach(el=>el.remove());
  dealer=dealer===null?1:nextSeat(dealer);
  firstLead=nextSeat(dealer);
  const a=shuffle(deck),handSize=playerCount===5?15:18;
  hands=Array.from({length:playerCount},(_,i)=>a.slice(i*handSize,(i+1)*handSize));
  dog=a.slice(playerCount*handSize);
  $("dogCount").textContent="Chien · "+dog.length+" cartes";
  selected=null;played=[];round=0;turn=leader=firstLead;won=Array(playerCount).fill(0);lastWinner=null;trickExpanded=false;collectAnimating=false;lastCompleted=null;reviewOpen=false;renderReview();
  highestBid=0;taker=null;bids=Array(playerCount).fill(null);bidCount=0;called=null;partner=null;partnerPublic=false;reserve=null;discardIds.clear();captured=[];shownTrumps=[];
  const p=hands.findIndex(petitSec);petitSecSeat=p===-1?null:p;
  phase=petitSecSeat===null?"auction":"void";busy=phase==="auction"&&turn!==0;
  hideDog();$("dog").hidden=false;$("dogButton").disabled=true;$("dogButton").title="Chien fermé";
  $("next").hidden=true;$("play").hidden=true;renderHand();renderSeats();renderTrick();renderAuction();renderPreparation();
  return runAuction(epoch);
}
function addPlay(seat,c){
  if(seat!==turn||!playableCards(hands[seat],played).some(x=>x.id===c.id))throw Error("Coup non autorisé");
  hands[seat]=hands[seat].filter(x=>x.id!==c.id);
  played.push({c,seat});
  if(called&&c.id===called.id)partnerPublic=true;
  turn=nextSeat(seat);
  if(seat===0)renderHand();
  renderTrick();renderSeats();updateSelection();
}
const PACE={bid:950,ai:950,showTrick:2200,collect:800,between:450};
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
  const finalTrick=hands.every(h=>h.length===0),excuse=played.find(x=>x.c.id==="E");
  const sweepExcuse=finalTrick&&excuse&&captured.length>0&&captured.every(t=>isAttack(t.winner)===isAttack(excuse.seat));
  lastWinner=sweepExcuse?excuse.seat:winnerOf(played);phase="collect";busy=true;
  renderSeats();updateSelection();
  await wait(PACE.showTrick);if(epoch!==e)return false;
  while((trickExpanded||reviewOpen||sheetOpen)&&epoch===e)await wait(100);
  if(epoch!==e)return false;
  collectAnimating=true;updateTrickView();updateReviewTargets();
  await collectAnimation(pileSeat(lastWinner),e);if(epoch!==e)return false;
  collectAnimating=false;trickExpanded=false;
  lastCompleted={winner:lastWinner,cards:played.map(({c,seat})=>({c,seat})),number:round+1};
  captured.push(lastCompleted);won[lastWinner]++;round++;played=[];leader=turn=lastWinner;renderTrick();
  if(!hands.some(h=>h.length)){phase="done";busy=false;if(playerCount===5)partnerPublic=true;lastScore=scoreDeal(captured,reserve,highestBid,taker,partner,playerCount,handfuls,chelemAnnounced);recordCompletedScore(lastScore);renderUpdateStatus();renderSeats();updateSelection();openScore();return false;}
  phase=turn===0?"human":"bots";busy=true;
  renderSeats();updateSelection();
  await wait(PACE.between);return epoch===e;
}
// Stratégie simple, utilisant uniquement la main du joueur et les cartes déjà vues.
function chooseBotCard(seat,legal){
 if(legal.length===1)return legal[0];
 const hand=hands[seat];
 const seen=new Set([...captured.flatMap(t=>t.cards.map(x=>x.c.id)),...hand.map(c=>c.id)]);
 const petitSafe=deck.filter(c=>c.suit===4&&c.n>1).every(c=>seen.has(c.id));
 let candidates=legal;
 // Ne pas offrir le Petit si une autre carte légale permet de le conserver.
 if(!petitSafe&&candidates.some(c=>c.id!=="T1"))candidates=candidates.filter(c=>c.id!=="T1");
 const excuse=candidates.find(c=>c.id==="E");
 const publicAlly=s=>s===seat||(partnerPublic&&isAttack(s)===isAttack(seat))||(playerCount===4&&isAttack(s)===isAttack(seat));
 const sweeping=round>0&&captured.every(t=>publicAlly(t.winner));
 if(excuse&&hand.length===2&&!sweeping)return excuse;
 if(candidates.length>1&&excuse)candidates=candidates.filter(c=>c.id!=="E");
 if(!played.length){
  // Éviter les entames risquées du Petit ; préférer une couleur ou un atout plus haut.
  return candidates[Math.floor(Math.random()*candidates.length)];
 }
 const currentWinner=winnerOf(played);
 const wins=c=>winnerOf([...played,{seat,c}])===seat;
 if(played.length===playerCount-1&&publicAlly(currentWinner)){
  const losing=candidates.filter(c=>!wins(c));
  if(losing.length)return losing.sort((a,b)=>cardHalfPoints(b)-cardHalfPoints(a))[0];
 }
 const winning=candidates.filter(wins);
 if(winning.length&&!publicAlly(currentWinner))return winning.sort((a,b)=>a.n-b.n)[0];
 return candidates.sort((a,b)=>cardHalfPoints(a)-cardHalfPoints(b)||a.n-b.n)[0];
}
const calibratedStrategies=(()=>{
const value=c=>["T1","T21","E"].includes(c.id)||c.suit<4&&c.n===14?4.5:c.suit<4&&c.n>=11?(c.n-10)+.5:.5;
const suitAsked=t=>t.find(x=>x.c.suit!==5)?.c.suit??null;
function winner(t){
 const s=suitAsked(t);if(s===null)return t[0].seat;
 const tr=t.filter(x=>x.c.suit===4),a=tr.length?tr:t.filter(x=>x.c.suit===s);
 return a.reduce((x,y)=>x.c.n>y.c.n?x:y).seat;
}
function legal(hand,t){
 const s=suitAsked(t);if(s===null)return [...hand];
 const e=hand.filter(c=>c.suit===5),same=hand.filter(c=>c.suit===s);
 if(s!==4&&same.length)return [...same,...e];
 const tr=hand.filter(c=>c.suit===4);if(!tr.length)return [...hand];
 const hi=Math.max(0,...t.filter(x=>x.c.suit===4).map(x=>x.c.n)),above=tr.filter(c=>c.n>hi);
 return [...(above.length?above:tr),...e];
}
const next=(s,n)=>(s+n-1)%n;
function publicTeam(x){
 const {seat,taker,n,called,hand,partnerPublic,publicPartner}=x;
 if(n===4||partnerPublic){
  const attack=i=>i===taker||(partnerPublic&&i===publicPartner);
  return i=>attack(i)===attack(seat)?1:0;
 }
 const holds=!!called&&hand.some(c=>c.id===called.id);
 if(holds)return i=>i===seat||i===taker?1:0;
 if(seat===taker)return i=>i===seat?1:1/(n-1);
 return i=>i===seat?1:i===taker?0:(n-3)/(n-2);
}
function observed(x){
 const forbidden=Array.from({length:x.n},()=>new Set());
 const maxTrump=Array(x.n).fill(21);
 const played=new Set();
 for(const trick of [...x.history.map(t=>t.cards),x.table]){
  let s=null,hi=0;
  for(const {seat,c} of trick){
   played.add(c.id);
   if(c.suit===5)continue;
   if(s!=="none"&&s!==null&&c.suit!==s){
    forbidden[seat].add(s);
    if(c.suit!==4)forbidden[seat].add(4);
   }
   if(c.suit===4&&c.n<hi)maxTrump[seat]=Math.min(maxTrump[seat],hi);
   if(s===null)s=c.suit;
   if(c.suit===4)hi=Math.max(hi,c.n);
  }
 }
 return {forbidden,maxTrump,played};
}
function protect(x,choices,obs){
 if(choices.length===1)return choices;
 const hand=x.hand,seen=new Set([...obs.played,...hand.map(c=>c.id),...x.knownReserve.map(c=>c.id)]);
 const safe=x.deck.filter(c=>c.suit===4&&c.n>1).every(c=>seen.has(c.id));
 let a=choices;
 if(!safe&&a.some(c=>c.id!=="T1"))a=a.filter(c=>c.id!=="T1");
 const excuse=a.find(c=>c.id==="E");
 const ally=publicTeam(x);
 const sweep=x.history.length>0&&x.history.every(t=>ally(t.winner)===1);
 if(excuse&&hand.length===2&&!sweep)return [excuse];
 if(a.length>1&&excuse)a=a.filter(c=>c.id!=="E");
 return a;
}
function beginner(x){const candidates=protect(x,x.legal,observed(x));return candidates[Math.floor(x.rng()*candidates.length)]}
function hybrid(x,reference){
 if(x.table.length)return reference;
 const obs=observed(x),choices=protect(x,x.legal,obs);
 if(choices.length===1)return choices[0];
 const seen=new Set([...obs.played,...x.hand.map(c=>c.id),...x.knownReserve.map(c=>c.id)]);
 const unknown=x.deck.filter(c=>!seen.has(c.id));
 const team=publicTeam(x);
 const attack=x.seat===x.taker||!!x.called&&x.hand.some(c=>c.id===x.called.id)||(x.partnerPublic&&x.seat===x.publicPartner);
 const trumps=x.hand.filter(c=>c.suit===4&&c.id!=="T1");
 const others=Array.from({length:x.n},(_,i)=>i).filter(i=>i!==x.seat&&team(i)<1);
 // Cash a master suit only if no known hostile cut, and keep the Petit protected.
 const masters=choices.filter(c=>c.suit<4&&c.n>=11&&!unknown.some(k=>k.suit===c.suit&&k.n>c.n)&&!others.some(i=>obs.forbidden[i].has(c.suit)&&!obs.forbidden[i].has(4)));
 if(masters.length)return masters.sort((a,b)=>value(b)-value(a))[0];
 if(attack&&trumps.length>=5){
  const high=choices.filter(c=>c.suit===4&&c.id!=="T1"&&!unknown.some(k=>k.suit===4&&k.n>c.n));
  if(high.length)return high.sort((a,b)=>a.n-b.n)[0];
 }
 if(!attack){
  const force=choices.filter(c=>c.suit<4&&c.n<=10&&obs.forbidden[x.taker].has(c.suit)&&!obs.forbidden[x.taker].has(4));
  if(force.length)return force.sort((a,b)=>a.n-b.n)[0];
 }
 return reference;
}

return {beginner,hybrid};
})();
function chooseLevelCard(seat,legal){
 if(gameLevel==="intermediaire")return chooseBotCard(seat,legal);
 const info={n:playerCount,seat,taker,hand:[...hands[seat]],legal:[...legal],deck,history:captured,table:played,handSize:playerCount===5?15:18,called,partnerPublic,publicPartner:partnerPublic?partner:null,knownReserve:seat===taker&&highestBid<=2?[...reserve.cards]:[],rng:Math.random};
 if(gameLevel==="debutant")return calibratedStrategies.beginner(info);
 return calibratedStrategies.hybrid(info,chooseBotCard(seat,legal));
}
async function advance(e){
  while(epoch===e){
    if(!await waitForReview(e))return;
    if(played.length===playerCount){if(!await finishTrick(e)||!await waitForReview(e))return;}
    if(maybeHandful(turn))return;
    if(turn===0){busy=false;phase="human";renderSeats();updateSelection();return;}
    busy=true;phase="bots";renderSeats();updateSelection();
    await wait(PACE.ai);if(epoch!==e||!await waitForReview(e))return;
    const legal=playableCards(hands[turn],played);
    if(!legal.length)return;
    const c=chooseLevelCard(turn,legal);
    addPlay(turn,c);
  }
}
function play(){
  if(humanDiscard())return confirmDiscard();
  if(!canHumanPlay()||!selected)return;
  const c=playableCards(hands[0],played).find(x=>x.id===selected);if(!c)return;
  busy=true;phase="bots";selected=null;const e=epoch;addPlay(0,c);return advance(e);
}
function setMode(n){if(n===playerCount)return;playerCount=n;dealer=null;$("game").classList.toggle("five",n===5);$("mode4").setAttribute("aria-pressed",String(n===4));$("mode5").setAttribute("aria-pressed",String(n===5));deal()}
for(let bid=0;bid<BIDS.length;bid++)$("bid"+bid).addEventListener("click",()=>humanBid(bid));
$("auctionContinue").addEventListener("click",()=>{if(phase==="contract")startPlay();else if(phase==="allpass"||phase==="void")deal()});
$("prepNext").addEventListener("click",()=>{if(phase==="dog")takeDog();else if(phase==="forced")launchCardPlay()});
$("reviewClose").addEventListener("click",closeReview);
$("scoreClose").addEventListener("click",closeScore);
$("scoreNew").addEventListener("click",deal);
$("ledgerButton").addEventListener("click",openLedger);
$("scoreLedger").addEventListener("click",openLedger);
$("ledgerClose").addEventListener("click",closeLedger);
$("ledgerReset").addEventListener("click",requestLedgerReset);
$("ledgerCancel").addEventListener("click",cancelLedgerReset);
$("ledgerYes").addEventListener("click",resetLedger);
$("next").addEventListener("click",openScore);
$("game").addEventListener("click",event=>{const target=event.target.closest(".won-pile.reviewable");if(target)openReview(Number(target.dataset.reviewSeat))});
$("game").addEventListener("keydown",event=>{const target=event.target.closest(".won-pile.reviewable");if(target&&(event.key==="Enter"||event.key===" ")){event.preventDefault();openReview(Number(target.dataset.reviewSeat))}});
$("trick").addEventListener("click",toggleTrick);
$("trick").addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();toggleTrick()}});
$("difficulty").addEventListener("change",()=>setLevel($("difficulty").value));
$("mode4").addEventListener("click",()=>setMode(4));
$("mode5").addEventListener("click",()=>setMode(5));
$("deal").addEventListener("click",deal);$("play").addEventListener("click",play);
$("sort").addEventListener("click",()=>{trumpFirst=!trumpFirst;$("sort").innerHTML="⇅ <span>Tri : "+(trumpFirst?"atouts":"couleurs")+"</span>";renderHand()});
/* The installed version is tied to index.html and its versioned assets. */
const APP_VERSION="0.21.1";
let pendingVersion=null,checkingUpdate=false,lastVersionCheck=0,updateMessage="",reloadingUpdate=false;
const safeToUpdate=()=>["done","void","allpass"].includes(phase);
function versionIsNewer(candidate,current){
  if(typeof candidate!=="string"||!/^\d+\.\d+\.\d+$/.test(candidate))return false;
  const a=candidate.split(".").map(Number),b=current.split(".").map(Number);
  for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}
  return false;
}
function renderUpdateStatus(){
 const button=$("versionButton");
 button.classList.toggle("update-available",!!pendingVersion);
 button.classList.toggle("checking-update",checkingUpdate);
 button.setAttribute("aria-label","Version "+APP_VERSION+(pendingVersion?" — mise à jour disponible":" — vérifier les mises à jour"));
 $("updateCheck").disabled=checkingUpdate;
 $("updateApply").hidden=!pendingVersion;
 $("updateApply").disabled=checkingUpdate||reloadingUpdate||!safeToUpdate()||ledgerSaveError;
 $("updateStatus").textContent=checkingUpdate?"Vérification de la version disponible…":pendingVersion?
  "V"+pendingVersion+" disponible. "+(ledgerSaveError?"Enregistrement des scores indisponible : mise à jour automatique suspendue.":safeToUpdate()?"La mise à jour peut être installée maintenant.":"Elle sera installée automatiquement quand tu lanceras une nouvelle donne après celle-ci."):updateMessage;
}
async function checkForUpdate(){
 if(checkingUpdate||reloadingUpdate)return;
 checkingUpdate=true;lastVersionCheck=Date.now();renderUpdateStatus();
 try{
  const url=new URL("version.json",location.href);url.searchParams.set("_",String(Date.now()));
  const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error("version indisponible");
  const remote=await response.json();
  if(!remote||typeof remote.version!=="string"||!/^\d+\.\d+\.\d+$/.test(remote.version))throw Error("version illisible");
  if(versionIsNewer(remote.version,APP_VERSION)){
   // Avoid reloading while a GitHub Pages deployment is still propagating.
   const page=new URL("index.html",location.href);page.searchParams.set("_",String(Date.now()));
   const html=await fetch(page,{cache:"no-store",signal:AbortSignal.timeout(10000)});
   if(!html.ok)throw Error("publication en cours");
   const doc=new DOMParser().parseFromString(await html.text(),"text/html");
   if(doc.querySelector('meta[name="tarot-version"]')?.content!==remote.version)throw Error("publication en cours");
   pendingVersion=remote.version;
  }else{pendingVersion=null;updateMessage="Ton jeu est à jour."}
 }catch(e){updateMessage="Vérification impossible pour le moment. Le jeu reste utilisable."}
 finally{checkingUpdate=false;renderUpdateStatus()}
}
function applyUpdate(){
 if(!pendingVersion||reloadingUpdate||!safeToUpdate()||ledgerSaveError)return;
 reloadingUpdate=true;saveLedger();
 if(ledgerSaveError){reloadingUpdate=false;renderUpdateStatus();return}
 const url=new URL(location.href);
 url.searchParams.set("v",pendingVersion);url.searchParams.set("_update",String(Date.now()));
 location.replace(url.href);return true;
}
function initializeUpdates(){
 $("versionButton").addEventListener("click",()=>{$("updateOverlay").hidden=false;renderUpdateStatus();checkForUpdate()});
 $("updateClose").addEventListener("click",()=>{$("updateOverlay").hidden=true;$("versionButton").focus()});
 $("updateCheck").addEventListener("click",checkForUpdate);
 $("updateApply").addEventListener("click",applyUpdate);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&Date.now()-lastVersionCheck>30000)checkForUpdate()});
 window.addEventListener("online",checkForUpdate);
 setInterval(()=>{if(!document.hidden)checkForUpdate()},300000);
 checkForUpdate();
}
initializeUpdates();
deal();

