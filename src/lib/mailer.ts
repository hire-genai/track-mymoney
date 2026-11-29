import nodemailer, { type Transporter } from "nodemailer";

let transporter: Transporter | null = null;

function getTransport(): Transporter {
  if (transporter) return transporter;
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT ?? 465);
  const secure = (process.env.SMTP_SECURE ?? "true") === "true";
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    throw new Error("SMTP configuration incomplete");
  }
  transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
  return transporter;
}

export async function sendOtpEmail(toEmail: string, code: string): Promise<void> {
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER;
  const html = buildEmailHtml(code);
  const info = await getTransport().sendMail({
    from,
    to: toEmail,
    replyTo: process.env.SMTP_USER,
    subject: `Your Track-MyMoney verification code: ${code}`,
    text: `Your verification code is ${code}. It expires in 10 minutes.`,
    html,
  });
  console.log(
    `[mailer] otp to=${toEmail} messageId=${info.messageId} ` +
    `accepted=${JSON.stringify(info.accepted)} rejected=${JSON.stringify(info.rejected)} ` +
    `response=${info.response}`,
  );
  if (info.rejected && info.rejected.length > 0) {
    throw new Error(`SMTP rejected recipient(s): ${info.rejected.join(", ")} — ${info.response}`);
  }
}

export type CampaignTemplate =
  | "upload_reminder"
  | "receipt_habit"
  | "asset_vault_loved_one"
  | "reactivate";

const CAMPAIGN_SUBJECTS: Record<CampaignTemplate, string> = {
  upload_reminder: "Your month is still a blur — upload a statement",
  receipt_habit:   "Snap the receipt — daily tracking is where it clicks",
  asset_vault_loved_one: "If something happened tomorrow, would your family know?",
  reactivate: "We miss you — come back and finish the month",
};

const CAMPAIGN_BODIES: Record<CampaignTemplate, { lead: string; detail: string; cta: string }> = {
  upload_reminder: {
    lead: "Hey {name}, the month's half gone and we haven't seen a statement yet.",
    detail: "Drop it in — PDF, CSV or Excel works. We'll do the parsing and categorizing. 60 seconds to clarity.",
    cta: "Upload a statement",
  },
  receipt_habit: {
    lead: "Hey {name}, how did today's spending land in the right bucket?",
    detail: "Snap a photo of your next receipt and let us slot it in. The habit is the whole point.",
    cta: "Open the app",
  },
  asset_vault_loved_one: {
    lead: "{name}, life is fragile.",
    detail: "The spreadsheet in your head isn't a plan. Fill in your Asset Vault today — insurance, investments, bank accounts, loans, digital logins. One place your family can turn to if something happens to you.",
    cta: "Fill in your Asset Vault",
  },
  reactivate: {
    lead: "{name}, we miss you.",
    detail: "Your last upload was a while back. One more statement keeps the streak alive — and the plan honest.",
    cta: "Come back",
  },
};

export async function sendCampaignEmail(opts: {
  toEmail: string;
  name: string;
  template: CampaignTemplate;
  appOrigin: string;
}): Promise<void> {
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER;
  const subject = CAMPAIGN_SUBJECTS[opts.template];
  const copy = CAMPAIGN_BODIES[opts.template];
  const firstName = (opts.name || "there").split(/\s+/)[0];
  const lead = copy.lead.replace(/\{name\}/g, firstName);
  const info = await getTransport().sendMail({
    from,
    to: opts.toEmail,
    replyTo: process.env.SMTP_USER,
    subject,
    text: `${lead}\n\n${copy.detail}\n\n${copy.cta}: ${opts.appOrigin}/dashboard`,
    html: buildCampaignHtml(lead, copy.detail, copy.cta, `${opts.appOrigin}/dashboard`),
  });
  console.log(
    `[mailer] campaign=${opts.template} to=${opts.toEmail} messageId=${info.messageId} ` +
    `accepted=${JSON.stringify(info.accepted)} rejected=${JSON.stringify(info.rejected)}`,
  );
  if (info.rejected && info.rejected.length > 0) {
    throw new Error(`SMTP rejected recipient(s): ${info.rejected.join(", ")}`);
  }
}

function buildCampaignHtml(lead: string, detail: string, cta: string, url: string): string {
  return `<!doctype html>
  <html>
    <body style="margin:0;padding:0;background:#f6f8fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
      <div style="max-width:480px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
        <div style="padding:28px;">
          <div style="display:inline-flex;align-items:center;gap:10px;margin-bottom:20px;">
            <div style="width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#059669,#047857);display:inline-block;line-height:36px;text-align:center;color:#fff;font-weight:700;">T</div>
            <div style="font-weight:700;font-size:16px;">Track-MyMoney</div>
          </div>
          <h1 style="font-size:20px;margin:0 0 10px 0;">${escapeHtml(lead)}</h1>
          <p style="font-size:14px;color:#475569;line-height:1.55;margin:0 0 20px 0;">${escapeHtml(detail)}</p>
          <p style="margin:0 0 24px 0;">
            <a href="${url}" style="display:inline-block;background:#059669;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:700;font-size:14px;">${escapeHtml(cta)}</a>
          </p>
        </div>
        <div style="padding:16px 28px;background:#f8fafc;border-top:1px solid #eef2f7;font-size:11px;color:#94a3b8;">
          Track-MyMoney · Unsubscribe from campaign emails in your Profile.
        </div>
      </div>
    </body>
  </html>`;
}

