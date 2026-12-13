// ZeroWaste Consumer – intézményi aggregátum és hitelesített kutatói export.
import { createClient } from 'npm:@supabase/supabase-js@2';
const env = (key: string) => Deno.env.get(key) || '';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
function hex(buffer: ArrayBuffer) {return Array.from(new Uint8Array(buffer)).map(b=>b.toString(16).padStart(2,'0')).join('');}
async function sha256(value: string) {return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));}
const validDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
Deno.serve(async req => {
  if (req.method !== 'GET') return json(405,{error:'Csak GET kérés engedélyezett.'});
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer [A-Za-z0-9_-]{32,128}$/.test(auth)) return json(401,{error:'Hiányzó vagy hibás belépési token.'});
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json(503,{error:'Az adatbázis nincs beállítva.'});
  const db = createClient(url,key,{auth:{persistSession:false}});
  try {
    const tokenHash = await sha256(auth.slice(7));
    const {data:staff,error:authErr} = await db.from('zw_staff_tokens')
      .select('institution_id,role,active,expires_at').eq('token_hash',tokenHash).maybeSingle();
    if (authErr) throw authErr;
    if (!staff?.active || (staff.expires_at && new Date(staff.expires_at).getTime() < Date.now()))
      return json(403,{error:'Nincs érvényes hozzáférés.'});
    const params = new URL(req.url).searchParams;
    const mode = params.get('mode') || 'summary';
    if (!['summary','export'].includes(mode)) return json(400,{error:'Hibás üzemmód.'});
    if (mode === 'export' && staff.role !== 'research') return json(403,{error:'Egyedi adatok exportjára nincs jogosultság.'});
    const inst = params.get('institution_id') || staff.institution_id || '';
    if (staff.role === 'staff' && inst !== staff.institution_id) return json(403,{error:'Csak a saját intézmény kérdezhető le.'});
    if (inst && !/^[a-z0-9_-]{2,40}$/.test(inst)) return json(400,{error:'Hibás intézményazonosító.'});
    if (!inst && mode === 'summary') return json(400,{error:'Válassz intézményt.'});
    const from = params.get('from') || new Date(Date.now() - 7*86400000).toISOString().slice(0,10);
    const to = params.get('to') || new Date().toISOString().slice(0,10);
    if (!validDay(from) || !validDay(to) || from > to) return json(400,{error:'Hibás dátumtartomány.'});
    if ((new Date(to).getTime()-new Date(from).getTime())/86400000 > 366) return json(400,{error:'Legfeljebb 366 nap kérdezhető le.'});
    if (mode === 'export') {
      const limit = Math.min(500,Math.max(1,Number(params.get('limit')) || 200));
      const offset = Math.max(0,Number(params.get('offset')) || 0);
      if (!Number.isSafeInteger(offset) || offset > 2000000) return json(400,{error:'Hibás lapozás.'});
      let q=db.from('zw_consumer_submissions').select('submission_id,submitted_at,institution_id,meal_date,meal_type,mode,payload')
        .gte('meal_date',from).lte('meal_date',to).order('submitted_at',{ascending:true}).order('submission_id',{ascending:true}).range(offset,offset+limit-1);
      if (inst) q=q.eq('institution_id',inst);
      const {data,error} = await q;
      if (error) throw error;
      return json(200,{items:data||[],next_offset:(data||[]).length===limit?offset+limit:null});
    }
    // Intézményi hozzáférés: kizárólag legalább öt értékelésből számított aggregátumot adunk.
    let rows:Record<string,unknown>[]=[];
    for (let offset=0;offset<10000;offset+=500) {
      const {data,error} = await db.from('zw_consumer_submissions').select('meal_date,payload')
        .eq('institution_id',inst).gte('meal_date',from).lte('meal_date',to)
        .order('meal_date',{ascending:true}).range(offset,offset+499);
      if (error) throw error;
      rows=rows.concat(data||[]);
      if ((data||[]).length<500) break;
    }
    const groups = new Map<string,{name:string;course:string;n:number;sum:number;leftover:number;cata:Record<string,number>}>();
    for (const row of rows) {
      const record = row.payload as Record<string,unknown>;
      for (const d of ((record.ratings || []) as Record<string,unknown>[])) {
        if (!d.consumed || !Number.isInteger(d.overall) || Number(d.overall)<1 || Number(d.overall)>5) continue;
        const name = String(d.dish_name||'').slice(0,160);
        const course=String(d.course||'');
        const key=course+':'+name;
        if (!groups.has(key)) groups.set(key,{name,course,n:0,sum:0,leftover:0,cata:{}});
        const g=groups.get(key)!;g.n++;g.sum+=Number(d.overall);
        if ((d.flags as Record<string,unknown>||{}).leftover===true)g.leftover++;
        for (const attr of Array.isArray(d.cata)?d.cata:[]) {
          if (typeof attr==='string' && /^[a-z0-9_-]{2,40}$/.test(attr)) g.cata[attr]=(g.cata[attr]||0)+1;
        }
      }
    }
    const minCount=5;
    const dishes=Array.from(groups.values()).filter(g=>g.n>=minCount).map(g=>({
      course:g.course,dish_name:g.name,rating_count:g.n,mean_liking:Math.round(g.sum/g.n*100)/100,
      self_reported_leftover_pct:Math.round(g.leftover/g.n*1000)/10,
      cata_counts:Object.fromEntries(Object.entries(g.cata).filter(([,n])=>n>=minCount))
    })).sort((a,b)=>a.course.localeCompare(b.course)||a.dish_name.localeCompare(b.dish_name,'hu'));
    return json(200,{institution_id:inst,from,to,submissions:rows.length>=minCount?rows.length:null,
      dishes,suppressed_dish_groups:Array.from(groups.values()).filter(g=>g.n<minCount).length,
      limited:rows.length>=10000,min_group_size:minCount});
  } catch(e) {console.error('Read failed',e);return json(500,{error:'Adatlekérdezési hiba.'});}
});
