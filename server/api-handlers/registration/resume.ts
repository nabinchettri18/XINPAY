import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "../../../api/_lib/supabase.js";
import { json, method, originAllowed, normalizePhone, phoneDigits, hash, tokenHex } from "../../../api/_lib/telegram.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!method(req, res, "POST")) return;
  if (!originAllowed(req)) return json(res, 403, { error: "Origin not allowed" });
  try {
    const phone = normalizePhone(String(req.body?.phone || ""));
    const password = String(req.body?.password || "");
    if (!phone || password.length < 6) return json(res, 400, { error: "Enter your registered mobile number and password." });

    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
    const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
    if (!url || !anonKey) return json(res, 503, { error: "Registration resume is not configured." });

    const email = "telegram-" + phoneDigits(phone) + "@accounts.easepay.invalid";
    const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await authClient.auth.signInWithPassword({ email, password });
    if (authError || !auth.user) return json(res, 401, { error: "Mobile number or password is incorrect." });

    const db = supabaseAdmin();
    const { data: request, error: requestError } = await db.from("registration_fee_requests")
      .select("user_id,status,verification_method,verified_phone,full_name,referral_code,utr")
      .eq("user_id", auth.user.id).maybeSingle();
    if (requestError) throw requestError;
    if (!request || request.verification_method !== "telegram" || request.verified_phone !== phone) {
      return json(res, 404, { error: "No verified Telegram registration was found for this mobile number." });
    }

    if (request.status === "approved") return json(res, 200, { stage: "approved", status: request.status });
    if (request.status === "submitted") return json(res, 200, { stage: "review", status: request.status, requestId: auth.user.id, utr: request.utr || "" });

    if (!["awaiting_payment", "rejected"].includes(request.status)) {
      return json(res, 409, { error: "This registration is not available to resume. Contact EASEPAY support." });
    }

    const token = tokenHex();
    const { error: rotateError } = await db.from("registration_fee_requests")
      .update({ request_token_hash: hash(token), updated_at: new Date().toISOString() })
      .eq("user_id", auth.user.id);
    if (rotateError) throw rotateError;

    return json(res, 200, {
      stage: "payment",
      status: request.status,
      requestId: auth.user.id,
      token,
      verificationMethod: "telegram",
      fullName: request.full_name,
      referralCode: request.referral_code || ""
    });
  } catch (error) {
    console.error("registration/resume failed:", error);
    return json(res, 500, { error: "Could not resume registration. Please try again." });
  }
}
