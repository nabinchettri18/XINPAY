import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "../../../api/_lib/supabase.js";
import { json, method, originAllowed, telegram } from "../../../api/_lib/telegram.js";

type PaymentType = "registration" | "subscription" | "gaming_fund" | "wallet_topup";
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!method(req, res, "POST")) return;
  if (!originAllowed(req)) return json(res, 403, { error: "Origin not allowed" });
  try {
    const token = String(req.headers.authorization || "").replace(/^Bearer /, "");
    if (!token) return json(res, 401, { error: "Sign in required" });
    const db = supabaseAdmin();
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user) return json(res, 401, { error: "Invalid session" });
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
    const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
    const userDb = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + token } },
    });
    const { data: isAdmin, error: roleError } = await userDb.rpc("is_xinpay_admin");
    if (roleError || isAdmin !== true) return json(res, 403, { error: "Admin access required" });

    const paymentType = String(req.body?.paymentType || "") as PaymentType;
    const requestId = String(req.body?.requestId || "").trim();
    if (!["registration", "subscription", "gaming_fund", "wallet_topup"].includes(paymentType) || !requestId || requestId.length > 128) return json(res, 400, { error: "Invalid payment notification request." });

    const table = paymentType === "registration" ? "registration_fee_requests" : paymentType === "subscription" ? "subscription_payment_requests" : paymentType === "gaming_fund" ? "gaming_fund_payment_requests" : "customer_wallet_topup_requests";
    const columns = paymentType === "registration" ? "user_id,amount_minor,status,admin_note,utr" : "customer_id,amount_minor,status,admin_note,utr";
    const { data: row, error: rowError } = await db.from(table).select(columns).eq("id", requestId).maybeSingle();
    if (rowError) throw rowError;
    if (!row || !["approved", "rejected"].includes(row.status)) return json(res, 409, { error: "Payment has not been reviewed yet." });
    const customerId = "user_id" in row ? row.user_id : row.customer_id;
    const decision = row.status as "approved" | "rejected";

    const { data: existing, error: existingError } = await db.from("telegram_payment_notifications").select("id,status").eq("payment_type", paymentType).eq("request_id", requestId).maybeSingle();
    if (existingError) throw existingError;
    if (existing?.status === "sent" || existing?.status === "skipped") return json(res, 200, { ok: true, status: existing.status });
    if (existing?.status === "pending") return json(res, 202, { ok: true, status: "pending" });
    if (existing) {
      const { error } = await db.from("telegram_payment_notifications").update({ status: "pending", error_message: null, updated_at: new Date().toISOString() }).eq("id", existing.id);
      if (error) throw error;
    } else {
      const { error } = await db.from("telegram_payment_notifications").insert({ payment_type: paymentType, request_id: requestId, customer_id: customerId, decision, status: "pending" });
      if (error && error.code !== "23505") throw error;
      if (error?.code === "23505") return json(res, 202, { ok: true, status: "pending" });
    }

    const { data: link, error: linkError } = await db.from("telegram_phone_verifications").select("telegram_chat_id").eq("customer_id", customerId).eq("status", "verified").not("telegram_chat_id", "is", null).order("verified_at", { ascending: false }).limit(1).maybeSingle();
    if (linkError) throw linkError;
    if (!link?.telegram_chat_id) {
      await db.from("telegram_payment_notifications").update({ status: "skipped", updated_at: new Date().toISOString() }).eq("payment_type", paymentType).eq("request_id", requestId);
      return json(res, 200, { ok: true, status: "skipped", reason: "Customer has not linked Telegram." });
    }

    const amount = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(row.amount_minor || 0) / 100);
    const label = paymentType === "registration" ? "Registration fee" : paymentType === "subscription" ? "Subscription payment" : paymentType === "gaming_fund" ? "Gaming fund payment" : "Wallet top-up";
    const reference = String(row.utr || requestId);
    const note = String(row.admin_note || "").trim();
    const message = decision === "approved"
      ? "EASEPAY — PAYMENT VERIFIED\\n\\nYour " + label.toLowerCase() + " has been verified successfully.\\n\\nAmount: " + amount + "\\nReference: " + reference + "\\nStatus: APPROVED\\n\\nThank you for using EASEPAY."
      : "EASEPAY — PAYMENT REJECTED\\n\\nYour " + label.toLowerCase() + " could not be verified.\\n\\nAmount: " + amount + "\\nReference: " + reference + "\\nStatus: REJECTED\\nReason: " + (note || "Please contact EASEPAY support for details.") + "\\n\\nYou may review the reason and submit valid proof again.";
    try {
      await telegram("sendMessage", { chat_id: link.telegram_chat_id, text: message });
      const { error } = await db.from("telegram_payment_notifications").update({ status: "sent", sent_at: new Date().toISOString(), updated_at: new Date().toISOString(), error_message: null }).eq("payment_type", paymentType).eq("request_id", requestId);
      if (error) throw error;
      return json(res, 200, { ok: true, status: "sent" });
    } catch (sendError) {
      const detail = sendError instanceof Error ? sendError.message : "Telegram delivery failed";
      await db.from("telegram_payment_notifications").update({ status: "failed", error_message: detail.slice(0, 500), updated_at: new Date().toISOString() }).eq("payment_type", paymentType).eq("request_id", requestId);
      return json(res, 200, { ok: true, status: "failed", message: "Payment was reviewed, but Telegram delivery failed." });
    }
  } catch (error) {
    console.error("telegram/payment-notify failed", error);
    return json(res, 500, { error: "Could not send Telegram payment notification." });
  }
}
