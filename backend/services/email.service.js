// OTP delivery. A public server never returns a code or falls back to a demo link.
const { IS_PRODUCTION, SMTP_FROM, SMTP_HOST, SMTP_PASS, SMTP_PORT, SMTP_USER } = require('../config');
const resendKey = process.env.RESEND_API_KEY;
const emailFrom = process.env.EMAIL_FROM;
let transporter;
if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
  try {
    transporter = require('nodemailer').createTransport({
      host: SMTP_HOST, port: SMTP_PORT, secure: SMTP_PORT === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
      requireTLS: SMTP_PORT !== 465
    });
  } catch { console.error('SMTP configured but nodemailer could not load'); }
}
const consoleMode = !IS_PRODUCTION && process.env.OTP_DEV_CONSOLE === 'true';
const emailConfigured = !!((resendKey && emailFrom) || transporter || consoleMode);
async function sendOtp(email, code, lang) {
  const subject = lang === 'hi' ? 'भूमिसेतु ईमेल सत्यापन कोड' : 'BhoomiSetu email verification code';
  const text = lang === 'hi'
    ? `आपका ईमेल सत्यापन कोड: ${code}\nयह 10 मिनट तक मान्य है। इसे किसी के साथ साझा न करें। यदि आपने खाता बनाने का अनुरोध नहीं किया है, तो इस संदेश को अनदेखा करें।`
    : `Your email verification code: ${code}\nIt expires in 10 minutes. Do not share it. If you did not request an account, ignore this message.`;
  if (resendKey && emailFrom) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: 'Bearer ' + resendKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: emailFrom, to: [email], subject, text }),
      signal: AbortSignal.timeout(15000)
    });
    if (!r.ok) throw new Error('Email provider rejected the request: ' + r.status);
  } else if (transporter) {
    await transporter.sendMail({ from: SMTP_FROM, to: email, subject, text });
  } else if (consoleMode) {
    console.log('[LOCAL OTP] ' + email + ' ' + code);
  } else throw new Error('Email delivery is not configured');
}
module.exports = { sendOtp, emailConfigured };
