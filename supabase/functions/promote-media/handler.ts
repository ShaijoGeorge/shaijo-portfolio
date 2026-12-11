// Trusted M9.2 byte promotion. This intentionally performs bounded structural format checks;
// it is not malware scanning or a full image decoder. PDFs fail closed until an approved parser
// and scanning service are available in the deployed runtime.

export const MAX_MEDIA_BYTES = 10 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Mime = 'image/png' | 'image/jpeg' | 'image/webp';
type ErrorLike = { message?: string; statusCode?: number | string };
type Bucket = { download(path: string): Promise<{data:{arrayBuffer():Promise<ArrayBuffer>}|null;error:ErrorLike|null}>; upload(path:string, body:Uint8Array, opts:{contentType:string;cacheControl:string;upsert:boolean}):Promise<{data:unknown;error:ErrorLike|null}> };
export interface Client {
  auth: { getUser(jwt: string): Promise<{ data: { user: { id: string } | null }; error: ErrorLike | null }> };
  from(table: string): { select(columns: string): { eq(column: string, value: string): { maybeSingle(): Promise<{ data: { user_id: string } | null; error: ErrorLike | null }> } } };
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: ErrorLike | null }>;
  storage: { from(bucket: string): Bucket };
}
export type CreateClient = (url:string,key:string,options?:unknown)=>Client;
export type PromotionResult = { outcome:'promoted'|'already_promoted'|'in_progress'|'reconciliation_required'|'rejected'|'failed'; message:string };

