/**
 * P2g: pure message templates. Renderers NEVER embed clinical data and NEVER
 * log; they only format the subject/body from the minimal fields provided.
 * Action links are passed in pre-built by the caller (which owns the token
 * lifecycle); the token itself is never a template input — only the URL.
 */
export interface InvitationMailInput {
  clinicName: string;
  /** Pre-built action URL (contains the one-time token — handle with care). */
  actionUrl?: string;
  invitedFirstName?: string;
}

export interface VerificationMailInput {
  /** Pre-built action URL (contains the one-time verification token). */
  actionUrl: string;
}

export interface PasswordResetMailInput {
  /** Pre-built action URL (contains the one-time reset token). */
  actionUrl: string;
}

export interface RenderedMail {
  subject: string;
  text: string;
  templateKey: string;
}

/**
 * Header-injection hardening for caller-supplied text interpolated into an
 * email SUBJECT (a single SMTP header line). CR, LF, and NUL can split or
 * spoof headers (e.g. injecting Bcc recipients); runs of them are collapsed
 * to a single space so legitimate names that merely CONTAIN a newline render
 * legibly, and the result is trimmed. Body text is NOT passed through this —
 * CR/LF inside a body is ordinary content, not a header boundary — so only
 * the subject rendering changes.
 */
function sanitizeSubjectText(value: string): string {
  return value.replace(/[\r\n\u0000]+/g, ' ').trim();
}

export function renderInvitationMail(input: InvitationMailInput): RenderedMail {
  const greet = input.invitedFirstName ? `Hello ${input.invitedFirstName}, ` : '';
  const link = input.actionUrl
    ? `\n\nAccept your invitation here: ${input.actionUrl}\nThis link is single-use.`
    : '\n\nYou will receive separate instructions on how to accept this invitation.';
  return {
    subject: `You are invited to join ${sanitizeSubjectText(input.clinicName)} on Nabra`,
    text: `${greet}you have been invited to join ${input.clinicName} on Nabra.${link}`,
    templateKey: 'invitation',
  };
}

export function renderVerificationMail(input: VerificationMailInput): RenderedMail {
  return {
    subject: 'Verify your email address',
    text: `Confirm this email address belongs to you by opening: ${input.actionUrl}\nThis link is single-use and expires soon.`,
    templateKey: 'email-verification',
  };
}

export function renderPasswordResetMail(input: PasswordResetMailInput): RenderedMail {
  return {
    subject: 'Reset your Nabra password',
    text: `Reset your password by opening: ${input.actionUrl}\nThis link is single-use and expires soon. If you did not request it, you can ignore this email.`,
    templateKey: 'password-reset',
  };
}