export async function sendPartnerInviteEmail(opts: { toEmail: string; fromName: string; acceptUrl: string }): Promise<void> {
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER;
  const info = await getTransport().sendMail({
    from,
    to: opts.toEmail,
    // A Reply-To that users will actually see — important when the envelope
    // "from" is a no-reply address; prevents "fromName" from looking spoofed.
    replyTo: process.env.SMTP_USER,
    subject: `${opts.fromName} invited you to their Track-MyMoney household`,
    text: `${opts.fromName} invited you to compare monthly budgets on Track-MyMoney. Open this link to accept: ${opts.acceptUrl}  (This link expires in 7 days.)`,
    html: buildInviteHtml(opts.fromName, opts.acceptUrl),
  });
  // Surface what the SMTP server actually said. If `rejected` is non-empty the
  // provider refused the recipient; if `accepted` is non-empty the message
  // entered the queue (but may still land in spam downstream).
  console.log(
    `[mailer] invite to=${opts.toEmail} messageId=${info.messageId} ` +
    `accepted=${JSON.stringify(info.accepted)} rejected=${JSON.stringify(info.rejected)} ` +
    `response=${info.response}`,
  );
  if (info.rejected && info.rejected.length > 0) {
    throw new Error(`SMTP rejected recipient(s): ${info.rejected.join(", ")} — ${info.response}`);
  }
}

function buildInviteHtml(fromName: string, acceptUrl: string): string {
  return `<!doctype html>
  <html>
    <body style="margin:0;padding:0;background:#f6f8fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
      <div style="max-width:480px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
        <div style="padding:28px;">
          <div style="display:inline-flex;align-items:center;gap:10px;margin-bottom:20px;">
            <div style="width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#059669,#047857);display:inline-block;line-height:36px;text-align:center;color:#fff;font-weight:700;">T</div>
            <div style="font-weight:700;font-size:16px;">Track-MyMoney</div>
          </div>
          <h1 style="font-size:20px;margin:0 0 10px 0;">${escapeHtml(fromName)} invited you to their household</h1>
          <p style="font-size:14px;color:#475569;line-height:1.55;margin:0 0 20px 0;">
            They'd like to compare monthly spending side-by-side on Track-MyMoney.
            You'll each keep your own account — only <b>monthly bucket totals</b>
            (Income, Savings, Needs, Wants) are shared. Transactions and merchants stay private.
          </p>
          <p style="margin:0 0 24px 0;">
            <a href="${acceptUrl}" style="display:inline-block;background:#059669;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:700;font-size:14px;">Accept invite</a>
          </p>
          <p style="font-size:12px;color:#94a3b8;margin:0;line-height:1.5;">
            Or paste this link into your browser: <br/>
            <span style="word-break:break-all;color:#64748b;">${acceptUrl}</span><br/>
            This invite expires in 7 days.
          </p>
        </div>
        <div style="padding:16px 28px;background:#f8fafc;border-top:1px solid #eef2f7;font-size:11px;color:#94a3b8;">
          Track-MyMoney · Automated message, please do not reply.
        </div>
      </div>
    </body>
  </html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
}

function buildEmailHtml(code: string): string {
  return `<!doctype html>
  <html>
    <body style="margin:0;padding:0;background:#f6f8fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
      <div style="max-width:480px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
        <div style="padding:28px 28px 12px 28px;">
          <div style="display:inline-flex;align-items:center;gap:10px;margin-bottom:20px;">
            <div style="width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#059669,#047857);display:inline-block;line-height:36px;text-align:center;color:#fff;font-weight:700;">T</div>
            <div style="font-weight:700;font-size:16px;">Track-MyMoney</div>
          </div>
          <h1 style="font-size:20px;margin:0 0 10px 0;">Your verification code</h1>
          <p style="font-size:14px;color:#475569;line-height:1.5;margin:0 0 24px 0;">
            Enter this ${code.length}-character code to finish signing in. The code expires in 10 minutes.
          </p>
          <div style="display:inline-block;padding:14px 24px;background:#f1f5f9;border-radius:12px;font-size:22px;letter-spacing:4px;font-weight:800;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;">
            ${code}
          </div>
          <p style="font-size:12px;color:#94a3b8;margin:24px 0 0 0;line-height:1.5;">
            If you didn't request this code, you can safely ignore this email.
          </p>
        </div>
        <div style="padding:16px 28px;background:#f8fafc;border-top:1px solid #eef2f7;font-size:11px;color:#94a3b8;">
          Track-MyMoney · Automated message, please do not reply.
        </div>
      </div>
    </body>
  </html>`;
}
