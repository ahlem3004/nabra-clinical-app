import { randomUUID } from 'crypto';
import { Injectable } from '@nestjs/common';
import type { MailMessage, MailSendResult, MailerPort } from './mailer.port.js';

/**
 * P2g mock adapter (no external provider, no credentials, NO real emails).
 *
 * Captures messages in memory so tests can assert on what WOULD be sent,
 * without touching a network or logging sensitive content. To go live,
 * implement MailerPort with a real provider SDK and swap the provider
 * token in MailModule — call sites never change.
 */
@Injectable()
export class MockMailer implements MailerPort {
  private readonly sent: Array<MailMessage & MailSendResult> = [];

  async send(message: MailMessage): Promise<MailSendResult> {
    const result: MailSendResult = { messageId: randomUUID(), acceptedAt: new Date() };
    this.sent.push({ ...message, ...result });
    return result;
  }

  /** Test inspection only — returns copies without exposing internals. */
  getSent(): ReadonlyArray<Readonly<MailMessage & MailSendResult>> {
    return this.sent.map((m) => ({ ...m }));
  }

  clear(): void {
    this.sent.length = 0;
  }
}
