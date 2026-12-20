import type { VercelRequest, VercelResponse } from "@vercel/node";
import registrationApprove from "../server/api/registration/approve.js";
import paymentReviewNotifyTelegram from "../server/api/payment-review/notify-telegram.js";
import registrationStart from "../server/api/registration/start.js";
import registrationSubmit from "../server/api/registration/submit.js";
import registrationTelegramStatus from "../server/api/registration/telegram/status.js";
import registrationTelegramVerify from "../server/api/registration/telegram/verify.js";
import registrationTelegramResendActivation from "../server/api/registration/telegram/resend-activation.js";
import telegramLoginStart from "../server/api/telegram/login/start.js";
import telegramLoginStatus from "../server/api/telegram/login/status.js";
import telegramLoginVerify from "../server/api/telegram/login/verify.js";
import telegramVerificationPhone from "../server/api/telegram/verification/phone.js";
import telegramVerificationStart from "../server/api/telegram/verification/start.js";
import telegramVerificationStatus from "../server/api/telegram/verification/status.js";
import telegramVerificationVerify from "../server/api/telegram/verification/verify.js";
import telegramWebhook from "../server/api/telegram/webhook.js";

type Handler = (req: VercelRequest, res: VercelResponse) => unknown;
const routes: Record<string, Handler> = {
  "registration/approve": registrationApprove,
  "payment-review/notify-telegram": paymentReviewNotifyTelegram,
  "registration/start": registrationStart,
  "registration/submit": registrationSubmit,
  "registration/telegram/status": registrationTelegramStatus,
  "registration/telegram/verify": registrationTelegramVerify,
  "registration/telegram/resend-activation": registrationTelegramResendActivation,
  "telegram/login/start": telegramLoginStart,
  "telegram/login/status": telegramLoginStatus,
  "telegram/login/verify": telegramLoginVerify,
  "telegram/verification/phone": telegramVerificationPhone,
  "telegram/verification/start": telegramVerificationStart,
  "telegram/verification/status": telegramVerificationStatus,
  "telegram/verification/verify": telegramVerificationVerify,
  "telegram/webhook": telegramWebhook,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const rawPath = req.query.path;
  const path = (Array.isArray(rawPath) ? rawPath : [rawPath])
    .filter(Boolean)
    .join("/")
    .replace(/^api\//, "")
    .replace(/\/$/, "");
  const route = routes[path];
  if (!route) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(404).json({ error: "API route not found" });
  }
  return route(req, res);
}
