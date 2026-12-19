import type { VercelRequest, VercelResponse } from "@vercel/node";
import { supabaseAdmin } from "../../../api/_lib/supabase.js";
import { json, method, originAllowed, limited, requestIp, hash, tokenHex, normalizePhone, phoneDigits, serviceSecret, telegram } from "../../../api/_lib/telegram.js";
import { randomUUID } from "node:crypto";

export default async function handler(req:VercelRequest,res:VercelResponse){
  if(!method(req,res,"POST"))return;
  if(!originAllowed(req))return json(res,403,{error:"Origin not allowed"});
  try{
    const {fullName,password,referralCode}=req.body||{};
    const suppliedEmail=String(req.body?.email||"").trim().toLowerCase();
    const verificationMethod=String(req.body?.verificationMethod||"email");
    const phone=verificationMethod==="telegram"?normalizePhone(String(req.body?.phone||"")):"";
    if(typeof fullName!=="string"||fullName.trim().length<2||fullName.trim().length>80||typeof password!=="string"||password.length<6)return json(res,400,{error:"Enter a valid name and password (minimum 6 characters)."});
    if(verificationMethod==="email"&&(!suppliedEmail||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(suppliedEmail)))return json(res,400,{error:"Enter a valid email address."});
    const email=verificationMethod==="telegram"?"telegram-"+phoneDigits(phone)+"@accounts.easepay.invalid":suppliedEmail;
    if(!["email","telegram"].includes(verificationMethod))return json(res,400,{error:"Choose email or Telegram verification."});
    if(verificationMethod==="telegram"&&!phone)return json(res,400,{error:"Enter a valid phone number with country code."});
    if(verificationMethod==="telegram"&&(!process.env.TELEGRAM_BOT_TOKEN||!process.env.TELEGRAM_BOT_USERNAME||!process.env.TELEGRAM_WEBHOOK_SECRET||!serviceSecret()))return json(res,503,{error:"Telegram verification is not configured."});
    const ip=requestIp(req);if(!(await limited("registration:"+ip,5,3600)))return json(res,429,{error:"Too many registration attempts. Try again later."});
    if(verificationMethod==="telegram"){
      const webhookSecret=process.env.TELEGRAM_WEBHOOK_SECRET!;
      const webhookUrl=(process.env.TELEGRAM_WEBHOOK_URL||"https://easepay.shop/api/telegram/webhook").trim();
      if(!/^https:\/\//i.test(webhookUrl))return json(res,503,{error:"Telegram webhook URL must use HTTPS."});
      await telegram("setWebhook",{url:webhookUrl,secret_token:webhookSecret,allowed_updates:["message"],drop_pending_updates:false});
    }
    const admin=supabaseAdmin(),token=tokenHex(),ref=String(referralCode||"").trim().toUpperCase();
    const {data:userData,error:userError}=await admin.auth.admin.createUser({email:email.trim().toLowerCase(),password,email_confirm:false,user_metadata:{full_name:fullName.trim(),name:fullName.trim(),referral_code:ref,registration_payment_required:true,registration_verification_method:verificationMethod}});
    if(userError)return json(res,400,{error:userError.message});
    const user=userData.user;
    const {error:insertError}=await admin.from("registration_fee_requests").insert({user_id:user.id,full_name:fullName.trim(),email:user.email,referral_code:ref||null,status:"awaiting_payment",request_token_hash:hash(token),verification_method:verificationMethod});
    if(insertError){await admin.auth.admin.deleteUser(user.id);return json(res,500,{error:"Could not create registration request."});}
    if(verificationMethod==="telegram"){
      const id=randomUUID(),linkToken=tokenHex(),username=String(process.env.TELEGRAM_BOT_USERNAME).replace(/^@/,"").trim();
      const {error:tgError}=await admin.from("telegram_phone_verifications").insert({id,customer_id:user.id,phone_e164:phone,link_token_hash:hash(linkToken),status:"pending_link",link_expires_at:new Date(Date.now()+10*60*1000).toISOString()});
      if(tgError){await admin.from("registration_fee_requests").delete().eq("user_id",user.id);await admin.auth.admin.deleteUser(user.id);return json(res,503,{error:"Could not start Telegram verification. Please try again."});}
      return json(res,200,{requestId:user.id,token,verificationId:id,telegramUrl:"https://t.me/"+username+"?start="+linkToken,verificationMethod});
    }
    return json(res,200,{requestId:user.id,token,verificationMethod});
  }catch(error){console.error("registration/start failed:",error);return json(res,500,{error:"Registration could not be started. Check server configuration and try again."});}
}