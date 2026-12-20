import type { VercelRequest,VercelResponse } from "@vercel/node";
import { supabaseAdmin } from "../../_lib/supabase.js";
import { json,method,originAllowed,limited,requestIp,hash,tokenHex,normalizePhone,serviceSecret } from "../../_lib/telegram.js";
import { randomUUID } from "node:crypto";
export default async function handler(req:VercelRequest,res:VercelResponse){
 if(!method(req,res,"POST"))return;if(!originAllowed(req))return json(res,403,{error:"Origin not allowed"});
 try{
  const phone=normalizePhone(String(req.body?.phone||""));if(!phone)return json(res,400,{error:"Enter a valid phone number with country code."});
  const resetMode=req.body?.resetMode===true,password=String(req.body?.password||"");
  if(resetMode&&(!process.env.TELEGRAM_BOT_TOKEN||!process.env.TELEGRAM_BOT_USERNAME||!process.env.TELEGRAM_WEBHOOK_SECRET||!serviceSecret()))return json(res,503,{error:"Telegram password reset is not configured."});
  if(!resetMode&&password.length<6)return json(res,400,{error:"Enter your account password."});
  const ip=requestIp(req);if(!(await limited("telegram-login-start:"+ip,5,600)))return json(res,429,{error:"Too many login attempts. Try again later."});
  const db=supabaseAdmin(),{data:matches,error}=await db.from("registration_fee_requests").select("user_id").eq("verified_phone",phone).eq("status","approved").limit(2);
  if(error)throw error;
  if(!matches||matches.length!==1)return json(res,404,{error:"No active EASEPAY account was found for this phone number."});
  if(!resetMode){
   const {data:userResult,error:userError}=await db.auth.admin.getUserById(matches[0].user_id);
   if(userError||!userResult.user?.email)return json(res,401,{error:"Mobile number or password is incorrect."});
   const url=process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL,anonKey=process.env.SUPABASE_ANON_KEY||process.env.VITE_SUPABASE_ANON_KEY;
   if(!url||!anonKey)return json(res,503,{error:"Login verification is temporarily unavailable."});
   const {createClient}=await import("@supabase/supabase-js");
   const authClient=createClient(url,anonKey,{auth:{persistSession:false,autoRefreshToken:false}});
   const {data:loginData,error:passwordError}=await authClient.auth.signInWithPassword({email:userResult.user.email,password});
   if(passwordError||!loginData.session)return json(res,401,{error:"Mobile number or password is incorrect."});
   return json(res,200,{authenticated:true,session:{access_token:loginData.session.access_token,refresh_token:loginData.session.refresh_token}});
  }
  const id=randomUUID(),token=tokenHex(),username=String(process.env.TELEGRAM_BOT_USERNAME).replace(/^@/,"").trim();
  const {error:insertError}=await db.from("telegram_phone_verifications").insert({id,customer_id:matches[0].user_id,phone_e164:phone,link_token_hash:hash(token),status:"pending_link",link_expires_at:new Date(Date.now()+10*60*1000).toISOString()});
  if(insertError)throw insertError;
  return json(res,200,{verificationId:id,telegramUrl:"https://t.me/"+username+"?start="+token,expiresInSeconds:600});
 }catch(error){console.error("telegram login start",error);return json(res,503,{error:"Telegram login is temporarily unavailable."});}
}