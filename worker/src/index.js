import { calculateRecommendation, assertManualApproval } from "./pricing-engine.js";

const json = (body,status=200,headers={}) => new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8",...headers}});
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const corsHeaders = origin => ({
  "access-control-allow-origin":origin,
  "access-control-allow-methods":"GET,POST,OPTIONS",
  "access-control-allow-headers":"Authorization,Content-Type",
  "access-control-max-age":"86400",
  "vary":"Origin"
});

async function authenticate(request, env) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i,"");
  if (!token || !env.FIREBASE_PROJECT_ID) throw new Error("unauthorized");
  const parts=token.split(".");
  if(parts.length!==3) throw new Error("unauthorized");
  const decode=s=>JSON.parse(atob(s.replace(/-/g,"+").replace(/_/g,"/")));
  const header=decode(parts[0]),claims=decode(parts[1]);
  if(claims.aud!==env.FIREBASE_PROJECT_ID || claims.iss!==`https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}` ||
     !claims.sub || claims.exp*1000<Date.now() || claims.iat*1000>Date.now()+60000) throw new Error("unauthorized");
  const keys=await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com").then(r=>r.json());
  const jwk=keys.keys?.find(k=>k.kid===header.kid);
  if(!jwk || header.alg!=="RS256") throw new Error("unauthorized");
  const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  const data=new TextEncoder().encode(parts[0]+"."+parts[1]);
  const signature=Uint8Array.from(atob(parts[2].replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
  if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,signature,data)) throw new Error("unauthorized");
  return {uid:claims.sub,email:claims.email??null};
}
async function membership(db,workspaceId,uid) {
  return db.prepare("SELECT role FROM memberships WHERE workspace_id=? AND uid=? AND status='active'").bind(workspaceId,uid).first();
}
async function encryptCredentials(env,value) {
  if(!env.STORE_ENCRYPTION_KEY) throw new Error("store_encryption_not_configured");
  const raw=Uint8Array.from(atob(env.STORE_ENCRYPTION_KEY),c=>c.charCodeAt(0));
  if(raw.length!==32) throw new Error("store_encryption_key_must_be_32_bytes_base64");
  const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(value)));
  return {iv:btoa(String.fromCharCode(...iv)),ciphertext:btoa(String.fromCharCode(...new Uint8Array(cipher))),keyVersion:1};
}
async function handle(request,env) {
  const url=new URL(request.url),path=url.pathname;
  if(request.method==="GET" && path==="/api/health") return json({status:"ok",service:"Zerash Price Intelligence API",mode:"approval-only",storeWritesEnabled:false});
  if(path==="/api/health") return json({error:"not_found"},404);
  let user;
  try { user=await authenticate(request,env); } catch { return json({error:"unauthorized"},401); }
  if(!env.DB) return json({error:"database_not_configured"},503);
  try {
    if(request.method==="POST" && path==="/api/v1/workspaces") {
      const body=await request.json(),workspaceId=id(),timestamp=now();
      const name=String(body.name??"").trim().slice(0,80);
      if(!name) return json({error:"workspace_name_required"},400);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO workspaces(id,name,owner_uid,created_at) VALUES(?,?,?,?)").bind(workspaceId,name,user.uid,timestamp),
        env.DB.prepare("INSERT INTO memberships(workspace_id,uid,role,status,created_at) VALUES(?,?,'owner','active',?)").bind(workspaceId,user.uid,timestamp),
        env.DB.prepare("INSERT INTO audit_events(id,workspace_id,actor_uid,action,entity_type,entity_id,created_at) VALUES(?,?,?,'workspace.created','workspace',?,?)").bind(id(),workspaceId,user.uid,workspaceId,timestamp)
      ]);
      return json({id:workspaceId,name,role:"owner"},201);
    }
    if(request.method==="GET" && path==="/api/v1/workspaces") {
      const rows=await env.DB.prepare("SELECT w.id,w.name,m.role FROM workspaces w JOIN memberships m ON m.workspace_id=w.id WHERE m.uid=? AND m.status='active' ORDER BY w.created_at DESC").bind(user.uid).all();
      return json({workspaces:rows.results??[]});
    }
    const workspaceId=url.searchParams.get("workspaceId");
    if(path==="/api/v1/recommendations" && request.method==="POST") {
      const body=await request.json(),ws=String(body.workspaceId??"");
      if(!String(body.productRef??"").trim()) return json({error:"product_ref_required"},400);
      const member=await membership(env.DB,ws,user.uid);
      if(!member) return json({error:"workspace_forbidden"},403);
      const calc=calculateRecommendation(body);
      if(calc.status!=="pending_approval") return json(calc,422);
      const recId=id(),timestamp=now(),expiresAt=new Date(Date.now()+24*60*60*1000).toISOString();
      await env.DB.prepare("INSERT INTO recommendations(id,workspace_id,product_ref,currency,current_price,proposed_price,cost,min_margin,max_change_pct,rationale,status,created_by,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?, 'pending_approval',?,?,?)")
        .bind(recId,ws,String(body.productRef).slice(0,160),calc.currency,calc.currentPrice,calc.proposedPrice,Number(body.cost),Number(body.minMargin??0.25),Number(body.maxChangePct??10),calc.rationale,user.uid,timestamp,expiresAt).run();
      return json({id:recId,...calc,createdAt:timestamp,expiresAt},201);
    }
    if(path==="/api/v1/recommendations" && request.method==="GET") {
      if(!workspaceId) return json({error:"workspace_id_required"},400);
      if(!await membership(env.DB,workspaceId,user.uid)) return json({error:"workspace_forbidden"},403);
      const status=url.searchParams.get("status");
      const query=status
        ? env.DB.prepare("SELECT id,product_ref,currency,current_price,proposed_price,cost,min_margin,max_change_pct,rationale,status,created_at,expires_at FROM recommendations WHERE workspace_id=? AND status=? ORDER BY created_at DESC").bind(workspaceId,status)
        : env.DB.prepare("SELECT id,product_ref,currency,current_price,proposed_price,cost,min_margin,max_change_pct,rationale,status,created_at,expires_at FROM recommendations WHERE workspace_id=? ORDER BY created_at DESC").bind(workspaceId);
      const rows=await query.all();
      return json({recommendations:rows.results??[]});
    }
    const decision=path.match(/^\/api\/v1\/recommendations\/([a-f0-9-]+)\/(approve|reject)$/i);
    if(decision && request.method==="POST") {
      const [,recId,action]=decision,body=await request.json();
      const rec=await env.DB.prepare("SELECT r.*,w.owner_uid FROM recommendations r JOIN workspaces w ON w.id=r.workspace_id WHERE r.id=?").bind(recId).first();
      if(!rec) return json({error:"recommendation_not_found"},404);
      const member=await membership(env.DB,rec.workspace_id,user.uid);
      if(!member) return json({error:"workspace_forbidden"},403);
      if(member.role!=="owner" || user.uid!==rec.owner_uid) return json({error:"owner_approval_required"},403);
      if(rec.status!=="pending_approval" || Date.parse(rec.expires_at)<=Date.now()) return json({error:"recommendation_not_pending_or_expired"},409);
      if(action==="approve") {
        try { assertManualApproval(rec,user.uid,rec.owner_uid); } catch(e) { return json({error:e.message},403); }
        if(Number(body.approvedPrice)!==Number(rec.proposed_price) || body.currency!==rec.currency) return json({error:"approval_must_match_exact_price_and_currency"},409);
      }
      const timestamp=now(),newStatus=action==="approve"?"approved":"rejected";
      const result=await env.DB.batch([
        env.DB.prepare("UPDATE recommendations SET status=?,decided_at=?,decided_by=? WHERE id=? AND workspace_id=? AND status='pending_approval' AND expires_at>?").bind(newStatus,timestamp,user.uid,recId,rec.workspace_id,timestamp),
        env.DB.prepare("INSERT INTO approvals(id,workspace_id,recommendation_id,actor_uid,decision,approved_price,currency,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM recommendations WHERE id=? AND status=?)")
          .bind(id(),rec.workspace_id,recId,user.uid,newStatus,action==="approve"?rec.proposed_price:null,rec.currency,timestamp,recId,newStatus),
        env.DB.prepare("INSERT INTO audit_events(id,workspace_id,actor_uid,action,entity_type,entity_id,before_json,after_json,created_at) SELECT ?,?,?,?, 'recommendation',?,?,?,? WHERE EXISTS(SELECT 1 FROM recommendations WHERE id=? AND status=?)")
          .bind(id(),rec.workspace_id,user.uid,"recommendation."+newStatus,recId,JSON.stringify({status:"pending_approval"}),JSON.stringify({status:newStatus,price:rec.proposed_price}),timestamp,recId,newStatus)
      ]);
      if(!result[0]?.meta?.changes) return json({error:"recommendation_already_decided_or_stale"},409);
      return json({id:recId,status:newStatus,approvedPrice:action==="approve"?rec.proposed_price:null,storePriceChanged:false,message:"Approval decision recorded. No store API write is enabled in this release."});
    }
    if(path==="/api/v1/stores/woocommerce" && request.method==="POST") {
      const body=await request.json(),ws=String(body.workspaceId??""),member=await membership(env.DB,ws,user.uid);
      if(!member || member.role!=="owner") return json({error:"workspace_owner_required"},403);
      let parsed; try { parsed=new URL(body.storeUrl); } catch { return json({error:"valid_store_url_required"},400); }
      if(parsed.protocol!=="https:" || parsed.username || parsed.password || parsed.search || parsed.hash) return json({error:"https_store_url_required"},400);
      const storeUrl=(parsed.origin+parsed.pathname).replace(/\/$/,"");
      if(!String(body.consumerKey??"").startsWith("ck_") || !String(body.consumerSecret??"").startsWith("cs_")) return json({error:"valid_woocommerce_api_credentials_required"},400);
      let encrypted; try { encrypted=await encryptCredentials(env,{consumerKey:body.consumerKey,consumerSecret:body.consumerSecret}); } catch(e) { return json({error:e.message},503); }
      const storeId=id(),timestamp=now();
      await env.DB.prepare("INSERT INTO stores(id,workspace_id,platform,store_url,credential_iv,credential_ciphertext,key_version,status,created_at) VALUES(?,?,'woocommerce',?,?,?,?, 'pending_verification',?)")
        .bind(storeId,ws,storeUrl,encrypted.iv,encrypted.ciphertext,encrypted.keyVersion,timestamp).run();
      await env.DB.prepare("INSERT INTO audit_events(id,workspace_id,actor_uid,action,entity_type,entity_id,created_at) VALUES(?,?,?,'store.connection_created','store',?,?)").bind(id(),ws,user.uid,storeId,timestamp).run();
      return json({id:storeId,platform:"woocommerce",storeUrl,status:"pending_verification",credentialsReturned:false},201);
    }
    if(path==="/api/v1/stores/shopify/connect" && request.method==="POST") return json({error:"shopify_oauth_not_configured",message:"Shopify OAuth app credentials and callback URL must be configured before installation can be enabled."},503);
    if(path==="/api/v1/stores" && request.method==="GET") {
      if(!workspaceId) return json({error:"workspace_id_required"},400);
      if(!await membership(env.DB,workspaceId,user.uid)) return json({error:"workspace_forbidden"},403);
      const rows=await env.DB.prepare("SELECT id,platform,store_url,status,created_at FROM stores WHERE workspace_id=? ORDER BY created_at DESC").bind(workspaceId).all();
      return json({stores:rows.results??[]});
    }
    return json({error:"not_found"},404);
  } catch(e) {
    return json({error:"request_failed",message:env.ENVIRONMENT==="development"?String(e.message):"The request could not be completed."},500);
  }
}
export default {
  async fetch(request,env) {
    const origin=request.headers.get("origin")??"";
    const allowed=(env.ALLOWED_ORIGINS??"").split(",").map(s=>s.trim()).filter(Boolean);
    if(request.method==="OPTIONS") return new Response(null,{status:204,headers:corsHeaders(allowed.includes(origin)?origin:"null")});
    const response=await handle(request,env);
    const headers=new Headers(response.headers);
    if(allowed.includes(origin)) for(const [k,v] of Object.entries(corsHeaders(origin))) headers.set(k,v);
    headers.set("x-content-type-options","nosniff");
    headers.set("referrer-policy","no-referrer");
    return new Response(response.body,{status:response.status,headers});
  }
};
export { calculateRecommendation, assertManualApproval };
