const $=id=>document.getElementById(id);
let horses=JSON.parse(localStorage.getItem('uma_horses')||'[]');
const fields=['ability','course','form','pace','condition','jockeyScore','draw','bias'];
function score(h){const raw=fields.reduce((s,k)=>s+(Number(h[k])||0),0);const r=Number(h.rating);return Math.min(100,raw+(r?Math.max(0,Math.min(15,(r-80)*.5)):0));}
function persist(){localStorage.setItem('uma_horses',JSON.stringify(horses));render();}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function render(){
 $('horseCount').textContent=horses.length+'頭';
 if(!horses.length){$('horseList').innerHTML='<p class="muted">まだ馬が登録されていません。</p>';$('keyHorse').innerHTML='<option value="">自動選択（最高評価）</option>';return;}
 const sorted=[...horses].sort((a,b)=>score(b)-score(a));
 $('horseList').innerHTML=sorted.map((h,i)=>`<div class="horse"><div class="horse-top"><div><span class="pill">${i===0?'暫定1位':`評価${i+1}位`}</span> <span class="horse-name">${esc(h.no)}番 ${esc(h.name)}</span></div><span class="score">${score(h).toFixed(1)}点</span></div><div class="muted">騎手：${esc(h.jockey||'未入力')} · レーティング：${h.rating?esc(h.rating):'未確認'}</div><div class="actions"><button class="btn secondary" onclick="editHorse('${h.id}')">編集</button><button class="btn secondary" onclick="deleteHorse('${h.id}')">削除</button></div></div>`).join('');
 $('keyHorse').innerHTML='<option value="">自動選択（最高評価）</option>'+sorted.map(h=>`<option value="${h.id}">${esc(h.no)}番 ${esc(h.name)}</option>`).join('');
}
function clearForm(){['horseNo','horseName','jockey','rating'].forEach(id=>$(id).value='');fields.forEach((k,i)=>$(k).value=[8,5,5,5,5,2,5,7][i]);$('addHorse').textContent='馬を登録する';$('addHorse').dataset.edit='';}
$('addHorse').onclick=()=>{const no=$('horseNo').value,name=$('horseName').value.trim();if(!no||!name){alert('馬番と馬名を入力してください。');return;}
 const h={id:$('addHorse').dataset.edit||String(Date.now()),no,name,jockey:$('jockey').value,rating:$('rating').value};fields.forEach(k=>h[k]=Number($(k).value)||0);
 const ix=horses.findIndex(x=>x.id===h.id);if(ix>=0)horses[ix]=h;else horses.push(h);persist();clearForm();};
window.editHorse=id=>{const h=horses.find(x=>x.id===id);if(!h)return;$('horseNo').value=h.no;$('horseName').value=h.name;$('jockey').value=h.jockey;$('rating').value=h.rating;fields.forEach(k=>$(k).value=h[k]);$('addHorse').dataset.edit=id;$('addHorse').textContent='変更を保存';window.scrollTo({top:0,behavior:'smooth'});};
window.deleteHorse=id=>{if(confirm('この馬を削除しますか？')){horses=horses.filter(h=>h.id!==id);persist();}};
$('clearHorse').onclick=clearForm;
$('clearAll').onclick=()=>{if(confirm('登録馬をすべて削除しますか？')){horses=[];persist();}};
$('saveRace').onclick=()=>{const race={date:$('raceDate').value,venue:$('venue').value,no:$('raceNo').value,name:$('raceName').value};localStorage.setItem('uma_race',JSON.stringify(race));alert('レース情報を端末内に保存しました。');};
const race=JSON.parse(localStorage.getItem('uma_race')||'{}');$('raceDate').value=race.date||'';$('venue').value=race.venue||'';$('raceNo').value=race.no||'';$('raceName').value=race.name||'';
$('imageInput').onchange=e=>{const f=e.target.files[0];if(!f)return;const url=URL.createObjectURL(f);$('imagePreview').innerHTML=`<img src="${url}" alt="出馬表プレビュー" style="max-width:100%;max-height:260px;border-radius:9px"><div class="muted">${esc(f.name)}（画像プレビュー）</div>`;};
function combos(arr){const out=[];for(let i=0;i<arr.length;i++)for(let j=i+1;j<arr.length;j++)out.push([arr[i],arr[j]]);return out;}
$('makeTicket').onclick=()=>{if(horses.length<3){$('ticket').textContent='買い目作成には3頭以上の登録が必要です。';return;}
 const sorted=[...horses].sort((a,b)=>score(b)-score(a));let key=sorted.find(h=>h.id===$('keyHorse').value)||sorted[0];
 const others=sorted.filter(h=>h.id!==key.id).slice(0,5);if(others.length<2){$('ticket').textContent='相手馬が不足しています。';return;}
 const cs=combos(others);const unit=Math.max(100,Number($('unit').value)||100);
 $('ticket').textContent=`【暫定 三連複 1頭軸流し】\n軸：${key.no}番 ${key.name}\n相手：${others.map(h=>h.no+'番 '+h.name).join('／')}\n\n組み合わせ：${cs.length}点\n1点 ${unit.toLocaleString()}円\n合計 ${ (cs.length*unit).toLocaleString()}円\n\n${cs.map(c=>[key,...c].map(h=>h.no).sort((a,b)=>a-b).join(' - ')).join('\n')}\n\n※スコアは入力値に基づく暫定評価です。オッズ・期待値・実際の馬場情報は未反映です。購入前に必ず内容を確認してください。`;
};
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
render();