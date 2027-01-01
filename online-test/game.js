import {firebaseConfig} from "./firebase-config.js?v=0.3.5";
import {newDeal,apply,botAction,bundle,bids} from "./engine.js?v=0.3.5";
const $=id=>document.getElementById(id),code=(new URL(location.href).searchParams.get("table")||"").toUpperCase();
$("lobby").href="./?table="+encodeURIComponent(code);
let api,db,uid,room,host=false,connected=false,hostState=null,publicState=null,priv=null,requests={},processing=false,timer=null,pending=null,selection=new Set(),shownRev=-1,presence=null,closed=false,attemptedKey=null,hostFault="",sessionReady=false,initializing=false;
const base=path=>api.ref(db,"games/"+code+(path?"/"+path:"")),roomRef=path=>api.ref(db,"rooms/"+code+(path?"/"+path:""));
const decode=x=>typeof x==="string"?JSON.parse(x):null;
const terminal=s=>["done","allpass","void"].includes(s?.phase);
function msg(s=""){ $("message").textContent=s;$("message").hidden=!s}
const node=(tag,cls,t)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(t!==undefined)a.textContent=t;return a};
const member=r=>Object.values(r?.seats||{}).some(s=>s.uid===uid);
const present=u=>Object.values(room?.presence?.[u]||{}).some(Boolean);
const roster=()=>Array.from({length:room.meta.size},(_,i)=>room.seats?.[i]?{name:room.seats[i].name,uid:room.seats[i].uid}:{name:"IA "+(i+1),uid:null});
function connection(){const h=room?.meta?.host;$("status").textContent=!connected?"Connexion interrompue…":!room?"Connexion au salon…":h&&!present(h)&&!host?"Hôte déconnecté · partie en pause":"Serveur connecté";$("connection").className="connection "+(connected&&(host||present(h))?"online":"offline")}
function card(c,action,selected=false,disabled=false){
 const el=node(action?"button":"div","card historical"+(c.red?" red":"")+(c.suit===4?" trump":c.suit===5?" excuse":"")+(selected?" selected":""));
 const tile=c.suit===4?55+c.n:c.suit===5?77:c.suit*14+(c.n-1),pos=(tile%10*100/9)+"% "+(Math.floor(tile/10)*100/7)+"%";
 const face=node("span","historical-face");face.style.setProperty("--sprite-pos",pos);el.append(face);
 if(c.suit===4)for(const side of ["upper","lower"]){const m=node("span","trump-mosaic "+side),scan=node("span","mosaic-scan");scan.style.setProperty("--sprite-pos",pos);m.append(scan);el.append(m)}
 for(const cls of ["index","index top-right","index bottom bottom-left","index bottom"]){const span=node("span",cls,c.rank);span.append(node("span","symbol",c.symbol));el.append(span)}
 el.title=c.name;el.setAttribute("aria-label",c.name);if(action){el.type="button";el.setAttribute("aria-disabled",String(disabled));el.setAttribute("aria-pressed",String(selected));el.onclick=disabled?null:action}return el;
}
let trumpFirst=false,expanded=false,review=null,previous=null,annRead=false,announcementKey="",annTimer=null,scoreSeen=-1;
const handfulNames=["Simple poignée","Double poignée","Triple poignée"];
const fmt=n=>n.toLocaleString("fr-FR",{maximumFractionDigits:1}),signed=n=>(n>0?"+":"")+fmt(n);
const name=(s,i)=>s.roster[i]?.name||"";
const relative=(s,i)=>(i-priv.seat+s.n)%s.n;
const absolute=(s,i)=>(i+priv.seat)%s.n;
const seatIds=s=>s.n===5?["playerStatus","east","north","northwest","west"]:["playerStatus","east","north","west"];
function controls(){
 const s=publicState,h=priv;return !!(connected&&!closed&&s&&h&&s.rev===h.rev&&!pending&&s.turn===h.seat&&(host||present(room.meta.host)));
}
function button(parent,label,fn,primary=true,disabled=false){const b=node("button",primary?"primary":"secondary",label);b.type="button";b.disabled=disabled;b.onclick=fn;$(parent).append(b);return b}
function reserve(s){
 if(s.reserveInfo)return s.reserveInfo;
 if(!s.bid||["auction","call","dog","discard","allpass","void"].includes(s.phase))return null;
 return {attack:s.bid!==4,label:s.bid<=2?"Écart":"Chien"};
}
function pileModel(s){
 const grouped=s.taker!==null&&(s.n===4||s.partnerPublic||s.partner!==null||s.phase==="done"),isAttack=i=>i===s.taker||i===s.partner;
 const defender=Array.from({length:s.n},(_,i)=>i).find(i=>!isAttack(i));
 const target=i=>grouped?(isAttack(i)?s.taker:defender):i;
 const counts=Array(s.n).fill(0);s.won.forEach((v,i)=>counts[target(i)]+=v);
 const r=reserve(s),rSeat=r?(r.attack?s.taker:grouped?defender:null):null;
 return {counts,target,r,rSeat};
}
function badges(s,i,compact=false){
 const list=[],mark=(cls,label,title)=>{const b=node("span",cls,label);b.title=title;b.setAttribute("aria-label",title);list.push(b)};
 if(s.dealer===i)mark("dealer-mark","D","Donneur");
 if(!terminal(s)&&s.leader===i&&s.phase!=="auction")mark("opener-mark","↗","Entame du pli");
 if(s.taker===i&&s.phase!=="auction")mark("taker-mark",compact?"P":bids[s.bid]+(s.called?" "+s.called.symbol:""),"Preneur · "+bids[s.bid]+(s.called?" · "+s.called.name:""));
 if(s.partner===i)mark("partner-mark","A","Partenaire du preneur");
 const h=s.handfuls.find(x=>x.seat===i);if(h)mark("handful-mark",String(h.level+1)+"P",handfulNames[h.level]);
 return list;
}
function roleClasses(el,s,i){
 el.classList.toggle("is-turn",!terminal(s)&&s.phase!=="collect"&&s.turn===i);
 el.classList.toggle("is-taker",s.phase!=="auction"&&s.taker===i);
 el.classList.toggle("is-opener",!terminal(s)&&s.phase!=="auction"&&s.leader===i);
 el.classList.toggle("is-partner",s.partner===i);
 el.classList.toggle("is-winner",s.phase==="collect"&&s.lastWinner===i);
}
function drawPile(el,s,i,m){
 const count=m.counts[i]+(m.rSeat===i?1:0),label=m.counts[i]+" pli(s)"+(m.rSeat===i?" + "+m.r.label:"");
 el.replaceChildren(node("i","back pile-back"),node("span","",String(count)));
 el.classList.toggle("empty",!count);
 const available=!!s.last&&m.target(s.last.winner)===i;
 el.classList.toggle("reviewable",available);el.tabIndex=available?0:-1;el.setAttribute("role",available?"button":"img");el.setAttribute("aria-label",label+(available?" · consulter le dernier pli":""));el.title=label;
 el.onclick=available?()=>{review=review?null:s.last;expanded=false;render()}:null;
 el.onkeydown=available?e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();el.onclick()}}:null;
}
function renderSeats(s,h,m){
 const ids=seatIds(s);$("northwest").hidden=s.n!==5;if(s.n!==5)$("northwest").replaceChildren();
 for(let rel=1;rel<s.n;rel++){
  const i=absolute(s,rel),p=s.roster[i],el=$(ids[rel]);roleClasses(el,s,i);
  const info=node("div","seat-info"),nm=node("div","seat-name"),strong=node("strong","",p.name);
  const roles=node("div","seat-roles");roles.append(...badges(s,i));nm.append(strong,roles,node("small","",s.counts[i]+" cartes"));if(!terminal(s)&&s.phase!=="collect"&&s.turn===i)nm.append(node("span","current-turn-label","SON TOUR"));info.append(nm);
  const pile=node("div","won-pile");pile.id="won"+rel;drawPile(pile,s,i,m);el.replaceChildren(info,pile);
 }
 $("selfName").textContent=name(s,h.seat);$("selfRole").replaceChildren(...badges(s,h.seat));
 $("count").textContent=h.hand.length+" cartes";
 $("landscapeCount").replaceChildren(...badges(s,h.seat,true),document.createTextNode(name(s,h.seat)+" · "+h.hand.length+" cartes"));
 for(const el of [$("playerStatus"),$("landscapeCount")])roleClasses(el,s,h.seat);
 drawPile($("won0"),s,h.seat,m);
 $("dog").hidden=["dog","discard"].includes(s.phase)||(s.dogCount===0&&(!m.r||m.rSeat!==null));
 $("dogCount").textContent=s.dogCount?"Chien · "+s.dogCount+" cartes":"Chien · défense";
 $("dogButton").disabled=true;
}
let trickNodes=new Map(),trickDeal=null;
function playOrigins(s,h){
 const result=new Map();
 if(previous?.number!==s.number||previous.rev===s.rev||expanded||review)return result;
 const played=new Set(previous.trick.map(x=>x.c.id));
 for(const x of s.trick){
  if(played.has(x.c.id))continue;
  const rel=relative(s,x.seat);
  const el=rel===0?Array.from($("hand").children).find(c=>c.title===x.c.name)||$("hand"):$(seatIds(s)[rel]);
  if(el)result.set(x.c.id,el.getBoundingClientRect());
 }
 return result;
}
function renderTrick(s,origins=new Map()){
 const area=$("trick"),layoutChanged=area.getAttribute?.("aria-expanded")!==String(expanded&&!!s.trick.length);
 if(trickDeal!==s.number){trickNodes.clear();area.replaceChildren();trickDeal=s.number}
 const oldKeys=[...trickNodes.keys()],newKeys=s.trick.map(x=>x.c.id);
 if(oldKeys.some(id=>!newKeys.includes(id))){trickNodes.clear();area.replaceChildren()}
 // Keep existing cards mounted: presence and selection updates must not replay animations.
 for(const x of s.trick){
  if(trickNodes.has(x.c.id))continue;
  const el=card(x.c);el.classList.add("played");el.dataset.seat=String(relative(s,x.seat));el.setAttribute("aria-label",name(s,x.seat)+" : "+x.c.name);
  trickNodes.set(x.c.id,el);area.append(el);
 }
 area.classList.toggle("active",!!s.trick.length);area.classList.toggle("expanded",expanded&&!!s.trick.length);
 area.setAttribute("aria-expanded",String(expanded&&!!s.trick.length));area.tabIndex=s.trick.length?0:-1;
 if(layoutChanged&&expanded)for(const el of trickNodes.values())for(const anim of el.getAnimations?.()||[])anim.cancel();
 if(!expanded&&!review&&!(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches)){
  let delay=0;
  for(const [id,a] of origins){
   const el=trickNodes.get(id),b=el?.getBoundingClientRect();if(!a.width||!a.height||!b?.width||!el.animate)continue;
   const dx=a.left+a.width/2-b.left-b.width/2,dy=a.top+a.height/2-b.top-b.height/2;
   el.animate([{translate:dx+"px "+dy+"px",opacity:.78},{translate:"0px 0px",opacity:1}],{duration:420,delay,easing:"cubic-bezier(.18,.75,.3,1)",fill:"backwards"});delay+=80;
  }
 }
 $("reviewPanel").hidden=!review;$("playCenter").classList.toggle("reviewing",!!review);
 if(review){$("reviewTitle").textContent="Pli "+review.number+" · "+name(s,review.winner);$("reviewCards").replaceChildren(...review.cards.map(x=>{const d=node("div","review-card-col");d.append(node("span","review-seat",name(s,x.seat)),card(x.c));return d}))}
}
function renderPreparation(s,h,active){
 const auction=["auction","void","allpass"].includes(s.phase);$("auctionPanel").hidden=!auction;$("bidActions").hidden=s.phase!=="auction";$("auctionContinue").hidden=!host||!terminal(s);
 if(auction){
  $("auctionStatus").textContent=s.phase==="auction"?(active?"À toi de parler":name(s,s.turn)+" parle…"):s.phase==="void"?"Petit sec chez "+name(s,s.voidSeat):"Tous les joueurs ont passé";
  const first=(s.dealer+s.n-1)%s.n;
  $("bidHistory").replaceChildren(...Array.from({length:s.n},(_,j)=>(first+s.n-j)%s.n).filter(i=>s.bids[i]!==null).map(i=>node("span","bid-chip"+(s.taker===i?" leading":""),name(s,i)+" : "+bids[s.bids[i]])));
  $("auctionNote").textContent=s.phase==="auction"?(s.bid?bids[s.bid]+" · "+name(s,s.taker):"Donneur : "+name(s,s.dealer)):"Donne annulée";
  $("auctionContinue").textContent="Redistribuer";$("auctionContinue").disabled=!connected||processing;
  for(let i=0;i<5;i++)$("bid"+i).disabled=!active||s.phase!=="auction"||(i>0&&i<=s.bid);
 }
 const prep=["call","dog","discard"].includes(s.phase);$("prepPanel").hidden=!prep;$("prepCards").replaceChildren();$("prepActions").replaceChildren();$("prepNext").hidden=true;
 if(prep){
  $("prepTitle").textContent=s.phase==="call"?name(s,s.taker)+" · appel au roi":s.phase==="dog"?"Chien · "+name(s,s.taker):name(s,s.taker)+" · écart";
  $("prepNote").textContent=s.phase==="call"?(active?"Choisis la carte appelée":"Le preneur choisit son partenaire"):s.phase==="discard"?(active?"Choisis "+h.discard.count+" cartes · ni roi ni bout":"Le preneur constitue son écart"):"";
  if(s.phase==="call"&&active)for(const c of h.call)$("prepCards").append(card(c,()=>send("call",c.id)));
  if(s.phase==="dog"){for(const c of s.shownDog)$("prepCards").append(card(c));$("prepNext").hidden=!active;$("prepNext").textContent="Prendre le chien";$("prepNext").onclick=()=>send("dog",null)}
 }
 const choose=active&&["handful","chelem"].includes(s.phase);
 $("annOverlay").hidden=!choose&&(!annRead||(annRead==="auto"&&active));$("annActions").replaceChildren();$("annCards").replaceChildren();
 if(choose){
  $("annTitle").textContent=s.phase==="chelem"?"Chelem":"Poignée";$("annNote").textContent=s.phase==="chelem"?"Souhaites-tu annoncer un chelem ?":"Choisis ton annonce. La sélection des atouts est automatique.";
  if(s.phase==="chelem"){button("annActions","Pas de chelem",()=>send("chelem",false),false);button("annActions","Annoncer le chelem",()=>send("chelem",true))}
  else{button("annActions","Ne pas annoncer",()=>send("handful",-1),false);for(const opt of h.handful)button("annActions",handfulNames[opt.level],()=>send("handful",opt.level))}
 }else if(annRead){
  $("annTitle").textContent="Annonces";$("annNote").textContent=[...s.handfuls.map(x=>name(s,x.seat)+" · "+handfulNames[x.level]),s.shownTrumps.length?"Atout(s) écarté(s) montré(s)":"",s.chelem?"Chelem annoncé":""].filter(Boolean).join(" · ");
  if(s.shownTrumps.length)for(const c of s.shownTrumps)$("annCards").append(card(c));
  for(const x of (annRead==="auto"?s.handfuls.slice(-1):s.handfuls))for(const c of x.cards)$("annCards").append(card(c));
  button("annActions","Fermer",()=>{annRead=false;render()},false)
 }
 $("annView").hidden=!s.handfuls.length&&!s.shownTrumps.length&&!s.chelem;
}
function renderHand(s,h,active){
 const discard=s.phase==="discard"&&s.turn===h.seat&&h.discard;
 $("game").classList.toggle("making-discard",!!discard);
 const order=c=>trumpFirst?(c.suit===4?0:c.suit===5?1:c.suit+2):c.suit;
 $("hand").replaceChildren(...[...h.hand].sort((a,b)=>order(a)-order(b)||a.n-b.n).map(c=>{
  const allowed=active&&(discard?(h.discard.normal.includes(c.id)||(h.discard.normal.length<h.discard.count&&h.discard.normal.every(id=>selection.has(id))&&h.discard.trump.includes(c.id))):s.phase==="play"&&h.legal.includes(c.id));
  const el=card(c,()=>{if(!controls()||!allowed)return;if(discard){if(selection.has(c.id)){selection.delete(c.id);if(h.discard.normal.includes(c.id))for(const id of h.discard.trump)selection.delete(id)}else if(selection.size<h.discard.count)selection.add(c.id)}else{if(selection.has(c.id)){send("play",c.id);return}selection.clear();selection.add(c.id)}render()},selection.has(c.id),!allowed);el.classList.toggle("unplayable",active&&(!!discard||s.phase==="play")&&!allowed);return el
 }));
 $("play").hidden=!discard&&!(["play","collect"].includes(s.phase));
 $("play").disabled=!active||(discard?selection.size!==h.discard.count:s.phase!=="play"||selection.size!==1);
 $("play").textContent=discard?"Valider l’écart ("+selection.size+"/"+h.discard.count+")":"Jouer la carte";
 $("play").onclick=()=>send(discard?"discard":"play",discard?[...selection]:[...selection][0]);
 $("next").hidden=s.phase!=="done";$("next").textContent="Résultat";
 const own=s.turn===h.seat,who=name(s,s.turn);
 const acts={auction:["À VOUS DE PARLER",who+" doit parler"],call:["CHOISISSEZ LE ROI",who+" choisit le roi"],dog:["PRENEZ LE CHIEN",who+" prend le chien"],discard:["FAITES VOTRE ÉCART",who+" fait son écart"],chelem:["ANNONCEZ LE CHELEM",who+" annonce"],handful:["ANNONCEZ LA POIGNÉE",who+" annonce"],play:["À VOUS DE JOUER",who+" doit jouer"]};
 const turnPhase=!!acts[s.phase],mine=active&&turnPhase;
 $("game").classList.toggle("your-turn",mine);$("game").classList.toggle("your-play",mine&&s.phase==="play");
 $("game").classList.toggle("waiting-turn",turnPhase&&!mine);
 $("game").classList.toggle("observing-play",(s.phase==="play"&&!own)||s.phase==="collect");
 const turnText=!connected?"Connexion interrompue…":(!host&&!present(room?.meta?.host))?"Hôte déconnecté · en pause":pending?"Coup envoyé…":turnPhase?(own?(active?acts[s.phase][0]:"À vous · en attente"):acts[s.phase][1]):s.phase==="collect"?name(s,s.lastWinner)+" remporte le pli":s.phase==="done"?"Donne terminée · "+signed(s.result?.scores[h.seat]||0)+" pts":s.phase==="void"?"Petit sec":"Tous les joueurs ont passé";
 const status=review&&!mine?"Dernier pli · la partie continue":turnText;
 if($("hint").textContent!==status)$("hint").textContent=status;
 if(mine&&s.phase==="play"&&selection.size){
  const selected=h.hand.find(c=>selection.has(c.id));if(selected)$("play").title="Jouer "+selected.name;
 }else $("play").title="";
 $("contractInfo").hidden=!s.bid||s.phase==="auction";$("contractInfo").textContent=bids[s.bid]+" · "+name(s,s.taker)+(s.called?" · "+s.called.name:"")+(s.chelem?" · Chelem":"");
}
function animateCollect(a,s,m){
 if(!a||!s.last||globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches)return;const b=$("won"+relative(s,m.target(s.last.winner)))?.getBoundingClientRect();if(!b||!a.width||!b.width)return;
 const fly=node("div","collect-fly");for(let i=0;i<3;i++)fly.append(node("i","back"));
 const x=a.left+a.width/2,y=a.top+a.height/2;fly.style.left=x+"px";fly.style.top=y+"px";document.body.append(fly);
 if(fly.animate)fly.animate([{transform:"translate(-50%,-50%) scale(1)"},{transform:"translate(-50%,-50%) translate("+(b.left+b.width/2-x)+"px,"+(b.top+b.height/2-y)+"px) scale(.38)"}],{duration:650,easing:"ease-in-out",fill:"forwards"});
 setTimeout(()=>fly.remove(),670)
}
function render(){try{renderGame()}catch(e){console.error("Affichage de la partie :",e);msg("Erreur d’affichage. Actualise la page pour retrouver la partie.")}}
function renderGame(){
 connection();if(closed)return;if(!publicState||!priv){if(!hostFault)msg("En attente de l’hôte et de la distribution…");return}if(publicState.rev!==priv.rev)return;
 const s=publicState,h=priv,changed=shownRev!==s.rev;
 let a=null;if(changed){
  if(previous?.number!==s.number){expanded=false;review=null;annRead=false;announcementKey="";clearTimeout(annTimer);$("scoreOverlay").hidden=true}
  else if(previous?.phase==="collect"&&s.last&&s.last.number!==previous.last?.number){a=$("trick").getBoundingClientRect();review=expanded?s.last:null;expanded=false}
  else if(review&&s.last?.number!==review.number)review=null;
  shownRev=s.rev;selection.clear();pending=null;msg();
  const key=s.number+":"+s.handfuls.length+":"+s.shownTrumps.length+":"+s.chelem;
  if(previous?.number===s.number&&announcementKey&&key!==announcementKey&&(s.handfuls.length||s.shownTrumps.length||s.chelem)){
   if(!annRead){annRead="auto";clearTimeout(annTimer);annTimer=setTimeout(()=>{if(annRead==="auto"){annRead=false;render()}},2200)}
  }
  announcementKey=key;
 }
 const active=controls(),m=pileModel(s),origins=playOrigins(s,h);
 globalThis.TarotUpdate?.setSafe(terminal(s)&&!pending&&!processing);
 $("game").hidden=false;$("game").classList.toggle("five",s.n===5);$("subtitle").textContent="Donne "+s.number+" · "+s.n+" joueurs";
 $("deal").hidden=!host||!terminal(s);$("deal").disabled=!connected||processing;$("retry").hidden=!host||!hostFault;$("retry").disabled=!connected||processing;
 if(hostFault&&host)msg(hostFault);
 $("ledgerCount").hidden=!s.ledger.length;$("ledgerCount").textContent=String(s.ledger.length);
 renderSeats(s,h,m);renderPreparation(s,h,active);renderHand(s,h,active);renderTrick(s,origins);
 if(a)animateCollect(a,s,m);
 if(!$("ledgerOverlay").hidden)renderLedger(s);
 if(s.phase==="done"&&scoreSeen!==s.number){scoreSeen=s.number;showScore()}
 previous=s;
}
function scoreLine(parent,label,value,cls=""){const el=node("div",cls);el.append(node("span","",label),node("strong","",signed(value)));$(parent).append(el)}
function showScore(){
 const s=publicState,r=s?.result;if(!r)return;
 $("scoreTitle").textContent=r.success?"Contrat réussi":"Contrat chuté";$("scoreTitle").className=r.success?"score-positive":"score-negative";
 $("scoreContract").textContent=bids[s.bid]+" · "+name(s,s.taker)+(s.partner!==null?" et "+name(s,s.partner):"");
 $("scoreAttack").textContent=fmt(r.points)+" / 91";$("scoreDefense").textContent=fmt(r.defense)+" / 91";$("scoreTarget").textContent=r.bouts+" bout(s) · objectif "+r.target+" pts · "+signed(r.gap)+" pts";
 $("scoreDetails").replaceChildren();scoreLine("scoreDetails","Contrat : (25 + "+fmt(Math.abs(r.gap))+") × "+r.mult,r.base);if(r.petit)scoreLine("scoreDetails","Petit au bout",r.petit);
 for(const x of r.bonuses)scoreLine("scoreDetails",handfulNames[x.level]+" · "+name(s,x.seat),(r.success?1:-1)*x.amount);
 if(r.chelem)scoreLine("scoreDetails","Chelem",r.chelem);scoreLine("scoreDetails","Valeur du contrat, primes comprises",r.unit,"score-total");
 $("scoreNote").textContent=r.excuseNote||"";$("scorePlayers").replaceChildren();
 for(let i=0;i<s.n;i++){const d=node("div","score-player"),l=node("span","",name(s,i));l.append(node("small","",i===s.taker?"Preneur":i===s.partner?"Partenaire":"Défense"));d.append(l,node("strong",r.scores[i]>=0?"score-positive":"score-negative",signed(r.scores[i])));$("scorePlayers").append(d)}
 $("scoreNew").hidden=!host;$("scoreNew").disabled=!connected||processing;$("scoreOverlay").hidden=false
}
function renderLedger(s){
 $("ledgerSub").textContent=s.ledger.length+" donne(s) terminée(s) · "+s.n+" joueurs";
 const row=(tag,values)=>{const tr=node("tr");for(const v of values)tr.append(node(tag,"",v));return tr};
 $("ledgerHead").replaceChildren(row("th",["Donne",...s.roster.map(x=>x.name)]));
 $("ledgerBody").replaceChildren(...s.ledger.map(x=>row("td",[String(x.number),...x.scores.map(signed)])));
 $("ledgerFoot").replaceChildren(row("th",["Total",...s.totals.map(signed)]));$("ledgerEmpty").hidden=!!s.ledger.length
}
function showLedger(){if(publicState){renderLedger(publicState);$("ledgerOverlay").hidden=false}}
$("sort").onclick=()=>{trumpFirst=!trumpFirst;$("sort").querySelector("span").textContent="Tri : "+(trumpFirst?"atouts":"couleurs");render()};
$("deal").onclick=nextDeal;$("auctionContinue").onclick=nextDeal;$("scoreNew").onclick=()=>{if(host)nextDeal()};$("scoreClose").onclick=()=>$("scoreOverlay").hidden=true;
$("ledgerButton").onclick=showLedger;$("scoreLedger").onclick=showLedger;$("ledgerClose").onclick=()=>$("ledgerOverlay").hidden=true;$("next").onclick=showScore;
$("reviewClose").onclick=()=>{review=null;render()};$("annView").onclick=()=>{annRead="manual";clearTimeout(annTimer);render()};
$("retry").onclick=()=>{hostFault="";attemptedKey=null;msg();render();schedule()};
$("trick").onclick=()=>{if(publicState?.trick.length){expanded=!expanded;review=null;render()}};
$("trick").onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();$("trick").onclick()}};
for(let i=0;i<5;i++)$("bid"+i).onclick=()=>send("bid",i);
async function send(kind,value){
 if(!controls())return;
 const rev=publicState.rev,id=crypto.randomUUID?.()||String(Date.now())+"-"+Math.random();
 const request={rev,kind,value,id};pending=request;render();
 setTimeout(()=>{if(pending?.id===id){pending=null;msg("Action non confirmée. Réessaie si la connexion est disponible.");render()}},8000);
 try{await api.set(base("requests/"+uid),JSON.stringify(request))}
 catch(e){if(pending?.id===id)pending=null;msg("Action refusée : "+e.message);render()}
}
function absorb(s){
 if(s&&(!hostState||s.rev>=hostState.rev)){
  if(s.rev!==hostState?.rev){hostFault="";attemptedKey=null}
  hostState=s;
 }
}
function fault(text){
 hostFault=text;msg(text);render();
}
async function commit(expected,mutate){
 if(processing||!connected||closed||!sessionReady)return;
 processing=true;
 try{
  // A full-session listener supplies the complete transaction cache.
  // Compute a single proposed revision, then compare-and-swap it.
  const source=hostState;
  if(!source||source.rev!==expected)return;
  const proposal=bundle(mutate(source));
  const result=await api.runTransaction(base("session"),current=>{
   const s=decode(current?.hostState);
   if(!s||s.rev!==expected)return;
   return proposal;
  },{applyLocally:false});
  const latest=decode(result.snapshot.val()?.hostState);
  absorb(latest);
  if(!result.committed&&(!latest||latest.rev===expected)){
   fault("Action non confirmée par Firebase. Relance la synchronisation ou réessaie l’action.");
  }
 }catch(e){fault("Synchronisation hôte : "+e.message)}
 finally{processing=false;try{render()}finally{schedule()}}
}
function nextDeal(){
 const s=hostState;if(!host||!terminal(s)||processing)return;
 hostFault="";msg();
 void commit(s.rev,old=>newDeal(old.roster,old.level,old));
}
function schedule(){
 // Never start a transaction synchronously from a Firebase listener or finally.
 // One attempt per request ID/revision; a failed write cannot spin.
 if(timer!==null){clearTimeout(timer);timer=null}
 const s=hostState;
 if(!host||!sessionReady||!s||processing||initializing||!connected||closed||terminal(s))return;
 const automatic=s.phase==="collect"||!s.roster[s.turn].uid;
 let a,key;
 if(automatic){key="auto:"+s.rev;if(hostFault)return}
 else{
  const request=requests[s.roster[s.turn].uid];
  try{a=decode(request)}catch{return}
  if(a?.rev!==s.rev)return;
  key="human:"+s.rev+":"+(a.id||request);
  try{apply(s,s.turn,a)}catch{return}
 }
 if(key===attemptedKey)return;
 timer=setTimeout(()=>{
  timer=null;
  if(processing||closed||!connected||hostState?.rev!==s.rev||attemptedKey===key)return;
  attemptedKey=key;hostFault="";
  try{
   if(automatic)a=botAction(s);
   if(!a)return;
   void commit(s.rev,current=>apply(current,s.phase==="collect"?-1:s.turn,a))
  }catch(e){fault("Action impossible : "+e.message)}
 },automatic?(s.phase==="collect"?1800:800):30)
}
async function initializeSession(){
 if(initializing||!sessionReady||hostState||!connected||closed)return;
 initializing=true;
 try{
  const first=newDeal(roster(),room.meta.level),proposal=bundle(first);
  const result=await api.runTransaction(base("session"),current=>current?.hostState?undefined:proposal,{applyLocally:false});
  absorb(decode(result.snapshot.val()?.hostState));
  if(!hostState)fault("La distribution n’a pas été confirmée. Retourne au salon et réessaie.")
 }catch(e){fault("Distribution refusée : "+e.message)}
 finally{initializing=false;schedule()}
}
async function init(){
 if(!/^[A-HJ-NP-Z2-9]{16}$/.test(code)){msg("Lien de table invalide.");return}
 try{
 const cdn="https://www.gstatic.com/firebasejs/13.5.1/";
 const [app,auth,database]=await Promise.all([import(cdn+"firebase-app.js"),import(cdn+"firebase-auth.js"),import(cdn+"firebase-database.js")]);api=database;
 const inst=app.initializeApp(firebaseConfig),a=auth.getAuth(inst);await a.authStateReady();uid=(a.currentUser||(await auth.signInAnonymously(a)).user).uid;db=api.getDatabase(inst);
 room=(await api.get(roomRef())).val();if(!member(room)||room.meta.stage!=="test"){msg("Rejoins d’abord une table ouverte dans le salon.");return}
 host=room.meta.host===uid;
 try{localStorage.setItem("tarot.online.lastTable",code)}catch{}
 api.onValue(roomRef(),snap=>{room=snap.val();if(!member(room)||room.meta.stage!=="test"){closed=true;try{if(localStorage.getItem("tarot.online.lastTable")===code)localStorage.removeItem("tarot.online.lastTable")}catch{};msg("La table a été fermée. Retourne au salon.");$("game").hidden=true;clearTimeout(timer);return}render()});
 api.onValue(api.ref(db,".info/connected"),async snap=>{connected=snap.val()===true;connection();render();if(connected&&!closed)try{const p=api.push(roomRef("presence/"+uid));await api.onDisconnect(p).remove();await api.set(p,true);presence=p}catch(e){msg("Présence : "+e.message)}if(host&&!hostState)void initializeSession();schedule()});
 api.onValue(base("session/public"),snap=>{publicState=decode(snap.val());render() },e=>msg("Lecture partie refusée : "+e.message));
 api.onValue(base("session/hands/"+uid),snap=>{priv=decode(snap.val());render()},e=>msg("Lecture main refusée : "+e.message));
 if(host){
  api.onValue(base("session"),snap=>{
   sessionReady=true;
   absorb(decode(snap.val()?.hostState));
   if(!hostState)void initializeSession();
   schedule()
  },e=>fault("Lecture hôte refusée : "+e.message));
  api.onValue(base("requests"),snap=>{requests=snap.val()||{};schedule()},e=>fault("Lecture actions refusée : "+e.message));
 }
 }catch(e){console.error(e);msg("Firebase : "+e.message)}
}
init();