const DEFAULT_ALLOWED_ORIGINS = ['http://localhost:5174', 'http://127.0.0.1:5174'] as const;
function parseAllowedOrigins(raw: string | undefined): readonly string[] { return !raw || raw.trim().length === 0 ? DEFAULT_ALLOWED_ORIGINS : raw.split(',').map((origin) => origin.trim()).filter((origin) => origin.length > 0 && origin !== '*'); }
function buildCorsHeaders(origin: string | null, allowed: readonly string[]): Record<string, string> { const headers: Record<string, string> = { 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', Vary: 'Origin' }; if (origin && allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin; return headers; }
function safe(result: PromotionResult, status=200, corsHeaders: Record<string, string> = {}) { return new Response(JSON.stringify(result), {status,headers:{...corsHeaders,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}}); }
function first<T>(data:unknown):T|null { return Array.isArray(data) ? (data[0] as T ?? null) : data && typeof data==='object' ? data as T : null; }
function equalAt(b:Uint8Array, at:number, text:string) { return [...text].every((c,i)=>b[at+i]===c.charCodeAt(0)); }
function u32(b:Uint8Array, o:number) { return ((b[o]<<24)|(b[o+1]<<16)|(b[o+2]<<8)|b[o+3]) >>> 0; }
function u16(b:Uint8Array,o:number) { return (b[o]<<8)|b[o+1]; }
function dimensionOk(w:number,h:number) { return w>0 && h>0 && w<=32768 && h<=32768 && w*h<=100_000_000; }
export function inspectMedia(bytes:Uint8Array):{mime:Mime;width:number;height:number}|{error:string} {
  if (!bytes.length || bytes.length>MAX_MEDIA_BYTES) return {error:'File size is not permitted.'};
  if (bytes.length>=24 && equalAt(bytes,0,'\x89PNG\r\n\x1a\n') && equalAt(bytes,12,'IHDR')) {
    const w=u32(bytes,16), h=u32(bytes,20); let p=8, end=false, chunks=0;
    while(p+12<=bytes.length && ++chunks<=10000){const n=u32(bytes,p); if(n>MAX_MEDIA_BYTES||p+12+n>bytes.length) return {error:'Malformed PNG.'}; const t=String.fromCharCode(...bytes.slice(p+4,p+8)); p+=12+n; if(t==='IEND'){end=p===bytes.length;break;}}
    return end&&dimensionOk(w,h)?{mime:'image/png',width:w,height:h}:{error:'Malformed or oversized PNG.'};
  }
  if(bytes.length>=4&&bytes[0]===0xff&&bytes[1]===0xd8){let p=2,w=0,h=0,sof=false,eoi=false,segments=0; while(p+1<bytes.length&&++segments<=10000){if(bytes[p++]!==0xff) return {error:'Malformed JPEG.'}; while(bytes[p]===0xff)p++; const marker=bytes[p++]; if(marker===0xd9){eoi=p===bytes.length;break;} if(marker===0xd8||(marker>=0xd0&&marker<=0xd7))continue; if(p+2>bytes.length)return {error:'Malformed JPEG.'};const n=u16(bytes,p); if(n<2||p+n>bytes.length)return {error:'Malformed JPEG.'}; if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){if(n<8)return {error:'Malformed JPEG.'};h=u16(bytes,p+3);w=u16(bytes,p+5);sof=true;}p+=n;} return sof&&eoi&&dimensionOk(w,h)?{mime:'image/jpeg',width:w,height:h}:{error:'Malformed or oversized JPEG.'};}
  if(bytes.length>=30&&equalAt(bytes,0,'RIFF')&&equalAt(bytes,8,'WEBP')){const declared=u32(bytes,4)+8;if(declared!==bytes.length)return {error:'Malformed WebP.'};const kind=String.fromCharCode(...bytes.slice(12,16));let w=0,h=0;if(kind==='VP8X'&&bytes.length>=30){w=1+bytes[24]+(bytes[25]<<8)+(bytes[26]<<16);h=1+bytes[27]+(bytes[28]<<8)+(bytes[29]<<16);}else if(kind==='VP8 '&&bytes.length>=30&&bytes[23]===0x9d&&bytes[24]===1&&bytes[25]===0x2a){w=u16(bytes,26)&0x3fff;h=u16(bytes,28)&0x3fff;}else if(kind==='VP8L'&&bytes.length>=25&&bytes[20]===0x2f){const v=bytes[21]|bytes[22]<<8|bytes[23]<<16|bytes[24]<<24;w=(v&0x3fff)+1;h=((v>>14)&0x3fff)+1;}return dimensionOk(w,h)?{mime:'image/webp',width:w,height:h}:{error:'Malformed or oversized WebP.'};}
  return {error:'Only verified PNG, JPEG, and WebP assets can be promoted. PDF promotion is unavailable pending approved server-side validation.'};
}
export async function sha256Hex(bytes:Uint8Array) { const h=await crypto.subtle.digest('SHA-256',bytes.slice().buffer); return [...new Uint8Array(h)].map(v=>v.toString(16).padStart(2,'0')).join(''); }
function ext(m:Mime){return m==='image/png'?'png':m==='image/jpeg'?'jpg':'webp';}
function exists(e:ErrorLike){return e.statusCode===409||String(e.message??'').toLowerCase().includes('already exists');}

export function createPromoteMediaHandler(deps:{createClient:CreateClient;getEnv:(n:string)=>string|undefined}) { return async (request:Request):Promise<Response>=>{
  const origin = request.headers.get('Origin'); const corsHeaders = buildCorsHeaders(origin, parseAllowedOrigins(deps.getEnv('CMS_ALLOWED_ORIGINS')));
  if (origin && !corsHeaders['Access-Control-Allow-Origin']) return safe({outcome:'failed',message:'Origin not allowed.'},403,corsHeaders);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:corsHeaders});
  if(request.method!=='POST')return safe({outcome:'failed',message:'Method not allowed.'},405,corsHeaders);
  const url=deps.getEnv('SUPABASE_URL')?.trim(), anon=deps.getEnv('SUPABASE_ANON_KEY')?.trim(), service=deps.getEnv('SUPABASE_SERVICE_ROLE_KEY')?.trim(); if(!url||!anon||!service)return safe({outcome:'failed',message:'Promotion service is unavailable.'},500,corsHeaders);
  const token=/^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization')??'')?.[1]; if(!token)return safe({outcome:'failed',message:'Authentication required.'},401,corsHeaders);
  const userClient=deps.createClient(url,anon,{global:{headers:{Authorization:`Bearer ${token}`}}}); const serviceClient=deps.createClient(url,service,{});
  const user=await userClient.auth.getUser(token); if(user.error||!user.data.user)return safe({outcome:'failed',message:'Authentication failed.'},401,corsHeaders); const actor=user.data.user.id;
  const admin=await serviceClient.from('portfolio_admins').select('user_id').eq('user_id',actor).maybeSingle(); if(admin.error)return safe({outcome:'failed',message:'Authorization service is unavailable.'},500,corsHeaders); if(!admin.data)return safe({outcome:'failed',message:'Owner authorization required.'},403,corsHeaders);
  let body:unknown;try{body=await request.json();}catch{return safe({outcome:'failed',message:'A media asset ID is required.'},400,corsHeaders);} if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body as object).length!==1||typeof (body as {mediaAssetId?:unknown}).mediaAssetId!=='string'||!UUID.test((body as {mediaAssetId:string}).mediaAssetId))return safe({outcome:'failed',message:'A valid media asset ID is required.'},400,corsHeaders); const id=(body as {mediaAssetId:string}).mediaAssetId;
  const reserve=await serviceClient.rpc('reserve_media_promotion',{p_media_asset_id:id,p_actor_user_id:actor}); if(reserve.error)return safe({outcome:'failed',message:'Promotion could not be started.'},500,corsHeaders); const row=first<{status:string;staging_object_path:string|null;promotion_token:string|null}>(reserve.data); if(!row)return safe({outcome:'failed',message:'Promotion could not be started.'},500,corsHeaders); if(row.status==='public')return safe({outcome:'already_promoted',message:'This asset is already promoted.'},200,corsHeaders);if(row.status==='promoting')return safe({outcome:'in_progress',message:'Promotion is already in progress or awaiting reconciliation.'},200,corsHeaders);if(!row.staging_object_path||!row.promotion_token)return safe({outcome:'failed',message:'Promotion could not be started.'},500,corsHeaders);
  const staging=serviceClient.storage.from('portfolio-staging'); const downloaded=await staging.download(row.staging_object_path); if(downloaded.error||!downloaded.data){await serviceClient.rpc('fail_media_promotion',{p_media_asset_id:id,p_promotion_token:row.promotion_token,p_actor_user_id:actor,p_reset_to_staged:true});return safe({outcome:'rejected',message:'The staged file could not be verified.'},200,corsHeaders);} const bytes=new Uint8Array(await downloaded.data.arrayBuffer());const inspected=inspectMedia(bytes);if('error'in inspected){await serviceClient.rpc('fail_media_promotion',{p_media_asset_id:id,p_promotion_token:row.promotion_token,p_actor_user_id:actor,p_reset_to_staged:true});return safe({outcome:'rejected',message:inspected.error},200,corsHeaders);}const checksum=await sha256Hex(bytes), path=`media/v1/${id}.${ext(inspected.mime)}`, publicBucket=serviceClient.storage.from('portfolio-public'); let upload=await publicBucket.upload(path,bytes,{contentType:inspected.mime,cacheControl:'public, max-age=31536000, immutable',upsert:false});
  if(upload.error&&exists(upload.error)){const existing=await publicBucket.download(path);if(existing.error||!existing.data||await sha256Hex(new Uint8Array(await existing.data.arrayBuffer()))!==checksum)return safe({outcome:'reconciliation_required',message:'Promotion requires reconciliation before retrying.'},200,corsHeaders);}else if(upload.error){return safe({outcome:'reconciliation_required',message:'Promotion requires reconciliation before retrying.'},200,corsHeaders);}
  const done=await serviceClient.rpc('complete_media_promotion',{p_media_asset_id:id,p_promotion_token:row.promotion_token,p_public_object_path:path,p_mime_type:inspected.mime,p_byte_size:bytes.length,p_width:inspected.width,p_height:inspected.height,p_checksum_sha256:checksum,p_actor_user_id:actor});if(done.error)return safe({outcome:'reconciliation_required',message:'The public upload is awaiting safe reconciliation.'},200,corsHeaders);return safe({outcome:'promoted',message:'Asset promoted with verified metadata.'},200,corsHeaders);
}; }
