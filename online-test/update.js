/* Contrôle de version, sans rechargement forcé pendant une donne. */
(()=>{
 const current="0.3.5",button=document.getElementById("versionCheck");
 if(!button)return;
 const game=document.body.classList.contains("online-game");
 let safe=!game,available=null,checking=false,last=0;
 const newer=(a,b)=>{const x=a.split(".").map(Number),y=b.split(".").map(Number);for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i]}return false};
 const label=button.textContent;
 function display(){
  button.textContent=available?label.replace(" ↻","")+" · MAJ":label;
  button.classList.toggle("update-available",!!available);
  button.title=available?(safe?"Version "+available+" disponible · mettre à jour":"Version "+available+" disponible après la donne"):"Vérifier la mise à jour";
  button.setAttribute("aria-label",button.title);
 }
 async function check(manual=false){
  if(checking)return;checking=true;last=Date.now();
  try{
   const u=new URL("version.json",location.href);u.searchParams.set("_",String(last));
   const response=await fetch(u,{cache:"no-store"});if(!response.ok)throw Error();
   const data=await response.json();if(!/^\d+\.\d+\.\d+$/.test(data.version))throw Error();
   available=newer(data.version,current)?data.version:null;display();
   if(manual){if(available){if(!safe){alert("Mise à jour "+available+" disponible. Installe-la à la fin de la donne.");return}
    if(confirm("Installer la version "+available+" ?")){const target=new URL(location.href);target.searchParams.set("v",available);target.searchParams.set("_update",String(Date.now()));location.replace(target.href)}
   }else alert("Tarot est à jour ("+current+").")}
  }catch{if(manual)alert("Impossible de vérifier la version pour le moment. Le jeu reste utilisable.")}
  finally{checking=false}
 }
 button.addEventListener("click",()=>void check(true));
 globalThis.TarotUpdate={setSafe(v){safe=!!v;display()}};
 void check();setInterval(()=>{if(!document.hidden)void check()},60000);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&Date.now()-last>10000)void check()});
})();
