import {firebaseConfig} from "./firebase-config.js?v=0.3.5";
const $=id=>document.getElementById(id);
const levels={debutant:"Débutant",intermediaire:"Intermédiaire",avance:"Avancé"};
const codePattern=/^[A-HJ-NP-Z2-9]{16}$/;
const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>alphabet[b%32]).join("");
const normalize=s=>s.toUpperCase().replace(/[-\s]/g,"");
const storageKey="tarot.online.lastTable";
function savedTable(){try{return normalize(localStorage.getItem(storageKey)||"")}catch{return ""}}
function remember(c){try{if(c)localStorage.setItem(storageKey,c);else localStorage.removeItem(storageKey)}catch{}}
function gameUrl(c){const u=new URL("game.html",location.href);u.searchParams.set("table",c);return u.href}
const occupied=room=>Object.entries(room?.seats||{});
const position=(seat,count)=>[[[50,84],[86,48],[50,16],[14,48]],[[50,84],[86,56],[74,17],[26,17],[14,56]]][count-4][seat];
let api,db,uid,online=false,busy=false,code="",room=null,unsubscribe=null,presenceUnsub=null,presenceRef=null,presenceDisconnect=null,token=0,leaving=false;
function message(s="",error=false){$("message").textContent=s;$("message").hidden=!s;$("message").classList.toggle("error",error)}
function connection(s,state){$("connectionText").textContent=s;$("connection").className="connection "+state}
function updateButtons(){
 document.querySelectorAll("[data-network]").forEach(b=>b.disabled=!online||busy);
 if(room&&room.meta?.stage==="lobby"&&uid===room.meta.host)$("start").disabled=!online||busy||!canStart(room);
}
const isPresent=(r,u)=>Object.values(r?.presence?.[u]||{}).some(v=>v===true);
const mySeat=r=>occupied(r).find(([,s])=>s.uid===uid);
const canStart=r=>occupied(r).length>=2&&occupied(r).every(([,s])=>s.ready&&isPresent(r,s.uid));
function createNode(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
function urlFor(c){const url=new URL(location.href);url.search="";url.hash="";url.searchParams.set("table",c);return url.href}
function setUrl(c){const url=new URL(location.href);url.search="";url.hash="";if(c)url.searchParams.set("table",c);history.replaceState(null,"",url)}
function showRoom(){
 if(!room?.meta)return;
 const meta=room.meta,host=meta.host===uid,me=mySeat(room),started=meta.stage==="test";
 $("entry").hidden=true;$("room").hidden=false;
 $("roomTitle").textContent="Table à "+meta.size;
 $("roomInfo").textContent="IA : "+levels[meta.level]+(host?" · Tu organises la table":"");
 $("inviteCode").value=(code.match(/.{1,4}/g)||[]).join("-");$("inviteLink").value=urlFor(code);$("share").hidden=!navigator.share;
 $("leave").textContent=host?"Fermer":"Quitter";
 $("start").hidden=!host||started;$("ready").hidden=host||started||!me;
 $("ready").textContent=me?.[1].ready?"Je ne suis plus prêt":"Je suis prêt";
 $("playGame").hidden=!started||!me;$("signal").hidden=!started||!me;$("backLobby").hidden=!host||!started;
 const players=occupied(room), present=players.filter(([,s])=>isPresent(room,s.uid)).length;
 $("playerCount").textContent=players.length+" / "+meta.size+" joueurs";
 $("tableStatus").textContent=started?meta.size-players.length+" IA · table ouverte":present+" connecté"+(present!==1?"s":"");
 $("roomHint").textContent=started?"Tous les joueurs peuvent ouvrir la donne.":host?"Invite au moins un ami. Les places libres seront attribuées à l’IA quand tous les joueurs seront prêts.":"Clique sur « Je suis prêt » lorsque tu es disponible.";
 const container=$("seats");container.replaceChildren();
 for(let i=0;i<meta.size;i++){
  const seat=room.seats?.[i],n=createNode("div","seat"+(seat?.uid===uid?" you":""));
  const [x,y]=position(i,meta.size);n.style.left=x+"%";n.style.top=y+"%";
  n.append(createNode("div","avatar",seat?Array.from(seat.name)[0].toUpperCase():started?"IA":"+"),
   createNode("div","name",seat?seat.name+(i===0?" · Hôte":""):started?"IA "+(i+1):"Place libre"));
  if(seat){
   const connected=isPresent(room,seat.uid);
   n.append(createNode("small",!connected?"offline":seat.ready?"ready":"",!connected?"Déconnecté":started?"Connecté":seat.ready?"Prêt":"En attente"));
   if(started)n.append(createNode("div","signalCount","Signaux : "+seat.signal));
   if(host&&i>0&&!started){const b=createNode("button","secondary kick","Libérer");b.disabled=busy||!online;b.addEventListener("click",()=>perform(async()=>{if(confirm("Libérer la place de "+seat.name+" ?"))await api.remove(at("seats/"+i))}));n.append(b)}
  }else n.append(createNode("small","",started?levels[meta.level]:"IA si libre"));
  container.append(n);
 }
 updateButtons();
}
const at=(path="")=>api.ref(db,"rooms/"+code+(path?"/"+path:""));
async function perform(fn){
 if(busy||!online)return;
 busy=true;updateButtons();message();
 try{await fn()}catch(e){console.error(e);message(e.message==="permission_denied"||e.code==="PERMISSION_DENIED"?"Action refusée. Vérifie les règles Firebase ou l’état de la table.":e.message||"Action impossible.",true)}
 finally{busy=false;updateButtons();if(room)showRoom()}
}
function nameValue(){
 const name=$("name").value.trim();
 if(!name||name.length>24)throw Error("Saisis ton pseudo (24 caractères maximum).");
 try{localStorage.setItem("tarot.online.name",name)}catch{}
 return name;
}
async function detach(){
 token++;unsubscribe?.();presenceUnsub?.();unsubscribe=presenceUnsub=null;
 const p=presenceRef,d=presenceDisconnect;presenceRef=presenceDisconnect=null;room=null;code="";
 if(p&&online)try{await api.remove(p);await d?.cancel()}catch(e){console.warn("Nettoyage présence",e)}
 $("room").hidden=true;$("entry").hidden=false;
}
async function enter(c){
 await detach();code=c;setUrl(c);const t=++token;
 unsubscribe=api.onValue(at(),snap=>{
  if(token!==t||leaving)return;
  const r=snap.val();
  if(!r||!mySeat(r)){if(savedTable()===c)remember("");$("resume").hidden=true;void detach().then(()=>{setUrl("");message("La table a été fermée ou ta place a été libérée.",true)});return}
  room=r;remember(c);showRoom();
 },e=>{message("Lecture de la table impossible : "+e.message,true)});
 presenceUnsub=api.onValue(api.ref(db,".info/connected"),async snap=>{
  if(!snap.val()||token!==t||leaving)return;
  const p=api.push(at("presence/"+uid)),d=api.onDisconnect(p);
  try{
   await d.remove();
   if(token!==t){await d.cancel();return}
   presenceRef=p;presenceDisconnect=d;await api.set(p,true);
   if(token!==t){await api.remove(p);await d.cancel()}
  }catch(e){if(token===t)message("Impossible de confirmer ta présence. "+e.message,true)}
 });
}
async function create(){
 const name=nameValue(),size=Number(document.querySelector('input[name="size"]:checked').value),level=$("level").value;
 const record={meta:{host:uid,size,level,stage:"lobby",createdAt:api.serverTimestamp()},seats:{0:{uid,name,ready:true,signal:0}}};
 const c=makeCode();
 // A server-side create-only rule prevents overwriting an existing room.
 await api.set(api.ref(db,"rooms/"+c),record);
 await enter(c);
}
async function join(){
 const name=nameValue(),c=normalize($("code").value);
 if(!codePattern.test(c))throw Error("Le code doit contenir 16 caractères. Utilise le lien reçu.");
 const base=api.ref(db,"rooms/"+c),r=(await api.get(base)).val();
 if(!r?.meta)throw Error("Table introuvable.");
 if(mySeat(r)){await enter(c);return}
 if(r.meta.stage!=="lobby")throw Error("La table a déjà démarré.");
 for(let i=1;i<r.meta.size;i++){
  if(r.seats?.[i])continue;
  try{
   const result=await api.runTransaction(api.ref(db,"rooms/"+c+"/seats/"+i),s=>s?undefined:{uid,name,ready:false,signal:0},{applyLocally:false});
   if(result.committed){await enter(c);return}
  }catch(e){
   const latest=(await api.get(base)).val();
   if(mySeat(latest)){await enter(c);return}
   if(!latest||latest.meta.stage!=="lobby")throw Error("La table n’est plus disponible.");
   if(!latest.seats?.[i])throw e;
  }
 }
 throw Error("La table est complète.");
}
$("createForm").addEventListener("submit",e=>{e.preventDefault();perform(create)});
$("joinForm").addEventListener("submit",e=>{e.preventDefault();perform(join)});
$("ready").addEventListener("click",()=>perform(async()=>{const m=mySeat(room);if(m)await api.set(at("seats/"+m[0]+"/ready"),!m[1].ready)}));
$("signal").addEventListener("click",()=>perform(async()=>{const m=mySeat(room);if(m)await api.runTransaction(at("seats/"+m[0]+"/signal"),v=>(v||0)+1)}));
$("start").addEventListener("click",()=>perform(async()=>{const r=(await api.get(at())).val();if(!canStart(r))throw Error("Tous les joueurs doivent être connectés et prêts.");await api.set(at("meta/stage"),"test")}));
$("playGame").addEventListener("click",()=>{remember(code);location.href=gameUrl(code)});
$("resume").addEventListener("click",()=>perform(async()=>{const c=savedTable();if(!codePattern.test(c))return;const r=(await api.get(api.ref(db,"rooms/"+c))).val();if(!mySeat(r)){remember("");$("resume").hidden=true;throw Error("Cette table n’est plus disponible.")}if(r.meta.stage==="test"){location.href=gameUrl(c);return}await enter(c)}));
$("backLobby").addEventListener("click",()=>perform(async()=>{if(!confirm("Revenir au salon et effacer la partie en cours ?"))return;await api.remove(api.ref(db,"games/"+code));await api.set(at("meta/stage"),"lobby")}));
$("leave").addEventListener("click",()=>perform(async()=>{
 const m=mySeat(room),host=room?.meta.host===uid;
 if(host&&!confirm("Fermer la table pour tous les joueurs ?"))return;
 const target=host?at():m?at("seats/"+m[0]):null;
 leaving=true;
 try{
  const p=presenceRef,d=presenceDisconnect;
  if(p){await api.remove(p);await d?.cancel();presenceRef=presenceDisconnect=null;}
  if(host)await api.remove(api.ref(db,"games/"+code));
  if(target)await api.remove(target);
  if(savedTable()===code)remember("");$("resume").hidden=true;await detach();setUrl("");message(host?"Table fermée.":"Tu as quitté la table.");
 }catch(e){if(code)await enter(code);throw e}finally{leaving=false}
}));
$("copyCode").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(code);message("Code copié.")}catch{$("inviteCode").select();message("Sélectionne et copie le code.")}});
$("copy").addEventListener("click",async()=>{try{await navigator.clipboard.writeText($("inviteLink").value);message("Lien copié.")}catch{$("inviteLink").select();message("Sélectionne et copie le lien.")}});
$("share").addEventListener("click",async()=>{try{await navigator.share({title:"Tarot entre amis",url:$("inviteLink").value})}catch(e){if(e.name!=="AbortError")message("Partage indisponible.",true)}});
async function init(){
 try{$("name").value=localStorage.getItem("tarot.online.name")||""}catch{}
 const c=normalize(new URL(location.href).searchParams.get("table")||"");if(codePattern.test(c))$("code").value=c;
 if(!["apiKey","authDomain","databaseURL","projectId","appId"].every(k=>firebaseConfig[k])){
  connection("Firebase à configurer","offline");message("Ce salon de test attend la configuration Firebase du projet Tarot.");return;
 }
 try{
  const cdn="https://www.gstatic.com/firebasejs/13.5.1/";
  const [app,auth,database]=await Promise.all([import(cdn+"firebase-app.js"),import(cdn+"firebase-auth.js"),import(cdn+"firebase-database.js")]);
  api=database;
  const instance=app.initializeApp(firebaseConfig),a=auth.getAuth(instance);
  await a.authStateReady();
  uid=(a.currentUser|| (await auth.signInAnonymously(a)).user).uid;
  db=api.getDatabase(instance);
  let triedResume=false;
  const saved=savedTable();
  api.onValue(api.ref(db,".info/connected"),s=>{online=s.val()===true;connection(online?"Serveur connecté":"Connexion interrompue…",online?"online":"offline");updateButtons();if(room)showRoom();
   if(online&&!triedResume){triedResume=true;
    if(codePattern.test(c)){void perform(async()=>{const r=(await api.get(api.ref(db,"rooms/"+c))).val();if(mySeat(r))await enter(c)})}
    else if(codePattern.test(saved)){void perform(async()=>{const r=(await api.get(api.ref(db,"rooms/"+saved))).val();if(mySeat(r)){$("resume").textContent=r.meta.stage==="test"?"Reprendre la partie en cours":"Retrouver ma table";$("resume").hidden=false}else if(savedTable()===saved)remember("")})}
   }
  });
 }catch(e){connection("Connexion impossible","offline");message("Firebase : "+e.message,true);console.error(e)}
}
init();
