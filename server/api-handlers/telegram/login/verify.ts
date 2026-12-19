import type { VercelRequest,VercelResponse } from "@vercel/node";
import { supabaseAdmin } from "../../../../api/_lib/supabase.js";
import { json,method,originAllowed,limited,requestIp,hash,serviceSecret,secureEqual } from "../../../../api/_lib/telegram.js";
export default async function handler(req:VercelRequest,res:VercelResponse){
 if(!method(req,res,"POST"))return;if(!originAllowed(req))return json(res,403,{error:"Origin not allowed"});
 const id=String(req.body?.verificationId||""),otp=String(req.body?.otp||"").replace(/\\D/g,"");
 if(!/^[0-9a-f-]{36}$/i.test(id)||!/^\\d{6}$/.test(otp))return json(res,400,{error:"Enter the six-digit OTP."});
 try{
  if(!(await limited("telegram-login-verify:"+id+":"+requestIp(req),8,600)))return json(res,429,{error:"Too many attempts. Try again later."});
  const db=supabaseAdmin(),{data:row,error}=await db.from("telegram_phone_verifications").select("customer_id,otp_hash,status,otp_expires_at,phone_e164").eq("id",id).maybeSingle();
  if(error)throw error;if(!row||row.status!=="otp_sent")return json(res,400,{error:"No active OTP. Start Telegram login again."});
  if(!row.otp_expires_at||Date.parse(row.otp_expires_at)<=Date.now())return json(res,400,{error:"OTP expired. Start Telegram login again."});
  const {data:attempt,error:attemptError}=await db.rpc("consume_telegram_otp_attempt",{p_id:id});if(attemptError)throw attemptError;
  if(Number(attempt)<0)return json(res,429,{error:"Too many attempts. Start again."});
  if(!secureEqual(hash(id+":"+otp+":"+serviceSecret()),String(row.otp_hash||""))){if(Number(attempt)>=5)await db.from("telegram_phone_verifications").update({status:"failed"}).eq("id",id).eq("status","otp_sent");return json(res,400,{error:"Incorrect OTP."});}
  const {data:used,error:useError}=await db.from("telegram_phone_verifications").update({status:"verified",verified_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id).eq("customer_id",row.customer_id).eq("status","otp_sent").gt("otp_expires_at",new Date().toISOString()).select("id").maybeSingle();
  if(useError)throw useError;if(!used)return json(res,400,{error:"OTP expired or already used."});
  const {data:userData,error:userError}=await db.auth.admin.getUserById(row.customer_id);if(userError||!userData.user)return json(res,401,{error:"Account could not be authenticated."});
  const {data:link,error:linkError}=await db.auth.admin.generateLink({type:"magiclink",email:userData.user.email||""});
  if(linkError||!link?.properties?.hashed_token)return json(res,503,{error:"Could not create a secure sign-in session."});
  return json(res,200,{verified:true,tokenHash:link.properties.hashed_token,tokenType:"magiclink"});
 }catch(error){console.error("telegram login verify",error);return json(res,503,{error:"Telegram login is temporarily unavailable."});}
}