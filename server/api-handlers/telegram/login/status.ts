import type {VercelRequest,VercelResponse} from "@vercel/node";
import {supabaseAdmin} from "../../../../api/_lib/supabase.js";
import {json,method,originAllowed,limited,requestIp} from "../../../../api/_lib/telegram.js";
export default async function handler(req:VercelRequest,res:VercelResponse){
 if(!method(req,res,"GET"))return;if(!originAllowed(req))return json(res,403,{error:"Origin not allowed"});
 const id=String(req.query.id||"");if(!/^[0-9a-f-]{36}$/i.test(id))return json(res,400,{error:"Invalid verification request."});
 try{
  if(!(await limited("telegram-login-status:"+id+":"+requestIp(req),40,600)))return json(res,429,{error:"Too many status checks."});
  const db=supabaseAdmin(),{data,error}=await db.from("telegram_phone_verifications").select("status,link_expires_at,otp_expires_at").eq("id",id).maybeSingle();
  if(error)throw error;if(!data)return json(res,404,{error:"Verification not found."});
  let status=data.status;
  if(["pending_link","linked"].includes(status)&&Date.parse(data.link_expires_at)<=Date.now()){await db.from("telegram_phone_verifications").update({status:"expired"}).eq("id",id).in("status",["pending_link","linked"]);status="expired";}
  if(status==="otp_sent"&&data.otp_expires_at&&Date.parse(data.otp_expires_at)<=Date.now()){await db.from("telegram_phone_verifications").update({status:"expired"}).eq("id",id).eq("status","otp_sent");status="expired";}
  return json(res,200,{status});
 }catch(error){console.error("telegram login status",error);return json(res,503,{error:"Telegram login status unavailable."});}
}