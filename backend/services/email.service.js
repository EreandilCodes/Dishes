/**
 * EmailService – non-critical email notifications.
 * Same pattern as Eolite/KanjoWin.
 * ALWAYS wrap calls in try/catch at call site – never throw to caller.
 */
import nodemailer from 'nodemailer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EMAIL_MODE = process.env.EMAIL_MODE || 'mock';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@dishes.cz';

class EmailService {
  async sendInquiryNotification(inquiry, recipientOverride = null) {
    const to = recipientOverride || ADMIN_EMAIL;
    const subject = `[Dishes] Nová poptávka od ${inquiry.name}`;
    const text = `
Jméno: ${inquiry.name}
Email: ${inquiry.email}
Telefon: ${inquiry.phone || '–'}
Kontext: ${inquiry.page_context || '–'}
Zpráva:
${inquiry.message}
    `.trim();

    if (EMAIL_MODE === 'mock') {
      const logDir = path.join(__dirname, '../logs');
      fs.mkdirSync(logDir, { recursive: true });
      const logFile = path.join(logDir, 'email-mock.log');
      const entry = `[${new Date().toISOString()}] TO: ${to}\nSUBJECT: ${subject}\n${text}\n${'─'.repeat(60)}\n`;
      fs.appendFileSync(logFile, entry);
      console.log(`📧 [mock] Email logged: ${subject}`);
      return;
    }

    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });

    await transporter.sendMail({ from: ADMIN_EMAIL, to, subject, text });
    console.log(`📧 Email sent: ${subject}`);
  }
}

export default new EmailService();
