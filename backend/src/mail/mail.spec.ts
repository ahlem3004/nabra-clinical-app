import { describe, expect, it } from 'vitest';
import { MockMailer } from './mock-mailer.js';
import { MAILER_PORT } from './mailer.port.js';
import {
  renderInvitationMail,
  renderPasswordResetMail,
  renderVerificationMail,
} from './templates.js';

describe('MockMailer (P2g mock adapter — no real email is ever sent)', () => {
  it('captures messages in memory and returns unique message ids', async () => {
    const mailer = new MockMailer();
    const first = await mailer.send({
      to: 'staff@nabra.test',
      subject: 's',
      text: 'body',
      templateKey: 'invitation',
    });
    const second = await mailer.send({
      to: 'other@nabra.test',
      subject: 's2',
      text: 'body2',
      templateKey: 'email-verification',
    });
    expect(first.messageId).not.toBe(second.messageId);
    expect(mailer.getSent()).toHaveLength(2);
    expect(mailer.getSent()[0]).toMatchObject({
      to: 'staff@nabra.test',
      templateKey: 'invitation',
    });
    mailer.clear();
    expect(mailer.getSent()).toHaveLength(0);
  });

  it('exposes the MAILER_PORT token so adapters can be swapped without call-site changes', () => {
    expect(typeof MAILER_PORT).toBe('symbol');
  });
});

describe('mail templates (P2g) — no clinical data, caller-built action links', () => {
  it('renders the invitation template with clinic name and optional link', () => {
    const mail = renderInvitationMail({
      clinicName: 'Chlef Ortho Clinic',
      invitedFirstName: 'Amina',
      actionUrl: 'https://app.example/invite/one-time',
    });
    expect(mail.subject).toContain('Chlef Ortho Clinic');
    expect(mail.text).toContain('Hello Amina');
    expect(mail.text).toContain('https://app.example/invite/one-time');
    expect(mail.templateKey).toBe('invitation');
  });

  it('renders verification and reset templates with single-use wording', () => {
    const verify = renderVerificationMail({ actionUrl: 'https://app.example/verify?t=1' });
    const reset = renderPasswordResetMail({ actionUrl: 'https://app.example/reset?t=1' });
    expect(verify.templateKey).toBe('email-verification');
    expect(reset.templateKey).toBe('password-reset');
    expect(verify.text).toContain('single-use');
    expect(reset.text).toContain('single-use');
    expect(reset.text).toContain('If you did not request it');
  });

  it('never embeds clinical fields (no patient/assessment vocabulary accepted)', () => {
    const mail = renderInvitationMail({ clinicName: 'Clinic' });
    expect(JSON.stringify(mail)).not.toMatch(/patient|assessment|diagnos|score/i);
  });
});
