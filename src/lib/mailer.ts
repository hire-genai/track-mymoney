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
            Enter this 6-digit code to finish signing in. The code expires in 10 minutes.
          </p>
          <div style="display:inline-block;padding:14px 24px;background:#f1f5f9;border-radius:12px;font-size:26px;letter-spacing:8px;font-weight:800;color:#0f172a;">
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
