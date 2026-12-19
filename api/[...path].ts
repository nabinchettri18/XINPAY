import type { VercelRequest, VercelResponse } from "@vercel/node";
import registrationApprove from "./_lib/handlers/registration/approve.js";
import registrationStart from "./_lib/handlers/registration/start.js";
import registrationSubmit from "./_lib/handlers/registration/submit.js";
import registrationTelegramStatus from "./_lib/handlers/registration/telegram/status.js";
import registrationTelegramVerify from "./_lib/handlers/registration/telegram/verify.js";
import telegramLoginStart from "./_lib/handlers/telegram/login/start.js";
import telegramLoginStatus from "./_lib/handlers/telegram/login/status.js";
import telegramLoginVerify from "./_lib/handlers/telegram/login/verify.js";
import telegramVerificationPhone from "./_lib/handlers/telegram/verification/phone.js";
import telegramVerificationStart from "./_lib/handlers/telegram/verification/start.js";
import telegramVerificationStatus from "./_lib/handlers/telegram/verification/status.js";
import telegramVerificationVerify from "./_lib/handlers/telegram/verification/verify.js";
import telegramWebhook from "./_lib/handlers/telegram/webhook.js";

const routes: Record<string, (req: VercelRequest, res: VercelResponse) => unknown> = {
  "registration/approve": registrationApprove,
  "registration/start": registrationStart,
  "registration/submit": registrationSubmit,
  "registration/telegram/status": registrationTelegramStatus,
  "registration/telegram/verify": registrationTelegramVerify,
  "telegram/login/start": telegramLoginStart,
  "telegram/login/status": telegramLoginStatus,
  "telegram/login/verify": telegramLoginVerify,
  "telegram/verification/phone": telegramVerificationPhone,
  "telegram/verification/start": telegramVerificationStart,
  "telegram/verification/status": telegramVerificationStatus,
  "telegram/verification/verify": telegramVerificationVerify,
  "telegram/webhook": telegramWebhook,
};

export default function handler(req: VercelRequest, res: VercelResponse) {
  const rawPath = req.query.path;
  const path = (Array.isArray(rawPath) ? rawPath : [rawPath])
    .filter(Boolean)
    .join("/")
    .replace(/^api\//, "")
    .replace(/\/$/, "");
  const route = routes[path];
  if (!route) return res.status(404).json({ error: "API route not found." });
  return route(req, res);
}
