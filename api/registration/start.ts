import type { VercelRequest, VercelResponse } from "@vercel/node";
import { supabaseAdmin } from "../_lib/supabase";
import { randomBytes, createHash } from "node:crypto";
const json=(res:VercelResponse,status:number,body:any)=>res.status(status).json(body);
export default async function handler(req:VercelRequest,res:VercelResponse){
 if(req.method!=="POST")return json(res,405,{error:"Method not allowed"});
 try{
  const {fullName,email,password,referralCode}=req.body||{};
  if(typeof fullName!=="string"||fullName.trim().length<2||fullName.trim().length>80||typeof email!=="string"||!/^\\S+@\\S+\\.\\S+$/.test(email)||typeof password!=="string"||password.length<6)return json(res,400,{error:"Enter a valid name, email and password (minimum 6 characters)."});
  const admin=supabaseAdmin();const token=randomBytes(32).toString("hex");
  const {data:userData,error:userError}=await admin.auth.admin.createUser({email:email.trim().toLowerCase(),password,email_confirm:false,user_metadata:{full_name:fullName.trim(),name:fullName.trim(),referral_code:String(referralCode||"").trim().toUpperCase(),registration_payment_required:true}});
  if(userError)return json(res,400,{error:userError.message});
  const user=userData.user;
  const {error:insertError}=await admin.from("registration_fee_requests").insert({user_id:user.id,full_name:fullName.trim(),email:user.email,referral_code:String(referralCode||"").trim().toUpperCase()||null,status:"awaiting_payment",request_token_hash:createHash("sha256").update(token).digest("hex")});
  if(insertError){await admin.auth.admin.deleteUser(user.id);return json(res,500,{error:"Could not create registration request."});}
  return json(res,200,{requestId:user.id,token});
 }catch(error){console.error("registration/start failed:",error);return json(res,500,{error:"Registration could not be started. Check server configuration and try again."});}
}