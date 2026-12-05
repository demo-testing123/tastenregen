const DE_KREUZ=['C','Cis','D','Dis','E','F','Fis','G','Gis','A','Ais','H'];const DE_BE=['C','Des','D','Es','E','F','Ges','G','As','A','B','H'];const INT_KREUZ=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];const INT_BE=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];export const istWeiss=(m)=>[0,2,4,5,7,9,11].includes(((m%12)+12)%12);export const oktave=(m)=>Math.floor(m/12)-1;export const frequenz=(m)=>440*Math.pow(2,(m-69)/12);export function notenName(m,{stil='de',be=false,mitOktave=false}={}){const pc=((m%12)+12)%12;const liste=stil==='int'?(be?INT_BE:INT_KREUZ):(be?DE_BE:DE_KREUZ);return liste[pc]+(mitOktave?oktave(m):'');}
const GRUND={c:0,d:2,e:4,f:5,g:7,a:9,h:11,b:10};export function leseNote(text,letzteOktave=4){const t=text.trim();const m=/^([A-Ha-h])(is|es|s|#|♯|b|♭)?(-?\d)?$/.exec(t);if(!m)return null;const buchstabe=m[1].toLowerCase();let pc=GRUND[buchstabe];const zusatz=m[2]||'';let be=buchstabe==='b'?true:null;if(zusatz==='is'||zusatz==='#'||zusatz==='♯'){pc+=1;be=false;}
else if(zusatz==='es'||zusatz==='s'||zusatz==='b'||zusatz==='♭'){if(buchstabe!=='b')pc-=1;be=true;}
const okt=m[3]!==undefined?parseInt(m[3],10):letzteOktave;return{midi:(okt+1)*12+pc,oktave:okt,be};}
function leseDauer(text){if(!text)return null;const t=text.replace(',','.');if(t.includes('/')){const[a,b]=t.split('/').map(Number);return b?a/b:null;}
const v=parseFloat(t);return Number.isFinite(v)&&v>0?v:null;}
export function leseNotation(text,{titel='Eigenes Lied',id=null}={}){let tempo=100;let takt=[4,4];const haende={R:[],L:[]};const fehler=[];for(const rohzeile of text.split(/\r?\n/)){const zeile=rohzeile.replace(/#.*$/,'').trim();if(!zeile)continue;let k;if((k=/^titel\s*:\s*(.+)$/i.exec(zeile))){titel=k[1].trim();continue;}
if((k=/^tempo\s*:\s*(\d+(?:[.,]\d+)?)/i.exec(zeile))){tempo=parseFloat(k[1].replace(',','.'));continue;}
if((k=/^takt\s*:\s*(\d+)\s*\/\s*(\d+)/i.exec(zeile))){takt=[parseInt(k[1],10),parseInt(k[2],10)];continue;}
let hand='R';let rest=zeile;if((k=/^([RL])\s*:\s*(.*)$/i.exec(zeile))){hand=k[1].toUpperCase();rest=k[2];}
haende[hand].push(rest);}
const noten=[];const spuren=[];const schlagSek=60/tempo;let ende=0;for(const hand of['R','L']){const tokens=haende[hand].join(' ').split(/\s+/).filter((x)=>x&&x!=='|');if(!tokens.length)continue;const spur=spuren.length;spuren.push({name:hand==='R'?'Rechte Hand':'Linke Hand',hand:hand==='R'?'rechts':'links'});let schlag=0;let letzteOktave=hand==='R'?4:3;for(const tok of tokens){const[kopf,dauerText]=tok.split(':');const dauer=leseDauer(dauerText)??1;if(kopf==='-'||kopf==='P'||kopf==='p'||kopf==='_'){schlag+=dauer;continue;}
for(const teil of kopf.split('+')){const[name,fingerText]=teil.split('/');const n=leseNote(name,letzteOktave);const finger=fingerText!==undefined?parseInt(fingerText,10):null;if(!n||(fingerText!==undefined&&!(finger>=1&&finger<=5))){fehler.push(`„${tok}“ verstehe ich nicht`);continue;}
letzteOktave=n.oktave;const note={t:schlag*schlagSek,d:dauer*schlagSek*0.95,midi:n.midi,spur,vel:80};if(finger)note.finger=finger;if(n.be!==null)note.be=n.be;noten.push(note);}
schlag+=dauer;}
ende=Math.max(ende,schlag*schlagSek);}
noten.sort((a,b)=>a.t-b.t||a.midi-b.midi);const taktSek=(takt[0]*4/takt[1])*schlagSek;const takte=[];const anzahlTakte=Math.max(1,Math.ceil(ende/taktSek-1e-6));for(let k=0;k<anzahlTakte;k++)takte.push(k*taktSek);return{lied:{id:id??'text-'+kurzHash(text),titel,untertitel:`Eigene Noten · ${tempo} Schläge/min · ${takt[0]}/${takt[1]}`,spuren,noten,takte,tonarten:[{t:0,be:false}],dauer:ende,},fehler,};}
export function kurzHash(text){let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}
return(h>>>0).toString(36);}
