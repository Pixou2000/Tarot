import {firebaseConfig} from "./firebase-config.js?v=0.2.3";
import {newDeal,apply,botAction,bundle,bids} from "./engine.js?v=0.2.3";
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
function connection(){const h=room?.meta?.host;$("status").textContent=!connected?"Connexion interrompue…":!room?"Connexion au salon…":h&&!present(h)&&!host?"Hôte déconnecté · partie en pause":"Serveur connecté";$("connection").className="connection "+(connected?"online":"offline")}
function card(c,action,selected=false,disabled=false){
 const el=node(action?"button":"div","card"+(c.red?" red":"")+(c.suit===4?" trump":c.suit===5?" excuse":"")+(selected?" selected":""));
 const tile=c.suit===4?55+c.n:c.suit===5?77:c.suit*14+(c.n-1),pos=(tile%10*100/9)+"% "+(Math.floor(tile/10)*100/7)+"%";
 const face=node("span","historical-face");face.style.setProperty("--sprite-pos",pos);el.append(face);
 if(c.suit===4)for(const side of ["upper","lower"]){const m=node("span","trump-mosaic "+side),scan=node("span","mosaic-scan");scan.style.setProperty("--sprite-pos",pos);m.append(scan);el.append(m)}
 for(const cls of ["index","index top-right","index bottom bottom-left","index bottom"]){const span=node("span",cls,c.rank);span.append(node("span","symbol",c.symbol));el.append(span)}
 el.title=c.name;el.setAttribute("aria-label",c.name);if(action){el.type="button";el.disabled=disabled;el.setAttribute("aria-pressed",String(selected));el.onclick=action}return el;
}
function button(label,fn,primary=true,disabled=false){const b=node("button",primary?"primary":"secondary",label);b.disabled=disabled;b.onclick=fn;$("actions").append(b);return b}
function controls(){
 const s=publicState,h=priv;return !!(connected&&!closed&&s&&h&&s.rev===h.rev&&!pending&&s.turn===h.seat&&(host||present(room.meta.host)));
}
const position=(i,n)=>n===4?[[50,86],[86,50],[50,14],[14,50]][i]:[[50,86],[86,57],[74,15],[26,15],[14,57]][i];
// An interface error must never interrupt the host transaction scheduler.
function render(){
 try{renderGame()}
 catch(e){console.error("Affichage de la partie :",e);msg("Erreur d’affichage. Actualise la page pour retrouver la partie.")}
}
function renderGame(){
 connection();if(closed)return;if(!publicState||!priv){if(!closed&&!hostFault)msg("En attente de l’hôte et de la distribution…");return}
 if(publicState.rev!==priv.rev)return;
 const s=publicState,h=priv,me=h.seat;
 if(shownRev!==s.rev){shownRev=s.rev;selection.clear();pending=null;msg()}
 const active=controls();
 $("gameArea").dataset.phase=s.phase;
 $("gameArea").dataset.players=String(s.n);
 const columns=s.phase==="discard"&&h.hand.length>(s.n===5?15:18)?(s.n===5?9:12):(s.n===5?8:9);
 $("hand").style.setProperty("--cols",String(columns));
 $("hand").style.setProperty("--cols-rest",String(columns-1));
 $("hand").classList.toggle("two-rows",h.hand.length>columns);
 $("hand").classList.toggle("choosing-card",active&&["play","discard"].includes(s.phase));
 $("gameArea").classList.toggle("has-trick",s.trick.length>0);
 $("gameArea").hidden=false;$("subtitle").textContent="Donne "+s.number+" · "+s.n+" joueurs";
 const names=s.roster.map(x=>x.name);
 const turnName=s.turn===me?"À toi":names[s.turn];
 $("contract").textContent=s.bid?bids[s.bid]+" · "+names[s.taker]+(s.called?" · Appel "+s.called.name:"")+(s.chelem?" · Chelem annoncé":""):"Enchères";
 $("seatLayer").replaceChildren();
 for(let seat=0;seat<s.n;seat++){
  const rel=(seat-me+s.n)%s.n,[x,y]=position(rel,s.n),p=s.roster[seat],el=node("div","seat"+(seat===me?" you":"")+(seat===s.turn&&!terminal(s)?" turn":"")+(seat===s.taker?" taker":""));el.style.left=x+"%";el.style.top=y+"%";el.dataset.relative=String(rel);
  el.append(node("div","avatar",p.human?Array.from(p.name)[0].toUpperCase():"IA"),node("div","name",p.name),node("small","",s.counts[seat]+" cartes · "+s.won[seat]+" pli(s)"));
  const role=s.phase==="auction"&&s.bids[seat]!==null?bids[s.bids[seat]]:seat===s.taker?"Preneur":s.partner===seat?"Partenaire":seat===s.leader?"Entame":"";
  if(role)el.append(node("small","role",role));$("seatLayer").append(el);
 }
 $("trick").replaceChildren();
 for(const x of s.trick){const d=node("div",s.phase==="collect"&&x.seat===s.lastWinner?"winner":"");d.append(card(x.c),node("small","",names[x.seat]));$("trick").append(d)}
 const lastHandful=s.handfuls.at(-1);
 $("announcement").textContent=s.phase==="collect"?names[s.lastWinner]+" remporte le pli":lastHandful&&!s.last?names[lastHandful.seat]+" · "+["Simple","Double","Triple"][lastHandful.level]+" poignée":s.shownTrumps.length&&!s.last?"Atout(s) écarté(s) montré(s)":"";
 const instructions={auction:turnName+" de parler",call:turnName+" d’appeler un honneur",dog:turnName+" de prendre le chien",discard:turnName+" de faire l’écart",chelem:turnName+" d’annoncer le chelem",handful:turnName+" d’annoncer une poignée",play:turnName+" de jouer",collect:names[s.lastWinner]+" remporte le pli",allpass:"Tous les joueurs ont passé",void:"Petit sec : "+names[s.voidSeat],done:s.result?.success?"Contrat réussi":"Contrat chuté"};
 $("turnLabel").textContent=(pending?"Envoi en cours…":instructions[s.phase]||"");
 $("lastTrick").hidden=!s.last;$("actions").replaceChildren();$("detailCards").replaceChildren();$("hand").replaceChildren();
 const showCards=a=>{for(const c of a)$("detailCards").append(card(c))};
 if(["dog","discard"].includes(s.phase))showCards(s.shownDog);else if(s.shownTrumps.length&&!s.last)showCards(s.shownTrumps);
 if(lastHandful&&!s.last){showCards(lastHandful.cards)}
 if(s.phase==="auction"&&active)for(let i=0;i<5;i++)button(bids[i],()=>send("bid",i),i>0,i>0&&i<=s.bid);
 if(s.phase==="call"&&active)for(const c of h.call)$("detailCards").append(card(c,()=>send("call",c.id)));
 if(s.phase==="dog"&&active)button("Prendre le chien",()=>send("dog",null));
 if(s.phase==="chelem"&&active){button("Pas de chelem",()=>send("chelem",false),false);button("Annoncer le chelem",()=>send("chelem",true))}
 if(s.phase==="handful"&&active){button("Ne pas annoncer",()=>send("handful",-1),false);for(const opt of h.handful)button(["Simple","Double","Triple"][opt.level]+" poignée",()=>send("handful",opt.level))}
 if(s.phase==="discard"&&h.discard&&s.turn===me)button("Valider l’écart ("+selection.size+"/"+h.discard.count+")",()=>send("discard",[...selection]),true,!active||selection.size!==h.discard.count);
 if(s.phase==="play"&&s.turn===me)button("Jouer la carte",()=>send("play",[...selection][0]),true,!active||selection.size!==1);
 if(terminal(s)&&host)button("Nouvelle donne",()=>nextDeal(),true,!connected||processing);
 if(host&&hostFault){msg(hostFault);button("Relancer la synchronisation",()=>{hostFault="";attemptedKey=null;msg();render();schedule()},false,!connected||processing)}
 if(s.phase==="done")button("Voir le résultat",showScore,false);
 $("detailsButton").hidden=!(s.trick.length&&$("detailCards").childElementCount);
 $("detailsButton").onclick=()=>{const b=overlay("Cartes annoncées"),d=node("div","detail-cards");for(const c of $("detailCards").children)d.append(c.cloneNode(true));b.append(d)};
 for(const c of [...h.hand].sort((a,b)=>a.suit-b.suit||a.n-b.n)){
  const discard=s.phase==="discard"&&h.discard&&active,possible=discard?(h.discard.normal.includes(c.id)||(h.discard.normal.length<h.discard.count&&h.discard.normal.every(id=>selection.has(id))&&h.discard.trump.includes(c.id))):s.phase==="play"&&active&&h.legal.includes(c.id);
  $("hand").append(card(c,()=>{if(!controls())return;if(discard){if(selection.has(c.id)){selection.delete(c.id);if(h.discard.normal.includes(c.id))for(const id of h.discard.trump)selection.delete(id)}else if(selection.size<h.discard.count)selection.add(c.id)}else{if(selection.has(c.id)){send("play",c.id);return}selection.clear();selection.add(c.id)}render()},selection.has(c.id),!possible&&!selection.has(c.id)));
 }
}
function overlay(title){$("overlayTitle").textContent=title;$("overlayBody").replaceChildren();$("overlay").hidden=false;return $("overlayBody")}
function showScore(){const s=publicState;if(!s)return;const b=overlay("Feuille de marque");if(s.result){const r=s.result;b.append(node("p","", (r.success?"Contrat réussi":"Contrat chuté")+" · Attaque "+r.points+" / 91 · "+r.bouts+" bout(s) · objectif "+r.target),node("p","","Contrat "+r.base+" · Petit au bout "+r.petit+" · Poignées "+r.handful+" · Chelem "+r.chelem))}
 const t=node("table"),head=node("tr");head.append(node("th","","Donne"),...s.roster.map(x=>node("th","",x.name)));t.append(head);
 for(const r of s.ledger){const tr=node("tr");tr.append(node("td","",String(r.number)),...r.scores.map(x=>node("td","",(x>0?"+":"")+x)));t.append(tr)}
 const total=node("tr");total.append(node("th","","Total"),...s.totals.map(x=>node("th","",(x>0?"+":"")+x)));t.append(total);b.append(t)}
$("scoreButton").onclick=showScore;$("close").onclick=()=>$("overlay").hidden=true;
$("lastTrick").onclick=()=>{const l=publicState?.last;if(!l)return;const b=overlay("Dernier pli · "+publicState.roster[l.winner].name),d=node("div","trick-cards");for(const x of l.cards){const a=node("div");a.append(card(x.c),node("small","",publicState.roster[x.seat].name));d.append(a)}b.append(d)};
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
 api.onValue(roomRef(),snap=>{room=snap.val();if(!member(room)||room.meta.stage!=="test"){closed=true;msg("La table a été fermée. Retourne au salon.");$("gameArea").hidden=true;clearTimeout(timer);return}render()});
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
