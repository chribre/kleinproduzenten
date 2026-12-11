// Sending mail (optional).
//
// Mail is used for confirming the address at registration and for "forgot
// password". It needs an SMTP mailbox (SMTP_HOST etc. in .env). Without one,
// mail.enabled is false and the site works as before: no confirmation, no
// password reset by mail.
//
// nodemailer does the SMTP conversation (encryption, login, encoding).

import nodemailer from 'nodemailer';
import { config } from './config.ts';

const { host, port, user, password, from } = config.smtp;

// Created only when mail is configured
const transport = host
  ? nodemailer.createTransport({
      host,
      port,
      secure: port === 465, // port 465: encrypted from the start; otherwise STARTTLS
      auth: user ? { user, pass: password } : undefined,
      // Give up after seconds, not minutes: an unreachable mail server
      // (e.g. a blocked port) must not leave registration hanging
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    })
  : null;

export type Mail = { to: string; subject: string; text: string };

export const mail = {
  enabled: transport !== null,

  // Sends a plain text mail. Tests replace this function to catch mails.
  async send(message: Mail): Promise<void> {
    // Without MAIL_FROM the instance name is the sender name
    await transport!.sendMail({ from: from || { name: config.instanceName, address: user }, ...message });
  },
};

// Sends a mail and reports failure instead of throwing, so a broken mail
// server shows a message instead of an error page.
export async function trySend(message: Mail): Promise<boolean> {
  // Every mail ends with the instance name and address, so it is clear where it comes from
  const footer = `\n-- \n${config.instanceName}\n${config.publicUrl}\n`;
  try {
    await mail.send({ ...message, text: message.text + footer });
    return true;
  } catch (error) {
    console.error('Sending mail failed:', error);
    return false;
  }
}
