import type {VercelRequest,VercelResponse} from "@vercel/node";
import {supabaseAdmin} from "../_lib/supabase.js";
import {createClient} from "@supabase/supabase-js";
import {telegram} from "../_lib/telegram.js";
const out=(r:VercelResponse,s:number,b:any)=>r.status(s).json(b);
export default async function handler(req:VercelRequest,res:VercelResponse){
 if(req.method!=="POST")return out(res,405,{error:"Method not allowed"});
 try{
  const token=String(req.headers.authorization||"").replace(/^Bearer /,"");if(!token)return out(res,401,{error:"Sign in required"});
  const admin=supabaseAdmin(),{data:{user},error:userError}=await admin.auth.getUser(token);if(userError||!user)return out(res,401,{error:"Invalid session"});
  const url=process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL||"",key=process.env.SUPABASE_ANON_KEY||process.env.VITE_SUPABASE_ANON_KEY||process.env.VITE_SUPABASE_PUBLISHABLE_KEY||"";
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
  const {data:isAdmin,error:roleError}=await client.rpc("is_xinpay_admin");if(roleError||isAdmin!==true)return out(res,403,{error:"Admin access required"});
  const {requestId,decision,note,confirmBankCredit}=req.body||{};
  const {data:record,error:recordError}=await admin.from("registration_fee_requests").select("user_id,email,status,verification_method,verified_phone").eq("id",requestId).single();
  if(recordError||!record)return out(res,404,{error:"Request not found"});
  if(decision==="approve"&&record.verification_method==="telegram"&&!record.verified_phone)return out(res,400,{error:"Telegram phone verification has not been completed."});
  const {data,error}=await client.rpc("admin_review_registration_fee",{p_request_id:requestId,p_decision:decision,p_note:note||null,p_confirm_bank_credit:confirmBankCredit===true});
  if(error||!data)return out(res,400,{error:error?.message||"Review action failed"});
  if(decision==="approve"&&record.verification_method==="telegram"){
   const {data:telegramLink,error:telegramLookupError}=await admin.from("telegram_phone_verifications").select("telegram_chat_id").eq("customer_id",record.user_id).eq("phone_e164",record.verified_phone).eq("status","verified").not("telegram_chat_id","is",null).order("verified_at",{ascending:false}).limit(1).maybeSingle();
   if(telegramLookupError)console.error("Telegram activation lookup failed",telegramLookupError);
   if(telegramLink?.telegram_chat_id){
    try{
     await telegram("sendMessage",{chat_id:telegramLink.telegram_chat_id,text:"Your EASEPAY account has been approved and activated.\\n\\nYou can now sign in using your registered mobile number and password. Telegram OTP is not required for normal login.\\n\\nWelcome to EASEPAY."});
     return out(res,200,{ok:true,emailSent:false,telegramMessageSent:true,verificationMethod:"telegram"});
    }catch(notificationError){
     console.error("Telegram activation notification failed",notificationError);
     return out(res,200,{ok:true,emailSent:false,telegramMessageSent:false,message:"Account approved, but the Telegram activation message could not be delivered.",verificationMethod:"telegram"});
    }
   }
   return out(res,200,{ok:true,emailSent:false,telegramMessageSent:false,message:"Account approved. No linked Telegram chat was found for the activation notification.",verificationMethod:"telegram"});
  }
  if(decision==="approve"){
   const anon=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
   const {error:emailError}=await anon.auth.resend({type:"signup",email:record.email,options:{emailRedirectTo:"https://easepay.shop/login?confirmed=1"}});
   if(emailError)return out(res,200,{ok:true,emailSent:false,message:"Approved, but verification email resend failed: "+emailError.message});
   return out(res,200,{ok:true,emailSent:true,verificationMethod:"email"});
  }
  return out(res,200,{ok:true});
 }catch(error){console.error("registration/approve failed",error);return out(res,500,{error:"Review failed"});}
}