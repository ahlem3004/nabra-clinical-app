/**
 * P2d — onboarding verification service (APPROVED EXECUTION SCOPE).
 *
 * Lifecycle (docs/migration-proposal-p2d.md — history-preserving):
 *  - START (issue/re-issue): advisory-locked, revalidated, capped (≤3 per
 *    invitation per rolling hour — ALL statuses count), supersedes the
 *    previous PENDING challenge, stores ONLY the SHA-256 of a fresh 256-bit
 *    token, commits BEFORE delivery, and returns ONE generic response for
 *    every outcome (zero-oracle).
 *  - COMPLETE: hash lookup (pre-tx, non-authoritative) → atomic transaction:
 *    conditional consume of the verification → conditional consume of the
 *    invitation → create User → create ClinicMembership → USER_ONBOARDED +
 *    INVITATION_ACCEPT audits — all-or-nothing. Role/clinic come exclusively
 *    from the invitation row; the request carries no role/clinic fields.
 *
 * DATA ACCESS NOTE: OnboardingVerification rows are accessed exclusively via
 * PARAMETERIZED raw SQL ($queryRaw/$executeRaw inside the transaction). This
 * is deliberate and approved: the generated Prisma client in this repository
 * cannot be regenerated in the current sandbox (the schema-engine binary
 * download is network-blocked), and hand-editing generated output is not
 * reviewable. Raw parameterized SQL keeps the generated client untouched
 * while preserving exactly the approved predicate shapes. The typed client
 * continues to be used for Invitation/User/ClinicMembership/AuditLog.
 *
 * PRIVACY CONTRACT (enforced here): raw tokens, token hashes, invitation
 * emails, and passwords never appear in responses, audit metadata, or logs.
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { MAILER_PORT, type MailerPort } from '../mail/mailer.port.js';
import { renderVerificationMail } from '../mail/templates.js';
import type { ClinicRole } from '../generated/prisma/enums.js';
import { CompleteOnboardingDto } from './dto/onboarding.dto.js';
import {
  buildVerificationActionUrl,
  generateRawVerificationToken,
  hashVerificationToken,
  ISSUANCE_CAP_WINDOW_MS,
  MAX_ISSUANCES_PER_HOUR,
  ONBOARDING_INVALID_VERIFICATION_MESSAGE,
  ONBOARDING_NOT_PENDING_MESSAGE,
  ONBOARDING_START_GENERIC_RESPONSE,
  onboardingIssuanceLockKey,
  VERIFICATION_TTL_MS,
} from './onboarding-verification.js';

/** Internal control-flow signal: an issuance attempt that must answer with
 *  the SAME generic response as every other outcome (no error surface, no
 *  oracle). Never leaks details. */
class OnboardingGenericOutcome extends Error {
  constructor() {
    super('onboarding:generic-outcome');
  }
}

interface InvitationRow {
  id: string;
  clinicId: string;
  email: string;
  role: string;
  status: string;
  expiresAt: Date;
}

interface VerificationRow {
  id: string;
  invitationId: string;
  tokenHash: string;
  status: string;
  issuedAt: Date;
  expiresAt: Date;
}

