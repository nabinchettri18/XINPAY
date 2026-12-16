import type {VercelRequest,VercelResponse} from "@vercel/node";
import {supabaseAdmin} from "../_lib/supabase.js";
import {createClient} from "@supabase/supabase-js";
const out=(r:VercelResponse,s:number,b:any)=>r.status(s).json(b);
export default async function handler(req:VercelRequest,res:VercelResponse){
 if(req.method!=="POST")return out(res,405,{error:"Method not allowed"});
 try{
  const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
  if(!token)return out(res,401,{error:"Sign in required"});
  const admin=supabaseAdmin();
  const {data:{user},error:userError}=await admin.auth.getUser(token);
  if(userError||!user)return out(res,401,{error:"Invalid session"});
  const client=createClient(process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL||"",process.env.SUPABASE_ANON_KEY||process.env.VITE_SUPABASE_ANON_KEY||process.env.VITE_SUPABASE_PUBLISHABLE_KEY||"",{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
  const {data:isAdmin,error:roleError}=await client.rpc("is_xinpay_admin");
  if(roleError||isAdmin!==true)return out(res,403,{error:"Admin access required"});
  const {requestId,decision,note,confirmBankCredit}=req.body||{};
  if(!requestId||!["approve","reject"].includes(decision))return out(res,400,{error:"Invalid review request."});
  const {data:record,error:recordError}=await admin.from("registration_fee_requests").select("email,status").eq("id",requestId).single();
  if(recordError||!record)return out(res,404,{error:"Request not found"});
  if(decision==="approve"&&!record.email)return out(res,400,{error:"Customer email is missing."});
  const {data,error}=await client.rpc("admin_review_registration_fee",{p_request_id:requestId,p_decision:decision,p_note:note||null,p_confirm_bank_credit:confirmBankCredit===true});
  if(error||!data)return out(res,400,{error:error?.message||"Review action failed"});
  // Email was verified before payment. Approval only unlocks registration; do not send a second confirmation email.
  return out(res,200,{ok:true,emailSent:decision==="approve"});
 }catch{return out(res,500,{error:"Review failed"});}
}