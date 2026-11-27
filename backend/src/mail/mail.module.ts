import { Global, Module } from '@nestjs/common';
import { MAILER_PORT } from './mailer.port.js';
import { MockMailer } from './mock-mailer.js';

/**
 * P2g: binds the MailerPort to the MockMailer. No live provider is
 * configured or contacted (explicit boundary). Going live later means
 * implementing MailerPort with a provider SDK (credentials from secret
 * management only) and replacing this binding — no call-site changes.
 */
@Global()
@Module({
  providers: [{ provide: MAILER_PORT, useClass: MockMailer }, MockMailer],
  exports: [MAILER_PORT, MockMailer],
})
export class MailModule {}
