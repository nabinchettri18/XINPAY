import type { VercelRequest, VercelResponse } from "@vercel/node";
import registrationApprove from "../server/api-handlers/registration/approve.js";
import registrationStart from "../server/api-handlers/registration/start.js";
import registrationResume from "../server/api-handlers/registration/resume.js";
import registrationSubmit from "../server/api-handlers/registration/submit.js";
import registrationTelegramStatus from "../server/api-handlers/registration/telegram/status.js";
import registrationTelegramVerify from "../server/api-handlers/registration/telegram/verify.js";
import telegramLoginStart from "../server/api-handlers/telegram/login/start.js";
import telegramLoginStatus from "../server/api-handlers/telegram/login/status.js";
import telegramLoginVerify from "../server/api-handlers/telegram/login/verify.js";
import telegramVerificationPhone from "../server/api-handlers/telegram/verification/phone.js";
import telegramVerificationStart from "../server/api-handlers/telegram/verification/start.js";
import telegramVerificationStatus from "../server/api-handlers/telegram/verification/status.js";
import telegramVerificationVerify from "../server/api-handlers/telegram/verification/verify.js";
import telegramWebhook from "../server/api-handlers/telegram/webhook.js";
import telegramPaymentNotify from "../server/api-handlers/telegram/payment-notify.js";

const routes: Record<string, (req: VercelRequest, res: VercelResponse) => unknown> = {
  "registration/approve": registrationApprove,
  "registration/start": registrationStart,
  "registration/resume": registrationResume,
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
  "telegram/payment-notify": telegramPaymentNotify,
};

export default function handler(req: VercelRequest, res: VercelResponse) {
  const rawPath = req.query.path;
  const joinedPath = (Array.isArray(rawPath) ? rawPath : [rawPath])
    .filter((part): part is string => typeof part === "string" && part.length > 0)
    .join("/");
  const withoutApiPrefix = joinedPath.startsWith("api/")
    ? joinedPath.slice(4)
    : joinedPath;
  const path = withoutApiPrefix.endsWith("/")
    ? withoutApiPrefix.slice(0, -1)
    : withoutApiPrefix;
  const route = routes[path];
  if (!route) return res.status(404).json({ error: "API route not found." });
  return route(req, res);
}