@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);
  private readonly actionUrlBase: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(MAILER_PORT) private readonly mailer: MailerPort,
  ) {
    // Read AFTER Nest resolves the injectables — a defaulted 4th constructor
    // parameter would become an unresolvable Nest injection slot (String).
    // env.ts has already validated this value when the flag is enabled.
    this.actionUrlBase = process.env.ONBOARDING_ACTION_URL_BASE?.trim() ?? '';
  }

  /**
   * POST /api/onboarding/start — issue (or re-issue) the verification
   * challenge for a valid PENDING invitation. EVERY outcome returns the same
   * generic body (202).
   */
  async start(invitationToken: string): Promise<typeof ONBOARDING_START_GENERIC_RESPONSE> {
    const invitationTokenHash = hashVerificationToken(invitationToken);
    let issued: { email: string; rawToken: string } | null = null;

    try {
      issued = await this.prisma.$transaction(async (tx) => {
        // 1. Locate the invitation BY TOKEN HASH (hash-only discipline).
        const invitationRows = await tx.$queryRaw<InvitationRow[]>`
          SELECT "id", "clinicId", "email", "role", "status", "expiresAt"
          FROM "Invitation"
          WHERE "tokenHash" = ${invitationTokenHash}`;
        const invitation = invitationRows[0];
        if (!invitation) throw new OnboardingGenericOutcome();

        // 2. Serialize concurrent issuances for THIS invitation (the
        //    established ::text-cast pattern — required by the pg driver
        //    adapter, which cannot deserialize the void result column).
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${onboardingIssuanceLockKey(invitation.id)}))::text AS locked`;

        // 3. Re-validate the invitation INSIDE the lock (post-winner state).
        const fresh = await tx.$queryRaw<InvitationRow[]>`
          SELECT "id", "clinicId", "email", "role", "status", "expiresAt"
          FROM "Invitation"
          WHERE "id" = ${invitation.id}`;
        const current = fresh[0];
        if (
          !current ||
          current.status !== 'PENDING' ||
          current.expiresAt.getTime() <= Date.now()
        ) {
          throw new OnboardingGenericOutcome();
        }

        // 4. No account may already exist for the invitation email.
        const existingUser = await tx.user.findFirst({
          where: { email: current.email },
          select: { id: true },
        });
        if (existingUser) throw new OnboardingGenericOutcome();

        // 5. Rolling-hour issuance cap — ALL retained rows count regardless
        //    of status (PENDING/CONSUMED/SUPERSEDED/expired). Retained
        //    history IS the counter.
        const capRows = await tx.$queryRaw<{ count: number }[]>`
          SELECT COUNT(*)::int AS count
          FROM "OnboardingVerification"
          WHERE "invitationId" = ${current.id}
            AND "issuedAt" >= ${new Date(Date.now() - ISSUANCE_CAP_WINDOW_MS)}`;
        if ((capRows[0]?.count ?? 0) >= MAX_ISSUANCES_PER_HOUR) {
          throw new OnboardingGenericOutcome();
        }

        // 6. Supersede the previous PENDING challenge (never delete).
        await tx.$executeRaw`
          UPDATE "OnboardingVerification"
          SET "status" = 'SUPERSEDED', "supersededAt" = ${new Date()}
          WHERE "invitationId" = ${current.id} AND "status" = 'PENDING'`;

        // 7. Insert the new PENDING challenge — hash only. The partial
        //    unique index (WHERE status='PENDING') is the DB backstop: two
        //    concurrent issuances can never commit two PENDING rows.
        const rawToken = generateRawVerificationToken();
        const tokenHash = hashVerificationToken(rawToken);
        const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);
        const inserted = await tx.$queryRaw<{ id: string }[]>`
          INSERT INTO "OnboardingVerification"
            ("invitationId", "tokenHash", "status", "expiresAt")
          VALUES (${current.id}, ${tokenHash}, 'PENDING', ${expiresAt})
          RETURNING "id"`;
        if (!inserted[0]) throw new OnboardingGenericOutcome();

        return { email: current.email, rawToken };
      });
    } catch (error) {
      if (error instanceof OnboardingGenericOutcome) {
        return ONBOARDING_START_GENERIC_RESPONSE;
      }
      throw error;
    }

    // 8. Delivery AFTER commit (§5): a failure here leaves the row PENDING
    //    and the raw token unrecoverable BY DESIGN — recovery is a re-issue,
    //    which supersedes this challenge. The response is IDENTICAL whether
    //    delivery succeeded or failed (no oracle), so failures are surfaced
    //    only as a safe operational log line (template key + reason; never
    //    the token, its hash, or the recipient address — the MailerPort
    //    contract requires provider adapters to keep PII out of error
    //    messages). A process crash between commit and send is the same safe
    //    state: PENDING row, lost raw token, re-issue recovers.
    try {
      const rendered = renderVerificationMail({
        actionUrl: buildVerificationActionUrl(this.actionUrlBase, issued.rawToken),
      });
      await this.mailer.send({
        to: issued.email,
        subject: rendered.subject,
        text: rendered.text,
        templateKey: rendered.templateKey,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.error(
        `Onboarding verification delivery failed templateKey=email-verification reason=${reason}`,
      );
    }
    return ONBOARDING_START_GENERIC_RESPONSE;
  }

  /**
   * POST /api/onboarding/complete — verify the token and onboard the invited
   * account in ONE atomic transaction. Concurrent completions: exactly one
   * winner; losers roll back completely with the generic 409.
   */
  async complete(dto: CompleteOnboardingDto): Promise<{ membership: unknown }> {
    const tokenHash = hashVerificationToken(dto.verificationToken);

    // Phase A — pre-transaction, NON-authoritative fast-fail with the same
    // generic families the transaction produces. Nothing here is trusted for
    // the mutation; the authoritative checks re-run inside the transaction.
    const found = await this.findVerificationByHash(tokenHash);
    if (!found) throw new BadRequestException(ONBOARDING_INVALID_VERIFICATION_MESSAGE);
    if (found.verification.status !== 'PENDING') {
      // CONSUMED and SUPERSEDED answer the SAME 409 body (no state oracle).
      throw new ConflictException(ONBOARDING_NOT_PENDING_MESSAGE);
    }
    if (found.verification.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException(ONBOARDING_INVALID_VERIFICATION_MESSAGE);
    }
    if (found.invitation.status !== 'PENDING') {
      // SAME generic 409 body as a non-pending verification: an unusable
      // invitation state must not produce a distinct response (no oracle
      // about invitation lifecycle beyond the approved generic families).
      throw new ConflictException(ONBOARDING_NOT_PENDING_MESSAGE);
    }
    if (found.invitation.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException(ONBOARDING_INVALID_VERIFICATION_MESSAGE);
    }

    // Argon2 BEFORE the transaction — no CPU-heavy work inside the tx.
    const passwordHash = await argon2.hash(dto.password);
    const now = new Date();
    const verification = found.verification;
    const invitation = found.invitation;

    const membership = await this.prisma.$transaction(async (tx) => {
      // 1. Authoritative consume of the verification — the conditional
      //    predicate re-evaluates against the latest committed row once the
      //    row lock is held (EvalPlanQual under READ COMMITTED). count 0
      //    covers EVERY divergence since Phase A: consumed, superseded,
      //    expired, or hash-changed.
      const consumed = await tx.$executeRaw`
        UPDATE "OnboardingVerification"
        SET "status" = 'CONSUMED', "consumedAt" = ${now}
        WHERE "id" = ${verification.id}
          AND "tokenHash" = ${tokenHash}
          AND "status" = 'PENDING'
          AND "expiresAt" > ${now}`;
      if (consumed !== 1) {
        throw new ConflictException(ONBOARDING_NOT_PENDING_MESSAGE);
      }

      // 2. Consume the invitation (same conditional pattern as the existing
      //    authenticated acceptance flow).
      const invitationConsumed = await tx.invitation.updateMany({
        where: {
          id: invitation.id,
          status: 'PENDING',
          expiresAt: { gt: now },
        },
        data: { status: 'ACCEPTED', acceptedAt: now },
      });
      if (invitationConsumed.count === 0) {
        // SAME generic 409 body as Phase A and as the verification
        // not-pending path — one unified response for every unusable state.
        throw new ConflictException(ONBOARDING_NOT_PENDING_MESSAGE);
      }

      // 3. Create the user (email = invitation.email — a concurrent account
      //    creation raises P2002 here and rolls the WHOLE transaction back).
      const user = await tx.user.create({
        data: {
          email: invitation.email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          status: 'ACTIVE',
        },
        select: { id: true },
      });

      // 4. Create the ACTIVE membership with the INVITATION's role/clinic —
      //    never request-supplied. (The role column is a Postgres enum read
      //    via raw SQL; cast to the generated enum union.)
      const created = await tx.clinicMembership.create({
        data: {
          clinicId: invitation.clinicId,
          userId: user.id,
          role: invitation.role as ClinicRole,
          status: 'ACTIVE',
        },
      });

      // 5. Audits INSIDE the transaction: rollback removes them together
      //    with everything else — no audit can imply an account was created
      //    when the transaction failed. Identifiers and safe metadata only.
      await this.audit.record({
        tx,
        clinicId: invitation.clinicId,
        actorUserId: user.id,
        actorMembershipId: created.id,
        action: 'USER_ONBOARDED',
        resourceType: 'User',
        resourceId: user.id,
        metadata: {
          invitationId: invitation.id,
          clinicId: invitation.clinicId,
          role: invitation.role,
        },
      });
      await this.audit.record({
        tx,
        clinicId: invitation.clinicId,
        actorUserId: user.id,
        actorMembershipId: created.id,
        action: 'INVITATION_ACCEPT',
        resourceType: 'Invitation',
        resourceId: invitation.id,
        metadata: { role: invitation.role },
      });

      return created;
    });

    return { membership };
  }

  /** Hash-only lookup of a verification row + its invitation (Phase A). */
  private async findVerificationByHash(
    tokenHash: string,
  ): Promise<{ verification: VerificationRow; invitation: InvitationRow } | null> {
    const rows = await this.prisma.$queryRaw<
      {
        vid: string;
        invitationId: string;
        tokenHash: string;
        vstatus: string;
        vissuedAt: Date;
        vexpiresAt: Date;
        iid: string;
        clinicId: string;
        email: string;
        role: string;
        istatus: string;
        iexpiresAt: Date;
      }[]
    >`
      SELECT v."id" AS vid, v."invitationId", v."tokenHash", v."status" AS vstatus,
             v."issuedAt" AS "vissuedAt", v."expiresAt" AS "vexpiresAt",
             i."id" AS iid, i."clinicId", i."email", i."role", i."status" AS istatus,
             i."expiresAt" AS "iexpiresAt"
      FROM "OnboardingVerification" v
      JOIN "Invitation" i ON i."id" = v."invitationId"
      WHERE v."tokenHash" = ${tokenHash}`;
    const row = rows[0];
    if (!row) return null;
    return {
      verification: {
        id: row.vid,
        invitationId: row.invitationId,
        tokenHash: row.tokenHash,
        status: row.vstatus,
        issuedAt: row.vissuedAt,
        expiresAt: row.vexpiresAt,
      },
      invitation: {
        id: row.iid,
        clinicId: row.clinicId,
        email: row.email,
        role: row.role,
        status: row.istatus,
        expiresAt: row.iexpiresAt,
      },
    };
  }
}
