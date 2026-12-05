// Ücretsiz e-posta gönderimi: Gmail (uygulama şifresi ile SMTP) veya Resend (ücretsiz katman, API anahtarı).
import nodemailer from 'nodemailer';
import { ayarlariOku, envOku } from './core.js';
import { mdHtml } from './markdown.js';

const STIL = `body{font-family:Segoe UI,Arial,sans-serif;color:#1f2937;max-width:760px;margin:auto;line-height:1.5}
h1{font-size:22px;border-bottom:3px solid #8b5cf6;padding-bottom:6px}h2{font-size:17px;margin-top:22px}
table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid #e5e7eb;padding:6px 8px;text-align:left}
th{background:#f3f4f6}code{background:#f3f4f6;padding:1px 4px;border-radius:4px}
.ajan{border-left:4px solid #ddd;padding-left:14px;margin:28px 0}.alt{color:#6b7280;font-size:12px}`;

export function mailHtml(baslik, bolumler) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${STIL}</style></head><body>
<h1>${baslik}</h1>
${bolumler.map(b => `<div class="ajan" style="border-color:${b.renk || '#ddd'}">${mdHtml(b.md)}</div>`).join('\n')}
<p class="alt">Bu e-posta Ajan Ofisi tarafından otomatik gönderildi.</p></body></html>`;
}

export async function mailGonder({ konu, html, metin, alici }) {
  const c = ayarlariOku().mail || {};
  const env = envOku();
  const kime = alici || c.alici;
  if (!kime) throw new Error('Alıcı e-posta adresi ayarlanmamış (Ayarlar → E-posta).');
  if (c.saglayici === 'resend') {
    if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY yok (Ayarlar → E-posta).');
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: c.gonderen || 'Ajan Ofisi <onboarding@resend.dev>', to: [kime], subject: konu, html, text: metin }),
    });
    if (!r.ok) throw new Error(`Resend hatası ${r.status}: ${await r.text()}`);
    return;
  }
  if (!c.gonderen || !env.GMAIL_APP_PASSWORD) throw new Error('Gmail adresi veya uygulama şifresi yok (Ayarlar → E-posta).');
  const t = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: c.gonderen, pass: env.GMAIL_APP_PASSWORD.replace(/\s/g, '') } });
  await t.sendMail({ from: `Ajan Ofisi <${c.gonderen}>`, to: kime, subject: konu, html, text: metin });
}
