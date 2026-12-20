import type { VercelRequest,VercelResponse } from "@vercel/node";
import { supabaseAdmin } from "../../../../api/_lib/supabase.js";
import { json,method,originAllowed,limited,requestIp,hash,tokenHex,normalizePhone,serviceSecret } from "../../../../api/_lib/telegram.js";
import { randomUUID } from "node:crypto";
export default async function handler(req:VercelRequest,res:VercelResponse){
 if(!method(req,res,"POST"))return;if(!originAllowed(req))return json(res,403,{error:"Origin not allowed"});
 if(!process.env.TELEGRAM_BOT_TOKEN||!process.env.TELEGRAM_BOT_USERNAME||!process.env.TELEGRAM_WEBHOOK_SECRET||!serviceSecret())return json(res,503,{error:"Telegram login is not configured."});
 try{
  const phone=normalizePhone(String(req.body?.phone||""));if(!phone)return json(res,400,{error:"Enter a valid phone number with country code."});
  const ip=requestIp(req);if(!(await limited("telegram-login-start:"+ip,5,600)))return json(res,429,{error:"Too many login attempts. Try again later."});
  const db=supabaseAdmin(),{data:matches,error}=await db.from("registration_fee_requests").select("user_id").eq("verified_phone",phone).eq("status","approved").limit(2);
  if(error)throw error;
  if(!matches||matches.length!==1)return json(res,404,{error:"No active EASEPAY account was found for this phone number."});
  const id=randomUUID(),token=tokenHex(),username=String(process.env.TELEGRAM_BOT_USERNAME).replace(/^@/,"").trim();
  const {error:insertError}=await db.from("telegram_phone_verifications").insert({id,customer_id:matches[0].user_id,phone_e164:phone,link_token_hash:hash(token),status:"pending_link",link_expires_at:new Date(Date.now()+10*60*1000).toISOString()});
  if(insertError)throw insertError;
  return json(res,200,{verificationId:id,telegramUrl:"https://t.me/"+username+"?start="+token,expiresInSeconds:600});
 }catch(error){console.error("telegram login start",error);return json(res,503,{error:"Telegram login is temporarily unavailable."});}
}