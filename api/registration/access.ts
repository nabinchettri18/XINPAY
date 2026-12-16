import type {VercelRequest,VercelResponse} from "@vercel/node";
import {supabaseAdmin} from "../_lib/supabase.js";
const out=(r:VercelResponse,s:number,b:any)=>r.status(s).json(b);
export default async function handler(req:VercelRequest,res:VercelResponse){
 if(req.method!=="GET")return out(res,405,{error:"Method not allowed"});
 try{
  const token=String(req.headers.authorization||"").replace(/^Bearer\\s+/i,"");
  if(!token)return out(res,401,{error:"Sign in required"});
  const admin=supabaseAdmin();
  const {data:{user},error}=await admin.auth.getUser(token);
  if(error||!user)return out(res,401,{error:"Invalid session"});
  if(user.user_metadata?.registration_payment_required!==true)return out(res,200,{allowed:true});
  const {data:request,error:requestError}=await admin.from("registration_fee_requests").select("status").eq("user_id",user.id).maybeSingle();
  if(requestError)return out(res,500,{error:"Could not verify registration approval status."});
  return out(res,200,{allowed:request?.status==="approved",status:request?.status||"not_submitted"});
 }catch{return out(res,500,{error:"Could not verify registration access."});}
}