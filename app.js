const TRACK_STORE_KEY = 'uma_track_conditions_v1';
const $=id=>document.getElementById(id);
// 馬場状態バックテストはアプリ初期化の途中で他の処理が失敗しても操作できるよう、早い段階で委譲登録する。
document.addEventListener('click',event=>{
 const button=event.target?.closest?.('#runGoingBacktest');
 if(!button)return;
 event.preventDefault();
 runGoingBacktest();
});
function readStoredJson(key,fallback){try{const raw=localStorage.getItem(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
function readTrackStore(){const value=readStoredJson(TRACK_STORE_KEY,{});return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
let horses=(()=>{const value=readStoredJson('uma_horses',[]);return Array.isArray(value)?value:[];})();
const fields=['ability','course','form','pace','condition','jockeyScore','draw','bias'];
const defaultFieldValues={ability:8,course:5,form:5,pace:5,condition:5,jockeyScore:2,draw:5,bias:7};
const manuallyEditedFields=new Set();
fields.forEach(key=>$(key).addEventListener('input',()=>manuallyEditedFields.add(key)));
const classOptions={
 '重賞':[['G1','GⅠ'],['G2','GⅡ'],['G3','GⅢ']],
 '平場':[['新馬','新馬'],['未勝利','未勝利'],['1勝クラス','1勝クラス'],['2勝クラス','2勝クラス'],['3勝クラス','3勝クラス'],['オープン','オープン・その他']]
};
const recordOptions={
 '重賞':[
  ['g1_good','GⅠで好走（＋2.0）'],
  ['g23_good','GⅡ・GⅢで好走（＋1.0）'],
  ['graded_exp','重賞出走経験あり（＋0.5）'],
  ['graded_first','重賞初挑戦（補正なし）'],
  ['class_up','格上挑戦（−1.0）'],
  ['unknown','未確認（補正なし）']
 ],
 '平場':[
  ['same_win','同クラスで勝利（＋2.0）'],
  ['same_good','同クラスで好走（＋1.0）'],
  ['same_exp','同クラスの出走経験あり（＋0.5）'],
  ['class_up_first','昇級初戦（補正なし）'],
  ['class_up_struggle','昇級後に苦戦（−1.0）'],
  ['class_down','降級・クラス再挑戦（＋1.0）'],
  ['unknown','未確認（補正なし）']
 ]
};
const adjustments={g1_good:2,g23_good:1,graded_exp:.5,graded_first:0,class_up:-1,unknown:0,same_win:2,same_good:1,same_exp:.5,class_up_first:0,class_up_struggle:-1,class_down:1};
function updateClassOptions(selected=''){
 const type=$('raceType').value,opts=classOptions[type]||[];
 $('raceClass').innerHTML=opts.length?'<option value="">選択してください</option>'+opts.map(([v,t])=>`<option value="${v}">${t}</option>`).join(''):'<option value="">先にレース区分を選択</option>';
 $('raceClass').disabled=!opts.length;
 if(opts.some(([v])=>v===selected))$('raceClass').value=selected;
 $('classHelp').textContent=type==='重賞'?'GⅠ・GⅡ・GⅢから選択できます。':type==='平場'?'新馬・未勝利・1勝〜3勝クラス・オープン等から選択できます。':'重賞または平場を選ぶと、該当するグレード・クラスを選択できます。';
 updateRecordOptions();
}
function updateRecordOptions(selected=''){
 const type=$('raceType').value,opts=recordOptions[type]||[];
 $('classRecord').innerHTML=opts.length?'<option value="">未確認（補正なし）</option>'+opts.map(([v,t])=>`<option value="${v}">${t}</option>`).join(''):'<option value="">先にレース区分を選択</option>';
 $('classRecord').disabled=!opts.length;
 if(opts.some(([v])=>v===selected))$('classRecord').value=selected;
 $('recordHelp').textContent=type==='重賞'?'重賞実績を選択します。補正は能力・過去成績15点の枠内に収めます。':type==='平場'?'同クラス実績・昇級状況を選択します。補正は能力・過去成績15点の枠内に収めます。':'レース区分を選ぶと、該当する実績項目が表示されます。';
}
function normalizeClassName(value){
 const text=String(value||'').replace(/Ⅰ/g,'1').replace(/Ⅱ/g,'2').replace(/Ⅲ/g,'3').normalize('NFKC').replace(/[\s　]/g,'').toUpperCase();
 const grade=text.match(/(?:JPN|G)\s*([123])/);
 if(grade){
  const number=grade[1]||({'Ⅰ':'1','Ⅱ':'2','Ⅲ':'3'}[grade[2]]||'');
  if(number)return {type:'graded',grade:Number(number),rank:10-Number(number)};
 }
 const flat=text.match(/新馬|未勝利|([123])勝クラス|オープン|OPEN|OP|リステッド/);
 if(!flat)return null;
 const token=flat[0];
 const rank=token==='新馬'?1:token==='未勝利'?2:token.includes('1勝')?3:token.includes('2勝')?4:token.includes('3勝')?5:6;
 return {type:'flat',className:rank===1?'新馬':rank===2?'未勝利':rank===3?'1勝クラス':rank===4?'2勝クラス':rank===5?'3勝クラス':'オープン',rank};
}
function autoClassRecord(h){
 const type=$('raceType')?.value||'',target=$('raceClass')?.value||'';
 const targetInfo=normalizeClassName(target);
 if(!targetInfo||!['重賞','平場'].includes(type))return null;
 const runs=(Array.isArray(h.jraPastRuns)?h.jraPastRuns:[]).slice(0,10).map(run=>{
  const info=normalizeClassName(run.raceClass||run.grade||run.className||run.raceName);
  const finish=Number(run.finish);
  return info&&Number.isFinite(finish)&&finish>0?{...info,finish,fieldSize:Number(run.fieldSize)||null}:null;
 }).filter(Boolean);
 if(!runs.length)return null;
 if(type==='重賞'){
  const graded=runs.filter(run=>run.type==='graded');
  const topThree=graded.filter(run=>run.finish<=3);
  if(targetInfo.grade===1&&topThree.some(run=>run.grade===1))return {key:'g1_good',count:graded.length,reason:'GⅠで3着以内'};
  if(topThree.length)return {key:'g23_good',count:graded.length,reason:'重賞で3着以内'};
  if(graded.length)return {key:'graded_exp',count:graded.length,reason:'重賞出走歴'};
  if(runs.some(run=>run.type==='flat'))return {key:'class_up',count:runs.length,reason:'重賞出走歴なし・下級条件の出走歴'};
  return null;
 }
 const same=runs.filter(run=>run.type==='flat'&&run.rank===targetInfo.rank);
 if(same.some(run=>run.finish===1))return {key:'same_win',count:same.length,reason:'同クラスで勝利'};
 if(same.some(run=>run.finish<=3))return {key:'same_good',count:same.length,reason:'同クラスで3着以内'};
 if(same.length)return {key:'same_exp',count:same.length,reason:'同クラス出走歴'};
 if(runs.some(run=>run.rank>targetInfo.rank))return {key:'class_down',count:runs.length,reason:'今回より上位クラスの出走歴'};
 if(runs.some(run=>run.rank<targetInfo.rank))return {key:'class_up_first',count:runs.length,reason:'今回より下位クラスの出走歴'};
 return null;
}
function classAdjustment(h){
 const manual=h.classRecord;
 if(manual&&manual!=='unknown'&&Object.prototype.hasOwnProperty.call(adjustments,manual))return adjustments[manual];
 const inferred=autoClassRecord(h);
 return inferred?adjustments[inferred.key]||0:0;
}
// JRA公式プロフィールの過去成績から、能力・近走・コース適性を控えめに自動採点
const NAR_VENUES=['門別','盛岡','水沢','浦和','船橋','大井','川崎','金沢','笠松','名古屋','園田','姫路','高知','佐賀','ばんえい'];
function runJurisdiction(run){
 const venue=String(run.venue||'');
 if(NAR_VENUES.some(name=>venue.includes(name)))return '地方';
 if(['札幌','函館','福島','新潟','東京','中山','中京','京都','阪神','小倉'].some(name=>venue.includes(name)))return '中央';
 return '不明';
}
function runLevelFactor(run){
 const name=String(run.raceName||'');
 const local=runJurisdiction(run)==='地方';
 // レース格を相手関係の代理指標として扱う。着差・対戦相手の個別能力とは区別する。
 let classFactor=1;
 if(/Jpn[IⅠⅡⅢ123]|Ｇ?[ⅠⅡⅢ]|G[123]|グランプリ|東京大賞典|帝王賞|川崎記念|かしわ記念|全日本.*優駿|ジャパンダートクラシック|さきたま杯|マイルチャンピオンシップ南部杯/.test(name))classFactor=1.05;
 else if(/オープン|ＯＰ|リステッド|L\b/.test(name))classFactor=1.03;
 else if(/3勝クラス|1600万下/.test(name))classFactor=1.015;
 else if(/1勝クラス|500万下/.test(name))classFactor=.98;
 else if(/未勝利/.test(name))classFactor=.94;
 else if(/新馬/.test(name))classFactor=.92;
 // 地方の通常競走は中央と同列にせず、交流重賞等は別扱いにする。
 const localFactor=local?(/Jpn[IⅠⅡⅢ123]|Ｇ?[ⅠⅡⅢ]|G[123]|グランプリ|東京大賞典|帝王賞|川崎記念|かしわ記念|全日本.*優駿|ジャパンダートクラシック|さきたま杯|マイルチャンピオンシップ南部杯/.test(name)?.97:.90):1;
 return classFactor*localFactor;
}
function jraRunPerformance(run,includeMargin=true){
 const finish=Number(run.finish),field=Number(run.fieldSize);
 if(!Number.isFinite(finish)||finish<1)return null;
 let value=Number.isFinite(field)&&field>=finish&&field>1?(field-finish)/(field-1):finish===1?1:finish===2?.88:finish===3?.78:finish<=5?.62:finish<=8?.45:.25;
 const popularity=Number(run.popularity);
 if(Number.isFinite(popularity)&&popularity>0)value+=Math.max(-.08,Math.min(.08,(popularity-finish)*.015));
 if(includeMargin&&run.marginFetched===true&&finish>1&&Number.isFinite(Number(run.marginToWinner))){
  const gap=Number(run.marginToWinner);
  value+=(gap<=.3?.035:gap<=.75?.025:gap<=1.5?.015:gap<=3?0:gap<=5?-.02:-.04);
 }
 return Math.max(0,Math.min(1,value))*runLevelFactor(run);
}
function weightedRunAverage(runs,includeMargin=true){
 let total=0,weight=0;
 runs.forEach((run,index)=>{const value=jraRunPerformance(run,includeMargin);if(value===null)return;const w=Math.pow(.82,index);total+=value*w;weight+=w;});
 return weight?total/weight:null;
}
function jraHistoryScores(h){
 const runs=Array.isArray(h.jraPastRuns)?h.jraPastRuns:[];
 const valid=runs.filter(run=>jraRunPerformance(run)!==null);
 if(!valid.length)return null;
 const recent=valid.slice(0,5),abilityRuns=valid.slice(0,10);
 const recentAvg=weightedRunAverage(recent),abilityAvg=weightedRunAverage(abilityRuns);
 const bestRecent=recent.slice(0,3).map(run=>jraRunPerformance(run)).filter(value=>value!==null);
 const bestAvg=bestRecent.length?bestRecent.reduce((sum,value)=>sum+value,0)/bestRecent.length:abilityAvg;
 const ability=15*(abilityAvg*.8+bestAvg*.2);
 const form=10*recentAvg;
 const surface=$('raceSurface')?.value||'';
 const distance=Number(String($('raceDistance')?.value||'').replace(/[^0-9]/g,''))||0;
 let matching=valid.filter(run=>{
  const sameSurface=!surface||run.surface===surface;
  const runDistance=Number(run.distance)||0;
  const tolerance=Math.max(200,distance*.15);
  return sameSurface&&distance>0&&runDistance>0&&Math.abs(runDistance-distance)<=tolerance;
 });
 let courseLabel='同条件';
 if(!matching.length&&surface){
  matching=valid.filter(run=>run.surface===surface);
  courseLabel='同じ馬場';
 }
 // 対象の芝・ダートが指定されている場合、反対の馬場の同距離実績を
 // コース適性として流用しない。該当馬場の実績がなければ未算出にする。
 const courseAvg=weightedRunAverage(matching);
 const reliability=matching.length/(matching.length+2);
 const course=courseAvg===null?null:10*(.5+(courseAvg-.5)*reliability);
 return {
  ability:Math.max(0,Math.min(15,ability)),
  form:Math.max(0,Math.min(10,form)),
  course:course===null?null:Math.max(0,Math.min(10,course)),
  recentCount:recent.length, abilityCount:abilityRuns.length,
  courseCount:matching.length,courseLabel
 };
}
function jraJockeyCompatibility(h){
 const jockey=String(h?.jockey||'').normalize('NFKC').replace(/\s/g,'').trim();
 if(!jockey)return null;
 const jockeyCname=String(h?.jockeyCname||'').trim();
 if(!jockeyCname)return {jockey,matchedCount:0,comparisonCount:0,delta:null,identityVerified:false};
 const runs=(Array.isArray(h.jraPastRuns)?h.jraPastRuns:[]).filter(run=>String(run.jockeyCname||'').trim()&&jraRunPerformance(run,false)!==null).slice(0,10);
 const same=runs.filter(run=>String(run.jockeyCname||'').trim()===jockeyCname);
 const others=runs.filter(run=>String(run.jockeyCname||'').trim()!==jockeyCname);
 if(same.length<2||others.length<2)return {jockey,matchedCount:same.length,comparisonCount:others.length,delta:null,identityVerified:true};
 const sameAverage=weightedRunAverage(same,false);
 const otherAverage=weightedRunAverage(others,false);
 return {jockey,matchedCount:same.length,comparisonCount:others.length,delta:sameAverage-otherAverage,identityVerified:true};
}
function jraBodyWeightHistory(h){
 const runs=(Array.isArray(h.jraPastRuns)?h.jraPastRuns:[]).filter(run=>Number.isFinite(Number(run.bodyWeight))&&Number(run.bodyWeight)>0).slice(0,5);
 if(!runs.length)return null;
 const latest=Number(runs[0].bodyWeight),previous=runs.length>1?Number(runs[1].bodyWeight):null;
 return {latest,previous,delta:previous===null?null:latest-previous,count:runs.length,date:runs[0].date||''};
}
function jraGoingHistory(h){
 const recent=(Array.isArray(h.jraPastRuns)?h.jraPastRuns:[]).slice(0,10);
 const runs=recent.filter(run=>['芝','ダート'].includes(run.surface)&&jraRunPerformance(run,false)!==null);
 const goingOf=value=>{
  const text=String(value||'').replace(/\s/g,'');
  if(text.includes('不良'))return '不良';
  if(text.includes('稍'))return '稍重';
  if(text.includes('重'))return '重';
  if(text.includes('良'))return '良';
  return '';
 };
 const groups=[];
 for(const surface of ['芝','ダート']){
  const surfaceRuns=runs.filter(run=>run.surface===surface);
  if(!surfaceRuns.length)continue;
  const baseline=surfaceRuns.reduce((sum,run)=>sum+jraRunPerformance(run,false),0)/surfaceRuns.length;
  for(const going of ['良','稍重','重','不良']){
   const matching=surfaceRuns.filter(run=>goingOf(run.going)===going);
   if(!matching.length)continue;
   const average=matching.reduce((sum,run)=>sum+jraRunPerformance(run,false),0)/matching.length;
   groups.push({surface,going,count:matching.length,average,baseline,surfaceCount:surfaceRuns.length,delta:matching.length>=2?average-baseline:null});
  }
 }
 return groups;
}
function autoGoingFitAssessment(h,surface,going){
 if(!['芝','ダート'].includes(surface)||!['良','稍重','重','不良'].includes(going))return null;
 const group=jraGoingHistory(h).find(item=>item.surface===surface&&item.going===going);
 if(!group||group.count<2||group.surfaceCount<4||group.delta===null)return null;
 const confidence=(group.count/(group.count+2))*Math.min(1,group.surfaceCount/5);
 const value=Math.max(-0.8,Math.min(0.8,group.delta*4*confidence));
 return {value,count:group.count,surfaceCount:group.surfaceCount,delta:group.delta,average:group.average,baseline:group.baseline};
}
function effectiveHistoryField(h,key){
 const manual=Number(h[key]);
 const legacyManual=!h.manualScoreOverrides&&Number.isFinite(manual)&&manual>0&&manual!==defaultFieldValues[key];
 if(h.manualScoreOverrides?.[key]===true||legacyManual)return Number.isFinite(manual)?manual:0;
 const auto=jraHistoryScores(h);
 return auto&&Number.isFinite(auto[key])?auto[key]:(Number.isFinite(manual)?manual:0);
}
function rawAbility(h){return Math.max(0,Math.min(15,effectiveHistoryField(h,'ability')+classAdjustment(h)));}
function firstRecordedCornerRate(run){
 const cornerNumbers=Array.isArray(run?.cornerNumbers)?run.cornerNumbers:[];
 const positions=Array.isArray(run?.cornerPositions)?run.cornerPositions:[];
 const field=Number(run?.fieldSize);
 if(!cornerNumbers.length||cornerNumbers.length!==positions.length||!Number.isFinite(field)||field<=1)return null;
 const entries=cornerNumbers.map((number,index)=>({number:Number(number),position:Number(positions[index])}))
  .filter(entry=>Number.isInteger(entry.number)&&entry.number>=1&&entry.number<=4&&Number.isFinite(entry.position)&&entry.position>0&&entry.position<=field)
  .sort((a,b)=>a.number-b.number);
 return entries.length?entries[0].position/field:null;
}
function styleFromPositionRate(rate){
 if(rate<=0.15)return 'escape';
 if(rate<=0.35)return 'front';
 if(rate<=0.65)return 'stalker';
 return 'closer';
}
// 過去のコーナー通過順位を割合で集計。単一脚質に断定せず、過去傾向の分布として保持する。
function historicalStyleProfile(h){
 const runs=(Array.isArray(h.jraPastRuns)?h.jraPastRuns:[])
  .filter(run=>run.paceFetched===true&&firstRecordedCornerRate(run)!==null)
  .slice(0,5);
 if(runs.length>=3){
  const counts={escape:0,front:0,stalker:0,closer:0};
  runs.forEach(run=>counts[styleFromPositionRate(firstRecordedCornerRate(run))]++);
  const rates=Object.fromEntries(Object.entries(counts).map(([key,count])=>[key,count/runs.length]));
  return {rates,count:runs.length,source:'JRA過去走'};
 }
 const manual=h.runningStyle;
 if(manual&&manual!=='unknown'&&Object.hasOwn({escape:1,front:1,stalker:1,closer:1,自在:1},manual)){
  const rates={escape:0,front:0,stalker:0,closer:0};
  if(manual!=='自在')rates[manual]=1;
  return {rates,count:0,source:'手動入力',manual};
 }
 return null;
}
function inferredRunningStyle(h){
 const profile=historicalStyleProfile(h);
 if(!profile)return null;
 if(profile.manual==='自在')return '自在';
 return Object.entries(profile.rates).sort((a,b)=>b[1]-a[1])[0]?.[0]||null;
}
function jraPaceHistory(h){
 const surface=$('raceSurface')?.value||'';
 const distance=Number(String($('raceDistance')?.value||'').replace(/[^0-9]/g,''))||0;
 const runs=(Array.isArray(h.jraPastRuns)?h.jraPastRuns:[]).filter(run=>
  run.paceFetched===true&&Array.isArray(run.cornerPositions)&&run.cornerPositions.length>=2&&
  Array.isArray(run.cornerNumbers)&&run.cornerNumbers.length===run.cornerPositions.length&&
  run.cornerNumbers.every(number=>Number.isInteger(Number(number))&&Number(number)>=1&&Number(number)<=4)&&
  Array.isArray(run.lapTimes)&&run.lapTimes.length>=6&&run.lapTimes.every(value=>Number.isFinite(Number(value)))&&
  run.last3F!==null&&run.last3F!==undefined&&Number.isFinite(Number(run.last3F))&&
  Number(run.fieldSize)>1&&run.cornerPositions.every(position=>Number(position)>0&&Number(position)<=Number(run.fieldSize))
 );
 const sameSurface=surface?runs.filter(run=>run.surface===surface):runs;
 const tolerance=Math.max(200,distance*0.15);
 const closeDistance=distance?sameSurface.filter(run=>Number(run.distance)>0&&Math.abs(Number(run.distance)-distance)<=tolerance):sameSurface;
 const useCloseDistance=distance&&closeDistance.length>=2;
 const selected=(useCloseDistance?closeDistance:sameSurface).slice(0,5);
 if(selected.length<2)return null;
 const comparisonLabel=useCloseDistance?(surface?'同馬場・近距離':'近距離'):(surface?'同馬場':'直近JRA過去走');
 const values=selected.map(run=>{
  const laps=run.lapTimes.map(Number);
  const early3F=laps.slice(0,3).reduce((sum,value)=>sum+value,0);
  const late3F=laps.slice(-3).reduce((sum,value)=>sum+value,0);
  const orderedCorners=run.cornerNumbers.map((number,index)=>({number:Number(number),position:Number(run.cornerPositions[index])}))
   .filter(entry=>Number.isInteger(entry.number)&&entry.number>=1&&entry.number<=4&&Number.isFinite(entry.position))
   .sort((a,b)=>a.number-b.number);
  if(!orderedCorners.length)return null;
  const first=orderedCorners[0].position,last=orderedCorners.at(-1).position,field=Number(run.fieldSize);
  return {
   positionShift:(last-first)/field,
   closingDelta:Number(run.last3F)-late3F,
   paceShape:early3F-late3F
  };
 });
 const average=key=>values.reduce((sum,item)=>sum+item[key],0)/values.length;
 return {count:selected.length,comparisonLabel,positionShift:average('positionShift'),closingDelta:average('closingDelta'),paceShape:average('paceShape')};
}
function paceHistoryText(h){
 const p=jraPaceHistory(h);
 if(!p)return '過去の展開傾向：比較可能なJRAデータ不足（採点未反映）';
 const shift=Math.abs(p.positionShift)*100;
 const position=p.positionShift>0.05?'通過順位から後退傾向 '+shift.toFixed(0)+'%':p.positionShift< -0.05?'通過順位を上げる傾向 '+shift.toFixed(0)+'%':'位置維持傾向';
 const closing=p.closingDelta< -0.3?'上がり差 '+p.closingDelta.toFixed(1)+'秒（レース末尾3F比）':p.closingDelta>0.3?'上がり差 +'+p.closingDelta.toFixed(1)+'秒（レース末尾3F比）':'上がり差はレース末尾3Fと同水準';
 const shape=p.paceShape< -0.6?'レース前半3Fが速め':p.paceShape>0.6?'レース後半3Fが速め':'レース前後半3Fは同水準';
 return '過去展開傾向（'+p.comparisonLabel+' '+p.count+'走／参考）：'+position+'／'+closing+'／'+shape+'（採点未反映）';
}
function effectiveRunningStyle(h){
 const manual=h.runningStyle;
 return manual&&manual!=='unknown'?manual:inferredRunningStyle(h);
}
function paceCoverage(){
 const known=horses.filter(h=>historicalStyleProfile(h)).length;
 return {known,total:horses.length,ratio:horses.length?known/horses.length:0};
}
function expectedStyleCounts(){
 const counts={escape:0,front:0,stalker:0,closer:0};
 horses.forEach(h=>{
  const profile=historicalStyleProfile(h);
  if(!profile)return;
  Object.keys(counts).forEach(style=>counts[style]+=profile.rates[style]||0);
 });
 return counts;
}
function currentScenario(){
 const coverage=paceCoverage();
 if(!coverage.known||coverage.ratio<0.5)return 'average';
 const counts=expectedStyleCounts(),escapes=counts.escape||0,fronts=counts.front||0;
 if(escapes>=3||(escapes>=2&&escapes+fronts>=5))return 'high';
 if(escapes<0.5&&escapes+fronts<=2)return 'slow';
 return 'average';
}
function paceAdjustment(h){
 const profile=historicalStyleProfile(h),coverage=paceCoverage();
 if(!profile||coverage.ratio<0.5)return 0;
 const expectedImpact=Object.entries(profile.rates).reduce((sum,[style,rate])=>sum+rate*paceImpact(style,currentScenario()),0);
 return expectedImpact*0.5*Math.min(1,coverage.ratio/0.75);
}
function effectivePace(h){
 const base=Number.isFinite(Number(h.pace))?Number(h.pace):5;
 return Math.max(0,Math.min(10,base+paceAdjustment(h)));
}
function currentTrackData(){
 const key=currentTrackKey();
 if(!key)return null;
 try{return JSON.parse(localStorage.getItem(TRACK_STORE_KEY)||'{}')[key]||null;}catch{return null;}
}
function trackFitAdjustment(h){
 const track=currentTrackData(),surface=$('raceSurface')?.value;
 if(!track||!['芝','ダート'].includes(surface)||!h.trackFit)return 0;
 const going=surface==='芝'?track.turf:track.dirt;
 if(!going)return 0;
 const adjustments={strong:1.5,slightGood:0.75,neutral:0,slightPoor:-0.75,poor:-1.5};
 return adjustments[h.trackFit]??0;
}
// 手動指定を最優先し、未指定時のみJRA過去成績から同一馬場の適性を補助評価する。
function goingFitAdjustment(h){
 const track=currentTrackData(),surface=$('raceSurface')?.value;
 if(!track||!['芝','ダート'].includes(surface))return 0;
 const going=surface==='芝'?track.turf:track.dirt;
 if(!going)return 0;
 const scores={
  firm:{'良':0.8,'稍重':0.2,'重':-0.5,'不良':-0.8},
  intermediate:{'良':0.1,'稍重':0.8,'重':0.2,'不良':-0.4},
  wet:{'良':-0.6,'稍重':0.2,'重':0.8,'不良':0.8}
 };
 if(h.goingFit&&h.goingFit!=='unknown')return scores[h.goingFit]?.[going]??0;
 return autoGoingFitAssessment(h,surface,going)?.value??0;
}
function effectiveDraw(h){
 return Math.max(0,Math.min(10,(Number(h.draw)||0)+trackFitAdjustment(h)+goingFitAdjustment(h)));
}
function rawScore(h){
 return rawAbility(h)+['course','form'].reduce((sum,key)=>sum+Math.max(0,effectiveHistoryField(h,key)),0)+['condition','jockeyScore','bias'].reduce((sum,key)=>sum+Math.max(0,Number(h[key])||0),0)+effectiveDraw(h)+effectivePace(h);
}
function jraRatingAssessment(h){
 if(h?.ratingSource==='JRA公式プレレーティング'){
  const rating=Number(h.rating);
  if(Number.isFinite(rating)&&rating>0)return {rating,source:'JRA公式プレレーティング',date:'',raceName:''};
 }
 // JRA公式プロフィールの各過去走に掲載されたRtから、対象レース当日より前の最高値を採用。
 // プロフィール上部の年間レーティングは対象レース後の値を含み得るため使用しない。
 const raceDate=$('raceDate')?.value||'';
 const dateKey=value=>{
  const text=String(value||'').trim();
  const match=text.match(/^(?:([0-9]{4})-([0-9]{2})-([0-9]{2})|([0-9]{4})年([0-9]{1,2})月([0-9]{1,2})日)/);
  return match?Number(match[1]||match[4])*10000+Number(match[2]||match[5])*100+Number(match[3]||match[6]):0;
 };
 const cutoff=dateKey(raceDate);
 if(!cutoff)return null;
 const prior=(Array.isArray(h?.jraPastRuns)?h.jraPastRuns:[])
  .filter(run=>{const date=dateKey(run?.date);return date>0&&date<cutoff;})
  .filter(run=>Number.isFinite(Number(run.rating))&&Number(run.rating)>0)
  .sort((a,b)=>Number(b.rating)-Number(a.rating));
 if(!prior.length)return null;
 const best=prior[0];
 return {rating:Number(best.rating),source:'JRA公式過去走Rt',date:String(best.date||''),raceName:String(best.raceName||'')};
}
function ratingPoints(h){const assessment=jraRatingAssessment(h);if(!assessment)return null;return Math.max(0,Math.min(15,(assessment.rating-80)*0.375));}
// UMA独自評価85点に、確認済みJRA公式レーティング換算点（最大15点）を加算する。
// レーティング未確認時は独自評価のみを暫定点として扱い、100点換算で水増ししない。
function ratingScoringEnabled(){return horses.length>0&&horses.every(h=>ratingPoints(h)!==null);}
function score(h){return rawScore(h)+(ratingScoringEnabled()?(ratingPoints(h)??0):0);}
function styleLabel(h){
 const profile=historicalStyleProfile(h);
 if(!profile)return '過去の脚質傾向：未確認（データ不足）';
 if(profile.source==='手動入力')return '脚質メモ：'+(profile.manual==='自在'?'自在':({escape:'逃げ',front:'先行',stalker:'差し',closer:'追込'})[profile.manual]||'未確認')+'（手動入力・過去傾向データ未取得）';
 const labels={escape:'逃げ',front:'先行',stalker:'差し',closer:'追込'};
 const dominant=Object.entries(profile.rates).sort((a,b)=>b[1]-a[1])[0];
 const tendency=dominant&&dominant[1]>=0.6?labels[dominant[0]]+'傾向':dominant?labels[dominant[0]]+'が比較的多い':'脚質に幅あり';
 const distribution=Object.entries(profile.rates).map(([key,rate])=>labels[key]+Math.round(rate*100)+'%').join('・');
 return '過去の脚質傾向：'+tendency+'（'+distribution+'／'+profile.count+'走・判断材料）';
}
function markFor(i){return ['◎','○','▲','☆','△'][i]||'・';}
function persist(){
 const payload=JSON.stringify(horses);
 try{localStorage.setItem('uma_horses',payload);}
 catch(error){
  // Keep the user's race card and verified horse histories ahead of optional backtest caches.
  ['uma_margin_backtest_archive_v1','uma_jra_race_data_cache_v1','uma_jra_race_field_cache_v1'].forEach(key=>{
   try{localStorage.removeItem(key);}catch{}
  });
  localStorage.setItem('uma_horses',payload);
 }
 render();
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function recordLabel(h){
 const all=[...(recordOptions['重賞']||[]),...(recordOptions['平場']||[])];
 if(h.classRecord&&h.classRecord!=='unknown'){
  const manual=all.find(x=>x[0]===h.classRecord);
  if(manual)return manual[1]+'（手動設定）';
 }
 const inferred=autoClassRecord(h);
 if(!inferred)return '未確認（補正なし）';
 const label=all.find(x=>x[0]===inferred.key)?.[1]||'自動評価';
 return label+'（JRA過去成績から自動・'+inferred.count+'走確認）';
}
function renderFactorOverview(){
 const el=$('factorOverview');if(!el)return;
 const profiles=horses.filter(h=>Array.isArray(h.jraPastRuns)&&h.jraPastRuns.length);
 const rated=horses.filter(h=>ratingPoints(h)!==null).length;
 const marginRuns=horses.reduce((sum,h)=>sum+(Array.isArray(h.jraPastRuns)?h.jraPastRuns.filter(r=>r.marginFetched===true).length:0),0);
 const paceRuns=horses.reduce((sum,h)=>sum+(Array.isArray(h.jraPastRuns)?h.jraPastRuns.filter(r=>r.paceFetched===true).length:0),0);
 const styleHorses=horses.filter(h=>historicalStyleProfile(h)?.source==='JRA過去走').length;
 const jockeyIdentityHorses=horses.filter(h=>String(h.jockeyCname||'').trim()).length;
 const jockeySamples=horses.filter(h=>jraJockeyCompatibility(h)?.delta!==null).length;
 const track=currentTrackData(),surface=$('raceSurface')?.value||'';
 const going=track?(surface==='芝'?track.turf:surface==='ダート'?track.dirt:''):'';
 const trackLine=track
  ? '当日馬場：'+(surface||'芝/ダート未設定')+' '+(going||'未確認')+'／天候 '+(track.weather||'未確認')+'／含水率 '+(track.moisture?'取得済み':'未取得')+'／クッション値 '+(track.cushionValue??'未取得')+'（含水率・クッション値は馬ごとの加点には未使用）'
  : '当日馬場：この開催日のJRA公式データ未登録';
 el.innerHTML='<b>現在、予想評価に反映しているファクター</b>'+
  '<p>JRA過去成績：'+profiles.length+'/'+horses.length+'頭（能力・近走・コース適性を自動評価。確認できた着差データを過去成績指数に含む）</p>'+
  '<p>着差データ：'+marginRuns+'走／コーナー・ラップ等：'+paceRuns+'走／過去脚質傾向：'+styleHorses+'/'+horses.length+'頭</p>'+
  '<p>JRAレーティング：'+rated+'/'+horses.length+'頭（全頭確認できた場合のみ総合評価に最大15点加算。未確認馬がいる場合は全頭とも参考表示・採点未反映）</p>'+
  '<p>現騎手とのJRA過去成績比較：'+jockeySamples+'/'+horses.length+'頭（JRA公式騎手ID取得 '+jockeyIdentityHorses+'/'+horses.length+'頭。各騎手2走以上＋他騎手比較2走以上を確認できた場合のみ参考表示・採点未反映）</p>'+
  '<p>'+trackLine+'</p>'+
  '<p>馬場適性・馬場タイプ：各馬の確認済み入力がある場合のみ、当日の芝/ダート状態と照合して既存点数枠内で補正。</p>'+
  '<p class="muted">未反映・参考表示：馬場別過去成績の自動加点、含水率/クッション値による馬別加点、内外/前後バイアス自動判定、調教時計、当日馬体重、騎手相性、輸送/ローテ、厩舎コメント、不利/ロスの自動補正、オッズ期待値。未確認データは推測で補いません。</p>';
}
function render(){
 $('horseCount').textContent=horses.length+'頭';
 renderFactorOverview();
 if(!horses.length){$('horseList').innerHTML='<p class="muted">まだ馬が登録されていません。</p>';$('keyHorse').innerHTML='<option value="">自動選択（最高評価）</option>';return;}
 const sorted=[...horses].sort((a,b)=>score(b)-score(a));
 $('horseList').innerHTML=sorted.map((h,i)=>{
  const rp=ratingPoints(h),raw=rawScore(h),adj=classAdjustment(h),pAdj=paceAdjustment(h),pEff=effectivePace(h),tAdj=trackFitAdjustment(h),gAdj=goingFitAdjustment(h),track=currentTrackData(),surface=$('raceSurface')?.value,going=track?(surface==='芝'?track.turf:surface==='ダート'?track.dirt:''):'',autoGoing=autoGoingFitAssessment(h,surface,going),fitLabels={strong:'得意',slightGood:'やや得意',neutral:'普通',slightPoor:'やや苦手',poor:'苦手'},goingFitLabels={firm:'良馬場型',intermediate:'稍重型',wet:'重・不良型'};
  const ratingInfo=jraRatingAssessment(h);
  const ratingEnabled=ratingScoringEnabled();
  const ratingText=rp===null?'未確認':`${esc(ratingInfo.rating)}（+${rp.toFixed(1)}点／${ratingEnabled?'採点反映':'参考・採点未反映'}・${esc(ratingInfo.source)}${ratingInfo.date?'／'+esc(ratingInfo.date):''}）`;
  const totalText=!ratingEnabled?`${score(h).toFixed(1)}点/85（JRAレーティングは参考・採点未反映）`:`${score(h).toFixed(1)}点/100（UMA独自85点＋JRAレーティング${rp.toFixed(1)}点）`;
  return `<div class="horse"><div class="horse-top"><div><span class="pill">${markFor(i)} ${i===0?'暫定1位':`評価${i+1}位`}</span> <span class="horse-name">${esc(h.no)}番 ${esc(h.name)}</span></div><span class="score">${score(h).toFixed(1)}点</span></div><div class="muted">騎手：${esc(h.jockey||'未入力')}</div><div class="muted">JRA公式レーティング：${ratingText}</div>${(()=>{const auto=jraHistoryScores(h);return auto?'<div class="muted">中央・地方共通分析：能力 '+auto.ability.toFixed(1)+'/15・近走 '+auto.form.toFixed(1)+'/10・'+auto.courseLabel+'適性 '+(auto.course===null?'未算出':auto.course.toFixed(1)+'/10')+'（近走'+auto.recentCount+'走・適性対象'+auto.courseCount+'走）</div>':''})()}${h.jraPastRuns&&h.jraPastRuns.length?'<div class="muted">JRA過去成績：'+h.jraPastRuns.length+'走取得（直近：'+esc(h.jraPastRuns[0].date||"")+' '+esc(h.jraPastRuns[0].venue||"")+' '+esc(h.jraPastRuns[0].distance||"")+'m・'+esc(h.jraPastRuns[0].finish||"")+'着）</div>'+(function(){const groups=jraGoingHistory(h);return groups.length?'<div class="muted">直近10走の馬場別傾向（平均指数・参考／採点未反映）：'+groups.map(g=>g.surface+' '+g.going+' '+g.count+'走 '+g.average.toFixed(2)+(g.delta===null?'（参考値）':'（同馬場平均差 '+(g.delta>=0?'+':'')+g.delta.toFixed(2)+'）')).join('／')+'</div>':''})() : ""}<div class="muted">過去の馬体重：${(()=>{const w=jraBodyWeightHistory(h);if(!w)return "JRA公式データ未確認";return w.latest+"kg"+(w.delta===null?"（比較対象なし）":"（前走比 "+(w.delta>0?"+":"")+w.delta+"kg）")+"／直近"+w.count+"走から確認";})()}</div><div class="muted">現騎手との過去成績：${(()=>{const j=jraJockeyCompatibility(h);if(!j)return "未確認";if(!j.identityVerified)return esc(j.jockey)+"（JRA公式騎手ID未確認・推測照合なし／採点未反映）";return esc(j.jockey)+" "+j.matchedCount+"走／他騎手 "+j.comparisonCount+"走"+(j.delta===null?"（比較データ不足・採点未反映）":"（成績指数差 "+(j.delta>=0?"+":"")+j.delta.toFixed(2)+"・参考値／採点未反映）");})()}</div><div class="muted">クラス実績：${esc(recordLabel(h))}（補正 ${adj>0?'+':''}${adj.toFixed(1)}点）</div><div class="muted">脚質：${esc(styleLabel(h))}</div><div class="muted">馬場適性：${esc(fitLabels[h.trackFit]||'未確認')}（当日条件への総合評価／補正 ${tAdj>0?'+':''}${tAdj.toFixed(1)}点）・馬場タイプ：${esc((h.goingFit&&h.goingFit!=='unknown'?(goingFitLabels[h.goingFit]||'手動設定'):(autoGoing?'自動評価（JRA過去成績・'+autoGoing.count+'走）':'未確認')))}（${surface&&going?surface+' '+going:'対象馬場未設定'}／補正 ${gAdj>0?'+':''}${gAdj.toFixed(1)}点、合計は枠順・馬場適性10点枠内）</div><div class="muted">展開反映：展開・脚質 ${pEff.toFixed(1)}/10（補正 ${pAdj>0?'+':''}${pAdj.toFixed(1)}点・${({slow:'スロー',average:'平均',high:'ハイ'})[currentScenario()]}想定）</div><div class="muted">${esc(paceHistoryText(h))}</div><div class="muted">UMA独自評価：${raw.toFixed(1)}点/85 · 総合評価：${totalText}</div><div class="actions"><button class="btn secondary" onclick="editHorse('${h.id}')">編集</button><button class="btn secondary" onclick="deleteHorse('${h.id}')">削除</button></div></div>`;
 }).join('');
 $('keyHorse').innerHTML='<option value="">自動選択（最高評価）</option>'+sorted.map(h=>`<option value="${h.id}">${esc(h.no)}番 ${esc(h.name)}</option>`).join('');
}
function clearForm(){
 ['horseNo','horseName','jockey','rating'].forEach(id=>$(id).value='');
 $('runningStyle').value='unknown';
 $('trackFit').value='';
 $('goingFit').value='';
 $('classRecord').value='';
 fields.forEach(k=>$(k).value=defaultFieldValues[k]);
 manuallyEditedFields.clear();
 $('addHorse').textContent='馬を登録する';$('addHorse').dataset.edit='';
}
$('raceType').onchange=()=>{updateClassOptions();};
$('addHorse').onclick=()=>{
 const no=$('horseNo').value,name=$('horseName').value.trim();
 if(!no||!name){alert('馬番と馬名を入力してください。');return;}
 const id=$('addHorse').dataset.edit||String(Date.now());
 const existing=horses.find(x=>x.id===id);
 const nextRating=$('rating').value;const h={...(existing||{}),id,no,name,jockey:$('jockey').value,rating:nextRating,ratingSource:existing&&String(existing.rating??'')===String(nextRating)?(existing.ratingSource||''):'',classRecord:$('classRecord').value,runningStyle:$('runningStyle').value,trackFit:$('trackFit').value,goingFit:$('goingFit').value};
 const manualScoreOverrides={...(existing?.manualScoreOverrides||{})};
 if(existing&&!existing.manualScoreOverrides){
  fields.forEach(k=>{const value=Number(existing[k]);if(Number.isFinite(value)&&value>0&&value!==defaultFieldValues[k])manualScoreOverrides[k]=true;});
 }
 fields.forEach(k=>{
  h[k]=Number($(k).value)||0;
  if(manuallyEditedFields.has(k))manualScoreOverrides[k]=true;
 });
 h.manualScoreOverrides=manualScoreOverrides;
 const ix=horses.findIndex(x=>x.id===h.id);if(ix>=0)horses[ix]=h;else horses.push(h);
 persist();clearForm();
};
window.editHorse=id=>{
 const h=horses.find(x=>x.id===id);if(!h)return;
 manuallyEditedFields.clear();
 $('horseNo').value=h.no;$('horseName').value=h.name;$('jockey').value=h.jockey;$('rating').value=h.rating||'';$('runningStyle').value=h.runningStyle||'unknown';$('trackFit').value=h.trackFit||'';$('goingFit').value=h.goingFit||'';
 fields.forEach(k=>$(k).value=h[k]??0);
 $('classRecord').value=h.classRecord||'';
 $('addHorse').dataset.edit=id;$('addHorse').textContent='変更を保存';
 window.scrollTo({top:0,behavior:'smooth'});
};
window.deleteHorse=id=>{if(confirm('この馬を削除しますか？')){horses=horses.filter(h=>h.id!==id);persist();}};
$('clearHorse').onclick=clearForm;
$('clearAll').onclick=()=>{if(confirm('登録馬をすべて削除しますか？')){horses=[];persist();}};
function currentRaceFormData(){
 return {
  date:$('raceDate').value,venue:$('venue').value,no:$('raceNo').value,
  name:$('raceName').value,type:$('raceType').value,raceClass:$('raceClass').value,
  surface:$('raceSurface').value,distance:$('raceDistance')?.value||'',
  startTime:$('raceStartTime')?.value||'',fieldSize:$('raceFieldSize')?.value||''
 };
}
$('saveRace').onclick=()=>{
 const race={...currentRaceFormData(),raceId:window.umaRaceInfo?.raceId||'',source:window.umaRaceInfo?.source||''};
 localStorage.setItem('uma_race',JSON.stringify(race));alert('レース情報を端末内に保存しました。');
};
const savedRace=readStoredJson('uma_race',{});
const race=savedRace&&typeof savedRace==='object'&&!Array.isArray(savedRace)?savedRace:{};
$('raceDate').value=race.date||'';$('venue').value=race.venue||'';$('raceNo').value=race.no||'';$('raceName').value=race.name||'';$('raceType').value=race.type||'';$('raceSurface').value=race.surface||'';
if($('raceDistance'))$('raceDistance').value=race.distance||'';
if($('raceStartTime'))$('raceStartTime').value=race.startTime||'';
if($('raceFieldSize'))$('raceFieldSize').value=race.fieldSize?(/^\d+頭*$/.test(String(race.fieldSize))?String(race.fieldSize).replace(/頭+$/,'')+'頭':race.fieldSize):'';
window.umaRaceInfo=race.raceId?{raceId:race.raceId,source:race.source||''}:null;
updateClassOptions(race.raceClass||'');
$('importEntries').onclick=()=>{
 const source=$('entryText').value.trim();
 if(!source){alert('馬番・馬名・騎手の3列を入力してください。');return;}
 const rows=source.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
 const parsed=[],errors=[],seen=new Map();
 rows.forEach((line,index)=>{
  const cols=line.split(/\t|,/).map(x=>x.trim());
  if(/^(馬番|番号|枠番)$/i.test(cols[0]||''))return;
  const no=(cols[0]||'').replace(/番$/,'').trim();
  const name=cols[1]||'',jockey=cols[2]||'';
  if(!/^([1-9]|1[0-8])$/.test(no)||!name||!jockey||cols.length<3){
   errors.push((index+1)+'行目：馬番・馬名・騎手の3列を確認してください');
   return;
  }
  if(seen.has(no)){
   errors.push((index+1)+'行目：馬番'+no+'が重複しています');
   return;
  }
  seen.set(no,name);
  parsed.push({no,name,jockey});
 });
 if(errors.length){
  $('importResult').textContent='登録を中止しました。入力を修正してください。 '+errors.slice(0,5).join('／');
  alert('入力内容に不備があるため、今回は登録していません。結果欄のエラーを確認してください。');
  return;
 }
 if(!parsed.length){alert('有効な行がありません。1行ずつ「馬番\t馬名\t騎手」の順で入力してください。');return;}
 const conflicts=parsed.filter(item=>horses.some(h=>String(h.no)===item.no&&h.name!==item.name));
 if(conflicts.length){
  $('importResult').textContent='登録を中止しました。既存データと馬番が重複：'+conflicts.map(x=>x.no+'番').join('、');
  alert('既存の登録馬と馬番が重複しています。既存データを確認してください。');
  return;
 }
 let added=0,updated=0;
 for(const item of parsed){
  const old=horses.find(x=>String(x.no)===item.no&&x.name===item.name);
  if(old){old.jockey=item.jockey;updated++;}
  else{
   horses.push({id:String(Date.now())+'-'+item.no+'-'+added,no:item.no,name:item.name,jockey:item.jockey,rating:'',classRecord:'unknown',runningStyle:'unknown',manualScoreOverrides:{},ability:0,course:0,form:0,pace:5,condition:0,jockeyScore:0,draw:0,bias:0});
   added++;
  }
 }
 persist();
 $('importResult').textContent=parsed.length+'頭を登録：新規 '+added+'頭、既存更新 '+updated+'頭。脚質・レーティング・評価点は未確認です。';
 $('entryText').value='';
};
let umaPreviewUrl = null;
$('imageInput').onchange=e=>{
 const f=e.target.files[0];
 if(umaPreviewUrl){URL.revokeObjectURL(umaPreviewUrl);umaPreviewUrl=null;}
 if(!f){$('imagePreview').textContent='画像が選択されていません。';return;}
 if(!f.type.startsWith('image/')){$('imagePreview').textContent='画像ファイルを選択してください。';e.target.value='';return;}
 if(f.size>15*1024*1024){$('imagePreview').textContent='画像サイズは15MB以下にしてください。';e.target.value='';return;}
 umaPreviewUrl=URL.createObjectURL(f);
 $('imagePreview').innerHTML=`<img src="${umaPreviewUrl}" alt="出馬表プレビュー" style="display:block;width:100%;max-height:520px;object-fit:contain;border-radius:9px"><div class="muted">${esc(f.name)}（${(f.size/1024/1024).toFixed(1)}MB・画像プレビュー）</div>`;
};

function paceImpact(style,scenario){
 const map={slow:{escape:2,front:2,stalker:-1,closer:-2,自在:0},average:{escape:0,front:1,stalker:1,closer:0,自在:1},high:{escape:-2,front:-1,stalker:2,closer:2,自在:0}};
 return (map[scenario]||{})[style]??0;
}
function impactText(n){return n>=2?'有利':n===1?'やや有利':n===0?'中立':n===-1?'やや不利':'不利';}
$('runSimulation').onclick=()=>{
  if(!horses.length){$('paceResult').innerHTML='先に馬を登録してください。';return;}
  const profileOf=h=>historicalStyleProfile(h);
  const known=horses.filter(h=>profileOf(h));
  if(!known.length){$('paceResult').innerHTML='過去のコーナー通過順位データが不足しています。JRA公式の過去成績を取得してください。';return;}
  const counts=expectedStyleCounts(),escapes=counts.escape,fronts=counts.front;
  const likely=currentScenario(),coverage=paceCoverage();
  const inferredCount=known.filter(h=>profileOf(h).source==='JRA過去走').length;
  let reason='';
  if(coverage.ratio<0.5)reason='脚質情報が半数未満のため、中心ペースの判定と採点補正は停止しています。未確認馬の脚質を補ってください。';
  else if(likely==='high')reason='逃げ馬が複数おり、先行争いも激しくなる可能性があります。';
  else if(likely==='slow')reason='逃げ馬が見当たらず、前に行く馬も少ないため落ち着く可能性があります。';
  else reason='逃げ・先行の構成から、極端なペースにはなりにくい想定です。';
  const names={slow:'スローペース',average:'平均ペース',high:'ハイペース'};
  const scenarios=['slow','average','high'];
  let out='<div class="info"><b>想定ペース：'+names[likely]+'</b><br>逃げ '+escapes+'頭／先行 '+fronts+'頭／脚質確認 '+coverage.known+'/'+coverage.total+'頭（過去走からの推定 '+inferredCount+'頭）<br>'+reason+'</div>';
  out+=scenarios.map(sc=>{
   const impactFor=h=>Object.entries(profileOf(h).rates).reduce((sum,[style,rate])=>sum+rate*paceImpact(style,sc),0);
   const sorted=[...known].sort((a,b)=>impactFor(b)-impactFor(a));
   const isLikely=sc===likely?'（今回の中心想定）':'';
   return '<div style="margin-top:12px"><b>'+names[sc]+isLikely+'</b>'+sorted.map(h=>'<div class="muted" style="padding:4px 0;border-bottom:1px solid var(--line)">'+esc(h.no)+'番 '+esc(h.name)+'（'+esc(styleLabel(h))+'）：'+impactText(Math.round(impactFor(h)))+'／傾向分布からの参考評価</div>').join('')+'</div>';
  }).join('');
  out+='<p class="muted" style="margin-top:10px">※過去のJRA公式コーナー通過順位から直近5走（3走以上）の逃げ・先行・差し・追込の割合を集計し、脚質を一つに断定しません。割合は今回の脚質を保証するものではなく判断材料です。脚質確認率が50%未満の場合はペース判定と採点補正を停止します。展開評価は既存の「展開・脚質」10点枠内だけに最大±1.0点で反映し、二重加算しません。</p>';
  $('paceResult').innerHTML=out;
};

function combos(arr){const out=[];for(let i=0;i<arr.length;i++)for(let j=i+1;j<arr.length;j++)out.push([arr[i],arr[j]]);return out;}
let lastTicketNumbers=[];
let lastTicketRaceKey='';
let trifectaOddsState=null;
function currentOddsRaceKey(){
 const race=currentRaceFormData();
 return [race.date,race.venue,race.no].join('|');
}
const TRIFECTA_ODDS_ARCHIVE_KEY='uma_trifecta_odds_archive_v1';
const TRIFECTA_ODDS_ARCHIVE_MAX_RACES=20;
const TRIFECTA_ODDS_ARCHIVE_MAX_SNAPSHOTS=2;
function readTrifectaOddsArchive(){
 const value=readStoredJson(TRIFECTA_ODDS_ARCHIVE_KEY,{version:1,races:[]});
 return value&&Array.isArray(value.races)?value:{version:1,races:[]};
}
function currentHorseScoreSnapshot(){
 return horses.map(h=>({no:String(h.no),name:String(h.name||''),score:Number(score(h).toFixed(2)),rawScore:Number(rawScore(h).toFixed(2)),profileCname:String(h.jraProfileCname||'')}));
}
function archiveTrifectaOddsSnapshot(){
 if(!trifectaOddsState||!Array.isArray(trifectaOddsState.combinations))return false;
 const archive=readTrifectaOddsArchive();
 let race=archive.races.find(item=>item.key===trifectaOddsState.key);
 if(!race){
  race={key:trifectaOddsState.key,date:trifectaOddsState.date||trifectaOddsState.key.split('|')[0],venue:trifectaOddsState.venue||trifectaOddsState.key.split('|')[1],raceNo:trifectaOddsState.raceNo||trifectaOddsState.key.split('|')[2],raceName:trifectaOddsState.raceName||'',snapshots:[]};
  archive.races.push(race);
 }
 if(trifectaOddsState.raceName)race.raceName=trifectaOddsState.raceName;
 const snapshot={
  fetchedAt:trifectaOddsState.fetchedAt||new Date().toISOString(),
  fieldSize:Number(trifectaOddsState.fieldSize||0),
  combinations:trifectaOddsState.combinations.map(item=>({numbers:item.numbers.map(Number),odds:Number(item.odds)})).filter(item=>item.numbers.length===3&&Number.isFinite(item.odds)&&item.odds>0),
  horseScores:currentHorseScoreSnapshot(),
  ticket:lastTicketRaceKey===trifectaOddsState.key?{combinations:lastTicketNumbers.map(numbers=>numbers.slice()),unit:Number($('unit')?.value||100)}:null
 };
 const existing=race.snapshots.findIndex(item=>item.fetchedAt===snapshot.fetchedAt);
 if(existing>=0)race.snapshots[existing]=snapshot;else race.snapshots.push(snapshot);
 race.snapshots.sort((a,b)=>String(a.fetchedAt).localeCompare(String(b.fetchedAt)));
 if(race.snapshots.length>TRIFECTA_ODDS_ARCHIVE_MAX_SNAPSHOTS){
  race.snapshots=[race.snapshots[0],race.snapshots[race.snapshots.length-1]];
 }
 archive.races.sort((a,b)=>String(a.snapshots.at(-1)?.fetchedAt||'').localeCompare(String(b.snapshots.at(-1)?.fetchedAt||'')));
 archive.races=archive.races.slice(-TRIFECTA_ODDS_ARCHIVE_MAX_RACES);
 try{localStorage.setItem(TRIFECTA_ODDS_ARCHIVE_KEY,JSON.stringify(archive));return true;}catch(error){return false;}
}
function attachTicketToTrifectaOddsArchive(){
 if(!lastTicketNumbers.length||!lastTicketRaceKey)return false;
 const archive=readTrifectaOddsArchive();
 const race=archive.races.find(item=>item.key===lastTicketRaceKey);
 const snapshot=race?.snapshots?.at(-1);
 if(!snapshot)return false;
 snapshot.ticket={combinations:lastTicketNumbers.map(numbers=>numbers.slice()),unit:Number($('unit')?.value||100)};
 snapshot.horseScores=currentHorseScoreSnapshot();
 try{localStorage.setItem(TRIFECTA_ODDS_ARCHIVE_KEY,JSON.stringify(archive));return true;}catch(error){return false;}
}
function downloadTrifectaOddsArchive(){
 const archive=readTrifectaOddsArchive();
 const blob=new Blob([JSON.stringify(archive,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;link.download='uma-trifecta-odds-archive.json';
 document.body.appendChild(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function normalizeTrifectaOddsArchive(value){
 if(value===undefined||value===null)return {version:1,races:[]};
 if(!value||typeof value!=='object'||Array.isArray(value)||!Array.isArray(value.races))throw new Error('三連複オッズ履歴の形式が正しくありません。');
 if(value.races.length>TRIFECTA_ODDS_ARCHIVE_MAX_RACES)throw new Error('三連複オッズ履歴の保存レース数が上限を超えています。');
 for(const race of value.races){
  if(!race||typeof race!=='object'||typeof race.key!=='string'||!Array.isArray(race.snapshots)||race.snapshots.length>TRIFECTA_ODDS_ARCHIVE_MAX_SNAPSHOTS)throw new Error('三連複オッズ履歴に不正なレース情報があります。');
  for(const snapshot of race.snapshots){
   if(!snapshot||typeof snapshot!=='object'||!Array.isArray(snapshot.combinations)||!Array.isArray(snapshot.horseScores))throw new Error('三連複オッズ履歴に不正な取得データがあります。');
   if(snapshot.combinations.some(item=>!item||!Array.isArray(item.numbers)||item.numbers.length!==3||!Number.isFinite(Number(item.odds))||Number(item.odds)<=0))throw new Error('三連複オッズ履歴の組合せデータが正しくありません。');
  }
 }
 return {version:1,races:value.races};
}
function applyTrifectaRaceResult(race,winningCombinations,recordedAt){
 if(!race||!Array.isArray(race.snapshots))throw new Error('対象レースのオッズ履歴がありません。');
 if(!Array.isArray(winningCombinations)||!winningCombinations.length)throw new Error('的中組番と払戻を1組以上入力してください。');
 const fieldSize=Number(race.snapshots.find(item=>Number(item.fieldSize)>0)?.fieldSize||0);
 const normalized=winningCombinations.map(item=>{
  const numbers=(item.numbers||[]).map(Number).sort((a,b)=>a-b);
  const payout=Number(item.payoutPer100);
  if(numbers.length!==3||new Set(numbers).size!==3||numbers.some(n=>!Number.isInteger(n)||n<1||(fieldSize&&n>fieldSize)))throw new Error('各的中組番は出走頭数の範囲内で異なる馬番3つを指定してください。');
  if(!Number.isInteger(payout)||payout<=0)throw new Error('各組番の確定払戻は100円あたりの正の整数で入力してください。');
  return {numbers,payoutPer100:payout};
 });
 const keys=normalized.map(item=>item.numbers.join('-'));
 if(new Set(keys).size!==keys.length)throw new Error('同じ的中組番が重複しています。');
 race.result={winningCombinations:normalized,winningNumbers:normalized[0].numbers,payoutPer100:normalized[0].payoutPer100,recordedAt:recordedAt||new Date().toISOString(),source:'JRA公式結果を確認して手入力'};
 race.snapshots.forEach(snapshot=>{
  const odds=normalized.map(item=>({
   numbers:item.numbers,
   odds:(snapshot.combinations||[]).find(combo=>combo.numbers.slice().sort((a,b)=>a-b).join('-')===item.numbers.join('-'))?.odds??null
  }));
  const ticket=snapshot.ticket;
  if(!ticket||!Array.isArray(ticket.combinations)){
   snapshot.resultEvaluation={winningOdds:odds,ticketHit:null,stake:null,payout:null,returnRate:null};
   return;
  }
  const ticketKeys=new Set(ticket.combinations.map(combo=>combo.slice().sort((a,b)=>a-b).join('-')));
  const hits=normalized.filter(item=>ticketKeys.has(item.numbers.join('-')));
  const unit=Number(ticket.unit)||100;
  const stake=ticket.combinations.length*unit;
  const returned=hits.reduce((sum,item)=>sum+item.payoutPer100*unit/100,0);
  snapshot.resultEvaluation={winningOdds:odds,ticketHit:hits.length>0,hitCombinations:hits.map(item=>item.numbers),stake,payout:returned,returnRate:stake>0?Number((returned/stake*100).toFixed(2)):0};
 });
 return {winningCombinations:normalized,snapshotCount:race.snapshots.length};
}
function trifectaPayoutEstimate(odds,stake=100){
 const value=Number(odds),amount=Number(stake);
 if(!Number.isFinite(value)||value<=0||!Number.isFinite(amount)||amount<=0)return null;
 return Math.round(value*amount);
}
function renderTrifectaArchiveSettlementPanel(){
 const archive=readTrifectaOddsArchive();
 if(!archive.races.length)return '<p class="muted">オッズ履歴がまだありません。オッズを取得すると、レース後に結果を記録できます。</p>';
 const selectedKey=archive.races.some(item=>item.key===currentOddsRaceKey())?currentOddsRaceKey():archive.races.at(-1).key;
 const options=archive.races.slice().reverse().map(item=>'<option value="'+esc(item.key)+'" '+(item.key===selectedKey?'selected':'')+'>'+esc(item.date)+' '+esc(item.venue)+' '+esc(item.raceNo)+(item.result?'（結果記録済み）':'')+'</option>').join('');
 const selected=archive.races.find(item=>item.key===selectedKey);
 const result=selected?.result;
 const evaluationRows=selected?.snapshots?.filter(snapshot=>snapshot.resultEvaluation).map(snapshot=>{
  const e=snapshot.resultEvaluation;
  const stamp=snapshot.fetchedAt?new Date(snapshot.fetchedAt).toLocaleString('ja-JP'):'取得時刻不明';
  const hit=e.ticketHit===null?'買い目未保存':e.ticketHit?'的中':'不的中';
  return '<tr><td>'+esc(stamp)+'</td><td style="text-align:right">'+(Array.isArray(e.winningOdds)?e.winningOdds.map(item=>item.odds===null?item.numbers.join('-')+'：—':item.numbers.join('-')+'：'+Number(item.odds).toLocaleString('ja-JP')+'倍').join('／'):(e.winningOdds===null?'—':Number(e.winningOdds).toLocaleString('ja-JP')+'倍'))+'</td><td>'+hit+'</td><td style="text-align:right">'+(e.stake===null?'—':Number(e.stake).toLocaleString('ja-JP')+'円')+'</td><td style="text-align:right">'+(e.payout===null?'—':Number(e.payout).toLocaleString('ja-JP')+'円')+'</td><td style="text-align:right">'+(e.returnRate===null?'—':Number(e.returnRate).toLocaleString('ja-JP')+'%')+'</td></tr>';
 }).join('')||'';
 const evaluationTable=evaluationRows?'<p><b>保存済み買い目の実績</b></p><div style="overflow-x:auto"><table><thead><tr><th>オッズ取得時刻</th><th>的中組オッズ</th><th>結果</th><th>投資</th><th>払戻</th><th>回収率</th></tr></thead><tbody>'+evaluationRows+'</tbody></table></div>':'';
 return '<div style="margin-top:14px;padding:12px;border:1px solid var(--line);border-radius:10px">'+
  '<b>レース結果の照合（確定後）</b>'+
  '<p class="muted">保存済みのオッズ履歴からレースを選択し、JRA公式の確定結果・払戻金を自動取得します。JRA公式で結果が公開される前は、時間をおいて再取得してください。</p>'+
  '<label for="trifectaArchiveRace">対象レース</label><select id="trifectaArchiveRace" style="width:100%;margin:5px 0 10px">'+options+'</select>'+
  '<button type="button" id="fetchJraTrifectaResult" class="secondary" style="margin-top:8px">JRA公式の確定結果を自動取得</button>'+
  '<button type="button" id="exportTrifectaOddsArchive" class="secondary" style="margin-top:8px">検証用オッズ履歴をJSON保存</button>'+
  '<p id="trifectaResultStatus" class="muted" aria-live="polite" style="margin:8px 0 0">'+(result?'自動取得済み：'+(result.winningCombinations||[{numbers:result.winningNumbers,payoutPer100:result.payoutPer100}]).map(item=>item.numbers.join('-')+'／'+Number(item.payoutPer100).toLocaleString('ja-JP')+'円').join('、')+'／各100円':'レース確定後に自動取得できます。')+'</p>'+evaluationTable+
  '</div>';
}
function wireTrifectaArchiveSettlementPanel(){
 const exportButton=$('exportTrifectaOddsArchive');
 if(exportButton)exportButton.onclick=downloadTrifectaOddsArchive;
 const resultButton=$('fetchJraTrifectaResult');
 if(resultButton)resultButton.onclick=fetchJraOfficialTrifectaResult;
 const raceSelect=$('trifectaArchiveRace');
 if(raceSelect)raceSelect.onchange=()=>{
  const archive=readTrifectaOddsArchive();
  const race=archive.races.find(item=>item.key===raceSelect.value);
  const status=$('trifectaResultStatus');
  if(status)status.textContent=race?.result?'自動取得済み：'+(race.result.winningCombinations||[{numbers:race.result.winningNumbers,payoutPer100:race.result.payoutPer100}]).map(item=>item.numbers.join('-')+'／'+Number(item.payoutPer100).toLocaleString('ja-JP')+'円').join('、')+'／各100円':'JRA公式で結果が公開された後に自動取得できます。';
 };
}
async function fetchJraOfficialTrifectaResult(){
 const status=$('trifectaResultStatus'),button=$('fetchJraTrifectaResult');
 const archive=readTrifectaOddsArchive(),selectedKey=$('trifectaArchiveRace')?.value||'';
 const race=archive.races.find(item=>item.key===selectedKey);
 if(!race){if(status)status.textContent='対象レースのオッズ履歴が見つかりません。';return;}
 const archivedCnames=(race.snapshots||[]).flatMap(snapshot=>(snapshot.horseScores||[]).map(h=>h.profileCname));
 const currentCnames=race.key===currentOddsRaceKey()?horses.map(h=>h.jraProfileCname):[];
 const profileCnames=[...new Set([...archivedCnames,...currentCnames].filter(cname=>/^(?:pw01dud|sj01ude)[0-9A-Za-z/]+$/.test(cname||'')))];
 if(!profileCnames.length){if(status)status.textContent='このレースの保存履歴にJRAプロフィール連携情報がありません。新しいオッズ取得時から自動照合に対応します。';return;}
 if(!race.raceName){if(status)status.textContent='レース名を保存した履歴がありません。新しいオッズ取得時から自動照合に対応します。';return;}
 if(button){button.disabled=true;button.textContent='JRA公式結果を確認中…';}
 if(status)status.textContent='JRA公式の競走馬プロフィールを確認し、対象レースの結果ページを特定しています…';
 try{
  const profileQuery=new URLSearchParams({cname:profileCnames.join(',')});
  const profileResponse=await fetch('https://uma-baba-api.norihisa-19740617.workers.dev/profiles?'+profileQuery.toString()+'&_='+Date.now(),{cache:'no-store'});
  const profilePayload=await profileResponse.json();
  if(!profileResponse.ok||!profilePayload.ok||!Array.isArray(profilePayload.data?.profiles))throw new Error(profilePayload.error||'JRA公式プロフィールを取得できませんでした。');
  const dateMatch=String(race.date||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!dateMatch)throw new Error('保存された開催日が正しくありません。');
  const expectedDate=dateMatch[1]+'年'+Number(dateMatch[2])+'月'+Number(dateMatch[3])+'日';
  const normalizeRaceName=value=>String(value||'').normalize('NFKC').replace(/[\\s　]+/g,'').trim();
  const matchingRuns=[];
  profilePayload.data.profiles.filter(profile=>profile.ok&&Array.isArray(profile.runs)).forEach(profile=>{
   profile.runs.forEach(run=>{
    if(String(run.date||'')===expectedDate&&String(run.venue||'').includes(race.venue)&&normalizeRaceName(run.raceName)===normalizeRaceName(race.raceName)&&/^pw01sde[0-9A-Za-z/]+$/.test(run.raceCname||''))matchingRuns.push(run);
   });
  });
  const cnames=[...new Set(matchingRuns.map(run=>run.raceCname))];
  if(!cnames.length)throw new Error('JRA公式プロフィールに対象レースの確定成績がまだ掲載されていません。結果公開後にもう一度お試しください。');
  if(cnames.length!==1)throw new Error('対象レースの公式結果ページを一意に特定できませんでした。安全のため保存していません。');
  if(status)status.textContent='JRA公式の確定払戻を取得しています…';
  const resultResponse=await fetch('https://uma-baba-api.norihisa-19740617.workers.dev/result?cname='+encodeURIComponent(cnames[0])+'&_='+Date.now(),{cache:'no-store'});
  const resultPayload=await resultResponse.json();
  if(!resultResponse.ok||!resultPayload.ok||!Array.isArray(resultPayload.data?.combinations))throw new Error(resultPayload.error||'JRA公式の確定払戻を取得できませんでした。');
  const applied=applyTrifectaRaceResult(race,resultPayload.data.combinations,new Date().toISOString());
  race.result.source='JRA公式自動取得';race.result.raceCname=cnames[0];
  localStorage.setItem(TRIFECTA_ODDS_ARCHIVE_KEY,JSON.stringify(archive));
  if(status)status.textContent='JRA公式の確定結果を自動取得しました：'+applied.winningCombinations.map(item=>item.numbers.join('-')+'／'+item.payoutPer100.toLocaleString('ja-JP')+'円').join('、')+'。買い目との照合も完了しました。';
  renderTrifectaOdds();
 }catch(error){if(status)status.textContent='自動取得できませんでした：'+String(error.message||error);}
 finally{if(button){button.disabled=false;button.textContent='JRA公式の確定結果を自動取得';}}
}
function renderTrifectaOdds(){
 const result=$('trifectaOddsResult');
 if(!result)return;
 if(!trifectaOddsState){result.innerHTML=renderTrifectaArchiveSettlementPanel();wireTrifectaArchiveSettlementPanel();return;}
 if(trifectaOddsState.key!==currentOddsRaceKey()){
  result.innerHTML='<p class="muted">レース条件が変わりました。新しいレースのオッズを取得してください。</p>'+renderTrifectaArchiveSettlementPanel();wireTrifectaArchiveSettlementPanel();
  return;
 }
 const oddsMap=new Map(trifectaOddsState.combinations.map(item=>[item.numbers.join('-'),item.odds]));
 const ticketMatchesRace=lastTicketNumbers.length>0&&lastTicketRaceKey===trifectaOddsState.key;
 const selected=ticketMatchesRace?lastTicketNumbers:trifectaOddsState.combinations
  .slice().sort((a,b)=>a.odds-b.odds).slice(0,12).map(item=>item.numbers);
 const rows=selected.map(numbers=>{
  const key=numbers.slice().sort((a,b)=>a-b).join('-');
  const odds=oddsMap.get(key);
  const payout=trifectaPayoutEstimate(odds,100);
  return '<tr><td>'+key.split('-').join(' - ')+'</td><td style="text-align:right">'+(odds===undefined?'未取得':odds.toLocaleString('ja-JP',{maximumFractionDigits:1}))+'倍</td><td style="text-align:right">'+(payout===null?'—':payout.toLocaleString('ja-JP')+'円')+'</td></tr>';
 }).join('');
 const heading=ticketMatchesRace?'作成した買い目のJRA公式オッズ':'オッズの低い組合せ（最大12組）';
 result.innerHTML='<p><b>'+heading+'</b></p>'+
  '<p class="muted">取得 '+trifectaOddsState.combinations.length+'組合せ／取得時刻 '+new Date(trifectaOddsState.fetchedAt).toLocaleString('ja-JP')+'</p>'+
  '<table><thead><tr><th>組合せ</th><th style="text-align:right">オッズ</th><th style="text-align:right">100円の払戻目安</th></tr></thead><tbody>'+rows+'</tbody></table>'+
  '<p class="muted">※払戻目安は表示オッズ×100円（購入額を含む概算）です。確定払戻ではありません。JRA公式オッズは現時点でUMA評価点・期待値・買い目選定には反映していません。</p>'+
  '<p class="muted">期待値検証用に、取得オッズ・取得時刻・取得時点のUMA評価点を端末内に保存しています（最大20レース・各2時点）。</p>'+
  '<p class="muted">レース後は下の履歴一覧から対象レースを選び、JRA公式の確定結果を自動取得できます。</p>';
 result.innerHTML+=renderTrifectaArchiveSettlementPanel();
 const exportButton=$('exportTrifectaOddsArchive');
 if(exportButton)exportButton.onclick=downloadTrifectaOddsArchive;
 wireTrifectaArchiveSettlementPanel();
}
$('fetchTrifectaOdds').onclick=async()=>{
 const race=currentRaceFormData();
 if(!race.date||!race.venue||!race.no){
  $('trifectaOddsStatus').textContent='開催日・競馬場・レース番号を先に設定してください。';
  return;
 }
 const key=[race.date,race.venue,race.no].join('|');
 const button=$('fetchTrifectaOdds');
 button.disabled=true;
 button.textContent='JRA公式オッズ取得中…';
 $('trifectaOddsStatus').textContent='JRA公式の開催情報と3連複オッズを照合しています…';
 try{
  const query=new URLSearchParams({date:race.date,venue:race.venue,no:race.no});
  const response=await fetch('https://uma-baba-api.norihisa-19740617.workers.dev/odds?'+query.toString(),{cache:'no-store'});
  const payload=await response.json();
  if(key!==currentOddsRaceKey())return;
  if(!response.ok||!payload.ok||!Array.isArray(payload.data?.combinations)){
   throw new Error(payload.error||'JRA公式オッズを取得できませんでした。');
  }
  trifectaOddsState={key,date:race.date,venue:race.venue,raceNo:race.no,raceName:payload.data.raceName||race.name||'',fieldSize:payload.data.fieldSize,combinations:payload.data.combinations,fetchedAt:payload.data.fetchedAt||new Date().toISOString()};
  const archived=archiveTrifectaOddsSnapshot();
  $('trifectaOddsStatus').textContent=archived?'JRA公式3連複オッズを取得し、検証用履歴にも保存しました。':'JRA公式3連複オッズを取得しました（端末内履歴への保存はできませんでした）。';
  renderTrifectaOdds();
 }catch(error){
  const message=String(error.message||error);
  if(error instanceof TypeError||/failed to fetch|networkerror|load failed/i.test(message)){
   try{
    const health=await fetch('https://uma-baba-api.norihisa-19740617.workers.dev/health',{cache:'no-store',mode:'cors'});
    const healthData=await health.json();
    if(health.ok&&healthData.ok){
     $('trifectaOddsStatus').textContent='Workerへの接続は成功しましたが、オッズ取得中に通信が失敗しました。通信環境を確認して、もう一度お試しください。';
    }else{
     $('trifectaOddsStatus').textContent='オッズ取得サーバーの応答を確認できませんでした。時間をおいて再試行してください。';
    }
   }catch(healthError){
    $('trifectaOddsStatus').textContent='オッズ取得サーバーに接続できません（通信またはブラウザの接続制限）。ネットワークを確認して再試行してください。';
   }
  }else{
   $('trifectaOddsStatus').textContent='取得できませんでした：'+message;
  }
 }finally{
  button.disabled=false;
  button.textContent='JRA公式の3連複オッズを取得';
 }
};
$('makeTicket').onclick=()=>{
 if(horses.length<3){$('ticket').textContent='買い目作成には3頭以上の登録が必要です。';return;}
 const sorted=[...horses].sort((a,b)=>score(b)-score(a));
 let key=sorted.find(h=>h.id===$('keyHorse').value)||sorted[0];
 const others=sorted.filter(h=>h.id!==key.id).slice(0,5);
 if(others.length<2){$('ticket').textContent='相手馬が不足しています。';return;}
 const cs=combos(others),unit=Math.max(100,Number($('unit').value)||100);
 lastTicketNumbers=cs.map(c=>[key,...c].map(h=>Number(h.no)).sort((a,b)=>a-b));
 lastTicketRaceKey=currentOddsRaceKey();
 attachTicketToTrifectaOddsArchive();
 const ticket=$('ticket');
 const opponentCards=others.map(h=>'<div style="min-width:0;padding:9px 10px;border:1px solid var(--line);border-radius:10px;background:#fff;font-size:12px;font-weight:650;line-height:1.4">'+esc(h.no)+'番 '+esc(h.name)+'</div>').join('');
 const ticketCards=lastTicketNumbers.map((numbers,index)=>'<div style="padding:8px 9px;border:1px solid var(--line);border-radius:9px;background:#fff;display:flex;align-items:center;gap:7px;min-width:0"><span style="color:var(--muted);font-size:10px;min-width:18px;font-variant-numeric:tabular-nums">'+String(index+1).padStart(2,'0')+'</span><strong style="font-size:13px;letter-spacing:.02em;font-variant-numeric:tabular-nums">'+numbers.join(' - ')+'</strong></div>').join('');
 ticket.style.whiteSpace='normal';
 ticket.style.background='transparent';
 ticket.style.padding='0';
 ticket.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px"><strong style="font-size:15px">暫定 三連複 1頭軸流し</strong><span class="pill">'+cs.length+'点</span></div>'+
  '<div style="padding:12px;border:1px solid #cfe2d3;border-radius:12px;background:#edf5ef;margin-bottom:12px"><div style="font-size:11px;color:var(--muted);margin-bottom:3px">軸馬</div><div style="font-size:18px;font-weight:800;color:var(--green);line-height:1.4">'+esc(key.no)+'番 '+esc(key.name)+'</div></div>'+
  '<div style="font-size:12px;font-weight:700;margin:0 0 7px">相手 '+others.length+'頭</div>'+
  '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-bottom:14px">'+opponentCards+'</div>'+
  '<div style="font-size:12px;font-weight:700;margin:0 0 7px">買い目一覧</div>'+
  '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-bottom:13px">'+ticketCards+'</div>'+
  '<div style="border-top:1px solid var(--line);padding-top:10px;display:grid;grid-template-columns:1fr 1fr;gap:8px">'+
   '<div><div style="font-size:11px;color:var(--muted)">1点あたり</div><strong style="font-size:15px">'+unit.toLocaleString('ja-JP')+'円</strong></div>'+
   '<div style="text-align:right"><div style="font-size:11px;color:var(--muted)">購入合計</div><strong style="font-size:22px;color:var(--green);font-variant-numeric:tabular-nums">'+(cs.length*unit).toLocaleString('ja-JP')+'円</strong></div>'+
  '</div>'+
  '<p class="muted" style="margin:10px 0 0;line-height:1.6">※JRA公式オッズは下の欄で別途確認できます。オッズは現在、UMA評価点・期待値・買い目選定には使用していません。購入前に最新情報を確認してください。</p>';
 renderTrifectaOdds();
};
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
render();
// 出馬表画像のOCR読み取り機能
const umaOcrButton = document.createElement('button');
umaOcrButton.type = 'button';
umaOcrButton.textContent = '画像から文字を読み取る';
umaOcrButton.style.cssText = 'display:block;margin:12px 0;padding:12px;background:#287a45;color:white;border:0;border-radius:8px;font-size:16px;';
$('imagePreview').insertAdjacentElement('afterend', umaOcrButton);

const umaOcrStatus = document.createElement('p');
umaOcrStatus.style.cssText = 'margin:8px 0;color:var(--text);';
umaOcrButton.insertAdjacentElement('afterend', umaOcrStatus);

umaOcrButton.onclick = async () => {
  const file = $('imageInput').files[0];

  if (!file) {
    alert('先に出馬表画像を選択してください。');
    return;
  }

  try {
    umaOcrButton.disabled = true;
    umaOcrStatus.textContent = '文字を読み取っています...';

    if (!window.Tesseract) {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      document.head.appendChild(script);

      await new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = reject;
      });
    }

    const worker = await window.Tesseract.createWorker('jpn+eng');

    try {
      const bitmap = await createImageBitmap(file);
      let result;
      let numberStripTsv = '';
      let ocrCanvasHeight = 0;
      try {
        const canvas = document.createElement('canvas');
        // 上下を切り取らず、出馬表画像の全体を読み取る
        const maxSide = Math.max(bitmap.width, bitmap.height);
        // 小さなスマホ画像は最大4倍まで拡大。大きな画像は長辺2800px以内にする
        const scale = Math.min(4, 2800 / maxSide);
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        ocrCanvasHeight = canvas.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('画像処理を開始できませんでした');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        // 薄い文字や小さな文字を読みやすくするため、グレースケール化してコントラストを調整
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = pixels.data;
        for (let p = 0; p < data.length; p += 4) {
          const gray = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
          const enhanced = Math.max(0, Math.min(255, (gray - 128) * 1.35 + 128));
          data[p] = data[p + 1] = data[p + 2] = enhanced;
        }
        ctx.putImageData(pixels, 0, 0);
        const qualityNote = bitmap.width < 600
          ? '画像の横幅が' + bitmap.width + 'pxと小さめです。可能なら元の大きな出馬表画像を使うと精度が上がります。 '
          : '';
        umaOcrStatus.textContent = qualityNote + '画像全体を高画質化して読み取っています...';
        result = await worker.recognize(canvas, {}, { text: true, tsv: true });

        // 通常認識に加え、表の離れた列も拾いやすい「疎な文字配置」モードを試し、結果を比較
        const primaryResult = result;
        await worker.setParameters({
          tessedit_pageseg_mode: '11',
          preserve_interword_spaces: '1'
        });
        const sparseResult = await worker.recognize(canvas, {}, { text: true, tsv: true });
        const countRecognizedWords = value => (value || '').split(/\r?\n/).slice(1)
          .filter(line => {
            const cols = line.split('\t');
            return cols.length >= 12 && (cols[11] || '').trim();
          }).length;
        const primaryWordCount = countRecognizedWords(primaryResult.data.tsv);
        const sparseWordCount = countRecognizedWords(sparseResult.data.tsv);
        if (sparseWordCount > primaryWordCount * 1.15) {
          result = sparseResult;
          umaOcrStatus.textContent = '表形式向けの追加認識で、より多くの文字を検出しました。結果を整理しています...';
        } else {
          result = primaryResult;
          umaOcrStatus.textContent = '通常認識の方が適しているため、通常結果を採用しました。';
        }

        // 馬番は小さく独立した左端列にあるため、左端だけを切り出して数字認識を追加
        const stripX = 0;
        const stripY = Math.round(canvas.height * 0.11);
        const stripWidth = Math.max(1, Math.round(canvas.width * 0.10));
        const stripHeight = Math.max(1, Math.round(canvas.height * 0.79));
        const numberCanvas = document.createElement('canvas');
        numberCanvas.width = stripWidth * 2;
        numberCanvas.height = stripHeight * 2;
        const numberContext = numberCanvas.getContext('2d');
        if (numberContext) {
          numberContext.imageSmoothingEnabled = true;
          numberContext.imageSmoothingQuality = 'high';
          numberContext.drawImage(canvas, stripX, stripY, stripWidth, stripHeight,
            0, 0, numberCanvas.width, numberCanvas.height);
          await worker.setParameters({
            tessedit_pageseg_mode: '6',
            preserve_interword_spaces: '1'
          });
          const numberResult = await worker.recognize(numberCanvas, {}, { text: true, tsv: true });
          numberStripTsv = numberResult.data.tsv || '';
          umaOcrStatus.textContent = '馬番専用の追加読み取りを行いました。候補を照合しています...';
        }
      } finally {
        bitmap.close();
      }
      $('entryText').value = result.data.text || '';
      // TSVの座標・信頼度を使い、読み取り品質の目安を表示する
      const tsv = result.data.tsv || '';
      const tsvRows = tsv.split(/\r?\n/).slice(1).filter(Boolean);
      const wordRows = tsvRows.map(row => row.split('\t')).filter(cols => cols.length >= 12 && cols[0] === '5' && (cols[11] || '').trim());
      const lowRows = wordRows.filter(cols => Number(cols[10]) >= 0 && Number(cols[10]) < 65);
      const lineKeys = new Set(wordRows.map(cols => [cols[1], cols[2], cols[3], cols[4]].join('-')));
      const qualitySummary = wordRows.length
        ? '認識文字 '+wordRows.length+'個／文字行 '+lineKeys.size+'行／低確信度 '+lowRows.length+'個。'
        : '文字の位置・確信度情報を取得できませんでした。';
      let review = document.getElementById('umaOcrReview');
      if (!review) {
        review = document.createElement('div');
        review.id = 'umaOcrReview';
        review.className = 'notice';
        umaOcrStatus.insertAdjacentElement('afterend', review);
      }
      const uncertainWords = lowRows.slice(0, 12).map(cols => esc(cols[11])).filter(Boolean);
      review.textContent = lowRows.length
        ? '読み取り注意（確信度65未満・最大12件）：'+uncertainWords.join('／')
        : (wordRows.length ? '低確信度の文字は検出されませんでした。ただし、馬名・馬番の正確さを保証するものではありません。' : '確信度情報がないため、画像と読み取り結果を目視で照合してください。');

      // TSVの座標を使い、同じ高さにある文字を横方向につないで候補行を作る
      const positioned = wordRows.map(cols => ({
        left: Number(cols[6]) || 0,
        top: Number(cols[7]) || 0,
        height: Number(cols[9]) || 0,
        width: Number(cols[8]) || 0,
        confidence: Number(cols[10]),
        text: (cols[11] || '').trim()
      })).filter(w => w.text);
      const heights = positioned.map(w => w.height).filter(h => h > 0).sort((a,b) => a-b);
      const typicalHeight = heights.length ? heights[Math.floor(heights.length / 2)] : 16;
      // 行間が狭い出馬表で隣の行を誤って結合しないよう、固定基準ではなく
      // 各行の文字中心の中央値に最も近い行へ割り当てる（連鎖的な行結合を防止）
      const rowTolerance = Math.max(5, Math.min(12, typicalHeight * 0.55));
      const visualRows = [];
      positioned.sort((a,b) => (a.top + a.height/2) - (b.top + b.height/2) || a.left - b.left);
      for (const word of positioned) {
        const center = word.top + word.height / 2;
        let target = null;
        let nearestDistance = Infinity;
        for (const row of visualRows) {
          const distance = Math.abs(row.center - center);
          if (distance <= rowTolerance && distance < nearestDistance) {
            target = row;
            nearestDistance = distance;
          }
        }
        if (!target) {
          target = { center, words: [], centers: [] };
          visualRows.push(target);
        }
        target.words.push(word);
        target.centers.push(center);
        const sortedCenters = target.centers.slice().sort((a,b) => a-b);
        const middle = Math.floor(sortedCenters.length / 2);
        target.center = sortedCenters.length % 2
          ? sortedCenters[middle]
          : (sortedCenters[middle - 1] + sortedCenters[middle]) / 2;
      }
      visualRows.sort((a,b) => a.center - b.center);
      let lineReview = document.getElementById('umaOcrLines');
      if (!lineReview) {
        lineReview = document.createElement('details');
        lineReview.id = 'umaOcrLines';
        lineReview.style.cssText = 'margin-top:10px;padding:10px;border:1px solid var(--line);border-radius:10px;background:#fff;';
        const summary = document.createElement('summary');
        summary.textContent = '読み取り文字を位置順に確認（登録前の照合用）';
        summary.style.cssText = 'font-weight:700;cursor:pointer;font-size:13px;';
        lineReview.appendChild(summary);
        const body = document.createElement('div');
        body.id = 'umaOcrLineRows';
        body.style.cssText = 'margin-top:8px;font-size:12px;line-height:1.7;white-space:normal;';
        lineReview.appendChild(body);
        review.insertAdjacentElement('afterend', lineReview);
      }
      const lineBody = document.getElementById('umaOcrLineRows');
      lineBody.textContent = '';
      if (!visualRows.length) {
        lineBody.textContent = '位置情報のある文字行を作成できませんでした。上の読み取り結果と画像を照合してください。';
      } else {
        const candidateNumbers = new Set();
        const candidateRows = [];
        visualRows.slice(0, 120).forEach((row, index) => {
          const ordered = row.words.sort((a,b) => a.left - b.left);
          const tokens = ordered.map(w => w.text);
          const numberMatches = [];
          tokens.forEach((token, tokenIndex) => {
            const normalized = token.replace(/[①-⑳]/g, ch => String('①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'.indexOf(ch)+1))
              .replace(/[番号]/g, '').replace(/[()（）]/g, '').trim();
            if (/^(?:[1-9]|1[0-8])$/.test(normalized)) {
              numberMatches.push({ number: Number(normalized), tokenIndex });
            }
          });
          const average = ordered.reduce((sum,w) => sum + (Number.isFinite(w.confidence) ? w.confidence : 0), 0) / ordered.length;
          const text = tokens.join('　');
          const line = document.createElement('div');
          line.style.cssText = 'padding:5px 0;border-bottom:1px solid var(--line);';
          line.textContent = (index + 1) + '行目：' + text + ' 〔確信度目安 ' + Math.round(average) + '〕';
          lineBody.appendChild(line);
          // 馬番らしい単独数字があり、同じ行に別の文字もある場合だけ候補扱いにする
          if (numberMatches.length === 1 && tokens.length >= 2) {
            const n = numberMatches[0].number;
            candidateNumbers.add(n);
            const textQuality = Array.from(text.replace(/[0-9０-９①-⑳]/g, '').replace(/\s/g, '')).length;
            candidateRows.push({ number:n, text, average, score: average + Math.min(30, textQuality * 2) });
            const tag = document.createElement('div');
            tag.style.cssText = 'margin:2px 0 6px 12px;padding:5px 8px;border-left:3px solid #b88725;background:#fff9e9;font-size:12px;';
            tag.textContent = '馬番候補 ' + n + '番（未確認）';
            lineBody.appendChild(tag);
          }
        });
        // 同じ馬番が別のOCR行にも現れた場合、候補欄は馬番ごとに1件へ整理する。
        // 文字の確信度と、数字以外の文字量を合わせて代表行を選ぶ。
        const bestCandidateByNumber = new Map();
        candidateRows.forEach(item => {
          const current = bestCandidateByNumber.get(item.number);
          if (!current || item.score > current.score) bestCandidateByNumber.set(item.number, item);
        });
        let uniqueCandidateRows = Array.from(bestCandidateByNumber.values()).sort((a,b)=>a.number-b.number);
        let duplicateCandidateRows = candidateRows.length - uniqueCandidateRows.length;
        // 馬番列を縦位置の基準点にし、同じ出走馬の馬名・騎手を列位置から拾う
        // 画面幅に対する比率を使うため、画像の拡大率が変わっても列判定を維持できる
        const imageRight = Math.max(...positioned.map(w => w.left + (w.width || 0)), 1);
        const normalizeNumber = value => value
          .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
          .replace(/[①-⑳]/g, ch => String('①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'.indexOf(ch)+1))
          .replace(/[番号.．]/g, '').replace(/[()（）]/g, '').trim();
        const stripRows = numberStripTsv.split(/\r?\n/).slice(1)
          .map(line => line.split('\t'))
          .filter(cols => cols.length >= 12 && cols[0] === '5' && (cols[11] || '').trim());
        const stripAnchors = stripRows
          .filter(cols => Number(cols[6]) < 110)
          .map(cols => ({
            number:Number(normalizeNumber(cols[11])),
            center:Math.round(Number(cols[7]) / 2 + ocrCanvasHeight * 0.11) +
              (Number(cols[9]) || 0) / 4
          }))
          .filter(a => Number.isInteger(a.number) && a.number >= 1 && a.number <= 18);
        const fullImageAnchors = positioned
          .filter(w => w.left < imageRight * 0.09)
          .map(w => ({ number:Number(normalizeNumber(w.text)), center:w.top+w.height/2 }))
          .filter(a => Number.isInteger(a.number) && a.number >= 1 && a.number <= 18);
        // 専用列OCRだけに頼ると、馬番の一部が読めなかった際に行ごと欠落する。
        // 全体OCRの左端候補も併用し、同じ馬番・同じ高さの重複だけを統合する。
        const anchors = [...stripAnchors, ...fullImageAnchors]
          .sort((a,b) => a.center-b.center);
        const uniqueAnchors = [];
        for (const anchor of anchors) {
          const existing = uniqueAnchors.find(a => a.number === anchor.number && Math.abs(a.center-anchor.center) < typicalHeight*2);
          if (!existing) uniqueAnchors.push(anchor);
        }
        uniqueAnchors.sort((a,b) => a.center-b.center);
        if (uniqueAnchors.length >= 3) {
          candidateRows.length = 0;
          candidateNumbers.clear();
          const gaps = uniqueAnchors.slice(1).map((a,i)=>a.center-uniqueAnchors[i].center).filter(n=>n>0).sort((a,b)=>a-b);
          const rowGap = gaps.length ? gaps[Math.floor(gaps.length/2)] : typicalHeight*4;
          const makeColumnText = (words, leftRatio, rightRatio, anchorCenter) => {
            const inColumn = words.filter(w => {
              const x=(w.left+(w.width||0)/2)/imageRight;
              const y=w.top+w.height/2;
              return x>=leftRatio && x<=rightRatio && y>=anchorCenter-rowGap*0.48 && y<=anchorCenter+rowGap*0.48;
            });
            if (!inColumn.length) return '';
            const lines=[];
            inColumn.sort((a,b)=>(a.top+a.height/2)-(b.top+b.height/2)||a.left-b.left);
            for (const word of inColumn) {
              const cy=word.top+word.height/2;
              let line=lines.find(item=>Math.abs(item.center-cy)<=Math.max(5,typicalHeight*0.65));
              if(!line){line={center:cy,words:[]};lines.push(line);}
              line.words.push(word);
              line.center=line.words.reduce((sum,w)=>sum+w.top+w.height/2,0)/line.words.length;
            }
            lines.sort((a,b)=>a.center-b.center);
            return lines[0].words.sort((a,b)=>a.left-b.left).map(w=>w.text).join('');
          };
          uniqueAnchors.forEach((anchor,index) => {
            const previous=uniqueAnchors[index-1];
            const next=uniqueAnchors[index+1];
            const rowTop=previous?(previous.center+anchor.center)/2:anchor.center-rowGap/2;
            const rowBottom=next?(anchor.center+next.center)/2:anchor.center+rowGap/2;
            const rowWords=positioned.filter(w=>{
              const cy=w.top+w.height/2;
              return cy>=rowTop && cy<rowBottom;
            });
            const name=makeColumnText(rowWords,0.17,0.44,anchor.center);
            const rawJockey=makeColumnText(rowWords,0.59,0.82,anchor.center);
            // 馬体重・増減などが騎手欄に連結されるケースがあるため、
            // 日本語の氏名らしい部分だけを候補として残す（最終確認は必須）。
            const jockeyParts=(rawJockey.match(/[一-龯々〆ヵヶぁ-ゖァ-ヺー]{2,}/g)||[]);
            const jockey=jockeyParts.length ? jockeyParts.join('') : '';
            candidateNumbers.add(anchor.number);
            candidateRows.push({number:anchor.number,text:'',name,jockey,average:0,score:0});
          });
        }

        // 左端の馬番位置から列別に再構成した結果を、登録パネルにも反映する。
        // 先に作った仮候補のままだと、馬名・騎手の抽出結果が画面に反映されないため再集計する。
        const refreshedBestByNumber = new Map();
        candidateRows.forEach(item => {
          const current = refreshedBestByNumber.get(item.number);
          const hasFields = Boolean((item.name || '').trim() || (item.jockey || '').trim());
          const currentHasFields = current && Boolean((current.name || '').trim() || (current.jockey || '').trim());
          if (!current || (hasFields && !currentHasFields) || (hasFields === currentHasFields && item.score > current.score)) {
            refreshedBestByNumber.set(item.number, item);
          }
        });
        uniqueCandidateRows = Array.from(refreshedBestByNumber.values()).sort((a,b)=>a.number-b.number);
        duplicateCandidateRows = candidateRows.length - uniqueCandidateRows.length;

        const candidateSummary = document.createElement('div');
        candidateSummary.style.cssText = 'margin:10px 0;padding:9px;background:#edf5ef;border-radius:8px;font-weight:700;';
        const numberList = Array.from(candidateNumbers).sort((a,b)=>a-b);
        const missing = Array.from({length:18},(_,i)=>i+1).filter(n=>!candidateNumbers.has(n));
        candidateSummary.textContent = '馬番らしい数字の候補：' + numberList.length + '種類' +
          (numberList.length ? '（' + numberList.join('・') + '）' : '（検出なし）') +
          '。未検出番号（1〜18番の参考）：' + (missing.length ? missing.join('・') : 'なし') +
          (duplicateCandidateRows ? '。重複候補行 '+duplicateCandidateRows+'件は馬番ごとに整理しました' : '') +
          '。※枠番・年齢・着順などを誤認している可能性があるため、頭数の確定や自動登録には使いません。';
        lineBody.insertBefore(candidateSummary, lineBody.firstChild);

        // 馬番候補ごとに馬名・騎手を確認できる仮登録欄を作成（未確認のまま登録しない）
        let candidatePanel = document.getElementById('umaOcrCandidatePanel');
        if (!candidatePanel) {
          candidatePanel = document.createElement('section');
          candidatePanel.id = 'umaOcrCandidatePanel';
          candidatePanel.style.cssText = 'margin-top:12px;padding:10px;border:1px solid var(--line);border-radius:10px;background:#f7faf7;';
          lineReview.insertAdjacentElement('afterend', candidatePanel);
        }
        candidatePanel.textContent = '';
        const panelTitle = document.createElement('b');
        panelTitle.textContent = '馬番・馬名・騎手の登録候補（確認・修正用）';
        candidatePanel.appendChild(panelTitle);
        const panelNote = document.createElement('p');
        panelNote.className = 'muted';
        const autoNameCount = uniqueCandidateRows.filter(item => (item.name || '').trim()).length;
        const autoJockeyCount = uniqueCandidateRows.filter(item => (item.jockey || '').trim()).length;
        panelNote.textContent = '馬番候補 ' + uniqueCandidateRows.length + '件。馬名は ' + autoNameCount +
          '件、騎手は ' + autoJockeyCount + '件を画像の位置情報から仮抽出しました。空欄や誤認があり得るため、必ず画像と照合して修正してください。確認前の自動登録は行いません。';
        candidatePanel.appendChild(panelNote);
        const countLabel = document.createElement('label');
        countLabel.textContent = 'このレースの出走頭数（分かる場合に選択）';
        countLabel.style.cssText = 'display:block;margin:10px 0 4px;font-size:12px;color:var(--muted);';
        const expectedCount = document.createElement('select');
        expectedCount.id = 'umaOcrExpectedCount';
        expectedCount.style.cssText = 'width:100%;padding:9px;border:1px solid var(--line);border-radius:8px;background:white;';
        expectedCount.add(new Option('未設定（頭数照合なし）',''));
        for (let n=1;n<=18;n++) expectedCount.add(new Option(n+'頭',String(n)));
        candidatePanel.append(countLabel,expectedCount);

        const candidateInputs = [];
        const candidateHeader = document.createElement('div');
        candidateHeader.style.cssText = 'display:grid;grid-template-columns:58px minmax(0,1fr) minmax(0,1fr);gap:6px;margin-top:10px;font-size:11px;color:var(--muted);';
        ['馬番','馬名（自動候補）','騎手（自動候補）'].forEach(label => {
          const cell = document.createElement('div');
          cell.textContent = label;
          candidateHeader.appendChild(cell);
        });
        candidatePanel.appendChild(candidateHeader);
        uniqueCandidateRows.forEach((item, index) => {
          const row = document.createElement('div');
          row.style.cssText = 'display:grid;grid-template-columns:58px minmax(0,1fr) minmax(0,1fr);gap:6px;margin:8px 0;align-items:center;';
          const noInput = document.createElement('input');
          noInput.type = 'number'; noInput.min = '1'; noInput.max = '18'; noInput.value = String(item.number);
          noInput.setAttribute('aria-label', (index+1)+'行目 馬番');
          const nameInput = document.createElement('input');
          nameInput.type = 'text'; nameInput.placeholder = '馬名を確認して入力'; nameInput.value = item.name || '';
          nameInput.setAttribute('aria-label', (index+1)+'行目 馬名');
          const jockeyInput = document.createElement('input');
          jockeyInput.type = 'text'; jockeyInput.placeholder = '騎手名を確認して入力'; jockeyInput.value = item.jockey || '';
          jockeyInput.setAttribute('aria-label', (index+1)+'行目 騎手');
          [noInput,nameInput,jockeyInput].forEach(input => { input.style.minWidth='0'; input.style.padding='8px 5px'; input.style.fontSize='12px'; });
          row.append(noInput,nameInput,jockeyInput);
          candidatePanel.appendChild(row);
          candidateInputs.push({noInput,nameInput,jockeyInput});
        });
        const registerCandidates = document.createElement('button');
        registerCandidates.type = 'button';
        registerCandidates.textContent = '確認した候補を一括登録';
        registerCandidates.className = 'btn';
        registerCandidates.style.cssText = 'width:100%;margin-top:8px;';
        registerCandidates.disabled = candidateInputs.length === 0;
        registerCandidates.onclick = () => {
          const entries = candidateInputs.map(x => ({
            no: x.noInput.value.trim(),
            name: x.nameInput.value.trim(),
            jockey: x.jockeyInput.value.trim()
          }));
          const errors = [];
          const expected = expectedCount.value;
          if (expected && entries.length !== Number(expected)) {
            errors.push('出走頭数は'+expected+'頭ですが、登録候補は'+entries.length+'頭です。画像を再確認してください');
          }
          const seen = new Set();
          entries.forEach((entry,i) => {
            if (!/^(?:[1-9]|1[0-8])$/.test(entry.no) || !entry.name || !entry.jockey) {
              errors.push((i+1)+'行目の馬番・馬名・騎手を確認してください');
            }
            if (seen.has(entry.no)) errors.push('馬番'+entry.no+'番が重複しています');
            seen.add(entry.no);
          });
          const conflicts = entries.filter(entry => horses.some(h => String(h.no)===entry.no && h.name!==entry.name));
          if (conflicts.length) errors.push('既存データと馬番が重複：'+conflicts.map(x=>x.no+'番').join('、'));
          if (errors.length) {
            alert('登録を中止しました。\\n'+errors.slice(0,8).join('\\n'));
            return;
          }
          let added=0,updated=0;
          entries.forEach(entry => {
            const old=horses.find(h=>String(h.no)===entry.no && h.name===entry.name);
            if (old) { old.jockey=entry.jockey; updated++; }
            else {
              horses.push({id:String(Date.now())+'-ocr-'+entry.no+'-'+added,no:entry.no,name:entry.name,jockey:entry.jockey,rating:'',classRecord:'unknown',runningStyle:'unknown',ability:0,course:0,form:0,pace:5,condition:0,jockeyScore:0,draw:0,bias:0});
              added++;
            }
          });
          persist();
          $('importResult').textContent='画像OCR候補から '+entries.length+'頭を登録：新規 '+added+'頭、既存更新 '+updated+'頭。評価・脚質・レーティングは未確認です。';
          alert(entries.length+'頭を登録しました。評価・脚質・レーティングは必要に応じて入力してください。');
        };
        candidatePanel.appendChild(registerCandidates);

        if (visualRows.length > 120) {
          const more = document.createElement('p');
          more.textContent = '以下省略：残り ' + (visualRows.length - 120) + '行';
          lineBody.appendChild(more);
        }
      }
      umaOcrStatus.textContent = result.data.text
        ? '読み取り完了。'+qualitySummary+' 下の「読み取り文字を位置順に確認」を開くと、画像内の高さごとに文字を並べて確認できます。馬番・馬名・騎手と頭数を画像と照合してください。'
        : '文字を検出できませんでした。明るく鮮明な出馬表画像を選び直してください。';
    } finally {
      await worker.terminate();
    }

  } catch (error) {
    umaOcrStatus.textContent =
      '読み取りに失敗しました。通信環境を確認してください。';
  } finally {
    umaOcrButton.disabled = false;
  }
};


// 当日馬場情報：開催日・競馬場単位で保存し、同条件の各レースから共通参照する
function currentTrackKey() {
  const date = $('raceDate').value;
  const venue = $('venue').value.trim();
  return date && venue ? date + '|' + venue : '';
}
function showTrackStatus(item) {
  const box = $('trackStatus');
  if (!box) return;
  if (!item) {
    box.textContent = currentTrackKey()
      ? 'この開催日の馬場情報はまだ登録されていません。JRA公式情報を確認してください。'
      : '開催日と競馬場を入力すると、保存済みの馬場情報を確認できます。';
    return;
  }
  const updated = item.updatedAt ? new Date(item.updatedAt).toLocaleString('ja-JP') : '日時不明';
  box.textContent = item.venue + '（' + item.date + '）／芝 ' + (item.turf || '未確認') +
    '・ダート ' + (item.dirt || '未確認') + '／天候 ' + (item.weather || '未確認') +
    '／含水率 芝 ' + (item.moisture?.turfGoal != null ? item.moisture.turfGoal + '%' : '未確認') +
    '・' + (item.moisture?.turf4c != null ? item.moisture.turf4c + '%' : '未確認') +
    '、ダート ' + (item.moisture?.dirtGoal != null ? item.moisture.dirtGoal + '%' : '未確認') +
    '・' + (item.moisture?.dirt4c != null ? item.moisture.dirt4c + '%' : '未確認') +
    '／クッション値 ' + (item.cushionValue != null ? item.cushionValue : '未確認') +
    '。取得日時：' + updated + '。出典：' + (item.source || 'ユーザー確認') +
    (item.measurementNote ? '。' + item.measurementNote : '');
}
function loadTrackConditions() {
  const key = currentTrackKey();
  const all = readTrackStore();
  const item = key ? all[key] : null;
  $('trackTurf').value = item?.turf || '';
  $('trackDirt').value = item?.dirt || '';
  $('trackWeather').value = item?.weather || '';
  showTrackStatus(item);
  render();
}
$('openJraTrack').onclick = () => {
  window.open('https://www.jra.go.jp/keiba/baba/index.html', '_blank', 'noopener');
};
$('fetchJraTrack').onclick = async () => {
  const date = $('raceDate').value;
  const venue = $('venue').value.trim();
  if (!date || !venue) {
    alert('先に開催日と競馬場を入力してください。');
    return;
  }
  const button = $('fetchJraTrack');
  button.disabled = true;
  button.textContent = 'JRA公式情報を取得中…';
  try {
    const response = await fetch('https://uma-baba-api.norihisa-19740617.workers.dev/track?venue=' + encodeURIComponent(venue) + '&date=' + encodeURIComponent(date));
    const result = await response.json();
    if (!response.ok || !result.ok || !result.data) {
      throw new Error(result.error || 'JRA公式情報を取得できませんでした。');
    }
    const data = result.data;
    const key = date + '|' + venue;
    const all = readTrackStore();
    all[key] = {
      date, venue, turf: data.turf || '', dirt: data.dirt || '', weather: data.weather || '',
      moisture: data.moisture || null, cushionValue: data.cushionValue ?? null,
      updatedAt: data.fetchedAt || new Date().toISOString(),
      source: data.source || 'JRA公式',
      measurementNote: '取得日時はUMA予想AIがページを取得した時刻です。JRAの測定・公表時刻とは異なる場合があります。'
    };
    localStorage.setItem(TRACK_STORE_KEY, JSON.stringify(all));
    $('trackTurf').value = all[key].turf;
    $('trackDirt').value = all[key].dirt;
    $('trackWeather').value = all[key].weather;
    showTrackStatus(all[key]);
    render();
    alert(venue + 'のJRA公式馬場情報を取得・保存しました。同じ開催日・競馬場のレースで共通利用します。');
  } catch (error) {
    alert('自動取得できませんでした。\n' + error.message + '\n未確認の情報は登録していません。');
  } finally {
    button.disabled = false;
    button.textContent = 'JRA公式から自動取得・保存';
  }
};
$('saveTrackConditions').onclick = () => {
  const date = $('raceDate').value;
  const venue = $('venue').value.trim();
  if (!date || !venue) {
    alert('先に開催日と競馬場を入力してください。');
    return;
  }
  const turf = $('trackTurf').value;
  const dirt = $('trackDirt').value;
  const weather = $('trackWeather').value;
  if (!turf && !dirt) {
    alert('芝またはダートの馬場状態を少なくとも一つ選択してください。');
    return;
  }
  const key = date + '|' + venue;
  const all = readTrackStore();
  all[key] = {
    date, venue, turf, dirt, weather,
    updatedAt: new Date().toISOString(),
    source: 'JRA公式ページをユーザー確認'
  };
  localStorage.setItem(TRACK_STORE_KEY, JSON.stringify(all));
  showTrackStatus(all[key]);
  render();
  alert('馬場情報を保存しました。同じ開催日・競馬場のレースで共通利用します。');
};
$('raceDate').addEventListener('change', loadTrackConditions);
$('venue').addEventListener('change', loadTrackConditions);
$('raceSurface').addEventListener('change', render);
$('saveRace').addEventListener('click', () => setTimeout(loadTrackConditions, 0));
loadTrackConditions();

// JRA公式の詳細出馬表を取得し、全頭確認後に一括登録する
let lastJraEntriesLookupKey = '';
let jraEntriesLookupBusy = false;
function showJraEntriesPanel(entries, expectedCount, key, sourceLabel = 'JRA公式') {
  let panel = document.getElementById('umaJraEntriesPanel');
  if (!panel) {
    panel = document.createElement('section');
    panel.id = 'umaJraEntriesPanel';
    panel.style.cssText = 'margin-top:12px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--card);';
    $('imagePreview').insertAdjacentElement('afterend', panel);
  }
  panel.textContent = '';
  const title = document.createElement('b');
  title.textContent = sourceLabel + '出馬表（自動取得）';
  panel.appendChild(title);
  const note = document.createElement('p');
  note.className = 'muted';
  const profileCount = entries.filter(entry => entry.profileCname).length;
  const ratingCount = entries.filter(entry => entry.rating).length;
  note.textContent = sourceLabel + 'から ' + entries.length + '頭を取得しました。プロフィール連携：' + profileCount + '/' + entries.length + '頭。プレレーティング取得：' + ratingCount + '/' + entries.length + '頭。馬番・馬名・Rt・騎手を確認してから登録してください。';
  panel.appendChild(note);
  const header = document.createElement('div');
  header.style.cssText = 'display:grid;grid-template-columns:44px minmax(0,1.25fr) 66px minmax(0,1fr);gap:5px;margin-top:10px;font-size:11px;color:var(--muted);';
  ['馬番','馬名','Rt','騎手'].forEach(label => {
    const cell = document.createElement('div');
    cell.textContent = label;
    header.appendChild(cell);
  });
  panel.appendChild(header);
  const rows = [];
  entries.forEach((entry, index) => {
    const jockeyRaw = String(entry.jockey || '');
    const embeddedRating = jockeyRaw.match(/(?:^|\s)(\d{2,3})\s+([A-Z](?:\s*,\s*[A-Z])*)\s*$/);
    const entryRating = entry.rating || (embeddedRating ? embeddedRating[1] : '');
    const entryRatingCategory = entry.ratingCategory || (embeddedRating ? embeddedRating[2].replace(/\s+/g, '') : '');
    const cleanJockey = embeddedRating ? jockeyRaw.slice(0, embeddedRating.index).trim() : jockeyRaw;
    const row = document.createElement('div');
    row.style.cssText = 'display:grid;grid-template-columns:44px minmax(0,1.25fr) 66px minmax(0,1fr);gap:5px;margin:7px 0;align-items:center;';
    const no = document.createElement('input');
    no.type = 'number'; no.min = '1'; no.max = '18'; no.value = String(entry.no || '');
    const name = document.createElement('input');
    name.type = 'text'; name.value = entry.name || ''; name.placeholder = '馬名';
    const jockey = document.createElement('input');
    jockey.type = 'text'; jockey.value = cleanJockey; jockey.placeholder = '騎手';
    const rating = document.createElement('input');
    rating.type = 'text'; rating.value = entryRating ? String(entryRating) + (entryRatingCategory ? ' ' + entryRatingCategory : '') : ''; rating.placeholder = 'Rt';
    [no,name,rating,jockey].forEach(input => {
      input.style.minWidth = '0'; input.style.padding = '8px 5px'; input.style.fontSize = '12px';
      input.setAttribute('aria-label', (index + 1) + '頭目 ' + (input === no ? '馬番' : input === name ? '馬名' : input === jockey ? '騎手' : 'レーティング'));
    });
    row.append(no,name,rating,jockey);
    panel.appendChild(row);
    rows.push({no,name,jockey,rating,profileCname:entry.profileCname || '',jockeyCname:entry.jockeyCname || '',sourceJockey:cleanJockey,status:entry.status || 'active',frameNo:entry.frameNo || '',sexAge:entry.sexAge || '',weightCarried:entry.weightCarried || ''});
  });
  const withdrawn = rows.filter(row => row.status !== 'active');
  if (withdrawn.length) {
    const warning = document.createElement('p');
    warning.className = 'muted';
    warning.textContent = '出走取消・競走除外の表示がある馬を検出しました。現在の登録機能では取消状態を保持できないため、安全のため一括登録を停止しています。';
    panel.appendChild(warning);
  }
  const register = document.createElement('button');
  register.type = 'button';
  register.className = 'btn';
  register.textContent = '確認して全頭を一括登録';
  register.style.cssText = 'width:100%;margin-top:8px;';
  register.disabled = withdrawn.length > 0;
  register.onclick = () => {
    if (key !== [ $('raceDate').value, $('venue').value, $('raceNo').value ].join('|')) {
      alert('レース選択が変わっています。最新の出馬表を取得し直してください。');
      return;
    }
    const parsed = rows.map(row => { const match = row.rating.value.trim().match(/^(\d{2,3})(?:\s+([A-Z](?:\s*,\s*[A-Z])*))?$/); const jockey=row.jockey.value.trim(); const sameSourceJockey=jockey.normalize('NFKC').replace(/\s/g,'')===String(row.sourceJockey||'').normalize('NFKC').replace(/\s/g,''); return {no:row.no.value.trim(),name:row.name.value.trim(),jockey,jockeyCname:sameSourceJockey?row.jockeyCname:'',rating:match ? match[1] : '',ratingCategory:match ? (match[2] || '').replace(/\s+/g,'') : '',ratingInvalid:!!row.rating.value.trim() && !match}; });
    const errors = [];
    if (parsed.length !== Number(expectedCount)) errors.push('出走頭数と登録候補の頭数が一致しません。');
    const seen = new Set();
    parsed.forEach((entry,index) => {
      if (!/^(?:[1-9]|1[0-8])$/.test(entry.no) || !entry.name || !entry.jockey) {
        errors.push((index + 1) + '頭目の馬番・馬名・騎手を確認してください。');
      }
      if (entry.ratingInvalid) errors.push((index + 1) + '頭目のレーティング表記を確認してください。');
      if (seen.has(entry.no)) errors.push('馬番' + entry.no + '番が重複しています。');
      seen.add(entry.no);
    });
    const conflicts = parsed.filter(entry => horses.some(h => String(h.no) === entry.no && h.name !== entry.name));
    if (conflicts.length) errors.push('既存データと馬番が重複：' + conflicts.map(x => x.no + '番').join('、'));
    if (errors.length) {
      alert('登録を中止しました。\n' + errors.slice(0,8).join('\n'));
      return;
    }
    let added = 0, updated = 0;
    parsed.forEach(entry => {
      const sourceRow = rows.find(row => row.no.value.trim() === entry.no);
      const profileCname = sourceRow ? sourceRow.profileCname : '';
      const old = horses.find(h => String(h.no) === entry.no && h.name === entry.name);
      if (old) { if (sourceLabel !== 'netkeiba保存データ' || !old.jockey) old.jockey = entry.jockey; if (sourceLabel === 'JRA公式') old.jockeyCname = entry.jockeyCname || ''; if (profileCname) old.jraProfileCname = profileCname; if (sourceRow) { if (sourceRow.frameNo) old.frameNo = sourceRow.frameNo; if (sourceRow.sexAge) old.sexAge = sourceRow.sexAge; if (sourceRow.weightCarried) old.weightCarried = sourceRow.weightCarried; } if (entry.rating && sourceLabel === 'JRA公式') { old.rating = entry.rating; old.ratingCategory = entry.ratingCategory; old.ratingSource = 'JRA公式プレレーティング'; } updated++; }
      else {
        horses.push({id:String(Date.now())+'-jra-'+entry.no+'-'+added,no:entry.no,name:entry.name,jockey:entry.jockey,jockeyCname:sourceLabel==='JRA公式'?entry.jockeyCname:'',jraProfileCname:profileCname,frameNo:sourceRow?.frameNo || '',sexAge:sourceRow?.sexAge || '',weightCarried:sourceRow?.weightCarried || '',rating:sourceLabel==='JRA公式'?entry.rating:'',ratingCategory:sourceLabel==='JRA公式'?entry.ratingCategory:'',ratingSource:sourceLabel==='JRA公式'&&entry.rating?'JRA公式プレレーティング':'',classRecord:'unknown',runningStyle:'unknown',ability:0,course:0,form:0,pace:5,condition:0,jockeyScore:0,draw:0,bias:0});
        added++;
      }
    });
    persist();
    $('importResult').textContent = sourceLabel + '出馬表から ' + parsed.length + '頭を登録：新規 ' + added + '頭、既存更新 ' + updated + '頭。脚質・評価点は未確認です。';
    register.disabled = true;
    register.textContent = '登録済み';
  };
  panel.appendChild(register);
}
async function maybeAutoFetchJraEntries(raceData) {
  const date = $('raceDate').value, venue = $('venue').value, no = $('raceNo').value;
  if (!date || !venue || !no) return;
  const key = [date,venue,no].join('|');
  if (key === lastJraEntriesLookupKey || jraEntriesLookupBusy) return;
  lastJraEntriesLookupKey = key;
  jraEntriesLookupBusy = true;
  let status = document.getElementById('umaJraEntriesStatus');
  if (!status) {
    status = document.createElement('p');
    status.id = 'umaJraEntriesStatus';
    status.className = 'muted';
    $('imagePreview').insertAdjacentElement('afterend', status);
  }
  status.textContent = '出馬表を自動取得しています…';
  try {
    const query = new URLSearchParams({date,venue,no});
    const apiBase = location.hostname.endsWith('.workers.dev') ? location.origin : 'https://uma-baba-api.norihisa-19740617.workers.dev';
    const url = apiBase + '/entries?' + query.toString() + '&_=' + Date.now();
    const response = await fetch(url,{cache:'no-store'});
    const result = await response.json();
    if (key !== [$('raceDate').value,$('venue').value,$('raceNo').value].join('|')) return;
    if (!response.ok || !result.ok || !result.data || !Array.isArray(result.data.entries)) {
      const detail = result.diagnostics
        ? '（取得候補 ' + result.diagnostics.candidateRows + '行／読取 ' + result.diagnostics.parsedCount + '頭／期待 ' + result.diagnostics.expectedCount + '頭）'
        : '';
      throw new Error((result.error || 'JRA公式出馬表を取得できませんでした。') + detail);
    }
    const expected = Number(raceData.fieldSize);
    if (!expected || result.data.entries.length !== expected) {
      throw new Error('出走頭数が一致しないため登録候補にしません。');
    }
    const sourceLabel = result.data.source === 'netkeiba保存データ' ? 'netkeiba保存データ' : result.data.source === 'netkeiba' ? 'netkeiba' : 'JRA公式';
    const snapshotDateLabel = result.data.sourceFetchedAt ? '（取得日 ' + String(result.data.sourceFetchedAt).slice(0,10) + '）' : '';
    status.textContent = sourceLabel + snapshotDateLabel + '出馬表を取得しました：' + result.data.entries.length + '頭。下の一覧を確認してください。';
    showJraEntriesPanel(result.data.entries,expected,key,sourceLabel);
  } catch (error) {
    status.textContent = '出馬表の自動取得：' + error.message + ' 画像OCRまたは予備入力は引き続き利用できます。';
  } finally {
    jraEntriesLookupBusy = false;
    const current = [$('raceDate').value,$('venue').value,$('raceNo').value].join('|');
    if (current !== key) { lastJraEntriesLookupKey = ''; }
  }
}


function backtestRunKey(run){
 if(!run||typeof run!=='object')return '';
 if(run.raceCname)return 'JRA|'+String(run.raceCname).trim();
 const date=String(run.date||'').trim();
 const venue=String(run.venue||'').trim();
 const raceName=String(run.raceName||'').trim();
 const distance=Number(run.distance);
 const surface=String(run.surface||'').trim();
 if(!date||!venue||!raceName||!Number.isFinite(distance)||distance<=0||!['芝','ダート','障害'].includes(surface))return '';
 return ['ALT',date,venue,raceName,String(distance),surface].join('|');
}

function compactMarginArchive(items){
 const runFields=['raceCname','date','venue','raceName','distance','surface','going','finish','fieldSize','popularity','carriedWeight','bodyWeight','marginText','marginToWinner','marginFetched','marginNotApplicable','resultStatus','excluded','paceFetched','cornerNumbers','cornerPositions','last3F','lapTimes'];
 return (Array.isArray(items)?items:[]).map(h=>({
  profileCname:h.profileCname||'',
  name:h.name||'',
  jraPastRuns:(Array.isArray(h.jraPastRuns)?h.jraPastRuns:[]).slice(0,15).map(run=>{
   const compact={};
   runFields.forEach(key=>{if(run[key]!==undefined&&run[key]!==null)compact[key]=run[key];});
   return compact;
  })
 }));
}
function saveMarginArchive(items){
 const key='uma_margin_backtest_archive_v1';
 const compact=compactMarginArchive(items);
 localStorage.setItem(key,JSON.stringify(compact));
 return compact;
}

function runMarginBacktest(){
 const races=new Map();
 const archiveKey='uma_margin_backtest_archive_v1';
 let archived=[];
 try{archived=JSON.parse(localStorage.getItem(archiveKey)||'[]');}catch{}
 const archiveMap=new Map(archived.map(h=>[h.profileCname||h.name,h]));
 horses.filter(h=>Array.isArray(h.jraPastRuns)&&h.jraPastRuns.length).forEach(h=>{
  const key=h.jraProfileCname||h.name;
  if(!key)return;
  const existing=archiveMap.get(key)||{profileCname:key,name:h.name||'',jraPastRuns:[]};
  const runMap=new Map();
   (existing.jraPastRuns||[]).forEach((run,index)=>{const runKey=backtestRunKey(run);runMap.set(runKey||('UNKEYED|existing|'+index),run);});
  let unkeyedIndex=0;
  h.jraPastRuns.slice(0,10).forEach(run=>{
   const runKey=backtestRunKey(run);
   const previous=runKey?runMap.get(runKey):null;
   if(runKey&&!previous)runMap.set(runKey,run);
   else if(!runKey)runMap.set('UNKEYED|incoming|'+(unkeyedIndex++),run);
   else if(runKey&&run.marginFetched===true)runMap.set(runKey,run);
   else if(runKey&&run.surface==='障害'&&previous?.surface!=='障害'){
    runMap.set(runKey,{...previous,...run,marginFetched:previous?.marginFetched===true||run.marginFetched===true});
   }
  });
  existing.name=h.name||existing.name;
  existing.jraPastRuns=[...runMap.values()];
  archiveMap.set(key,existing);
 });
 const dateValue=value=>{const m=String(value||'').match(/(\d{4})年?(\d{1,2})月?(\d{1,2})日?/);return m?Number(m[1])*10000+Number(m[2])*100+Number(m[3]):0;};
 archived=[...archiveMap.values()].map(h=>({...h,jraPastRuns:[...(h.jraPastRuns||[])].sort((a,b)=>dateValue(b.date)-dateValue(a.date))}));
 archived=saveMarginArchive(archived);
 // 同条件の過去実績が2走未満なら補正しない。単発実績への過剰適合を避ける。
 const minConditionRuns=2;
 const backtestHorses=archived;
 backtestHorses.forEach(h=>{
  const runs=Array.isArray(h.jraPastRuns)?h.jraPastRuns:[];
  runs.slice(0,7).forEach((run,index)=>{
   if(!run.raceCname||!Number.isFinite(Number(run.finish))||Number(run.finish)<1)return;
   const raceKey='JRA|'+String(run.raceCname).trim();
   // 直近10走の範囲内で、対象レースより古い最大5走を予測材料にする。
   const prior=runs.slice(index+1,10).filter(r=>jraRunPerformance(r,false)!==null).slice(0,5);
   // 予測材料が3走未満の対象は、比較の安定性を優先して除外する。
   if(prior.length<3)return;
   const without=weightedRunAverage(prior,false),withMargin=weightedRunAverage(prior,true);
   if(without===null||withMargin===null)return;
   if(!races.has(raceKey))races.set(raceKey,[]);
   races.get(raceKey).push({
    id:h.id||h.profileCname||h.name||String(h.no),name:h.name,finish:Number(run.finish),without,withMargin,
    priorRunCount:prior.length,priorRuns:prior,
    marginRunCount:prior.filter(r=>r.marginFetched===true&&Number.isFinite(Number(r.marginToWinner))).length
   });
  });
 });
 let racesUsed=0,pairs=0,correctWithout=0,correctWith=0,changedOrderPairs=0,tieChangePairs=0;
 let improvedPairs=0,worsenedPairs=0,sameOutcomePairs=0,shiftTotal=0,shiftCount=0,priorRunsUsed=0,marginRunsUsed=0;
 let jurisdictionCoverage={中央:{total:0,margin:0},地方:{total:0,margin:0},不明:{total:0,margin:0}};
 let raceAverageWithoutTotal=0,raceAverageWithTotal=0,raceAverageRaceCount=0;
 races.forEach(entries=>{
  const unique=[...new Map(entries.map(entry=>[entry.id,entry])).values()].filter(entry=>Number.isFinite(entry.finish));
  if(unique.length<3)return;
  racesUsed++;
  unique.forEach(entry=>{
   shiftTotal+=Math.abs(entry.withMargin-entry.without);
   shiftCount++;
   priorRunsUsed+=entry.priorRunCount;
   marginRunsUsed+=entry.marginRunCount;
   entry.priorRuns.forEach(run=>{const jurisdiction=runJurisdiction(run);const key=jurisdictionCoverage[jurisdiction]?jurisdiction:'不明';jurisdictionCoverage[key].total++;if(run.marginFetched===true&&Number.isFinite(Number(run.marginToWinner)))jurisdictionCoverage[key].margin++;});
  });
  let raceCorrectWithout=0,raceCorrectWith=0,racePairs=0;
  for(let i=0;i<unique.length;i++)for(let j=i+1;j<unique.length;j++){
   const a=unique[i],b=unique[j];
   if(a.finish===b.finish)continue;
   pairs++;
   const actualA=a.finish<b.finish;
   const predWithout=a.without===b.without?null:a.without>b.without;
   const predWith=a.withMargin===b.withMargin?null:a.withMargin>b.withMargin;
   const outcome=(prediction)=>prediction===null ? 0.5 : (prediction===actualA ? 1 : 0);
   const before=outcome(predWithout),after=outcome(predWith);
   if(predWithout!==null&&predWith!==null&&predWithout!==predWith)changedOrderPairs++;
   else if((predWithout===null)!==(predWith===null))tieChangePairs++;
   if(after>before)improvedPairs++;
   else if(after<before)worsenedPairs++;
   else sameOutcomePairs++;
   correctWithout+=before;
   correctWith+=after;
   raceCorrectWithout+=before;
   raceCorrectWith+=after;
   racePairs++;
  }
  if(racePairs){raceAverageWithoutTotal+=raceCorrectWithout/racePairs*100;raceAverageWithTotal+=raceCorrectWith/racePairs*100;raceAverageRaceCount++;}
 });
 const el=$('marginBacktestResult');
 if(!el)return;
 if(!racesUsed||!pairs){
  el.textContent='検証に必要な同一レース出走馬の重複データがまだ不足しています。全頭の過去成績を取得した状態で、今後データを蓄積してから再確認してください。';
  return;
 }
 const base=correctWithout/pairs*100,adjusted=correctWith/pairs*100,diff=adjusted-base;
 const coverage=priorRunsUsed?marginRunsUsed/priorRunsUsed*100:0;
 el.innerHTML='<div class="info">各馬の直近10走を対象範囲とし、その中の最大7走を検証します。各対象レースより前の成績（最大5走・3走以上）だけで予測し、未来の成績は使用しません。</div>'+
 '<p><b>検証レース：</b>'+racesUsed+'レース　<b>比較ペア：</b>'+pairs+'組</p>'+
 '<p><b>着差補正なし：</b>'+base.toFixed(1)+'%　<b>着差補正あり：</b>'+adjusted.toFixed(1)+'%</p>'+
 '<p><b>差：</b>'+(diff>0?'+':'')+diff.toFixed(1)+'ポイント（比較ペア単位）</p>'+
 '<p><b>レース均等平均：</b>補正なし '+(raceAverageWithoutTotal/raceAverageRaceCount).toFixed(1)+'% → 補正あり '+(raceAverageWithTotal/raceAverageRaceCount).toFixed(1)+'%（'+((raceAverageWithTotal-raceAverageWithoutTotal)/raceAverageRaceCount>0?'+':'')+((raceAverageWithTotal-raceAverageWithoutTotal)/raceAverageRaceCount).toFixed(1)+'ポイント）</p>'+
 '<p class="muted">レース均等平均は各レースの正解率を計算してから平均し、1レースを1票として扱います。</p>'+
 '<p><b>予測順位が入れ替わった比較：</b>'+changedOrderPairs+'/'+pairs+'組　<b>同点との変化：</b>'+tieChangePairs+'組</p>'+
 '<p><b>補正で正解に改善：</b>'+improvedPairs+'組　<b>不正解に悪化：</b>'+worsenedPairs+'組　<b>正誤変化なし：</b>'+sameOutcomePairs+'組</p>'+
 '<p><b>着差データの利用率：</b>'+marginRunsUsed+'/'+priorRunsUsed+'走（'+coverage.toFixed(1)+'%）</p>'+
 '<p><b>中央：</b>'+jurisdictionCoverage['中央'].margin+'/'+jurisdictionCoverage['中央'].total+'走　<b>地方：</b>'+jurisdictionCoverage['地方'].margin+'/'+jurisdictionCoverage['地方'].total+'走　<b>分類不明：</b>'+jurisdictionCoverage['不明'].margin+'/'+jurisdictionCoverage['不明'].total+'走</p>'+
 '<p><b>1頭あたりの平均スコア変化：</b>'+(shiftCount?(shiftTotal/shiftCount*100).toFixed(3):'0.000')+'（相対スコア）</p>'+
 '<p class="muted">正解・不正解の改善数と悪化数、順位の入れ替わり、着差データの利用率を分けて表示しています。小規模検証のため、補正値の採用・変更は対象数を増やしてから判断します。</p>';
}
$('runMarginBacktest')?.addEventListener('click',runMarginBacktest);

function runGoingBacktest(){
 const minConditionRuns=2; // 同じ芝・ダート×馬場状態の過去成績が2走以上ある場合のみ補正
 const races=new Map();
 const archiveKey='uma_margin_backtest_archive_v1';
 let archived=[];
 try{archived=JSON.parse(localStorage.getItem(archiveKey)||'[]');}catch{}
 const archiveMap=new Map(archived.map(h=>[h.profileCname||h.name,h]));
 horses.filter(h=>Array.isArray(h.jraPastRuns)&&h.jraPastRuns.length).forEach(h=>{
  const key=h.jraProfileCname||h.name;
  if(!key)return;
  const existing=archiveMap.get(key)||{profileCname:key,name:h.name||'',jraPastRuns:[]};
  const runMap=new Map();
   (existing.jraPastRuns||[]).forEach((run,index)=>{const runKey=backtestRunKey(run);runMap.set(runKey||('UNKEYED|existing|'+index),run);});
  let unkeyedIndex=0;
  h.jraPastRuns.slice(0,10).forEach(run=>{
   const runKey=backtestRunKey(run);
   const previous=runKey?runMap.get(runKey):null;
   if(runKey&&!previous)runMap.set(runKey,run);
   else if(!runKey)runMap.set('UNKEYED|incoming|'+(unkeyedIndex++),run);
   else if(runKey&&run.marginFetched===true)runMap.set(runKey,run);
   else if(runKey&&run.surface==='障害'&&previous?.surface!=='障害'){
    runMap.set(runKey,{...previous,...run,marginFetched:previous?.marginFetched===true||run.marginFetched===true});
   }
  });
  existing.name=h.name||existing.name;
  existing.jraPastRuns=[...runMap.values()];
  archiveMap.set(key,existing);
 });
 const dateValue=value=>{const m=String(value||'').match(/(\d{4})年?(\d{1,2})月?(\d{1,2})日?/);return m?Number(m[1])*10000+Number(m[2])*100+Number(m[3]):0;};
 archived=[...archiveMap.values()].map(h=>({...h,jraPastRuns:[...(h.jraPastRuns||[])].sort((a,b)=>dateValue(b.date)-dateValue(a.date))}));
 archived=saveMarginArchive(archived);
 const goingClass=value=>{
  const text=String(value||'').replace(/\s/g,'');
  if(text.includes('不良'))return '不良';
  if(text.includes('稍'))return '稍重';
  if(text.includes('重'))return '重';
  if(text.includes('良'))return '良';
  return '';
 };
 const backtestHorses=archived;
 let targetEntries=0,matchedEntries=0,priorRunsUsed=0,conditionRunsUsed=0;
 backtestHorses.forEach(h=>{
  const runs=Array.isArray(h.jraPastRuns)?h.jraPastRuns:[];
  runs.slice(0,7).forEach((run,index)=>{
   const targetGoing=goingClass(run.going);
   const raceKey=backtestRunKey(run);
   if(!raceKey||!Number.isFinite(Number(run.finish))||Number(run.finish)<1||
      !['芝','ダート'].includes(run.surface)||!targetGoing)return;
   const prior=runs.slice(index+1,10).filter(r=>jraRunPerformance(r,false)!==null).slice(0,5);
   if(prior.length<3)return;
   const without=weightedRunAverage(prior,false);
   if(without===null)return;
   const matching=prior.filter(r=>r.surface===run.surface&&goingClass(r.going)===targetGoing&&jraRunPerformance(r,false)!==null);
   let withGoing=without;
   if(matching.length>=minConditionRuns){
    const conditionAverage=weightedRunAverage(matching,false);
    if(conditionAverage!==null){
     const reliability=matching.length/(matching.length+(matching.length===2?4:2)); // 2走だけの条件は過剰補正を避けて強めに縮小
     withGoing=without+(conditionAverage-without)*reliability;
     matchedEntries++;
     conditionRunsUsed+=matching.length;
    }
   }
   targetEntries++;
   priorRunsUsed+=prior.length;
   if(!races.has(raceKey))races.set(raceKey,[]);
   races.get(raceKey).push({
    id:h.id||h.profileCname||h.name||String(h.no),name:h.name,
    fieldSize:Number(run.fieldSize)||null,
    finish:Number(run.finish),without,withGoing,
    priorRunCount:prior.length,conditionRunCount:matching.length,
    conditionKey:run.surface+'|'+targetGoing
   });
  });
 });
 let racesUsed=0,pairs=0,correctWithout=0,correctWith=0;
 let changed=0,tieChange=0,improved=0,worsened=0,same=0;
 const raceStats=new Map();
 const makeCoverageStats=()=>({races:0,entries:0,fieldSlots:0,pairs:0,correctWithout:0,correctWith:0,raceCount:0,raceAccuracyWithout:0,raceAccuracyWith:0});
 const coverageStats={full:makeCoverageStats(),partial:makeCoverageStats(),unknown:makeCoverageStats()};
 let eligibleEntries=0,eligibleFieldSlots=0,unknownFieldRaces=0;
 const conditionStats=new Map();
 let unclassifiedConditionPairs=0;
 races.forEach((entries,raceKey)=>{
  const unique=[...new Map(entries.map(entry=>[entry.id,entry])).values()].filter(entry=>Number.isFinite(entry.finish));
  if(unique.length<3)return;
  racesUsed++;
  const fieldSizes=[...new Set(unique.map(entry=>Number(entry.fieldSize)).filter(value=>Number.isFinite(value)&&value>0))];
  const expectedFieldSize=fieldSizes.length===1?fieldSizes[0]:null;
  const coverageType=expectedFieldSize===null||unique.length>expectedFieldSize?'unknown':unique.length===expectedFieldSize?'full':'partial';
  const coverage=coverageStats[coverageType];
  coverage.races++;
  coverage.entries+=unique.length;
  if(expectedFieldSize!==null){coverage.fieldSlots+=expectedFieldSize;eligibleEntries+=unique.length;eligibleFieldSlots+=expectedFieldSize;}
  else unknownFieldRaces++;
  const raceStat={pairs:0,correctWithout:0,correctWith:0};
  raceStats.set(raceKey,raceStat);
  for(let i=0;i<unique.length;i++)for(let j=i+1;j<unique.length;j++){
   const a=unique[i],b=unique[j];
   if(a.finish===b.finish)continue;
   pairs++;
   const actualA=a.finish<b.finish;
   const before=a.without===b.without?null:a.without>b.without;
   const after=a.withGoing===b.withGoing?null:a.withGoing>b.withGoing;
   const outcome=prediction=>prediction===null?0.5:(prediction===actualA?1:0);
   const oldResult=outcome(before),newResult=outcome(after);
   if(a.conditionKey&&a.conditionKey===b.conditionKey){
    let stat=conditionStats.get(a.conditionKey);
    if(!stat){stat={surface:a.conditionKey.split('|')[0],going:a.conditionKey.split('|')[1],races:new Set(),raceStats:new Map(),pairs:0,correctWithout:0,correctWith:0,changed:0,improved:0,worsened:0};conditionStats.set(a.conditionKey,stat);}
    stat.races.add(raceKey);
    stat.pairs++;
    stat.correctWithout+=oldResult;
    stat.correctWith+=newResult;
    let conditionRace=stat.raceStats.get(raceKey);
    if(!conditionRace){conditionRace={pairs:0,correctWithout:0,correctWith:0};stat.raceStats.set(raceKey,conditionRace);}
    conditionRace.pairs++;
    conditionRace.correctWithout+=oldResult;
    conditionRace.correctWith+=newResult;
    if(before!==null&&after!==null&&before!==after)stat.changed++;
    if(newResult>oldResult)stat.improved++;
    else if(newResult<oldResult)stat.worsened++;
   }else unclassifiedConditionPairs++;
   if(before!==null&&after!==null&&before!==after)changed++;
   else if((before===null)!==(after===null))tieChange++;
   if(newResult>oldResult)improved++;
   else if(newResult<oldResult)worsened++;
   else same++;
   correctWithout+=oldResult;
   correctWith+=newResult;
   raceStat.pairs++;
   raceStat.correctWithout+=oldResult;
   raceStat.correctWith+=newResult;
   coverage.pairs++;
   coverage.correctWithout+=oldResult;
   coverage.correctWith+=newResult;
  }
  if(raceStat.pairs){
   coverage.raceCount++;
   coverage.raceAccuracyWithout+=raceStat.correctWithout/raceStat.pairs;
   coverage.raceAccuracyWith+=raceStat.correctWith/raceStat.pairs;
  }
 });
 const el=$('goingBacktestResult');
 if(!el)return;
 if(!racesUsed||!pairs){
  el.textContent='馬場状態別の比較に必要な同一レースのデータが不足しています。過去成績を蓄積してから再検証してください。対象候補 '+targetEntries+'件／同条件サンプル2走以上 '+matchedEntries+'件。';
  return;
 }
 const base=correctWithout/pairs*100,adjusted=correctWith/pairs*100,diff=adjusted-base;
 const validRaceStats=[...raceStats.values()].filter(stat=>stat.pairs>0);
 const raceAverageWithout=validRaceStats.reduce((sum,stat)=>sum+stat.correctWithout/stat.pairs,0)/validRaceStats.length*100;
 const raceAverageWith=validRaceStats.reduce((sum,stat)=>sum+stat.correctWith/stat.pairs,0)/validRaceStats.length*100;
 const raceAverageDiff=raceAverageWith-raceAverageWithout;
 const conditionOrder=['芝','ダート'];
 const goingOrder=['良','稍重','重','不良'];
 const conditionBreakdown=[...conditionStats.values()].sort((a,b)=>conditionOrder.indexOf(a.surface)-conditionOrder.indexOf(b.surface)||goingOrder.indexOf(a.going)-goingOrder.indexOf(b.going));
 const coverageRate=eligibleFieldSlots?eligibleEntries/eligibleFieldSlots*100:null;
 const coverageLine=(label,item)=>{
  if(!item.pairs)return '<p><b>'+label+'：</b>'+item.races+'レース・比較データなし</p>';
  const before=item.correctWithout/item.pairs*100,after=item.correctWith/item.pairs*100;
  const diff=after-before;
  const raceBefore=item.raceCount?item.raceAccuracyWithout/item.raceCount*100:null;
  const raceAfter=item.raceCount?item.raceAccuracyWith/item.raceCount*100:null;
  return '<p><b>'+label+'：</b>'+item.races+'レース・'+item.pairs+'組／補正なし '+before.toFixed(1)+'% → 補正あり '+after.toFixed(1)+'%（'+(diff>0?'+':'')+diff.toFixed(1)+'pt）'+(raceBefore===null?'':'／レース均等 '+raceBefore.toFixed(1)+'% → '+raceAfter.toFixed(1)+'%')+'</p>';
 };
 const coverageHtml='<p><b>出走頭数カバー率：</b>'+(eligibleFieldSlots?eligibleEntries+'/'+eligibleFieldSlots+'頭（'+coverageRate.toFixed(1)+'%）':'確認できる頭数なし')+'／全頭一致 '+coverageStats.full.races+'レース・'+coverageStats.full.pairs+'組</p>'+
  coverageLine('全頭一致レースのみ',coverageStats.full)+
  coverageLine('一部のみ一致',coverageStats.partial)+
  '<p class="muted">同一レース候補 '+races.size+'組のうち、3頭以上を照合できた '+racesUsed+'レースを集計。3頭未満 '+(races.size-racesUsed)+'組は除外。'+(unknownFieldRaces?'出走頭数を照合できないレース '+unknownFieldRaces+'件。':'')+'全体値はアーカイブ内の馬だけを比較した参考値です。全頭一致サンプルを増やすまで採点への反映は保留します。</p>';
 const conditionHtml='<p><b>条件別内訳（比較ペア単位）</b></p>'+conditionBreakdown.map(stat=>{
  const beforeRate=stat.correctWithout/stat.pairs*100,afterRate=stat.correctWith/stat.pairs*100;
  const change=afterRate-beforeRate;
  const sampleNote=stat.races.size<10?'（少数データ・参考値）':'';
  const raceValues=[...stat.raceStats.values()].filter(item=>item.pairs>0);
  const raceBefore=raceValues.reduce((sum,item)=>sum+item.correctWithout/item.pairs,0)/raceValues.length*100;
  const raceAfter=raceValues.reduce((sum,item)=>sum+item.correctWith/item.pairs,0)/raceValues.length*100;
  return '<p><b>'+stat.surface+'・'+stat.going+'</b>：'+stat.races.size+'レース・'+stat.pairs+'組'+sampleNote+'／補正なし '+beforeRate.toFixed(1)+'% → 補正あり '+afterRate.toFixed(1)+'%（'+(change>0?'+':'')+change.toFixed(1)+'pt）／レース均等平均 '+raceBefore.toFixed(1)+'% → '+raceAfter.toFixed(1)+'%（'+(raceAfter-raceBefore>0?'+':'')+(raceAfter-raceBefore).toFixed(1)+'pt）／改善 '+stat.improved+'・悪化 '+stat.worsened+'組</p>';
 }).join('')+(unclassifiedConditionPairs?'<p class="muted">条件不一致などで内訳に分類できなかった比較：'+unclassifiedConditionPairs+'組（全体集計には含む）</p>':'');
 el.innerHTML='<div class="info">各馬の直近10走を対象とし、最大7走を検証。各対象レースより前の成績（最大5走・3走以上）のみを使用します。同じ芝・ダートかつ同じ馬場状態の過去成績が2走以上ある場合だけ、その成績を重み付けして補正します。</div>'+
 '<p><b>検証レース：</b>'+racesUsed+'レース　<b>比較ペア：</b>'+pairs+'組</p>'+
 '<p><b>馬場補正なし：</b>'+base.toFixed(1)+'%　<b>馬場状態補正あり：</b>'+adjusted.toFixed(1)+'%</p>'+
 '<p><b>差：</b>'+(diff>0?'+':'')+diff.toFixed(1)+'ポイント（比較ペア単位）</p>'+
 '<p><b>レース均等平均：</b>補正なし '+raceAverageWithout.toFixed(1)+'% → 補正あり '+raceAverageWith.toFixed(1)+'%（'+(raceAverageDiff>0?'+':'')+raceAverageDiff.toFixed(1)+'ポイント）</p>'+
 '<p class="muted">レース均等平均は各レースの正解率を計算してから平均し、1レースを1票として扱います。</p>'+
 '<p><b>予測順位が入れ替わった比較：</b>'+changed+'/'+pairs+'組　<b>同点との変化：</b>'+tieChange+'組</p>'+
 '<p><b>補正で正解に改善：</b>'+improved+'組　<b>不正解に悪化：</b>'+worsened+'組　<b>正誤変化なし：</b>'+same+'組</p>'+
 '<p><b>同条件サンプル2走以上で補正した対象件数：</b>'+matchedEntries+'/'+targetEntries+'件　<b>同条件成績：</b>'+conditionRunsUsed+'走　<b>予測材料：</b>'+priorRunsUsed+'走</p>'+coverageHtml+conditionHtml+
 '<p class="muted">この検証は芝・ダートと良・稍重・重・不良の組み合わせだけを対象にしています。含水率・クッション値・内外の有利不利は含みません。小規模検証のため、結果が良くても採点への反映はサンプルを増やしてから判断します。</p>';
}



function jraDateKey(value){
 const text=String(value||'').trim();
 const iso=text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 const jp=text.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日/);
 const match=iso||jp;
 return match?Number(match[1])*10000+Number(match[2])*100+Number(match[3]):0;
}
// Historical race evaluation must never use same-day or later results from a horse profile.
function jraRunsBeforeRaceDate(runs,raceDate){
 const cutoff=jraDateKey(raceDate);
 if(!cutoff||!Array.isArray(runs))return [];
 return runs.filter(run=>{const date=jraDateKey(run?.date);return date>0&&date<cutoff;});
}
function isPriorRaceDate(value,targetDateKey){
 const match=String(value||'').match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
 const runDateKey=match?Number(match[1])*10000+Number(match[2])*100+Number(match[3]):0;
 return Number.isFinite(targetDateKey)&&targetDateKey>0&&runDateKey>0&&runDateKey<targetDateKey;
}

function normalizeRegionalHorseName(value){
 return String(value||'').normalize('NFKC')
  .replace(/^(?:マルガイ|カクチ|マルチ)\s*/,'')
  .replace(/[（(【\[].*?[）)】\]]/g,'')
  .replace(/[\s　]+/g,'').replace(/[・･]/g,'').trim();
}
function mergeRegionalHorseRuns(horse,profile,targetDateKey){
 if(!horse||!profile?.ok||!Array.isArray(profile.runs))return -1;
 if(normalizeRegionalHorseName(horse.name)!==normalizeRegionalHorseName(profile.name))return -1;
 const key=run=>[run.date,run.venue,run.raceName,run.distance].join('|');
 const merged=new Map();
 (Array.isArray(horse.jraPastRuns)?horse.jraPastRuns:[]).forEach(run=>{
  if(isPriorRaceDate(run.date,targetDateKey))merged.set(key(run),run);
 });
 let added=0;
 profile.runs.forEach(run=>{
  if(!isPriorRaceDate(run.date,targetDateKey))return;
  const runKey=key(run);
  if(merged.has(runKey)){
   const existing=merged.get(runKey);
   merged.set(runKey,{...run,...existing,source:existing.source||run.source});
  }else{merged.set(runKey,run);added++;}
 });
 horse.jraPastRuns=[...merged.values()].sort((a,b)=>jraDateKey(b.date)-jraDateKey(a.date));
 horse.regionalProfileFetchedAt=new Date().toISOString();
 return added;
}
function applyJraOfficialResultStatus(run, margin){
 const source=String(margin?.resultStatus||margin?.status||run?.resultStatus||run?.finishText||'');
 const resultStatus=/除外|^除$/.test(source)?'excluded':/取消/.test(source)?'cancelled':/競走中止|中止/.test(source)?'dnf':/失格/.test(source)?'disqualified':'';
 if(!resultStatus)return run;
 run.resultStatus=resultStatus;
 run.excluded=resultStatus==='excluded'||resultStatus==='cancelled';
 run.marginNotApplicable=true;
 run.marginFetched=false;
 run.finish=null;
 return run;
}

async function fetchJraHorseProfiles() {
 const button=$('fetchJraProfiles'), status=$('jraProfileStatus');
 if(!horses.length){status.textContent='先に出馬表を登録してください。';return;}
 const targetRaceDate=$('raceDate')?.value||'';
 if(!jraDateKey(targetRaceDate)){status.textContent='対象レースの開催日を確認してください。';return;}
 const targets=horses.filter(h=>h.jraProfileCname);
 if(!targets.length){status.textContent='JRA公式プロフィール連携情報がありません。出馬表を再取得して登録してください。';return;}
 if(targets.length!==horses.length){
  status.textContent='プロフィール連携情報がある馬は '+targets.length+'/'+horses.length+'頭です。不足があるため今回は取得しません。出馬表を再取得してください。';
  return;
 }
 button.disabled=true; status.textContent='JRA公式から '+targets.length+'頭の過去成績を取得しています…';
 try{
  const profiles=[];
  // Cloudflare Worker subrequest budget: isolate two horses per invocation.
  for(let i=0;i<targets.length;i+=2){
   const batch=targets.slice(i,i+2);
   status.textContent='JRA公式プロフィール取得中… '+Math.min(i+batch.length,targets.length)+'/'+targets.length+'頭';
   const query=new URLSearchParams({cname:batch.map(h=>h.jraProfileCname).join(',')});
   const url='https://uma-baba-api.norihisa-19740617.workers.dev/profiles?'+query.toString()+'&_='+Date.now();
   const response=await fetch(url,{cache:'no-store'});
   const result=await response.json();
   if(!response.ok||!result.ok||!result.data||!Array.isArray(result.data.profiles))throw new Error(result.error||'JRA公式プロフィールを取得できませんでした。');
   profiles.push(...result.data.profiles);
   if(i+batch.length<targets.length)await new Promise(resolve=>setTimeout(resolve,250));
  }
  const normalizeHorseName=value=>String(value||'').normalize('NFKC').replace(/^(?:マルガイ|カクチ|マルチ)\s*/,'').replace(/[（(【\[].*?[）)】\]]/g,'').replace(/(ブリンカー着用|チークピーシズ着用|シャドーロール着用|ホライゾネット着用|メンコ着用|リングハミ着用|クロス鼻革着用|舌を括る|舌括り着用)/g,'').replace(/[\s　]+/g,'').replace(/[・･]/g,'').trim();
  let success=0;
  profiles.forEach(profile=>{
   if(!profile.ok||!Array.isArray(profile.runs))return;
   const horse=horses.find(h=>h.jraProfileCname===profile.profileCname);
   if(!horse)return;
   if(normalizeHorseName(horse.name)!==normalizeHorseName(profile.name)){
    profile.ok=false;profile.error='出馬表とJRA公式プロフィールの馬名が一致しません（'+horse.name+' / '+(profile.name||'未確認')+'）';
    return;
   }
   profile.runs=jraRunsBeforeRaceDate(profile.runs,targetRaceDate);
   if(!profile.runs.length){profile.ok=false;profile.error='対象レース以前の過去成績がありません';return;}
   horse.jraPastRuns=profile.runs;
   horse.jraProfileFetchedAt=new Date().toISOString();
   horse.jraProfileSourceHost=profile.sourceHost||'';
   success++;
  });
  // NAR公式履歴を取得し、予想対象日より前のデータだけをJRA履歴へ統合する。
  let regionalSuccess=0,regionalRunAdded=0,regionalErrors=[];
  try{
   const names=horses.map(h=>String(h.name||'').trim()).filter(Boolean);
   if(names.length){
    const regionalQuery=new URLSearchParams({names:names.join(',')});
    const regionalUrl='https://uma-baba-api.norihisa-19740617.workers.dev/regional-profiles?'+regionalQuery.toString()+'&_='+Date.now();
    const regionalResponse=await fetch(regionalUrl,{cache:'no-store'});
    const regionalData=await regionalResponse.json();
    if(!regionalResponse.ok||!regionalData.ok||!Array.isArray(regionalData.data?.profiles))throw new Error(regionalData.error||'NAR公式プロフィールを取得できませんでした。');
    regionalData.data.profiles.forEach(profile=>{
     if(!profile.ok||!Array.isArray(profile.runs)){if(profile.error)regionalErrors.push(profile.name+': '+profile.error);return;}
     const horse=horses.find(h=>normalizeRegionalHorseName(h.name)===normalizeRegionalHorseName(profile.name));
     if(!horse)return;
     const added=mergeRegionalHorseRuns(horse,profile,jraDateKey(targetRaceDate));
     if(added<0)return;
     regionalRunAdded+=added;
     regionalSuccess++;
    });
   }
  }catch(error){regionalErrors.push(String(error?.message||error));}
  const cnameSet=new Set();
  profiles.filter(p=>p.ok).forEach(p=>(p.runs||[]).filter(run=>run.raceCname).slice(0,15).forEach(run=>cnameSet.add(run.raceCname)));
  const raceCnames=[...cnameSet], marginResults={}, marginFailures={};
  // 過去レース結果（着差・コーナー情報）を端末内に保存し、再取得を抑える。
  const raceCacheKey='uma_jra_race_data_cache_v1';
  let raceCache={};
  try{
   const saved=JSON.parse(localStorage.getItem(raceCacheKey)||'{}');
   if(saved&&saved.version===1&&saved.races&&typeof saved.races==='object')raceCache=saved.races;
  }catch{}
  const cacheMaxAge=180*24*60*60*1000;
  raceCnames.forEach(cname=>{
   const entry=raceCache[cname];
   const age=entry?.fetchedAt?Date.now()-Date.parse(entry.fetchedAt):Infinity;
   if(entry?.rows&&typeof entry.rows==='object'&&Number.isFinite(age)&&age>=0&&age<cacheMaxAge)marginResults[cname]=entry.rows;
  });
  const missingRaceCnames=raceCnames.filter(cname=>!marginResults[cname]);
  for(let i=0;i<missingRaceCnames.length;i++){
   const batch=missingRaceCnames.slice(i,i+1);
   status.textContent='過去成績 '+success+'/'+targets.length+'頭取得済み。未取得の結果ページを照合中… '+Math.min(i+batch.length,missingRaceCnames.length)+'/'+missingRaceCnames.length+'レース';
   const marginQuery=new URLSearchParams({cname:batch.join(',')});
   const marginUrl='https://uma-baba-api.norihisa-19740617.workers.dev/margins?'+marginQuery.toString()+'&_='+Date.now();
   const marginResponse=await fetch(marginUrl,{cache:'no-store'});
   const marginData=await marginResponse.json();
   if(!marginResponse.ok||!marginData.ok||!marginData.data)throw new Error(marginData.error||'結果ページの分割取得に失敗しました（HTTP '+marginResponse.status+'）。');
   Object.assign(marginFailures,marginData.data.failures||{});
   Object.entries(marginData.data.results||{}).forEach(([cname,rows])=>{
    if(!rows||typeof rows!=='object')return;
    marginResults[cname]=rows;
    delete raceCache[cname];
    raceCache[cname]={fetchedAt:new Date().toISOString(),rows};
   });
  }
  try{
   const cacheEntries=Object.entries(raceCache).slice(-400);
   localStorage.setItem(raceCacheKey,JSON.stringify({version:1,updatedAt:new Date().toISOString(),races:Object.fromEntries(cacheEntries)}));
  }catch{ /* キャッシュ保存に失敗しても今回の取得結果は利用する */ }
  const pageCount=Object.keys(marginResults).length;
  const resultNameSample=Object.values(marginResults).flatMap(rows=>Object.keys(rows||{}).filter(name=>name&&!/^\\d/.test(name))).slice(0,5);
  profiles.filter(p=>p.ok).forEach(profile=>{
   const key=normalizeHorseName(profile.name);
   profile.marginCnameCount=(profile.runs||[]).filter(run=>run.raceCname).slice(0,10).length;
   profile.paceMatchedCount=0;
   profile.marginPageCount=pageCount;
   profile.marginParsedRowCount=Object.values(marginResults).reduce((sum,rows)=>sum+new Set(Object.keys(rows||{}).filter(name=>name&&!/^\\d/.test(name)).map(normalizeHorseName)).size,0);
   profile.marginProfileName=profile.name||'';
   profile.marginResultNameSample=resultNameSample;
   profile.marginNormalizedProfileName=key;
   profile.marginMatchedCount=0;
   profile.marginFetchFailureCount=0;
   profile.marginFetchFailureSamples=[];
   profile.marginUnmatchedRuns=[];
   profile.paceFetchFailureCount=0;
   (profile.runs||[]).filter(run=>run.raceCname).slice(0,15).forEach((run,runIndex)=>{
    if(!run.raceCname)return;
    const rows=marginResults[run.raceCname];
    if(!rows){
     const reason=marginFailures[run.raceCname]||'結果ページを取得できませんでした';
     if(runIndex<10){
      profile.marginFetchFailureCount++;
      if(profile.marginFetchFailureSamples.length<3)profile.marginFetchFailureSamples.push(reason);
      profile.marginUnmatchedRuns.push({horseName:profile.name||'',normalizedProfileName:key,date:run.date,venue:run.venue,raceName:run.raceName,reason:'結果ページ未取得（'+reason+'）'});
     }else profile.paceFetchFailureCount++;
     return;
    }
    run.marginResultNamesSample=Object.keys(rows).filter(name=>name&&!/^\\d/.test(name)).slice(0,12);
    run.marginNormalizedProfileName=key;
    let margin=rows[key];
    if(!margin){
     for(const [name,value] of Object.entries(rows)){if(normalizeHorseName(name)===key){margin=value;break;}}
    }
    applyJraOfficialResultStatus(run,margin);
    if(margin?.paceFetched===true){
     Object.assign(run,{horseNo:margin.horseNo,cornerPositions:margin.cornerPositions,cornerNumbers:margin.cornerNumbers,last3F:margin.last3F,lapTimes:margin.lapTimes,paceFetched:true});
     profile.paceMatchedCount++;
    }
    // 着差補正の対象範囲は従来どおり直近10走。11〜15走目は展開データだけを追加する。
    if(runIndex<10){
     if(run.marginNotApplicable||margin?.marginNotApplicable){run.marginFetched=false;run.marginNotApplicable=true;run.marginStatus=margin?.status||run.finishText||'着差対象外';}
     else if(margin?.marginFetched){Object.assign(run,margin);profile.marginMatchedCount++;}
     else profile.marginUnmatchedRuns.push({horseName:profile.name||'',normalizedProfileName:key,date:run.date,venue:run.venue,raceName:run.raceName,resultNames:run.marginResultNamesSample||[],reason:'結果表に馬名なし'});
    }else if(!margin?.paceFetched)profile.paceFetchFailureCount++;
   });
   const paceTargetRuns=(profile.runs||[]).filter(run=>run.raceCname).slice(0,15);
   profile.paceNotApplicableCount=paceTargetRuns.filter(run=>run.marginNotApplicable).length;
   profile.paceTargetCount=paceTargetRuns.length-profile.paceNotApplicableCount;
   profile.marginTargetCount=(profile.runs||[]).filter(run=>run.raceCname).slice(0,10).filter(run=>!run.marginNotApplicable).length;
   profile.marginNotApplicableCount=(profile.runs||[]).slice(0,10).filter(run=>run.marginNotApplicable).length;
   profile.marginFetchedCount=(profile.runs||[]).filter(run=>run.marginFetched).length;
   profile.marginFetchFailureSamples=[...new Set(profile.marginFetchFailureSamples)];
  });
  // 検証専用アーカイブ：JRA公式ID、または不足時は5項目の複合キーで過去走を識別する。
  const archiveKey='uma_margin_backtest_archive_v1';
  let backtestArchive=[];
  try{backtestArchive=JSON.parse(localStorage.getItem(archiveKey)||'[]');}catch{}
  const archiveMap=new Map(backtestArchive.map(item=>[item.profileCname||item.name,item]));
  profiles.filter(p=>p.ok&&Array.isArray(p.runs)).forEach(p=>{
   const key=p.profileCname||p.name;
   if(!key)return;
   const existing=archiveMap.get(key)||{profileCname:key,name:p.name||'',jraPastRuns:[]};
   const runMap=new Map();
   (existing.jraPastRuns||[]).forEach((run,index)=>{const runKey=backtestRunKey(run);runMap.set(runKey||('UNKEYED|existing|'+index),run);});
  let unkeyedIndex=0;
   (p.runs||[]).forEach(run=>{
    const runKey=backtestRunKey(run);
    if(runKey&&!runMap.has(runKey))runMap.set(runKey,run);
    else if(runKey&&runMap.has(runKey)&&(run.marginFetched===true||run.paceFetched===true))runMap.set(runKey,{...runMap.get(runKey),...run});
    else if(!runKey)runMap.set('UNKEYED|incoming|'+(unkeyedIndex++),run);
   });
   existing.name=p.name||existing.name;
   existing.jraPastRuns=[...runMap.values()].sort((a,b)=>{
    const dateValue=value=>{const m=String(value||'').match(/(\d{4})年?(\d{1,2})月?(\d{1,2})日?/);return m?Number(m[1])*10000+Number(m[2])*100+Number(m[3]):0;};
    return dateValue(b.date)-dateValue(a.date);
   });
   archiveMap.set(key,existing);
  });
  let archiveSaveWarning='';
  try{saveMarginArchive([...archiveMap.values()]);}
  catch{archiveSaveWarning=' 検証用アーカイブは保存容量の制限で更新できませんでしたが、出馬表の過去成績は別に保存します。';}
  persist();
   let fieldProfileAdded=0,fieldProfileFailed=0,fieldExpansionMessage='';
  let fieldMarginMatched=0,fieldMarginTargets=0,fieldPaceMatched=0,fieldPaceTargets=0,fieldMarginFetchFailed=0;
   try{
  // 全頭一致率を段階的に高めるため、未展開の直近過去レースを最大3レースずつ追加取得する。
  const fieldCacheKey='uma_jra_race_field_cache_v1';
  let fieldCache={};
  try{const saved=JSON.parse(localStorage.getItem(fieldCacheKey)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))fieldCache=saved;}catch{}
  let fieldRaceProcessed=0;
  for(let pass=0;pass<3;pass++){
   const fieldRaceCandidates=[...new Set([
    ...[...archiveMap.values()].reverse().flatMap(h=>(h.jraPastRuns||[]).slice(0,15).map(run=>run.raceCname).filter(Boolean)),
    ...profiles.filter(p=>p.ok).flatMap(p=>(p.runs||[]).slice(0,15).map(run=>run.raceCname).filter(Boolean))
   ])];
   const fieldRaceTargets=fieldRaceCandidates.filter(cname=>!fieldCache[cname]).slice(0,3);
   const discoveredProfileCnames=new Set();
   for(let i=0;i<fieldRaceTargets.length;i++){
    const raceCname=fieldRaceTargets[i];
    status.textContent='過去レースの全出走馬プロフィールを追加確認中… '+(fieldRaceProcessed+i+1)+'レース目';
    const fieldQuery=new URLSearchParams({cname:raceCname});
    const fieldUrl='https://uma-baba-api.norihisa-19740617.workers.dev/race-field-profiles?'+fieldQuery.toString()+'&_='+Date.now();
    const fieldResponse=await fetch(fieldUrl,{cache:'no-store'});
    const fieldData=await fieldResponse.json();
    if(!fieldResponse.ok||!fieldData.ok||!Array.isArray(fieldData.data?.profileCnames))throw new Error(fieldData.error||'過去レースの全出走馬プロフィールを取得できませんでした。');
    const profileCnames=(fieldData.data.profileCnames||[]);
    fieldCache[raceCname]={fetchedAt:new Date().toISOString(),profileCnames};
    profileCnames.forEach(cname=>discoveredProfileCnames.add(cname));
   }
   fieldRaceProcessed+=fieldRaceTargets.length;
   const knownProfileCnames=new Set([...archiveMap.values()].map(h=>h.profileCname).filter(Boolean));
   const cachedUnresolvedProfileCnames=Object.values(fieldCache).flatMap(item=>Array.isArray(item?.profileCnames)?item.profileCnames:[]);
   const missingFieldProfiles=[...new Set([...discoveredProfileCnames,...cachedUnresolvedProfileCnames])].filter(cname=>!knownProfileCnames.has(cname));
   if(!fieldRaceTargets.length&&!missingFieldProfiles.length)break;
   for(let i=0;i<missingFieldProfiles.length;i+=2){
    const batch=missingFieldProfiles.slice(i,i+2);
    const fieldProfileQuery=new URLSearchParams({cname:batch.join(',')});
    const fieldProfileUrl='https://uma-baba-api.norihisa-19740617.workers.dev/profiles?'+fieldProfileQuery.toString()+'&_='+Date.now();
    const fieldProfileResponse=await fetch(fieldProfileUrl,{cache:'no-store'});
    const fieldProfileData=await fieldProfileResponse.json();
    if(!fieldProfileResponse.ok||!fieldProfileData.ok||!Array.isArray(fieldProfileData.data?.profiles))throw new Error(fieldProfileData.error||'追加プロフィール取得に失敗しました。');
    const addedProfiles=fieldProfileData.data.profiles.filter(p=>p.ok&&p.profileCname&&Array.isArray(p.runs));
    addedProfiles.forEach(p=>{
     const runMap=new Map();
     p.runs.forEach((run,index)=>{const key=backtestRunKey(run);runMap.set(key||('UNKEYED|field|'+index),run);});
     archiveMap.set(p.profileCname,{profileCname:p.profileCname,name:p.name||'',jraPastRuns:[...runMap.values()]});
     fieldProfileAdded++;
    });
   }
   try{localStorage.setItem(fieldCacheKey,JSON.stringify(fieldCache));}catch{}
   if(fieldProfileAdded)saveMarginArchive([...archiveMap.values()]);
  }

  // 以前の実行で追加済みの馬も含め、アーカイブ全体の未照合データを補完する。
  const archiveProfiles=[...archiveMap.values()].filter(h=>Array.isArray(h.jraPastRuns));
  const archiveRaceCnames=[...new Set(archiveProfiles.flatMap(h=>h.jraPastRuns.slice(0,15).filter((run,index)=>{
   const needsMargin=index<10&&run.marginFetched!==true&&run.marginNotApplicable!==true&&!run.marginResultNamesSample?.length;
   const needsPace=run.paceFetched!==true&&!run.marginResultNamesSample?.length;
   return needsMargin||needsPace;
  }).map(run=>run.raceCname).filter(Boolean)))];
  archiveRaceCnames.forEach(cname=>{
   const cached=raceCache[cname],age=cached?.fetchedAt?Date.now()-Date.parse(cached.fetchedAt):Infinity;
   if(!marginResults[cname]&&cached?.rows&&Number.isFinite(age)&&age>=0&&age<cacheMaxAge)marginResults[cname]=cached.rows;
  });
  const missingArchiveRaceCnames=archiveRaceCnames.filter(cname=>!marginResults[cname]);
  for(let j=0;j<missingArchiveRaceCnames.length;j++){
   const raceBatch=missingArchiveRaceCnames.slice(j,j+1);
   try{
    const query=new URLSearchParams({cname:raceBatch.join(',')});
    const response=await fetch('https://uma-baba-api.norihisa-19740617.workers.dev/margins?'+query.toString()+'&_='+Date.now(),{cache:'no-store'});
    const data=await response.json();
    if(!response.ok||!data.ok||!data.data)throw new Error(data.error||'追加プロフィールの結果ページ取得に失敗しました。');
    Object.assign(marginFailures,data.data.failures||{});
    Object.entries(data.data.results||{}).forEach(([cname,rows])=>{
     if(!rows||typeof rows!=='object')return;
     marginResults[cname]=rows;
     raceCache[cname]={fetchedAt:new Date().toISOString(),rows};
    });
   }catch(error){fieldMarginFetchFailed+=raceBatch.length;raceBatch.forEach(cname=>{marginFailures[cname]=error.message;});}
  }
  try{
   localStorage.setItem(raceCacheKey,JSON.stringify({version:1,updatedAt:new Date().toISOString(),races:Object.fromEntries(Object.entries(raceCache).slice(-400))}));
  }catch{}
  const normalizeArchiveHorseName=value=>String(value||'').normalize('NFKC').replace(/^(?:マルガイ|カクチ|マルチ)\s*/,'').replace(/[（(【\[].*?[）)】\]]/g,'').replace(/(ブリンカー着用|チークピーシズ着用|シャドーロール着用|ホライゾネット着用|メンコ着用|リングハミ着用|クロス鼻革着用|舌を括る|舌括り着用)/g,'').replace(/[\s　]+/g,'').replace(/[・･]/g,'').trim();
  let fieldEnrichedProfileCount=0;
  archiveProfiles.forEach(profile=>{
   const horseKey=normalizeArchiveHorseName(profile.name);
   let profileEnriched=false;
   profile.jraPastRuns.slice(0,15).forEach((run,runIndex)=>{
    if(!run.raceCname)return;
    const needsMargin=runIndex<10&&!run.marginFetched&&!run.marginNotApplicable;
    if(!run.paceFetched)fieldPaceTargets++;
    const rows=marginResults[run.raceCname];
    if(!rows){if(needsMargin)fieldMarginTargets++;return;}
    let matched=rows[horseKey];
    if(!matched)for(const [name,value] of Object.entries(rows)){if(normalizeArchiveHorseName(name)===horseKey){matched=value;break;}}
    if(!matched){if(needsMargin)fieldMarginTargets++;return;}
    if(needsMargin&&!matched.marginNotApplicable)fieldMarginTargets++;
    if(!run.paceFetched&&matched.paceFetched===true){
     Object.assign(run,{horseNo:matched.horseNo,cornerPositions:matched.cornerPositions,cornerNumbers:matched.cornerNumbers,last3F:matched.last3F,lapTimes:matched.lapTimes,paceFetched:true});
     fieldPaceMatched++;profileEnriched=true;
    }
    if(runIndex<10&&!run.marginFetched&&!run.marginNotApplicable){
     if(matched.marginNotApplicable){run.marginFetched=false;run.marginNotApplicable=true;run.marginStatus=matched.status||'着差対象外';profileEnriched=true;}
     else if(matched.marginFetched===true){Object.assign(run,matched);fieldMarginMatched++;profileEnriched=true;}
    }
   });
   if(profileEnriched)fieldEnrichedProfileCount++;
  });
  try{localStorage.setItem(fieldCacheKey,JSON.stringify(fieldCache));}catch{}
  if(fieldProfileAdded||fieldEnrichedProfileCount)saveMarginArchive([...archiveMap.values()]);
  const finalKnownProfileCnames=new Set([...archiveMap.values()].map(h=>h.profileCname).filter(Boolean));
  const finalUnresolvedProfileCnames=new Set(Object.values(fieldCache).flatMap(item=>Array.isArray(item?.profileCnames)?item.profileCnames:[]));
  fieldProfileFailed=[...finalUnresolvedProfileCnames].filter(cname=>!finalKnownProfileCnames.has(cname)).length;
  fieldExpansionMessage=' 過去レース全頭追加：'+fieldRaceProcessed+'レースから新規プロフィール '+fieldProfileAdded+'頭。既存分を含む照合更新 '+fieldEnrichedProfileCount+'頭：着差 '+fieldMarginMatched+'/'+fieldMarginTargets+'走、展開 '+fieldPaceMatched+'/'+fieldPaceTargets+'走。'+(fieldMarginFetchFailed?' 結果ページ未取得 '+fieldMarginFetchFailed+'件。':'')+(fieldProfileFailed?' 未取得 '+fieldProfileFailed+'頭は次回再取得します。':'');
   }catch(fieldError){fieldExpansionMessage=' 全頭追加取得は未完了：'+fieldError.message+'。既存の過去成績は保存済みです。'}
  // Persist again after asynchronous margin/corner/lap enrichment. The initial save above
  // happens before this expansion; without this second save the UI scores enriched runs
  // in memory but a reload silently loses those verified fields.
  persist();
  const marginMatches=profiles.reduce((sum,p)=>sum+(Number(p.marginMatchedCount)||0),0);
  const marginTargets=profiles.reduce((sum,p)=>sum+(Number(p.marginTargetCount)||0),0);
  const paceMatches=profiles.reduce((sum,p)=>sum+(Number(p.paceMatchedCount)||0),0);
  const paceTargets=profiles.reduce((sum,p)=>sum+(Number(p.paceTargetCount)||0),0);
  const paceNotApplicable=profiles.reduce((sum,p)=>sum+(Number(p.paceNotApplicableCount)||0),0);
  const marginUnmatched=profiles.reduce((sum,p)=>sum+(Array.isArray(p.marginUnmatchedRuns)?p.marginUnmatchedRuns.length:0),0);
  const marginNotApplicable=profiles.reduce((sum,p)=>sum+(Number(p.marginNotApplicableCount)||0),0);
  const marginCnames=profiles.reduce((sum,p)=>sum+(Number(p.marginCnameCount)||0),0);
  const parsedRows=Math.max(0,...profiles.map(p=>Number(p.marginParsedRowCount)||0));
  const sampleProfile=profiles.find(p=>p.marginProfileName);
  const profileName=sampleProfile?.marginProfileName||'未取得';
  const resultNames=(profiles.find(p=>Array.isArray(p.marginResultNameSample)&&p.marginResultNameSample.length)?.marginResultNameSample||[]).slice(0,3).join('・')||'未抽出';
  const unmatched=profiles.flatMap(p=>(p.marginUnmatchedRuns||[]).map(run=>(run.horseName||p.name||'馬名不明')+'：'+(run.date||'')+' '+(run.venue||'')+' '+(run.raceName||'')+'（'+run.reason+'／プロフィール名 '+(run.normalizedProfileName||'不明')+'／結果表例 '+(run.resultNames||[]).slice(0,4).join('・')+'）'));
  const unmatchedText=unmatched.length?' 未照合例：'+unmatched.slice(0,3).join('／')+'。':'';
  status.textContent='JRA公式の過去成績を取得しました：'+success+'/'+targets.length+'頭。NAR公式履歴：'+regionalSuccess+'/'+horses.length+'頭・新規追加 '+regionalRunAdded+'走'+(regionalErrors.length?'（未取得・照合不可 '+regionalErrors.length+'件）':'')+'。着差照合：'+marginMatches+'/'+marginTargets+'走（未照合 '+marginUnmatched+'走、着差対象外 '+marginNotApplicable+'走、リンク '+marginCnames+'件／取得できた結果ページ '+pageCount+'件／結果表の馬名 '+parsedRows+'件）。展開データ照合：'+paceMatches+'/'+paceTargets+'走（対象外 '+paceNotApplicable+'走、コーナー通過順位・上がり・ハロンタイム）。照合確認：プロフィール「'+profileName+'」／結果表例「'+resultNames+'」。着差・展開データを照合できなかった過去走は、それぞれの補正・推定に使用していません。'+fieldExpansionMessage+archiveSaveWarning;
 }catch(error){
  status.textContent='過去成績の取得に失敗しました：'+error.message+'。既存の登録内容は保持しています。';
 }finally{button.disabled=false;}
}
$('fetchJraProfiles')?.addEventListener('click',fetchJraHorseProfiles);

// 開催日・競馬場・レース番号が揃うと、netkeiba公開レース一覧から自動取得
let lastRaceLookupKey='';
let raceLookupBusy=false;
async function maybeAutoFetchRaceInfo(){
 const date=$('raceDate').value,venue=$('venue').value,no=$('raceNo').value;
 if(!date||!venue||!no){lastRaceLookupKey='';return;}
 const key=[date,venue,no].join('|');
 if(key===lastRaceLookupKey||raceLookupBusy)return;
 lastRaceLookupKey=key;
 const status=$('autoRaceStatus');
 if(status)status.textContent='レース情報を自動取得しています…';
 raceLookupBusy=true;
 try{
  const query=new URLSearchParams({date,venue,no});
  const apiBase=location.hostname.endsWith('.workers.dev')?location.origin:'https://uma-baba-api.norihisa-19740617.workers.dev';
  const apiUrl=apiBase+'/race?'+query.toString()+'&_='+Date.now();
  const response=await fetch(apiUrl,{cache:'no-store'});
  const result=await response.json();
  if(!response.ok||!result.ok||!result.data)throw new Error((result.error||'レース情報を取得できませんでした。')+'（HTTP '+response.status+'／'+response.url+'）');
  const data=result.data;
  $('raceName').value=data.raceName||$('raceName').value;
  $('raceSurface').value=data.surface||'';
  if($('raceDistance'))$('raceDistance').value=data.distance||'';
  if($('raceStartTime'))$('raceStartTime').value=data.startTime||'';
  if($('raceFieldSize'))$('raceFieldSize').value=data.fieldSize?(data.fieldSize+'頭'):'未公開・未確認';
  $('raceType').value=data.type||'';
  updateClassOptions(data.raceClass||'');
  window.umaRaceInfo=data;
  const saved={...currentRaceFormData(),raceId:data.raceId,source:data.source,fetchedAt:data.fetchedAt};
  localStorage.setItem('uma_race',JSON.stringify(saved));
  if(status)status.textContent='自動取得済み：'+data.raceName+'／'+data.surface+' '+data.distance+(data.type?'／'+data.type+(data.raceClass?' '+data.raceClass:''):'／区分は未判定')+(data.startTime?'／発走 '+data.startTime:'')+'。出典：JRA公式。';
  render();
  maybeAutoFetchJraEntries(data);
 }catch(error){
  lastRaceLookupKey='';
  if(status)status.textContent='自動取得できませんでした：'+error.message+' 手入力欄はそのまま残しています。';
 }finally{
  raceLookupBusy=false;
  const current=[ $('raceDate').value,$('venue').value,$('raceNo').value ].join('|');
  if(current!==key){lastRaceLookupKey='';maybeAutoFetchRaceInfo();}
 }
}
$('raceDate').addEventListener('change',maybeAutoFetchRaceInfo);
$('venue').addEventListener('change',maybeAutoFetchRaceInfo);
$('raceNo').addEventListener('change',maybeAutoFetchRaceInfo);
if($('raceDate').value&&$('venue').value&&$('raceNo').value)maybeAutoFetchRaceInfo();

// 端末内データのバックアップ／復元（D1移行前の保全用）
(()=>{
 const keys=['uma_horses','uma_race','uma_track_conditions_v1','uma_margin_backtest_archive_v1','uma_trifecta_odds_archive_v1'];
 const status=document.getElementById('backupStatus');
 const fileInput=document.getElementById('backupFile');
 const setStatus=message=>{if(status)status.textContent=message;};
 const readJson=(key,fallback)=>{
  const raw=localStorage.getItem(key);
  if(raw===null)return fallback;
  return JSON.parse(raw);
 };
 document.getElementById('exportBackup')?.addEventListener('click',()=>{
  try{
   const data={};
   keys.forEach(key=>{data[key]=readJson(key,key==='uma_horses'||key==='uma_margin_backtest_archive_v1'?[]:key==='uma_trifecta_odds_archive_v1'?{version:1,races:[]}:{});});
   const backup={format:'UMA-YOSOU-AI-BACKUP',version:1,createdAt:new Date().toISOString(),data,
    counts:{horses:data.uma_horses.length,archivedHorses:data.uma_margin_backtest_archive_v1.length,trackDays:Object.keys(data.uma_track_conditions_v1).length,oddsRaces:data.uma_trifecta_odds_archive_v1.races.length}};
   const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
   const url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;link.download='uma-yosou-ai-backup-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
   document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   setStatus('バックアップを作成しました。登録馬 '+backup.counts.horses+'頭／検証履歴 '+backup.counts.archivedHorses+'頭／馬場情報 '+backup.counts.trackDays+'開催分／三連複オッズ履歴 '+backup.counts.oddsRaces+'レース。ファイルが端末に保存されたことを確認してください。');
  }catch(error){setStatus('バックアップに失敗しました：'+error.message);}
 });
 document.getElementById('chooseBackup')?.addEventListener('click',()=>fileInput?.click());
 fileInput?.addEventListener('change',async()=>{
  const file=fileInput.files?.[0];if(!file)return;
  try{
   if(file.size>25*1024*1024)throw new Error('ファイルは25MB以下にしてください。');
   const backup=JSON.parse(await file.text());
   if(backup?.format!=='UMA-YOSOU-AI-BACKUP'||backup.version!==1||!backup.data)throw new Error('UMA予想AIのバックアップファイルではありません。');
   const d=backup.data;
   if(!Array.isArray(d.uma_horses)||!Array.isArray(d.uma_margin_backtest_archive_v1)||
      !d.uma_race||typeof d.uma_race!=='object'||Array.isArray(d.uma_race)||
      !d.uma_track_conditions_v1||typeof d.uma_track_conditions_v1!=='object'||Array.isArray(d.uma_track_conditions_v1)||
      d.uma_horses.some(x=>!x||typeof x!=='object')||d.uma_margin_backtest_archive_v1.some(x=>!x||typeof x!=='object')){
    throw new Error('バックアップ内のデータ形式が正しくありません。現在のデータは変更していません。');
   }
   // 旧形式（オッズ履歴項目がないバックアップ）も復元できるよう空履歴で補完する。
   d.uma_trifecta_odds_archive_v1=normalizeTrifectaOddsArchive(d.uma_trifecta_odds_archive_v1);
   const summary='作成日時：'+(backup.createdAt||'不明')+'\n登録馬：'+d.uma_horses.length+'頭\n検証履歴：'+d.uma_margin_backtest_archive_v1.length+'頭\n馬場情報：'+Object.keys(d.uma_track_conditions_v1).length+'開催分\n三連複オッズ履歴：'+d.uma_trifecta_odds_archive_v1.races.length+'レース\n\n現在の端末データ5種類をこの内容で置き換えます。復元しますか？';
   if(!confirm(summary))return;
   const previous={};keys.forEach(key=>{previous[key]=localStorage.getItem(key);});
   try{keys.forEach(key=>localStorage.setItem(key,JSON.stringify(d[key])));}
   catch(error){keys.forEach(key=>{if(previous[key]===null)localStorage.removeItem(key);else localStorage.setItem(key,previous[key]);});throw error;}
   setStatus('復元しました。保存データを読み直すため、アプリを再読み込みします。');
   location.reload();
  }catch(error){setStatus('復元できませんでした：'+error.message);}
  finally{fileInput.value='';}
 });
})();

// JRA公式の過去出馬表PDFから、対象レースの列だけを切り出して既存OCRへ渡す。
// PDFの内容は自動登録せず、既存の候補確認画面で必ず人が照合する。
(()=>{
 const imageInput=$('imageInput');
 if(!imageInput||!umaOcrButton)return;
 const button=document.createElement('button');
 button.type='button';
 button.textContent='JRA公式の過去出馬表PDFを取得して読み取る';
 button.className='btn secondary';
 button.style.cssText='display:block;width:100%;margin:10px 0;padding:12px;font-size:14px;';
 const status=document.createElement('p');
 status.className='muted';
 status.setAttribute('aria-live','polite');
 status.style.cssText='margin:6px 0 10px;';
 umaOcrButton.insertAdjacentElement('beforebegin',button);
 button.insertAdjacentElement('afterend',status);

 async function loadPdfJs(){
  if(window.pdfjsLib)return window.pdfjsLib;
  const script=document.createElement('script');
  script.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  document.head.appendChild(script);
  await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=()=>reject(new Error('PDF読み取りライブラリを読み込めませんでした。'));});
  if(!window.pdfjsLib)throw new Error('PDF読み取りライブラリが利用できません。');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  return window.pdfjsLib;
 }

 button.onclick=async()=>{
  if(button.disabled||umaOcrButton.disabled)return;
  const race=currentRaceFormData();
  const raceNo=Number.parseInt(String(race.no||'').replace(/R/ig,''),10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(race.date||'')||!race.venue||!Number.isInteger(raceNo)||raceNo<1||raceNo>12){
   status.textContent='開催日・競馬場・1〜12Rを先に設定してください。';
   return;
  }
  button.disabled=true;
  button.textContent='JRA公式PDFを取得中…';
  status.textContent=race.date+' '+race.venue+' '+raceNo+'Rの公式PDFを確認しています。';
  let pdfDocument=null;
  try{
   const query=new URLSearchParams({date:race.date,venue:race.venue});
   const response=await fetch((location.hostname.endsWith('.workers.dev')?location.origin:'https://uma-baba-api.norihisa-19740617.workers.dev')+'/archive-pdf?'+query.toString(),{cache:'no-store'});
   if(!response.ok){
    let detail='HTTP '+response.status;
    try{const payload=await response.json();if(payload.error)detail=payload.error;}catch(error){}
    throw new Error('JRA公式PDFを取得できませんでした：'+detail);
   }
   const contentType=(response.headers.get('content-type')||'').toLowerCase();
   if(!contentType.includes('application/pdf'))throw new Error('取得データがPDF形式ではありません。');
   const bytes=new Uint8Array(await response.arrayBuffer());
   if(bytes.length<5||String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw new Error('PDFデータの形式を確認できません。');
   status.textContent='PDFを取得しました。対象ページとレース列を切り出しています…';
   const pdfjs=await loadPdfJs();
   pdfDocument=await pdfjs.getDocument({data:bytes}).promise;
   const pageNumber=Math.floor((raceNo-1)/4)+1;
   const columnIndex=(raceNo-1)%4;
   if(pageNumber>pdfDocument.numPages)throw new Error('対象レースのページがPDF内にありません。');
   const page=await pdfDocument.getPage(pageNumber);
   const baseViewport=page.getViewport({scale:1});
   const scale=Math.min(2.2,Math.sqrt(12000000/(baseViewport.width*baseViewport.height)));
   const viewport=page.getViewport({scale});
   const pageCanvas=document.createElement('canvas');
   pageCanvas.width=Math.ceil(viewport.width);
   pageCanvas.height=Math.ceil(viewport.height);
   const pageContext=pageCanvas.getContext('2d',{willReadFrequently:true});
   if(!pageContext)throw new Error('PDFページの画像化を開始できません。');
   await page.render({canvasContext:pageContext,viewport}).promise;
   // JRA公式PDFは1ページ4レース列。列の開始比率は実PDFのページ画像で確認済み。
   const columnStarts=[0.025,0.265,0.503,0.740];
   const cropX=Math.max(0,Math.floor(pageCanvas.width*columnStarts[columnIndex]));
   const cropWidth=Math.min(pageCanvas.width-cropX,Math.floor(pageCanvas.width*0.22));
   if(cropWidth<100)throw new Error('対象レース列の切り出し範囲が不正です。');
   const cropCanvas=document.createElement('canvas');
   cropCanvas.width=cropWidth;
   cropCanvas.height=pageCanvas.height;
   const cropContext=cropCanvas.getContext('2d');
   if(!cropContext)throw new Error('対象レース列の画像を作成できません。');
   cropContext.drawImage(pageCanvas,cropX,0,cropWidth,pageCanvas.height,0,0,cropWidth,pageCanvas.height);
   const blob=await new Promise(resolve=>cropCanvas.toBlob(resolve,'image/png'));
   if(!blob||blob.size===0)throw new Error('OCR用画像を作成できませんでした。');
   const imageFile=new File([blob],'jra-'+race.date+'-'+race.venue+'-'+raceNo+'R.png',{type:'image/png'});
   const transfer=new DataTransfer();
   transfer.items.add(imageFile);
   imageInput.files=transfer.files;
   imageInput.dispatchEvent(new Event('change',{bubbles:true}));
   status.textContent='対象ページ '+pageNumber+'／3・'+raceNo+'Rの列を切り出しました。既存OCRで候補を作成します。';
   umaOcrButton.click();
  }catch(error){
   status.textContent=String(error.message||error);
  }finally{
   if(pdfDocument){try{await pdfDocument.destroy();}catch(error){}}
   button.disabled=false;
   button.textContent='JRA公式の過去出馬表PDFを取得して読み取る';
  }
 };
})();

