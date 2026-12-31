const config = require('./config');

function getMailStatus() {
  const hasResend = Boolean(config.resendApiKey && config.mailFrom);
  const hasSmtp = Boolean(config.smtpHost && config.smtpUser && config.smtpPass);
  if (hasResend) return { configured: true, provider: 'resend', missingKeys: [] };
  if (hasSmtp) return { configured: true, provider: 'smtp', missingKeys: [] };
  return {
    configured: false,
    provider: 'none',
    missingKeys: ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'],
  };
}

function isMailConfigured() {
  return getMailStatus().configured;
}

async function sendMail({ to, subject, text, html }) {
  const status = getMailStatus();
  if (!status.configured) {
    throw new Error('Email recovery is not configured on this server yet.');
  }

  const from = config.mailFrom || config.smtpUser;

  if (status.provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      throw new Error('Email provider rejected the delivery request.');
    }
    return { ok: true, provider: 'resend' };
  }

  // Lazy-require nodemailer only when SMTP is configured
  const nodemailer = require('nodemailer');
  const transporter = nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure,
    auth: {
      user: config.smtpUser,
      pass: config.smtpPass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  await transporter.sendMail({
    from: from.includes('<') ? from : `Velvet Journal <${from}>`,
    to,
    subject,
    text,
    html,
  });

  return { ok: true, provider: 'smtp' };
}

module.exports = {
  getMailStatus,
  isMailConfigured,
  sendMail,
};
