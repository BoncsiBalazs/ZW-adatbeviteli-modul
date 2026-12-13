// ZeroWaste Consumer – nyilvános, írásra korlátozott API.
// A titkos adatbáziskulcs és a Turnstile-kulcs csak Supabase Edge Function titokban lehet.
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (key: string) => Deno.env.get(key) || '';
const allowed = (env('ZW_ALLOWED_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean);
function headers(req: Request) {
  const origin = req.headers.get('origin') || '';
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : 'null',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
  };
}
function reply(req: Request, status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), {status, headers: headers(req)});
}
const text = (value: unknown, max = 1200) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const isInteger1to5 = (v: unknown) => Number.isInteger(v) && Number(v) >= 1 && Number(v) <= 5;
const CATA_ALLOWED: Record<string,Set<string>> = {
  soup: new Set(['clear','cloudy','thin','thick','creamy','chunky','soft_bits','firm_bits','aromatic','vegetable','sour','sweet','oily','grainy']),
  main: new Set(['soft','dry','juicy','chewy','crispy','sticky','crumbly','creamy','dense','spiced','sweet','sour','oily','gravy','lumpy','grainy']),
};
const rating = (v: unknown) => (v == null || v === 0 || isInteger1to5(v)) ? (v || null) : undefined;
const jar = (v: unknown) => (v === '' || v == null || v === 'na' || ['1','2','3','4','5'].includes(v as string)) ? (v || null) : undefined;
function cleanse(payload: Record<string, unknown>) {
  const id = text(payload.submission_id, 40);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw Error('Hibás kitöltésazonosító.');
  const institution_id = text(payload.institution_id, 40).toLowerCase();
  if (!/^[a-z0-9_-]{2,40}$/.test(institution_id)) throw Error('Hibás intézményazonosító.');
  const meal_date = text(payload.meal_date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meal_date) || Number.isNaN(Date.parse(meal_date)) || new Date(meal_date).toISOString().slice(0,10) !== meal_date) throw Error('Hibás étkezési dátum.');
  const diff = (Date.now() - new Date(meal_date + 'T12:00:00Z').getTime())/86400000;
  if (diff < -2 || diff > 30) throw Error('Csak az elmúlt 30 nap étkezése értékelhető.');
  const meal_type = text(payload.meal_type, 10);
  if (!['lunch','other'].includes(meal_type)) throw Error('Hibás étkezéstípus.');
  const mode = text(payload.mode, 20);
  if (!['anonymous','longitudinal'].includes(mode)) throw Error('Hibás értékelési mód.');
  const participant_code = mode === 'longitudinal' ? text(payload.participant_code, 32) : null;
  if (mode === 'longitudinal' && !/^[a-zA-Z0-9_-]{6,32}$/.test(participant_code!)) throw Error('Hibás követéses kutatási azonosító.');
  const gender = ['boy','girl'].includes(String(payload.gender)) ? payload.gender : null;
  const birth_year = payload.birth_year == null ? null : Number(payload.birth_year);
  const currentYear = new Date().getUTCFullYear();
  if (birth_year !== null && (!Number.isInteger(birth_year) || birth_year < currentYear - 21 || birth_year > currentYear - 3)) throw Error('Hibás születési év.');
  const rawRows = payload.ratings;
  if (!Array.isArray(rawRows) || rawRows.length !== 2) throw Error('Két fogásértékelési rekord szükséges.');
  const cleanRows = rawRows.map(raw => {
    if (!raw || typeof raw !== 'object') throw Error('Hiányzó fogásadat.');
    const r = raw as Record<string, unknown>;
    const course = text(r.course, 10);
    if (!['soup','main'].includes(course)) throw Error('Hibás fogástípus.');
    const consumed = r.consumed === true;
    const notes = r.notes && typeof r.notes === 'object' ? r.notes as Record<string, unknown> : {};
    const flags = r.flags && typeof r.flags === 'object' ? r.flags as Record<string, unknown> : {};
    const cata = r.cata;
    if (!Array.isArray(cata) || cata.length > 30 || cata.some(x => typeof x !== 'string' || !/^[a-z0-9_-]{2,40}$/.test(x))) throw Error('Érvénytelen CATA-válasz.');
    if (cata.some(x => !CATA_ALLOWED[course]?.has(x))) throw Error('Ismeretlen CATA-tulajdonság.');
    const selected = [...new Set(cata)];
    const results = Object.fromEntries(['appearance','smell','taste','overall'].map(k => [k, rating(r[k])]));
    if (Object.values(results).some(x => x === undefined)) throw Error('Hibás kedveltségi pontszám.');
    const salt = jar(r.salt), fat = jar(r.fat);
    if (salt === undefined || fat === undefined) throw Error('Hibás JAR-válasz.');
    if (!consumed && (Object.values(results).some(Boolean) || selected.length > 0 || salt || fat)) throw Error('Nem fogyasztott fogás nem pontozható.');
    const dish_name = text(r.dish_name, 160);
    if (consumed && dish_name.length < 3) throw Error('Hiányzó ételnév.');
    return {
      course, consumed,
      dish_name: consumed ? dish_name : '',
      dish_id: consumed ? text(r.dish_id, 80) || null : null,
      dish_match: consumed ? (r.dish_match === 'catalog' ? 'catalog' : 'unverified') : 'not_eaten',
      familiar: ['yes','no','unknown'].includes(String(r.familiar)) ? r.familiar : null,
      ...Object.fromEntries(Object.entries(results).map(([k,v]) => [k, consumed ? v : null])),
      cata: consumed ? selected : [],
      salt: consumed ? salt : null, fat: consumed ? fat : null,
      notes: {
        appearance: consumed ? text(notes.appearance, 350) : '',
        smell: consumed ? text(notes.smell, 350) : '',
        taste: consumed ? text(notes.taste, 350) : '',
      },
      flags: Object.fromEntries(['salty','warm','enough','leftover','repeat'].map(k => [k, consumed && flags[k] === true])),
      want: consumed ? text(r.want, 1000) : '',
      avoid: consumed ? text(r.avoid, 1000) : '',
    };
  });
  if (new Set(cleanRows.map(r => r.course)).size !== 2) throw Error('A leves és a főétel nem különül el.');
  const data = {
    schema_version: 'zwconsumer-1.1-cloud', submission_id:id,
    institution_id, meal_date, meal_type, mode, participant_code, gender, birth_year,
    full: payload.full === true,
    kitchen_note: text(payload.kitchen_note, 1200),
    ratings: cleanRows,
  };
  return data;
}
async function verifyTurnstile(token: string): Promise<boolean> {
  const secret = env('ZW_TURNSTILE_SECRET');
  if (!secret || !token) return false; // fail closed: titok nélkül nincs éles beküldés
  const body = new URLSearchParams({secret,response:token});
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {method:'POST',body,signal:AbortSignal.timeout(7000)});
  if (!response.ok) return false;
  const result = await response.json();
  return result.success === true;
}
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null,{status:204,headers:headers(req)});
  if (req.method !== 'POST') return reply(req,405,{error:'Csak POST kérés engedélyezett.'});
  const origin = req.headers.get('origin') || '';
  if (!allowed.includes(origin)) return reply(req,403,{error:'Nem engedélyezett eredet.'});
  if (!env('ZW_TURNSTILE_SECRET')) return reply(req,503,{error:'Az adatfogadás nincs biztonságosan konfigurálva.'});
  if (Number(req.headers.get('content-length')||0)>20000) return reply(req,413,{error:'Túl nagy adatcsomag.'});
  try {
    const raw = await req.text();
    if (raw.length > 20000) return reply(req,413,{error:'Túl nagy adatcsomag.'});
    const input = JSON.parse(raw);
    if (!input || typeof input !== 'object') return reply(req,400,{error:'Hibás adatcsomag.'});
    if (!(await verifyTurnstile(text(input.turnstile_token, 2048)))) return reply(req,403,{error:'A beküldés ellenőrzése sikertelen.'});
    if (!input.record || typeof input.record !== 'object') return reply(req,400,{error:'Hiányzó kitöltési adat.'});
    const record = cleanse(input.record);
    const url = env('SUPABASE_URL'), key = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) return reply(req,503,{error:'Az adatbázis nincs beállítva.'});
    const db = createClient(url,key,{auth:{persistSession:false}});
    const {data:institution,error:instErr} = await db.from('zw_institutions').select('id,active,collection_enabled,followup_enabled').eq('id',record.institution_id).maybeSingle();
    if (instErr) throw instErr;
    if (!institution?.active || !institution?.collection_enabled) return reply(req,403,{error:'Az intézményben jelenleg nincs aktív adatgyűjtés.'});
    if (record.mode === 'longitudinal' && !institution.followup_enabled) return reply(req,403,{error:'A követéses adatgyűjtés nincs engedélyezve.'});
    const {error} = await db.from('zw_consumer_submissions').insert({
      submission_id:record.submission_id,
      institution_id:record.institution_id,
      meal_date:record.meal_date,
      meal_type:record.meal_type,
      mode:record.mode,
      payload:record,
    });
    if (error?.code === '23505') return reply(req,200,{ok:true,duplicate:true,submission_id:record.submission_id});
    if (error) throw error;
    return reply(req,201,{ok:true,submission_id:record.submission_id});
  } catch(e) {
    if (e instanceof SyntaxError) return reply(req,400,{error:'Hibás JSON.'});
    if (e instanceof Error && /Hibás|Hiányzó|Nem fogyasztott|Érvénytelen|Csak az elmúlt|Két fogás|A leves|Ismeretlen/.test(e.message))
      return reply(req,400,{error:e.message});
    console.error('Submission failed', e);
    return reply(req,500,{error:'A központi mentés nem sikerült.'});
  }
});
