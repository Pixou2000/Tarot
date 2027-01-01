const suits=[{name:"Pique",symbol:"♠"},{name:"Cœur",symbol:"♥",red:true},{name:"Trèfle",symbol:"♣"},{name:"Carreau",symbol:"♦",red:true}];
const courts={11:["V","Valet","♜"],12:["C","Cavalier","♞"],13:["D","Dame","♛"],14:["R","Roi","♚"]};
const ranks=Array.from({length:14},(_,i)=>i+1);
const deck=[...suits.flatMap((s,si)=>ranks.map(n=>({id:s.symbol+n,suit:si,n,rank:courts[n]?.[0]||String(n),name:(courts[n]?.[1]||n)+" de "+s.name,symbol:s.symbol,red:!!s.red}))),...Array.from({length:21},(_,i)=>({id:"T"+(i+1),suit:4,n:i+1,rank:String(i+1),name:"Atout "+(i+1),symbol:"★"})),{id:"E",suit:5,n:0,rank:"E",name:"Excuse",symbol:"✦"}];
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};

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

function petitSec(hand){
  const trumps=hand.filter(c=>c.suit===4);
  return trumps.length===1&&trumps[0].n===1&&!hand.some(c=>c.suit===5);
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

export {deck,legalCards,winnerOf,scoreDeal};
export const bids=["Passe","Petite","Garde","Garde sans","Garde contre"];
const next=(s,n)=>(s+n-1)%n;
const normal=c=>c.suit<4&&c.n!==14,discardTrump=c=>c.suit===4&&c.n!==1&&c.n!==21;
const size=s=>s.n===5?3:6;
const attack=(s,i)=>i===s.taker||i===s.partner;
const thresholds=n=>n===5?[8,10,13]:[10,13,15];
export function newDeal(roster,level,old=null){
 const n=roster.length;if(![4,5].includes(n))throw Error("Table invalide");
 const d=shuffle(deck),len=n===5?15:18,dealer=old?next(old.dealer,n):1,first=next(dealer,n);
 const s={rev:(old?.rev||0)+1,number:(old?.number||0)+1,n,level,roster,dealer,leader:first,first,turn:first,phase:"auction",hands:Array.from({length:n},(_,i)=>d.slice(i*len,(i+1)*len)),dog:d.slice(n*len),bids:Array(n).fill(null),bid:0,taker:null,called:null,partner:null,partnerPublic:false,reserve:null,shownDog:[],shownTrumps:[],trick:[],history:[],won:Array(n).fill(0),lastWinner:null,chelem:false,handfuls:[],checked:Array(n).fill(false),result:null,totals:old?.totals||Array(n).fill(0),ledger:old?.ledger||[]};
 const petit=s.hands.findIndex(petitSec);if(petit>=0){s.phase="void";s.voidSeat=petit}return s;
}
export function callChoices(s){const hand=s.hands[s.taker];for(const n of [14,13,12,11]){const cards=deck.filter(c=>c.suit<4&&c.n===n);if(n===11||cards.some(c=>!hand.some(x=>x.id===c.id)))return cards}return []}
export function legal(s){const h=s.hands[s.turn],a=legalCards(h,s.trick);if(s.n===5&&s.called&&!s.history.length&&!s.trick.length){const b=a.filter(c=>c.suit!==s.called.suit||c.id===s.called.id);if(b.length)return b}return a}
function handfulOptions(s){const h=s.hands[s.turn],tr=h.filter(c=>c.suit===4),forced=s.turn===s.taker?s.shownTrumps:[];return thresholds(s.n).map((count,i)=>{const a=[...tr,...(i===2?forced:[])].sort((a,b)=>a.n-b.n);if(a.length===count-1&&h.some(c=>c.id==="E"))a.push(h.find(c=>c.id==="E"));if(a.length<count)return null;const required=i===2?forced.map(c=>c.id):[];const cards=[...required,...a.map(c=>c.id).filter(id=>!required.includes(id))].slice(0,count);return {level:i,count,cards}}).filter(Boolean)}
function prepare(s){if(s.bid<=2){s.shownDog=[...s.dog];if(s.called&&s.dog.some(c=>c.id===s.called.id)){s.partner=null;s.partnerPublic=true}s.phase="dog";s.turn=s.taker}else{s.reserve={cards:s.dog,attack:s.bid===3,label:"Chien"};s.dog=[];s.phase="chelem";s.turn=s.taker}}
function playPhase(s){s.phase="play";if(!s.checked[s.turn]){if(handfulOptions(s).length){s.phase="handful"}else s.checked[s.turn]=true}}
function finish(s){
 const final=s.hands.every(h=>!h.length),excuse=s.trick.find(x=>x.c.id==="E"),sweep=final&&excuse&&s.history.length&&s.history.every(t=>attack(s,t.winner)===attack(s,excuse.seat));
 const winner=sweep?excuse.seat:winnerOf(s.trick);s.lastWinner=winner;s.phase="collect";s.turn=winner;
}
export function apply(old,actor,action){
 const s=structuredClone(old),v=action.value;
 if(!action||action.rev!==s.rev)throw Error("Action périmée");
 const auto=actor===-1;
 if(s.phase==="collect"){
  if(!auto||action.kind!=="collect")throw Error("Attends le ramassage");
  const winner=s.lastWinner;s.history.push({winner,cards:s.trick,number:s.history.length+1});s.won[winner]++;s.trick=[];s.turn=s.leader=winner;
  if(s.hands.every(h=>!h.length)){s.phase="done";s.partnerPublic=true;s.result=scoreDeal(s.history,s.reserve,s.bid,s.taker,s.partner,s.n,s.handfuls,s.chelem);s.totals=s.totals.map((x,i)=>x+s.result.scores[i]);s.ledger.push({number:s.number,bid:s.bid,taker:s.taker,scores:s.result.scores,success:s.result.success})}else playPhase(s);
 }else{
  if(actor!==s.turn)throw Error("Ce n’est pas ton tour");
  const h=s.hands[actor];
  switch(s.phase){
   case "auction":
    if(action.kind!=="bid"||!Number.isInteger(v)||v<0||v>4||(v>0&&v<=s.bid)||s.bids[actor]!==null)throw Error("Enchère interdite");
    s.bids[actor]=v;if(v>s.bid){s.bid=v;s.taker=actor}
    if(s.bids.every(x=>x!==null)){if(!s.bid)s.phase="allpass";else if(s.n===5){s.phase="call";s.turn=s.taker}else prepare(s)}else s.turn=next(actor,s.n);
    break;
   case "call":{
    const c=callChoices(s).find(c=>c.id===v);if(action.kind!=="call"||!c)throw Error("Appel invalide");
    s.called=c;const holder=s.hands.findIndex(h=>h.some(x=>x.id===v));s.partner=holder>=0&&holder!==s.taker?holder:null;prepare(s);break}
   case "dog":
    if(action.kind!=="dog")throw Error("Chien invalide");s.hands[actor].push(...s.dog);s.dog=[];s.phase="discard";break;
   case "discard":{
    if(action.kind!=="discard"||!Array.isArray(v)||v.length!==size(s)||new Set(v).size!==v.length)throw Error("Écart invalide");
    const a=v.map(id=>h.find(c=>c.id===id));if(a.some(c=>!c||!(normal(c)||discardTrump(c)))||a.filter(discardTrump).length!==Math.max(0,size(s)-h.filter(normal).length))throw Error("Écart interdit");
    s.reserve={cards:a,attack:true,label:"Écart"};s.hands[actor]=h.filter(c=>!v.includes(c.id));s.shownTrumps=a.filter(discardTrump);s.phase="chelem";break}
   case "chelem":
    if(action.kind!=="chelem"||typeof v!=="boolean")throw Error("Annonce invalide");
    s.chelem=v;s.turn=s.leader=v?s.taker:s.first;playPhase(s);break;
   case "handful":{
    if(action.kind!=="handful")throw Error("Annonce invalide");
    if(v!==-1){const opt=handfulOptions(s).find(x=>x.level===v);if(!opt)throw Error("Poignée invalide");s.handfuls.push({seat:actor,level:v,amount:[20,30,40][v],cards:opt.cards.map(id=>deck.find(c=>c.id===id))})}
    s.checked[actor]=true;s.phase="play";break}
   case "play":{
    const c=legal(s).find(c=>c.id===v);if(action.kind!=="play"||!c)throw Error("Carte interdite");
    s.hands[actor]=h.filter(x=>x.id!==c.id);s.trick.push({seat:actor,c});if(s.called?.id===c.id)s.partnerPublic=true;
    if(s.trick.length===s.n)finish(s);else{s.turn=next(actor,s.n);playPhase(s)}break}
   default:throw Error("Donne terminée");
  }
 }
 s.rev++;return s;
}
function estimate(h,n){const tr=h.filter(c=>c.suit===4),b=h.filter(c=>BOUT_IDS.has(c.id)).length,k=h.filter(c=>c.suit<4&&c.n===14).length,q=h.filter(c=>c.suit<4&&c.n===13).length,hi=tr.filter(c=>c.n>=16).length,voids=suits.filter((_,i)=>!h.some(c=>c.suit===i)).length;const v=tr.length*1.35+b*3.1+k*1.7+q*.65+hi*.85+voids*.6+(Math.random()-.5)*1.5+(n===5?1.5:0);return v>=29?4:v>=24?3:v>=19?2:v>=15?1:0}
function reference(s,a){
 const h=s.hands[s.turn],seen=new Set([...s.history.flatMap(t=>t.cards.map(x=>x.c.id)),...h.map(c=>c.id)]),safe=deck.filter(c=>c.suit===4&&c.n>1).every(c=>seen.has(c.id));
 if(!safe&&a.some(c=>c.id!=="T1"))a=a.filter(c=>c.id!=="T1");const excuse=a.find(c=>c.id==="E"),ally=i=>i===s.turn||((s.n===4||s.partnerPublic)&&attack(s,i)===attack(s,s.turn));
 if(excuse&&h.length===2&&!s.history.every(t=>ally(t.winner)))return excuse;if(a.length>1&&excuse)a=a.filter(c=>c.id!=="E");if(!s.trick.length)return a[Math.floor(Math.random()*a.length)];
 const w=winnerOf(s.trick),wins=c=>winnerOf([...s.trick,{seat:s.turn,c}])===s.turn;
 if(s.trick.length===s.n-1&&ally(w)){const losing=a.filter(c=>!wins(c));if(losing.length)return losing.sort((x,y)=>cardHalfPoints(y)-cardHalfPoints(x))[0]}
 const winning=a.filter(wins);if(winning.length&&!ally(w))return winning.sort((x,y)=>x.n-y.n)[0];return [...a].sort((x,y)=>cardHalfPoints(x)-cardHalfPoints(y)||x.n-y.n)[0];
}
export function botAction(s){
 const h=s.hands[s.turn],mk=(kind,value)=>({rev:s.rev,kind,value});
 switch(s.phase){
 case "collect":return mk("collect",null);
 case "auction":{const b=estimate(h,s.n);return mk("bid",b>s.bid?b:0)}
 case "call":return mk("call",(callChoices(s).find(c=>!h.some(x=>x.id===c.id))||callChoices(s)[0]).id);
 case "dog":return mk("dog",null);
 case "discard":return mk("discard",[...h.filter(normal).sort((a,b)=>a.n-b.n),...h.filter(discardTrump).sort((a,b)=>a.n-b.n)].slice(0,size(s)).map(c=>c.id));
 case "chelem":return mk("chelem",false);
 case "handful":return mk("handful",handfulOptions(s).at(-1)?.level??-1);
 case "play":{const a=legal(s),info={n:s.n,seat:s.turn,taker:s.taker,hand:h,legal:a,deck,history:s.history,table:s.trick,called:s.called,partnerPublic:s.partnerPublic,publicPartner:s.partnerPublic?s.partner:null,knownReserve:s.turn===s.taker&&s.bid<=2?s.reserve.cards:[],rng:Math.random};let c=reference(s,a);if(s.level==="debutant")c=calibratedStrategies.beginner(info);if(s.level==="avance")c=calibratedStrategies.hybrid(info,c);return mk("play",c.id)}
 }return null;
}
export function project(s){
 return {rev:s.rev,n:s.n,number:s.number,roster:s.roster.map(({name,uid})=>({name,human:!!uid})),phase:s.phase,turn:s.turn,leader:s.leader,dealer:s.dealer,bids:s.bids,bid:s.bid,taker:s.taker,called:s.called,partner:s.partnerPublic?s.partner:null,partnerPublic:s.partnerPublic,reserveInfo:s.reserve?{attack:s.reserve.attack,label:s.reserve.label}:null,dogCount:s.dog.length,shownDog:["dog","discard"].includes(s.phase)?s.shownDog:[],shownTrumps:s.shownTrumps,trick:s.trick,last:s.history.at(-1)||null,won:s.won,counts:s.hands.map(h=>h.length),lastWinner:s.lastWinner,handfuls:s.handfuls,chelem:s.chelem,result:s.result,totals:s.totals,ledger:s.ledger,voidSeat:s.voidSeat??null};
}
export function privateView(s,i){
 const h=s.hands[i],active=s.turn===i;
 return {rev:s.rev,seat:i,hand:h,legal:active&&s.phase==="play"?legal(s).map(c=>c.id):[],call:active&&s.phase==="call"?callChoices(s):[],handful:active&&s.phase==="handful"?handfulOptions(s):[],discard:active&&s.phase==="discard"?{normal:h.filter(normal).map(c=>c.id),trump:h.filter(discardTrump).map(c=>c.id),count:size(s)}:null};
}
export function bundle(s){return {hostState:JSON.stringify(s),public:JSON.stringify(project(s)),hands:Object.fromEntries(s.roster.flatMap((p,i)=>p.uid?[[p.uid,JSON.stringify(privateView(s,i))]]:[]))}}
