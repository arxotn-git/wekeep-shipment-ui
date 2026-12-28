'use strict';
const SITE='https://arxotn-git.github.io',WEEKEEP='https://fbw.wekeep.co.kr';
const $=id=>document.getElementById(id),status=$('status'),form=$('setup'),nonce=new URLSearchParams(location.hash.slice(1)).get('nonce');
let allowedOrigin=WEEKEEP;const hostWindow=window.opener||(window.parent!==window?window.parent:null);let pending=null,busy=false,done=false,config=null,access=null,requestReads=0,requestBytes=0;
const CONFIG='yomimon-shipment-v56-config',REFRESH='yomimon-shipment-v56-refresh';
function send(m){if(hostWindow&&!hostWindow.closed)hostWindow.postMessage({...m,nonce},allowedOrigin);}
function fail(e){status.textContent=e.message||String(e);}
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const norm=v=>String(v||'').toLocaleLowerCase().replace(/[\s\-‐‑‒–—―]+/g,'');
const active=new Set(['상품준비중','주문요청','주문보류','배송중','주문완료','부분주문완료','출고완료','출고요청','출고중','배송완료']);
async function jsonRequest(url,options={}){const resp=await fetch(url,{...options,cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(40000)});if(!resp.ok){let detail='';try{detail=(await resp.json())?.error?.message||'';}catch{}const friendly={'INVALID_LOGIN_CREDENTIALS':'이메일 또는 비밀번호가 맞지 않습니다.','INVALID_PASSWORD':'비밀번호가 맞지 않습니다.','EMAIL_NOT_FOUND':'등록되지 않은 이메일입니다.','API_KEY_INVALID':'웹 API 키가 맞지 않습니다.','TOO_MANY_ATTEMPTS_TRY_LATER':'시도가 많아 잠시 막혔습니다. 잠시 뒤 다시 해 주세요.','WEAK_PASSWORD':'새 비밀번호가 너무 약합니다. 6자 이상으로 정해 주세요.','CREDENTIAL_TOO_OLD_LOGIN_AGAIN':'보안을 위해 현재 비밀번호로 다시 로그인한 뒤 변경해 주세요.','TOKEN_EXPIRED':'로그인이 만료됐습니다. 다시 로그인해 주세요.'}[detail.split(':')[0]];const e=Error(friendly||('Firebase 연결 오류 ('+resp.status+(detail?' '+detail:'')+')'));e.code=resp.status;throw e;}return resp.json();}
function persist(c,token){localStorage.setItem(CONFIG,JSON.stringify(c));localStorage.setItem(REFRESH,token);config=c;}
async function login(c,password){const r=await jsonRequest('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(c.apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:c.email,password,returnSecureToken:true})});if(r.localId!==c.uid)throw Error('Firebase 사용자 UID 불일치');persist(c,r.refreshToken);access=r.idToken;}
async function refresh(){if(access)return;const token=localStorage.getItem(REFRESH);if(!config||!token)throw Error('로그인 필요');const r=await jsonRequest('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(config.apiKey),{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:token})});if(r.user_id!==config.uid)throw Error('Firebase 사용자 UID 불일치');persist(config,r.refresh_token);access=r.id_token;}
const DEFAULTS={projectId:'yomimon-shipment-v56',apiKey:'AIzaSyBkpLrIv2V7VUfvgkl2sqO_Q18UZF5cFJc',uid:'03NbcWFhcBSCKiuKTRWG202HlOD3',email:'arxotn@gmail.com'};function showLogin(){form.hidden=false;$('logout').hidden=!config;const ch=$('change');if(ch)ch.hidden=true;send({type:'yomimon-firebase-login-required-v1'});for(const [id,key] of [['project','projectId'],['api','apiKey'],['uid','uid'],['email','email']])$(id).value=config?.[key]||DEFAULTS[key];}
function openCache(){return new Promise((resolve,reject)=>{const req=indexedDB.open('yomimon-shipment-v56',1);req.onupgradeneeded=()=>req.result.createObjectStore('cache');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function cacheGet(key){try{const db=await openCache();return await new Promise((resolve,reject)=>{const t=db.transaction('cache','readonly'),r=t.objectStore('cache').get(config.projectId+'/'+config.uid+'/'+key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);t.oncomplete=()=>db.close();});}catch{return null;}}
async function cacheSet(key,value){try{const db=await openCache();await new Promise((resolve,reject)=>{const t=db.transaction('cache','readwrite');t.objectStore('cache').put(value,config.projectId+'/'+config.uid+'/'+key);t.oncomplete=()=>{db.close();resolve();};t.onerror=()=>{db.close();reject(t.error);};});}catch{}}
async function getDoc(path){await refresh();requestReads++;const base='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(config.projectId)+'/databases/(default)/documents/';try{const doc=await jsonRequest(base+path,{headers:{Authorization:'Bearer '+access}});requestBytes+=new TextEncoder().encode(JSON.stringify(doc)).length;return doc;}catch(e){if(e.code===404)return null;throw e;}}
async function monthIndex(month,force){const k='month/'+month,old=await cacheGet(k);if(!force&&old&&Date.now()-old.at<60000)return old.index;const d=await getDoc('shipment_v56_months/'+month);const index=d?JSON.parse(d.fields.index.stringValue):{};await cacheSet(k,{index,at:Date.now()});return index;}
async function dayData(d,meta){const k='day/'+d,old=await cacheGet(k);let bytes;if(old?.hash===meta.hash)bytes=old.bytes;else{const doc=await getDoc('shipment_v56_days/'+d);if(!doc||doc.fields.hash.stringValue!==meta.hash)throw Error('수집 중 자료가 변경되었습니다. 다시 조회해 주세요.');bytes=doc.fields.data.bytesValue;}
 const arr=Uint8Array.from(atob(bytes),c=>c.charCodeAt(0));const raw=await new Response(new Blob([arr]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();const checksum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),x=>x.toString(16).padStart(2,'0')).join('');if(checksum!==meta.hash)throw Error('날짜 자료 검증 실패');if(old?.hash!==meta.hash)await cacheSet(k,{hash:meta.hash,bytes});return JSON.parse(new TextDecoder().decode(raw));}
async function query(p){requestReads=0;requestBytes=0;const dates=[];for(let d=new Date(p.from+'T00:00:00Z');d.toISOString().slice(0,10)<=p.to;d.setUTCDate(d.getUTCDate()+1))dates.push(d.toISOString().slice(0,10));const indexes={};for(const month of new Set(dates.map(d=>d.slice(0,7))))indexes[month]=await monthIndex(month,p.force);
 let coveredDays=0,lastUpdated=null,oldestCoverage=null,records=[],channels=new Set(),seen=new Set();for(const d of dates){const m=indexes[d.slice(0,7)][d];if(!m)continue;if(m.covered){coveredDays++;if(!oldestCoverage||m.stamp<oldestCoverage)oldestCoverage=m.stamp;}if(!lastUpdated||m.stamp>lastUpdated)lastUpdated=m.stamp;const rows=await dayData(d,m);for(const [key,[channel,state,lines]] of Object.entries(rows)){if(seen.has(key))throw Error('중복 주문 등록일 확인 필요');seen.add(key);channels.add(channel);if(!active.has(state)||!lines.length||(p.channel&&channel!==p.channel))continue;records.push({day:d,channel,state,items:lines.map(([name,source,option,qty,uncertain])=>({name,source,option,qty,uncertain:!!uncertain}))});}}
 const keyword=norm(p.keyword),actual=keyword&&records.some(r=>r.items.some(i=>norm(i.name).includes(keyword)));records=records.map(r=>({...r,items:r.items.filter(i=>!keyword||(actual?norm(i.name):norm(i.source)).includes(keyword))})).filter(r=>r.items.length).map((r,i)=>({...r,orderNo:String(i+1)}));
 return{success:true,format:'yomimon-official-orders-v1',records,stock:{},channels:[...channels],lastUpdated,coveredDays,rangeDays:dates.length,oldestCoverage,from:p.from,to:p.to,usage:{reads:requestReads,responseBytes:requestBytes}};
}
async function run(){if(!pending||busy||done)return;busy=true;form.hidden=true;
 if(pending.latest){
  try{await refresh();const kst=new Date(Date.now()+9*3600000),months=[];for(let i=0;i<2;i++){const d=new Date(Date.UTC(kst.getUTCFullYear(),kst.getUTCMonth()-i,1));months.push(d.toISOString().slice(0,7));}
   let stamp=null;for(const month of months){const index=await monthIndex(month,false);for(const m of Object.values(index)){if(m?.stamp&&(!stamp||m.stamp>stamp))stamp=m.stamp;}}
   done=true;send({type:'yomimon-firebase-latest-result-v1',data:{stamp}});
  }catch(e){fail(e);if(!access||e.code===401||e.code===403){access=null;showLogin();}else{done=true;send({type:'yomimon-firebase-latest-result-v1',error:e.message});}}finally{busy=false;}
  return;}
 if(pending.fetch){status.textContent='최신 데이터 가져오기를 요청했습니다. 담당 PC가 처리 중입니다.';
  try{await refresh();const base='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(config.projectId)+'/databases/(default)/documents/';
   const at=new Date().toISOString();
   await jsonRequest(base+'shipment_v56_meta/fetchRequest',{method:'PATCH',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({fields:{status:{stringValue:'requested'},at:{stringValue:at}}})});
   const deadline=Date.now()+240000;let result=null;
   while(Date.now()<deadline){await new Promise(r=>setTimeout(r,5000));const doc=await getDoc('shipment_v56_meta/fetchRequest');const f=doc?.fields||{};
    if(f.at?.stringValue===at&&(f.status?.stringValue==='done'||f.status?.stringValue==='error')){result={status:f.status.stringValue,stamp:f.stamp?.stringValue||'',message:f.message?.stringValue||''};break;}
    if(f.status?.stringValue==='running')status.textContent='담당 PC가 위킵에서 가져오는 중입니다.';}
   done=true;
   if(!result)send({type:'yomimon-firebase-fetch-result-v1',error:'담당 PC가 응답하지 않습니다. 담당 PC가 켜져 있고 요청 대기 프로그램이 실행 중인지 확인해 주세요.'});
   else if(result.status==='error')send({type:'yomimon-firebase-fetch-result-v1',error:result.message||'가져오기 실패'});
   else{status.textContent='가져오기 완료';send({type:'yomimon-firebase-fetch-result-v1',data:result});}
  }catch(e){fail(e);if(!access||e.code===401||e.code===403){access=null;showLogin();}else{done=true;send({type:'yomimon-firebase-fetch-result-v1',error:e.message});}}finally{busy=false;}
  return;}
 status.textContent='선택 기간의 변경 자료를 읽고 있습니다.';try{await refresh();const data=await query(pending);done=true;status.textContent='연결 완료';send({type:'yomimon-firebase-result-v1',data});}catch(e){fail(e);if(!access||e.code===401||e.code===403){access=null;showLogin();}else{done=true;send({type:'yomimon-firebase-result-v1',error:e.message});}}finally{busy=false;}}
form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;try{const c={projectId:$('project').value.trim(),apiKey:$('api').value.trim(),uid:$('uid').value.trim(),email:$('email').value.trim()};if(!/^[a-z0-9-]{6,32}$/.test(c.projectId)||!c.apiKey||!c.uid)throw Error('연결 설정을 확인해 주세요.');await login(c,$('password').value);$('password').value='';form.hidden=true;$('logout').hidden=false;status.textContent='로그인 완료';send({type:'yomimon-firebase-login-done-v1'});const ch=$('change');if(ch&&!hostWindow)ch.hidden=false;}catch(e){fail(e);}finally{busy=false;}if(access)run();};
$('logout').onclick=()=>{access=null;const ch=$('change');if(ch)ch.hidden=true;localStorage.removeItem(REFRESH);indexedDB.deleteDatabase('yomimon-shipment-v56');status.textContent='로그아웃 완료';showLogin();};

const changeForm=$('change');
if(changeForm)changeForm.onsubmit=async e=>{e.preventDefault();if(busy)return;
 const current=$('current-password').value,next=$('new-password').value,confirm=$('new-password-confirm').value;
 if(!config){status.textContent='먼저 로그인해 주세요.';return;}
 if(next.length<6){status.textContent='새 비밀번호는 6자 이상으로 정해 주세요.';return;}
 if(next!==confirm){status.textContent='새 비밀번호와 확인 입력이 다릅니다.';return;}
 if(next===current){status.textContent='현재 비밀번호와 다른 비밀번호를 정해 주세요.';return;}
 busy=true;try{
  await login(config,current); // re-authenticate with the current password first
  const r=await jsonRequest('https://identitytoolkit.googleapis.com/v1/accounts:update?key='+encodeURIComponent(config.apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:access,password:next,returnSecureToken:true})});
  if(r.localId!==config.uid)throw Error('Firebase 사용자 UID 불일치');
  persist(config,r.refreshToken);access=r.idToken;
  $('current-password').value='';$('new-password').value='';$('new-password-confirm').value='';
  status.textContent='비밀번호 변경 완료. 담당 PC에서는 설치.bat을 실행해 새 비밀번호를 저장하고, 다른 컴퓨터에서는 새 비밀번호로 다시 로그인해 주세요.';
 }catch(err){fail(err);}finally{busy=false;}};
try{config=JSON.parse(localStorage.getItem(CONFIG)||'null');}catch{}
if(location.origin!==SITE){status.textContent='공식 GitHub Pages 주소에서 실행해 주세요.';}
else if(hostWindow&&/^[a-f0-9]{32}$/.test(nonce||'')){window.addEventListener('message',e=>{if(e.source!==hostWindow||(e.origin!==WEEKEEP&&e.origin!==SITE)||e.data?.nonce!==nonce||(e.data?.type!=='yomimon-firebase-request-v1'&&e.data?.type!=='yomimon-firebase-fetch-v1'&&e.data?.type!=='yomimon-firebase-latest-v1')||pending)return;allowedOrigin=e.origin;const p=e.data;if(p.type==='yomimon-firebase-fetch-v1'){pending={fetch:true};run();return;}if(p.type==='yomimon-firebase-latest-v1'){pending={latest:true};run();return;}if(!day(p.from)||!day(p.to)||p.from>p.to||(Date.parse(p.to)-Date.parse(p.from))/86400000>366||typeof p.keyword!=='string'||p.keyword.length>200||typeof p.channel!=='string'||p.channel.length>100){send({type:'yomimon-firebase-result-v1',error:'조회 기간 또는 검색 조건 오류'});return;}pending=p;run();});if(hostWindow&&!hostWindow.closed){hostWindow.postMessage({type:'yomimon-firebase-ready-v1',nonce},WEEKEEP);hostWindow.postMessage({type:'yomimon-firebase-ready-v1',nonce},SITE);}}
else{status.textContent='최초 1회 Firebase 설정을 입력해 주세요. 기존 출고 집계 즐겨찾기에서 검색하면 연결됩니다.';showLogin();}
