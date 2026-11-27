/**
 * P2g: provider-independent mailer port.
 *
 * The application depends ONLY on this interface; a real provider adapter
 * (SES/Postmark/SMTP/…) implements it later behind the same contract, with
 * credentials read exclusively from environment/secret management inside
 * the adapter — never in source, logs, or call sites.
 *
 * SAFETY RULES for every implementation:
 *  - never log or expose credentials, tokens, or verification links;
 *  - email content carries NO clinical data — only the action link and
 *    minimal identity fields;
 *  - failures are surfaced as errors to the CALLER (transaction owners) so
 *    they can decide retry/abort; the port itself never swallows errors.
 */
export const MAILER_PORT = Symbol('MailerPort');

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Non-sensitive correlation key (e.g. 'invitation', 'verification'). */
  templateKey: string;
}

export interface MailSendResult {
  messageId: string;
  /** Provider-accepted at least once; callers use this for dedup bookkeeping. */
  acceptedAt: Date;
}

export interface MailerPort {
  send(message: MailMessage): Promise<MailSendResult>;
}
