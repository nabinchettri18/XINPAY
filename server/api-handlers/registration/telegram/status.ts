import type {VercelRequest,VercelResponse} from "@vercel/node";
import {supabaseAdmin} from "../../../../api/_lib/supabase.js";
import {json,method,originAllowed,hash} from "../../../../api/_lib/telegram.js";
export default async function handler(req:VercelRequest,res:VercelResponse){
 if(!method(req,res,"GET"))return;
 if(!originAllowed(req))return json(res,403,{error:"Origin not allowed"});
 const requestId=String(req.query.requestId||""),token=String(req.query.token||""),verificationId=String(req.query.verificationId||"");
 if(!requestId||!token||!/^[0-9a-f-]{36}$/i.test(verificationId))return json(res,400,{error:"Invalid registration verification request."});
 try{
  const db=supabaseAdmin(),{data:record,error}=await db.from("registration_fee_requests").select("user_id,request_token_hash,verification_method,verified_phone").eq("user_id",requestId).maybeSingle();
  if(error)throw error;if(!record||record.verification_method!=="telegram"||!record.request_token_hash||hash(token)!==record.request_token_hash)return json(res,404,{error:"Registration request not found."});
  const {data:tg,error:tgError}=await db.from("telegram_phone_verifications").select("status,phone_e164,link_expires_at,otp_expires_at").eq("id",verificationId).eq("customer_id",record.user_id).maybeSingle();
  if(tgError)throw tgError;if(!tg)return json(res,404,{error:"Telegram verification not found."});
  let status=tg.status;
  if(["pending_link","linked"].includes(status)&&Date.parse(tg.link_expires_at)<=Date.now()){await db.from("telegram_phone_verifications").update({status:"expired"}).eq("id",verificationId).eq("customer_id",record.user_id).in("status",["pending_link","linked"]);status="expired";}
  if(status==="otp_sent"&&tg.otp_expires_at&&Date.parse(tg.otp_expires_at)<=Date.now()){await db.from("telegram_phone_verifications").update({status:"expired"}).eq("id",verificationId).eq("customer_id",record.user_id).eq("status","otp_sent");status="expired";}
  return json(res,200,{status,phone:status==="verified"?tg.phone_e164:undefined});
 }catch(error){console.error("registration/telegram/status",error);return json(res,503,{error:"Telegram verification service unavailable."});}
}