import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "../../_lib/supabase.js";
import { telegram } from "../../_lib/telegram.js";

const out = (res: VercelResponse, status: number, body: unknown) => res.status(status).setHeader("Cache-Control", "no-store").json(body);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return out(res, 405, { error: "Method not allowed" });
  try {
    const token = String(req.headers.authorization || "").replace(/^Bearer /, "");
    if (!token) return out(res, 401, { error: "Sign in required" });
    const admin = supabaseAdmin();
    const { data: { user }, error: userError } = await admin.auth.getUser(token);
    if (userError || !user) return out(res, 401, { error: "Invalid session" });

    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
    const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: "Bearer " + token } } });
    const { data: isAdmin, error: roleError } = await client.rpc("is_xinpay_admin");
    if (roleError || isAdmin !== true) return out(res, 403, { error: "Admin access required" });

    const { customerId, paymentType, decision, planName, amountMinor, note } = req.body || {};
    if (typeof customerId !== "string" || !customerId || !["gaming_fund", "subscription", "wallet_topup"].includes(paymentType) || !["approve", "reject"].includes(decision)) {
      return out(res, 400, { error: "Invalid notification details" });
    }
    const { data: link, error: linkError } = await admin.from("telegram_phone_verifications")
      .select("telegram_chat_id")
      .eq("customer_id", customerId)
      .eq("status", "verified")
      .not("telegram_chat_id", "is", null)
      .order("verified_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (linkError) {
      console.error("Telegram payment notification lookup failed", linkError);
      return out(res, 200, { ok: true, sent: false, reason: "lookup_failed" });
    }
    if (!link?.telegram_chat_id) return out(res, 200, { ok: true, sent: false, reason: "no_linked_telegram" });

    const label = paymentType === "gaming_fund" ? "Gaming Fund" : paymentType === "wallet_topup" ? "Gaming wallet top-up" : "Subscription";
    const amount = Number.isFinite(Number(amountMinor)) ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(amountMinor) / 100) : "";
    const status = decision === "approve" ? "APPROVED" : "REJECTED";
    const lines = [
      "EASEPAY PAYMENT UPDATE",
      "",
      label + " payment: " + status,
      planName ? "Plan: " + String(planName).slice(0, 100) : "",
      amount ? "Amount: " + amount : "",
      decision === "reject" && note ? "Reason: " + String(note).slice(0, 500) : "",
      "",
      decision === "approve"
        ? (paymentType === "subscription" ? "Your subscription has been activated." : paymentType === "gaming_fund" ? "Your Gaming Fund payment has been approved." : "Your wallet top-up has been credited.")
        : "Please review the reason and submit a new payment proof if applicable.",
      "",
      "— EASEPAY"
    ].filter(Boolean);
    try {
      await telegram("sendMessage", { chat_id: link.telegram_chat_id, text: lines.join("\n") });
      return out(res, 200, { ok: true, sent: true });
    } catch (error) {
      console.error("Telegram payment notification failed", error);
      return out(res, 200, { ok: true, sent: false, reason: "telegram_delivery_failed" });
    }
  } catch (error) {
    console.error("payment-review/notify-telegram failed", error);
    return out(res, 500, { error: "Notification failed" });
  }
}
