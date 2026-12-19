import { supabase } from "./paymentConfig";

export async function notifyTelegramPaymentReview(paymentType: "registration" | "subscription" | "gaming_fund" | "wallet_topup", requestId: string) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return { status: "failed", message: "Admin session is unavailable." };
    const response = await fetch("/api/telegram/payment-notify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ paymentType, requestId }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) return { status: "failed", message: result.error || "Telegram notification failed." };
    return result as { status: string; message?: string };
  } catch {
    return { status: "failed", message: "Telegram notification request could not be completed." };
  }
}