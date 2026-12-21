import nodemailer from "nodemailer";

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim() || process.env.SMTP_HOST?.trim());
}

export function emailSetupNotice() {
  if (emailConfigured()) return null;
  return "Outbound email is not configured. Password reset links are issued by a platform admin until RESEND_API_KEY or SMTP_HOST is set.";
}

function fromAddress() {
  return (process.env.EMAIL_FROM || process.env.SMTP_FROM || "AI CRM SPACE <noreply@localhost>").trim();
}

export async function sendMail(input: { to: string; subject: string; text: string; html?: string }) {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress(),
        to: [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html ?? `<p>${input.text.replaceAll("\n", "<br/>")}</p>`,
      }),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(body || `Resend request failed (${response.status})`);
    }
    return { provider: "resend" as const };
  }

  const host = process.env.SMTP_HOST?.trim();
  if (!host) throw new Error("No email provider is configured");
  const port = Number(process.env.SMTP_PORT || "587");
  const transporter = nodemailer.createTransport({
    host,
    port: Number.isFinite(port) ? port : 587,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    auth:
      process.env.SMTP_USER || process.env.SMTP_PASS
        ? { user: process.env.SMTP_USER || "", pass: process.env.SMTP_PASS || "" }
        : undefined,
  });
  await transporter.sendMail({
    from: fromAddress(),
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });
  return { provider: "smtp" as const };
}
