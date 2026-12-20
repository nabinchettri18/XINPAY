import type {VercelRequest,VercelResponse} from "@vercel/node";
import {supabaseAdmin} from "../../_lib/supabase.js";
import {createClient} from "@supabase/supabase-js";
import {telegram} from "../../_lib/telegram.js";
const out=(res:VercelResponse,status:number,body:any)=>res.status(status).setHeader("Cache-Control","no-store").json(body);
export default async function handler(req:VercelRequest,res:VercelResponse){
 if(req.method!=="POST")return out(res,405,{error:"Method not allowed"});
 try{
  const token=String(req.headers.authorization||"").replace(/^Bearer /,"");if(!token)return out(res,401,{error:"Sign in required"});
  const admin=supabaseAdmin(),{data:{user},error:userError}=await admin.auth.getUser(token);if(userError||!user)return out(res,401,{error:"Invalid session"});
  const url=process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL||"",key=process.env.SUPABASE_ANON_KEY||process.env.VITE_SUPABASE_ANON_KEY||process.env.VITE_SUPABASE_PUBLISHABLE_KEY||"";
  if(!url||!key)return out(res,503,{error:"Admin verification is temporarily unavailable."});
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
  const {data:isAdmin,error:roleError}=await client.rpc("is_xinpay_admin");if(roleError||isAdmin!==true)return out(res,403,{error:"Admin access required"});
  const requestId=String(req.body?.requestId||"");if(!requestId)return out(res,400,{error:"Registration request ID is required."});
  const {data:record,error:recordError}=await admin.from("registration_fee_requests").select("user_id,status,verification_method,verified_phone").eq("id",requestId).maybeSingle();
  if(recordError)throw recordError;if(!record)return out(res,404,{error:"Registration request not found."});
  if(record.status!=="approved")return out(res,409,{error:"Only approved accounts can receive an activation message."});
  if(record.verification_method!=="telegram"||!record.verified_phone)return out(res,400,{error:"This account was not verified through Telegram."});
  const {data:link,error:linkError}=await admin.from("telegram_phone_verifications").select("telegram_chat_id").eq("customer_id",record.user_id).eq("phone_e164",record.verified_phone).eq("status","verified").not("telegram_chat_id","is",null).order("verified_at",{ascending:false}).limit(1).maybeSingle();
  if(linkError)throw linkError;if(!link?.telegram_chat_id)return out(res,404,{error:"No linked Telegram chat was found for this account."});
  await telegram("sendMessage",{chat_id:link.telegram_chat_id,text:"Your EASEPAY account has been approved and activated.\n\nYou can now sign in using your registered mobile number and password. Telegram OTP is not required for normal login.\n\nWelcome to EASEPAY."});
  return out(res,200,{ok:true,sent:true,message:"Activation message sent to the linked Telegram account."});
 }catch(error){console.error("registration/telegram/resend failed",error);return out(res,502,{error:"Could not send the Telegram activation message. Check the bot configuration and try again."});}
}
