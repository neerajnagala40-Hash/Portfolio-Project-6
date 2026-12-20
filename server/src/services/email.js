// Sending email with Nodemailer.
//  - production: real SMTP on port 2525 (Render's free plan blocks 25/465/587)
//  - development without SMTP_HOST: an Ethereal test inbox; each email's
//    preview link is logged
//  - test: a JSON transport (no network); sent messages are kept in memory
// Emails are sent after the HTTP response (invites, reminders); a failure is
// logged and never shown to the user whose action triggered it.
import nodemailer from 'nodemailer';
import config from '../config/index.js';
import logger from '../config/logger.js';

const TIMEOUTS = { connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 };

let transportPromise;
const sentInTests = [];

async function createTransport() {
  if (config.isTest) return { transport: nodemailer.createTransport({ jsonTransport: true }), kind: 'json' };
  if (config.smtp.host) {
    return {
      transport: nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        // Port 465 is TLS from the start; 2525/587 upgrade with STARTTLS.
        secure: config.smtp.port === 465,
        requireTLS: config.smtp.port !== 465,
        auth: { user: config.smtp.user, pass: config.smtp.pass },
        ...TIMEOUTS
      }),
      kind: 'smtp'
    };
  }
  try {
    const account = await nodemailer.createTestAccount();
    logger.info('Email: using an Ethereal test inbox (development); preview links are logged');
    return { transport: nodemailer.createTransport({ host: account.smtp.host, port: account.smtp.port, secure: account.smtp.secure, auth: { user: account.user, pass: account.pass }, ...TIMEOUTS }), kind: 'ethereal' };
  } catch (error) {
    // Offline development still works: emails are logged instead of sent.
    logger.warn('Email: Ethereal unavailable, logging emails instead', { error: error.message });
    return { transport: nodemailer.createTransport({ jsonTransport: true }), kind: 'json' };
  }
}

function getTransport() {
  if (!transportPromise) transportPromise = createTransport();
  return transportPromise;
}

// The seeded demo accounts use this made-up domain. Visitors trying the live demo invite
// and assign those users; sending to an address that can't exist
// would bounce, and repeated bounces get a free email account suspended.
export const DEMO_EMAIL_DOMAIN = 'tripweave.demo';

export function isDemoAddress(address) {
  return String(address).toLowerCase().endsWith('@' + DEMO_EMAIL_DOMAIN);
}

export async function sendEmail({ to, subject, text, html }) {
  if (isDemoAddress(to)) {
    logger.info('Email skipped: demo address', { subject });
    return { skipped: true };
  }
  const { transport, kind } = await getTransport();
  const info = await transport.sendMail({ from: config.mailFrom, to, subject, text, html });
  if (kind === 'json' && config.isTest) sentInTests.push({ to, subject, text, html });
  // Only the subject and message id are logged: addresses and content are personal.
  logger.info('Email sent', { subject, messageId: info.messageId, transport: kind });
  if (kind === 'ethereal') logger.info(`Email preview: ${nodemailer.getTestMessageUrl(info)}`);
  return info;
}

// Checks the SMTP login at start-up in production, so a wrong password shows
// in the deploy log right away instead of at the first invite.
export async function verifyEmailTransport() {
  const { transport, kind } = await getTransport();
  if (kind !== 'smtp') return true;
  try {
    await transport.verify();
    logger.info('Email: SMTP connection verified', { host: config.smtp.host, port: config.smtp.port });
    return true;
  } catch (error) {
    logger.error('Email: SMTP connection failed; emails will not be delivered', { host: config.smtp.host, port: config.smtp.port, error: error.message });
    return false;
  }
}

// Test helpers.
export function sentEmails() {
  return sentInTests;
}

export function clearSentEmails() {
  sentInTests.length = 0;
}
