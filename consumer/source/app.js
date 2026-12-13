/* ZeroWaste Consumer 1.0 – működő, helyben futó kutatási prototípus.
 * Nincs felhőkapcsolat. A válaszok csak a jelen böngészőben tárolódnak.
 */
(()=>{
'use strict';
const CAT=window.ZWC_CATALOG||{institutions:[],dishes:[]};
const ZWC_CONFIG=window.ZW_CONSUMER_CONFIG||{};
const CLOUD_READY=!!(ZWC_CONFIG.apiUrl&&ZWC_CONFIG.turnstileSiteKey);
let sending=false, turnstileId=null, pendingRecord=null;
const K_DRAFT='zwconsumer_1_draft', K_STORE='zwconsumer_1_submissions';
const types=['soup','main'];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ts=()=>new Date().toLocaleDateString('sv-SE');
const mkDish=()=>({familiar:'',appearance:0,smell:0,taste:0,overall:0,notes:{appearance:'',smell:'',taste:''},cata:[],salt:'',fat:'',flags:{},want:'',avoid:''});
const mkState=()=>({mode:'anonymous',institution:CAT.institutions[0]?.id||'',meal_date:ts(),meal_type:'lunch',gender:'',birth_year:'',participant_code:'',soup_name:'',main_name:'',soup_skip:false,main_skip:false,soup:mkDish(),main:mkDish(),kitchen_note:'',full:false,step:0,submitted:false});
function loadDraft(){try{localStorage.removeItem(K_DRAFT)}catch(_){}return mkState()}
let state=loadDraft(),error='',showAll={soup:false,main:false},search={soup:'',main:''},banner='';
const app=document.getElementById('app'),dialog=document.getElementById('help-dialog');
const STEPS=['Az ebédem','A leves értékelése','A főétel értékelése','Befejezés'];
const faces=['😖','🙁','😐','🙂','😄'];
const CATA={
 soup:[
 {id:'clear',label:'Tiszta',definition:'Át lehet látni a leves levén, nem zavaros.'},
 {id:'cloudy',label:'Zavaros',definition:'A leves leve nem átlátszó, opálosnak látszik.'},
 {id:'thin',label:'Híg',definition:'A leves könnyen folyik, a leve inkább vizesnek érződik.'},
 {id:'thick',label:'Sűrű',definition:'A leves lassabban folyik, sűrűbbnek érzed.'},
 {id:'creamy',label:'Krémes',definition:'A leves sima, lágy, krémhez hasonló állagú.'},
 {id:'chunky',label:'Darabos',definition:'Különálló zöldség-, hús- vagy tésztadarabokat látsz vagy érzel benne.'},
 {id:'soft_bits',label:'Puha betétek',definition:'A levesben lévő darabok könnyen szétmennek rágáskor.'},
 {id:'firm_bits',label:'Kemény betétek',definition:'A levesben lévő darabokat erősebben kell megrágni.'},
 {id:'aromatic',label:'Fűszeres illatú',definition:'Jól felismerhető fűszerek illatát érzed a levesben.'},
 {id:'vegetable',label:'Zöldséges ízű',definition:'Az étel ízében a zöldségek íze érezhető.'},
 {id:'sour',label:'Savanykás',definition:'Az ízében savanyúságot, például citromhoz hasonló érzetet tapasztalsz.'},
 {id:'sweet',label:'Édeskés',definition:'Édes ízt is érzel a levesben.'},
 {id:'oily',label:'Olajos felületű',definition:'Apró olaj- vagy zsírcseppek láthatók a leves tetején.'},
 {id:'grainy',label:'Szemcsés',definition:'Apró szemcséket lehet érezni a levesben.'}
 ],
 main:[
 {id:'soft',label:'Puha',definition:'Könnyen szét tudod rágni az ételt, nem kell hozzá nagy erő.'},
 {id:'dry',label:'Száraz',definition:'Az étel kevés nedvességet ad rágás közben.'},
 {id:'juicy',label:'Szaftos',definition:'Rágás közben nedvesnek, lédúsnak érzed az ételt.'},
 {id:'chewy',label:'Rágós',definition:'Hosszabban kell rágni, mire le tudod nyelni.'},
 {id:'crispy',label:'Ropogós',definition:'Harapáskor vagy rágáskor roppanó, ropogó hangot ad.'},
 {id:'sticky',label:'Ragacsos',definition:'Az étel tapadósnak érződik a szájban, akár a fogakhoz is tapadhat.'},
 {id:'crumbly',label:'Morzsálódó',definition:'Harapáskor az étel apró darabokra esik szét.'},
 {id:'creamy',label:'Krémes',definition:'Az étel állaga sima, lágy, krémhez hasonló.'},
 {id:'dense',label:'Tömör',definition:'Az étel sűrű, összefüggő szerkezetűnek érződik.'},
 {id:'spiced',label:'Fűszeres',definition:'Jól felismerhető fűszerek íze vagy illata érezhető benne.'},
 {id:'sweet',label:'Édeskés',definition:'Kellemesen vagy határozottan édes ízt érzel benne.'},
 {id:'sour',label:'Savanykás',definition:'Savanyú ízt is érzel benne.'},
 {id:'oily',label:'Olajos',definition:'Az étel felületén vagy a szádban olajos érzetet tapasztalsz.'},
 {id:'gravy',label:'Mártásos',definition:'Az ételt szaft vagy mártás veszi körül.'},
 {id:'lumpy',label:'Darabos',definition:'Különálló kisebb vagy nagyobb darabokból áll az étel.'},
 {id:'grainy',label:'Szemcsés',definition:'Rágáskor vagy a nyelveddel apró szemcséket érzel benne.'}
 ]
};
const cataFeatured={soup:['thin','thick','creamy','chunky','aromatic','oily'],main:['soft','dry','juicy','chewy','crispy','spiced','sticky','oily']};
function saveDraft(){return true;} // Gyermekek válaszai nem kerülnek tartós böngészőtárba
function getStore(){try{const d=JSON.parse(localStorage.getItem(K_STORE)||'[]');return Array.isArray(d)?d:[]}catch{return []}}
function saveRecord(rec){try{const all=getStore();if(all.some(x=>x.submission_id===rec.submission_id))return true;all.push(rec);localStorage.setItem(K_STORE,JSON.stringify(all));return true}catch(e){return false}}
function uid(){return crypto?.randomUUID?.()||('rec-'+Date.now()+'-'+Math.random().toString(36).slice(2))}
function scrollTop(){window.scrollTo({top:0,behavior:'instant'})}
function progress(){const n=state.step;return n===4?100:[13,40,68,92][n]}
function sidebar(){document.getElementById('step-list').innerHTML=STEPS.map((v,i)=>`<div class="step-row ${state.step===i?'is-active':''} ${state.step>i?'is-complete':''}"><span class="num">${state.step>i?'✓':i+1}</span><span>${esc(v)}</span></div>`).join('')}
const header=(tag,title,desc)=>`<div class="progress-top" aria-hidden="true"><div class="progress-fill" style="width:${progress()}%"></div></div><span class="eyebrow">${esc(tag)}</span><h1 class="page-title">${esc(title)}</h1><p class="page-desc">${desc}</p>`;
const options=(arr,value)=>arr.map(x=>`<option value="${esc(x.id)}" ${x.id===value?'selected':''}>${esc(x.name)}</option>`).join('');
function setup(){
 const inst=options(CAT.institutions,state.institution);
 return `${header('1. LÉPÉS · AZ EBÉDEM','Milyen volt az ebéded?','Először válaszd ki, hol, mikor és mit ettél. Utána elmondhatod, hogyan ízlett.')}
 <div class="two-col"><div class="field"><label for="institution">Melyik intézményben ettél? *</label><select class="form-input" id="institution" data-field="institution">${inst}</select></div>
 <div class="field"><label for="meal-date">Mikor etted? *</label><input class="form-input" id="meal-date" type="date" data-field="meal_date" value="${esc(state.meal_date)}"></div></div>
 <div class="field"><span class="field-label">Melyik étkezést értékeled?</span><div class="radio-cards">${[['lunch','Ebéd'],['other','Más étkezés']].map(([v,l])=>`<button type="button" class="radio-card ${state.meal_type===v?'active':''}" data-set="meal_type" data-value="${v}" aria-pressed="${state.meal_type===v}">${l}</button>`).join('')}</div></div>
 <div class="divider"></div><h2 class="section-title">Mit ettél?</h2>
 <div class="field"><label for="soup-name">Leves</label><input class="form-input" id="soup-name" list="soup-list" data-field="soup_name" placeholder="Kezdd el írni a leves nevét…" value="${esc(state.soup_name)}" ${state.soup_skip?'disabled':''} autocomplete="off"><datalist id="soup-list">${CAT.dishes.filter(x=>x.course==='soup').map(x=>`<option value="${esc(x.name)}"></option>`).join('')}</datalist>
 <label class="skip-check"><input type="checkbox" data-bool="soup_skip" ${state.soup_skip?'checked':''}> Nem ettem levest</label></div>
 <div class="field"><label for="main-name">Második fogás</label><input class="form-input" id="main-name" list="main-list" data-field="main_name" placeholder="Kezdd el írni a főétel nevét…" value="${esc(state.main_name)}" ${state.main_skip?'disabled':''} autocomplete="off"><datalist id="main-list">${CAT.dishes.filter(x=>x.course==='main').map(x=>`<option value="${esc(x.name)}"></option>`).join('')}</datalist>
 <label class="skip-check"><input type="checkbox" data-bool="main_skip" ${state.main_skip?'checked':''}> Nem ettem második fogást</label></div>
 <p class="dish-search-hint">Ha az étel nincs a listában, írd be a nevét a mezőbe.</p>
 <div class="divider"></div><h2 class="section-title">Néhány adat rólad</h2>
 <div class="field"><span class="field-label">Fiú vagy lány vagy? <span class="blankish">(nem kötelező)</span></span><div class="radio-cards">${[['boy','Fiú'],['girl','Lány'],['','Nem szeretnék válaszolni']].map(([v,l])=>`<button type="button" class="radio-card ${state.gender===v?'active':''}" data-set="gender" data-value="${v}" aria-pressed="${state.gender===v}">${l}</button>`).join('')}</div></div>
 <div class="field"><label for="year">Melyik évben születtél? <span class="blankish">(nem kötelező)</span></label><input class="form-input" id="year" data-field="birth_year" type="number" min="2000" max="${new Date().getFullYear()}" placeholder="Például: 2014" value="${esc(state.birth_year)}"></div>
 <div class="field"><span class="field-label">A kitöltés módja</span><div class="radio-cards">${[['anonymous','Anonim értékelés'],...(ZWC_CONFIG.followupEnabled?[['longitudinal','Követéses kutatás']]:[])].map(([v,l])=>`<button type="button" class="radio-card ${state.mode===v?'active':''}" data-set="mode" data-value="${v}" aria-pressed="${state.mode===v}">${l}</button>`).join('')}</div><div class="autotext">A kérdőív kitöltéséhez nem kell nevet megadni.</div></div>
 ${state.mode==='longitudinal'?`<div class="field"><label for="research-code">Kutatási azonosítód *</label><input id="research-code" class="form-input" data-field="participant_code" maxlength="32" placeholder="A kutatótól kapott kód" value="${esc(state.participant_code)}"><div class="autotext">Ne írj ide nevet vagy személyes azonosítót.</div></div>`:''}
 ${error?`<div class="error-banner" role="alert">${esc(error)}</div>`:''}
 <div class="actions"><span class="foot-small">* Kötelező mező</span><button class="btn btn-primary" data-next="0">Tovább a leveshez →</button></div>`
}
function ratings(type){const d=state[type];return `<h2 class="section-title">Milyen osztályzatot adnál?</h2><p class="question-hint">1 = egyáltalán nem tetszett · 5 = nagyon tetszett. Mindegyiknél választhatod a megfelelő arcot.</p>`+
 [['appearance','Kinézet'],['smell','Illat'],['taste','Íz'],['overall','Összességében mennyire tetszett?']].map(([key,label])=>`<div class="rating-row"><label>${label}</label><div class="rating-grid">${faces.map((f,i)=>`<button type="button" class="face-btn ${d[key]===i+1?'active':''}" data-rate="${type}" data-metric="${key}" data-value="${i+1}" aria-label="${esc(label)}, ${i+1} pont" aria-pressed="${d[key]===i+1}"><span class="face" aria-hidden="true">${f}</span><span class="face-num">${i+1}</span></button>`).join('')}</div><div class="rating-anchors"><span>Egyáltalán nem</span><span>Nagyon</span></div>${key==='overall'?'':`<input type="text" class="form-input short-note" data-note="${type}" data-note-key="${key}" maxlength="350" placeholder="Megjegyzésem a ${key==='appearance'?'kinézethez':key==='smell'?'illathoz':'ízhez'} (nem kötelező)" value="${esc(d.notes[key])}">`}</div>`).join('')}
function cata(type){const arr=CATA[type],list=showAll[type]?arr:arr.filter(x=>cataFeatured[type].includes(x.id));const d=state[type];return `<div class="divider"></div><h2 class="section-title">Milyen tulajdonságokat vettél észre?</h2><p class="question-hint">Többet is bejelölhetsz. Egy tulajdonság kiválasztásakor felugrik a jelentése. Nem muszáj semmit kijelölnöd.</p>
 ${showAll[type]?`<input class="form-input" type="search" data-filter="${type}" value="${esc(search[type])}" placeholder="Tulajdonság keresése…" aria-label="CATA tulajdonság keresése">`:''}
 <div class="cata-row">${list.filter(x=>x.label.toLocaleLowerCase('hu').includes(search[type].toLocaleLowerCase('hu'))||!showAll[type]).map(x=>`<button type="button" class="cata-btn ${d.cata.includes(x.id)?'checked':''}" data-cata="${type}" data-cata-key="${x.id}" aria-pressed="${d.cata.includes(x.id)}"><span>${esc(x.label)}</span><span class="box-indicator">${d.cata.includes(x.id)?'✓':''}</span></button>`).join('')||'<p class="autotext">Nincs találat.</p>'}</div>
 <button type="button" class="more-button" data-more="${type}">${showAll[type]?'− Kevesebb tulajdonság':'+ Az összes tulajdonság megjelenítése'} (${arr.length})</button>
 <p class="cata-selected">${d.cata.length?'Megjelölt tulajdonságok: '+d.cata.length:'Még nincs megjelölt tulajdonság.'}</p>`}
function jar(type,key){const isSalt=key==='salt';const name=isSalt?'sóssága':'zsírossága';const labels=isSalt?['Sokkal sótlanabb a kelleténél','Kissé sótlan','Pont jó','Kissé túl sós','Sokkal túl sós']:['Sokkal kevésbé zsíros a kelleténél','Kissé kevésbé zsíros','Pont jó','Kissé túl zsíros','Sokkal túl zsíros'];const val=state[type][key];return `<div class="question-block"><span class="question-label">Milyen volt az étel ${name}?</span><p class="question-hint">${isSalt?'Gondolj arra, hogy mennyire volt sós az étel.':'Gondolj arra, mennyire érezted zsírosnak vagy olajosnak.'}</p><div class="jar-options">${labels.map((lab,i)=>`<button type="button" class="jar-btn ${i===2?'middle':''} ${val===String(i+1)?'active':''}" data-jar="${type}" data-key="${key}" data-value="${i+1}" aria-pressed="${val===String(i+1)}"><strong>${i+1}</strong><span>${lab}</span></button>`).join('')}</div><button class="jar-na ${val==='na'?'active':''}" data-jar="${type}" data-key="${key}" data-value="na" type="button">${val==='na'?'✓ ': '○ '}Nem tudom megítélni</button></div>`}
function flags(type){const d=state[type];const entries=[['salty','Sós volt'],['warm','Elég meleg volt'],['enough','Elég volt'],['leftover','Hagytam maradékot'],['repeat','Repetáztam (ismételten kértem)']];return `<div class="divider"></div><h2 class="section-title">Igazak voltak ezek az állítások?</h2><p class="question-hint">Jelöld be, amelyik igaz volt erre az ételre. Többet is választhatsz.</p><div class="check-grid">${entries.map(([k,l])=>`<label class="check-pill"><input type="checkbox" data-flag="${type}" data-flag-key="${k}" ${d.flags[k]?'checked':''}>${esc(l)}</label>`).join('')}</div>`}
function dishPage(type){const isSoup=type==='soup',d=state[type],isSkip=state[type+'_skip'];const dishName=state[type+'_name'];const label=isSoup?'leves':'második fogás';return `${header(isSoup?'2. LÉPÉS · A LEVES':'3. LÉPÉS · A MÁSODIK FOGÁS',isSoup?'Milyen volt a leves?':'Milyen volt a második fogás?','Nincs jó vagy rossz válasz. Csak azt jelöld meg, amit valóban tapasztaltál.')}
 <div class="dish-heading"><div><div class="small">${isSoup?'LEVESEM':'MÁSODIK FOGÁSOM'}</div><strong>${isSkip?`Nem ettem ${isSoup?'levest':'második fogást'}`:esc(dishName)}</strong></div><span class="chip">${isSoup?'LEVES':'FŐÉTEL'}</span></div>
 ${isSkip?`<div class="no-eat">Ezt a fogást nem etted, ezért nem kell érzékszervileg értékelned. Lépj tovább.</div>`:`
 <div class="question-block"><span class="question-label">Ismerted már ezt az ételt?</span><div class="radio-cards">${[['yes','Igen'],['no','Nem'],['unknown','Nem tudom']].map(([v,l])=>`<button class="radio-card ${d.familiar===v?'active':''}" data-dishset="${type}" data-key="familiar" data-value="${v}" aria-pressed="${d.familiar===v}">${l}</button>`).join('')}</div></div>
 <div class="divider"></div>
 ${ratings(type)}${cata(type)}
 <div class="divider"></div><h2 class="section-title">Az ízek egyensúlya</h2><p class="question-hint">Az alábbi két kérdésben a 3-as jelenti azt, hogy „Pont jó”.</p>${jar(type,'salt')}${jar(type,'fat')}
 ${flags(type)}
 <div class="divider"></div><h2 class="section-title">Mit ennél szívesen?</h2>
 <div class="field"><label for="want-${type}">Ilyen ${isSoup?'leveseket vagy előételeket':'főételeket'} ennék a jövőben:</label><textarea id="want-${type}" class="form-input" data-text="${type}" data-key="want" maxlength="1000" placeholder="Ide írhatod az ötleteidet…">${esc(d.want)}</textarea></div>
 <div class="field"><label for="avoid-${type}">Ilyen ${isSoup?'leveseket':'főételeket'} nem szeretnék enni a jövőben:</label><textarea id="avoid-${type}" class="form-input" data-text="${type}" data-key="avoid" maxlength="1000" placeholder="Nem kötelező kitölteni.">${esc(d.avoid)}</textarea></div>`}
 ${error?`<div class="error-banner" role="alert">${esc(error)}</div>`:''}
 <div class="actions"><button class="btn btn-outline" data-back="${state.step}">← Vissza</button><button class="btn btn-primary" data-next="${state.step}">${isSoup?'Tovább a főételhez':'Tovább a befejezéshez'} →</button></div>`}
function finishPage(){const inst=CAT.institutions.find(x=>x.id===state.institution)?.name||state.institution;const rows=types.map(type=>{const skip=state[type+'_skip'];const d=state[type];const dish=state[type+'_name'];return `<div class="summary-card"><div><h3>${skip?'Nem fogyasztottam':esc(dish)}</h3><p>${type==='soup'?'Leves':'Második fogás'} · ${skip?'Nincs pontozás':(d.overall?`Összesített kedveltség: ${d.overall}/5`:'Nincs összesített pontszám')}</p></div><span class="status">✓ Rögzítve</span></div>`}).join('');return `${header('4. LÉPÉS · BEFEJEZÉS','Már majdnem kész!','Nézd át az ebéded adatait, és ha szeretnél, írj néhány szót a konyhásoknak.')}
 <p class="meta-line"><strong>${esc(inst)}</strong> · ${esc(state.meal_date)} · ${state.meal_type==='lunch'?'Ebéd':'Más étkezés'} · ${state.mode==='anonymous'?'Anonim':'Követéses'} kitöltés</p><div class="divider"></div><div class="summary-list">${rows}</div>
 <div class="divider"></div><div class="field"><label for="kitchen-msg">Ezt üzenem a konyhásoknak:</label><textarea class="form-input" id="kitchen-msg" data-field="kitchen_note" maxlength="1200" placeholder="Írd ide az üzeneted, ha szeretnéd.">${esc(state.kitchen_note)}</textarea></div>
 <label class="check-pill"><input type="checkbox" data-bool="full" ${state.full?'checked':''}> A mai napon jól laktam!</label>

 ${error?`<div class="error-banner" role="alert">${esc(error)}</div>`:''}
 ${CLOUD_READY?'<div class="cloud-verification"><div id="zw-turnstile"></div></div>':'<p class="cloud-unavailable">A központi beküldés még nincs beállítva. Ezen az oldalon jelenleg nem küldhető be értékelés.</p>'}<div class="actions"><button class="btn btn-outline" data-back="3">← Vissza</button><button class="btn btn-primary" data-submit="1" ${(!CLOUD_READY||sending)?'disabled':''}>${sending?'Beküldés folyamatban…':'Értékelés elküldése ✓'}</button></div>`}
function successPage(){return `<div class="success-content"><div class="success-bubble">✓</div><span class="eyebrow">BEFEJEZTED</span><h1 class="page-title">Köszönjük a segítséged!</h1><p>A válaszod megérkezett. Köszönjük, hogy segítesz a menzaételek fejlesztésében!</p><button type="button" class="btn btn-primary btn-full" data-restart="1">Új kitöltés indítása →</button></div>`}
function adminPanel(){const rows=getStore();const numD=rows.flatMap(x=>x.ratings||[]);const cataCount=numD.flatMap(x=>x.cata||[]).length;return `${header('KUTATÓI ADATNÉZET','Kitöltések és adatexport','Az itt látható válaszokat ezen az eszközön tárolja a böngésző.')}<div class="summary-card"><div><h3>${rows.length} kitöltés</h3><p>${numD.filter(x=>x.consumed).length} értékelt fogás · ${cataCount} CATA-jelölés</p></div><span class="status">${rows.length?'Exportálható':'Nincs mentett adat'}</span></div><h2 class="section-title">Adatok letöltése</h2><p class="page-desc">A kitöltések, fogásértékelések és CATA-válaszok külön CSV-ként, vagy együtt JSON-ként tölthetők le.</p><div class="tag-row"><button class="btn btn-primary" data-admin-export="submissions">Kitöltések CSV</button><button class="btn btn-primary" data-admin-export="ratings">Fogásértékelések CSV</button><button class="btn btn-primary" data-admin-export="cata">CATA CSV</button><button class="btn btn-outline" data-admin-export="json">Teljes JSON</button></div><p class="data-caveat">A kitöltések nem kerülnek automatikusan közös adatbázisba. Ez az adatnézet nem rendelkezik belépéses védelemmel; valódi gyermekadatok biztonságos gyűjtéséhez külön háttérrendszer szükséges.</p><div class="divider"></div><button class="btn btn-outline" data-admin-wipe="1">Helyi adatok törlése</button><div class="actions"><a class="btn btn-secondary" href="index.html">← Vissza a kérdőívhez</a></div>`}
const exportCols={submissions:['submission_id','created_at','meal_date','meal_type','institution_id','institution_name','mode','participant_code','gender','birth_year','full','kitchen_note'],ratings:['submission_id','institution_id','meal_date','meal_type','mode','participant_code','course','dish_name','dish_id','dish_match','consumed','familiar','appearance','smell','taste','overall','salt_jar_1_5','fat_jar_1_5','note_appearance','note_smell','note_taste','flag_salty','flag_warm','flag_enough','flag_leftover','flag_repeat','want','avoid'],cata:['submission_id','institution_id','meal_date','course','dish_id','dish_name','descriptor_id','selected']};
function exportRows(list){const submissions=list.map(r=>({submission_id:r.submission_id,created_at:r.created_at,meal_date:r.meal_date,meal_type:r.meal_type,institution_id:r.institution_id,institution_name:r.institution_name,mode:r.mode,participant_code:r.participant_code,gender:r.gender,birth_year:r.birth_year,full:r.full,kitchen_note:r.kitchen_note}));const ratings=list.flatMap(r=>(r.ratings||[]).map(d=>({submission_id:r.submission_id,institution_id:r.institution_id,meal_date:r.meal_date,meal_type:r.meal_type,mode:r.mode,participant_code:r.participant_code,course:d.course,dish_name:d.dish_name,dish_id:d.dish_id,dish_match:d.dish_match,consumed:d.consumed,familiar:d.familiar,appearance:d.appearance||null,smell:d.smell||null,taste:d.taste||null,overall:d.overall||null,salt_jar_1_5:d.salt||null,fat_jar_1_5:d.fat||null,note_appearance:d.notes?.appearance,note_smell:d.notes?.smell,note_taste:d.notes?.taste,flag_salty:!!d.flags?.salty,flag_warm:!!d.flags?.warm,flag_enough:!!d.flags?.enough,flag_leftover:!!d.flags?.leftover,flag_repeat:!!d.flags?.repeat,want:d.want,avoid:d.avoid})));const cata=list.flatMap(r=>(r.ratings||[]).flatMap(d=>(d.cata||[]).map(code=>({submission_id:r.submission_id,institution_id:r.institution_id,meal_date:r.meal_date,course:d.course,dish_id:d.dish_id,dish_name:d.dish_name,descriptor_id:code,selected:1}))));return {submissions,ratings,cata}}
function adminExport(which){const list=getStore();if(!list.length){alert('Nincsenek még mentett kitöltések.');return}let name,body,mime;if(which==='json'){name='zwconsumer_teljes_export.json';body=JSON.stringify({schema:'zwconsumer-1.0-prototype',exported_at:new Date().toISOString(),submissions:list},null,2);mime='application/json'}else{const rows=exportRows(list)[which];name='zwconsumer_'+which+'.csv';const fmt=v=>{if(v==null)return '';let s=typeof v==='object'?JSON.stringify(v):String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};body='\ufeff'+[exportCols[which].join(';'),...rows.map(r=>exportCols[which].map(k=>fmt(r[k])).join(';'))].join('\r\n')+'\r\n';mime='text/csv;charset=utf-8'}const blob=new Blob([body],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000)}
function render(scroll=false){const admin=location.hash==='#admin';document.querySelector('.main-grid').classList.toggle('admin-mode',admin);document.querySelector('.sidebar').classList.toggle('hidden',admin);if(admin){location.hash='';return}sidebar();app.innerHTML=state.step===0?setup():state.step===1?dishPage('soup'):state.step===2?dishPage('main'):state.step===3?finishPage():successPage();if(state.step===3)renderTurnstile();if(scroll)scrollTop()}
function saveAndRender(scroll=false){saveDraft();render(scroll)}
function validateSetup(){if(!state.institution)return 'Válassz intézményt!';if(!/^\d{4}-\d{2}-\d{2}$/.test(state.meal_date)||!Number.isFinite(Date.parse(state.meal_date)))return 'Válassz érvényes dátumot!';if(!state.soup_skip&&state.soup_name.trim().length<3)return 'Válaszd ki vagy írd be a leves nevét, vagy jelöld, hogy nem ettél levest.';if(!state.main_skip&&state.main_name.trim().length<3)return 'Válaszd ki vagy írd be a második fogást, vagy jelöld, hogy nem ettél belőle.';if(state.birth_year){const v=Number(state.birth_year);if(!Number.isInteger(v)||v<2000||v>new Date().getFullYear())return 'A születési évet négy számjeggyel add meg.';}if(state.mode==='longitudinal'&&!ZWC_CONFIG.followupEnabled)return 'A követéses kutatás nincs bekapcsolva.';if(state.mode==='longitudinal'&&state.participant_code.trim().length<6)return 'A követéses módhoz legalább 4 karakteres kutatási kód szükséges.';return ''}
function selectCata(type,key){let item=CATA[type].find(x=>x.id===key);if(!item)return;const list=state[type].cata;const exists=list.includes(key);state[type].cata=exists?list.filter(x=>x!==key):[...list,key];saveAndRender();if(!exists){document.getElementById('modal-title').textContent=item.label;document.getElementById('modal-definition').textContent=item.definition;if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');}}
function createRecord(){const id=uid(),today=new Date().toISOString();const drows=types.map(type=>{const skip=state[type+'_skip'];const raw=state[type+'_name'].trim();const dish=CAT.dishes.find(x=>x.course===type&&x.name.localeCompare(raw,'hu',{sensitivity:'base'})===0);return {...JSON.parse(JSON.stringify(skip?mkDish():state[type])),course:type,dish_name:skip?'':raw,dish_id:skip?null:(dish?.id||null),dish_match:skip?'not_eaten':dish?'catalog':'unverified',consumed:!skip,meal_date:state.meal_date,submission_id:id}});return {schema_version:'zwconsumer-1.0-prototype',submission_id:id,created_at:today,meal_date:state.meal_date,meal_type:state.meal_type,institution_id:state.institution,institution_name:CAT.institutions.find(x=>x.id===state.institution)?.name||'',mode:state.mode,participant_code:state.mode==='longitudinal'?state.participant_code.trim():null,gender:state.gender||null,birth_year:state.birth_year?Number(state.birth_year):null,full:state.full,kitchen_note:state.kitchen_note,ratings:drows}}
function renderTurnstile(){
 if(!CLOUD_READY || state.step!==3 || location.hash==='#admin')return;
 const target=document.getElementById('zw-turnstile');
 if(!target||!window.turnstile)return;
 try {turnstileId=window.turnstile.render(target,{sitekey:ZWC_CONFIG.turnstileSiteKey});}
 catch(e){console.warn('Turnstile nem indult el',e)}
}
async function trySubmit(){
 if(sending)return;
 error='';const msg=validateSetup();
 if(msg){error=msg;state.step=0;return render(true)}
 if(!CLOUD_READY){error='A központi beküldés nincs beállítva.';return render()}
 const token=window.turnstile?.getResponse(turnstileId) || '';
 if(!token){error='A beküldés előtt végezd el az ellenőrzést.';return render()}
 const record=pendingRecord || createRecord();
 pendingRecord=record;
 sending=true;const button=app.querySelector('[data-submit]');
 if(button){button.disabled=true;button.textContent='Beküldés folyamatban…';}
 try {
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),15000);
  let response;
  try {response=await fetch(ZWC_CONFIG.apiUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({record,turnstile_token:token}),signal:controller.signal,cache:'no-store'});}
  finally {clearTimeout(timer)}
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.ok!==true)throw new Error(data.error||'A beküldés nem sikerült.');
  pendingRecord=null;state=mkState();state.step=4;state.submitted=true;
  try{localStorage.removeItem(K_DRAFT)}catch(_){}
  error='';sending=false;render(true);
 }catch(e){sending=false;error='Nem sikerült elküldeni az értékelést. Az adatok még az űrlapon vannak. Ellenőrizd az internetkapcsolatot, majd próbáld újra.';console.warn('Consumer beküldési hiba',e);render();}
}
app.addEventListener('click',e=>{const btn=e.target.closest('button');if(!btn)return;if(btn.dataset.adminExport){adminExport(btn.dataset.adminExport);return}if(btn.dataset.adminWipe){if(confirm('Biztosan törlöd az összes itt mentett kitöltést?')){localStorage.removeItem(K_STORE);render()}return}if(btn.dataset.set!==undefined){state[btn.dataset.set]=btn.dataset.value;error='';saveAndRender();return}if(btn.dataset.dishset){state[btn.dataset.dishset][btn.dataset.key]=btn.dataset.value;saveAndRender();return}if(btn.dataset.rate){const d=state[btn.dataset.rate];d[btn.dataset.metric]=Number(btn.dataset.value);saveAndRender();return}if(btn.dataset.cata){selectCata(btn.dataset.cata,btn.dataset.cataKey);return}if(btn.dataset.more){let t=btn.dataset.more;showAll[t]=!showAll[t];search[t]='';render();return}if(btn.dataset.jar){const d=state[btn.dataset.jar],key=btn.dataset.key;d[key]=d[key]===btn.dataset.value?'':btn.dataset.value;saveAndRender();return}if(btn.dataset.back!==undefined){state.step=Math.max(0,Number(btn.dataset.back)-1);error='';saveAndRender(true);return}if(btn.dataset.next!==undefined){if(state.step===0){error=validateSetup();if(error){render();return}}error='';state.step=Math.min(3,state.step+1);saveAndRender(true);return}if(btn.dataset.submit){void trySubmit();return}pendingRecord=null;if(btn.dataset.restart){state=mkState();showAll={soup:false,main:false};search={soup:'',main:''};error='';saveAndRender(true);return}});
function bindUpdate(el){if(el.dataset.field!==undefined){state[el.dataset.field]=el.value;return}if(el.dataset.note){state[el.dataset.note].notes[el.dataset.noteKey]=el.value;return}if(el.dataset.text){state[el.dataset.text][el.dataset.key]=el.value;return}if(el.dataset.bool){state[el.dataset.bool]=!!el.checked;if(el.dataset.bool==='soup_skip'&&el.checked){state.soup_name='';state.soup=mkDish()}if(el.dataset.bool==='main_skip'&&el.checked){state.main_name='';state.main=mkDish()}return}if(el.dataset.flag){state[el.dataset.flag].flags[el.dataset.flagKey]=!!el.checked;return}}
app.addEventListener('input',e=>{pendingRecord=null;const el=e.target;if(el.dataset.filter){search[el.dataset.filter]=el.value;const pos=el.selectionStart;render();const fresh=app.querySelector(`[data-filter="${el.dataset.filter}"]`);if(fresh){fresh.focus();fresh.setSelectionRange(pos,pos);}return}bindUpdate(el);saveDraft()});
app.addEventListener('change',e=>{pendingRecord=null;const el=e.target;bindUpdate(el);saveDraft();if(el.dataset.bool||el.dataset.flag)render();});
const closeModal=()=>{if(dialog.open)dialog.close();};
document.getElementById('modal-close').addEventListener('click',closeModal);document.getElementById('modal-ok').addEventListener('click',closeModal);dialog.addEventListener('click',e=>{if(e.target===dialog)closeModal()});
window.addEventListener('hashchange',()=>render(true));
window.addEventListener('load',renderTurnstile);
render();
})();
