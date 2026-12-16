import type { VercelRequest, VercelResponse } from "@vercel/node";
import { supabaseAdmin } from "../_lib/supabase.js";
import { randomBytes, createHash } from "node:crypto";
const json=(res:VercelResponse,status:number,body:any)=>res.status(status).json(body);

export default async function handler(req:VercelRequest,res:VercelResponse){
 if(req.method!=="POST")return json(res,405,{error:"Method not allowed"});
 try{
  const bearer=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
  if(!bearer)return json(res,401,{error:"Verify your email before continuing."});
  const admin=supabaseAdmin();
  const {data:{user},error:userError}=await admin.auth.getUser(bearer);
  if(userError||!user)return json(res,401,{error:"Your verification session is invalid. Request a new OTP."});
  if(!user.email_confirmed_at)return json(res,403,{error:"Verify your email address before paying the registration fee."});
  const {error:metadataError}=await admin.auth.admin.updateUserById(user.id,{app_metadata:{...user.app_metadata,registration_fee_required:true}});
  if(metadataError)return json(res,500,{error:"Could not secure your registration approval status."});
  const fullName=String(user.user_metadata?.full_name||user.user_metadata?.name||"").trim();
  const email=String(user.email||"").trim().toLowerCase();
  const referralCode=String(user.user_metadata?.referral_code||"").trim().toUpperCase();
  if(fullName.length<2||fullName.length>80||!email)return json(res,400,{error:"Registration details are incomplete. Start registration again."});
  const {data:existing,error:lookupError}=await admin.from("registration_fee_requests").select("user_id,status").eq("user_id",user.id).maybeSingle();
  if(lookupError)return json(res,500,{error:"Could not check your registration status."});
  if(existing)return json(res,409,{error:existing.status==="approved"?"Your registration is already approved. Sign in.":"A registration payment request already exists for this account."});
  const token=randomBytes(32).toString("hex");
  const {error:insertError}=await admin.from("registration_fee_requests").insert({
   user_id:user.id,full_name:fullName,email,referral_code:referralCode||null,status:"awaiting_payment",
   request_token_hash:createHash("sha256").update(token).digest("hex")
  });
  if(insertError)return json(res,500,{error:"Could not create your registration payment request."});
  return json(res,200,{requestId:user.id,token});
 }catch(error){console.error("registration/start failed:",error);return json(res,500,{error:"Registration could not be started. Check server configuration and try again."});}
}