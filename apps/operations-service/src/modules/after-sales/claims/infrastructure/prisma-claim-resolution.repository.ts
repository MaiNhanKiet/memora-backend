import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AuthorizeClaimRefundResponse,
  CloseClaimResponse,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  ClaimReason,
  obligationsPendingMessage,
} from '../application/claim.errors';
import type {
  ClaimResolutionRepository,
  CloseClaimCommand,
  RefundAuthorizationCommand,
} from '../application/claim-resolution.repository';
import {
  claimLockKey,
  currentHolder,
  isTerminalClaimStatus,
} from '../domain/claim-policy';
import {
  findValidReturnReceipt,
  RETURN_RECEIPT_SELECT,
} from './prisma-claim-access.repository';
import { objectData } from './prisma-claim-intake.repository';

const REFUND_AUTHORIZED = 'REFUND_AUTHORIZED';
const REFUND_COMPLETED = 'REFUND_COMPLETED';

@Injectable()
export class PrismaClaimResolutionRepository implements ClaimResolutionRepository {
  constructor(private readonly prisma: PrismaService) {}

  authorizeRefund(
    command: RefundAuthorizationCommand,
  ): Promise<AuthorizeClaimRefundResponse> {
    const { claimId, requestId, managerId, inspectionNote } = command;
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, claimId);
      const claim = await tx.claims.findUnique({
        where: { id: claimId },
        select: {
          status: true,
          claim_type: true,
          processing_status: true,
          ...RETURN_RECEIPT_SELECT,
        },
      });
      if (!claim) throw new NotFoundException('Claim not found');
      const event = await tx.claim_events.findUnique({
        where: { id: requestId },
      });
      if (event) {
        if (
          event.claim_id !== claimId ||
          event.event_type !== 'RESOLUTION' ||
          event.decision_code !== REFUND_AUTHORIZED ||
          event.actor_user_id !== managerId ||
          event.reason !== inspectionNote
        ) {
          throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
        }
        return {
          claimId,
          processingStatus: REFUND_AUTHORIZED,
          authorizedAt: event.occurred_at.toISOString(),
        };
      }
      if (
        claim.status !== 'RESOLUTION_IN_PROGRESS' ||
        claim.claim_type !== 'RETURN' ||
        claim.processing_status === REFUND_AUTHORIZED
      ) {
        throw new ConflictException(ClaimReason.INVALID_CLAIM_TRANSITION);
      }
      // The same approval and receipt rules as the refund receipt contract.
      if (!findValidReturnReceipt(claim)) {
        throw new ConflictException(ClaimReason.RETURN_NOT_RECEIVED);
      }
      const authorizedAt = new Date();
      await tx.claims.update({
        where: { id: claimId },
        data: {
          processing_status: REFUND_AUTHORIZED,
          updated_at: authorizedAt,
        },
      });
      await tx.claim_events.create({
        data: {
          id: requestId,
          claim_id: claimId,
          event_type: 'RESOLUTION',
          decision_code: REFUND_AUTHORIZED,
          actor_user_id: managerId,
          reason: inspectionNote,
          occurred_at: authorizedAt,
          metadata_json: { processingStatus: REFUND_AUTHORIZED },
        },
      });
      return {
        claimId,
        processingStatus: REFUND_AUTHORIZED,
        authorizedAt: authorizedAt.toISOString(),
      };
    });
  }

  close(command: CloseClaimCommand): Promise<CloseClaimResponse> {
    const { claimId, requestId, managerId } = command;
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, claimId);
      const claim = await tx.claims.findUnique({
        where: { id: claimId },
        select: {
          status: true,
          claim_type: true,
          processing_status: true,
        },
      });
      if (!claim) throw new NotFoundException('Claim not found');
      const event = await tx.claim_events.findUnique({
        where: { id: requestId },
      });
      if (event) {
        const stored = objectData(event.metadata_json);
        if (
          event.claim_id !== claimId ||
          event.event_type !== 'STATUS_CHANGED' ||
          event.to_status !== 'CLOSED' ||
          event.actor_user_id !== managerId ||
          (event.reason ?? undefined) !== command.closingNote ||
          (typeof stored?.refundTransactionRef === 'string'
            ? stored.refundTransactionRef
            : undefined) !== command.refundTransactionRef
        ) {
          throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
        }
        return {
          claimId,
          status: 'CLOSED',
          closedAt: event.occurred_at.toISOString(),
        };
      }
      if (isTerminalClaimStatus(claim.status)) {
        throw new ConflictException(ClaimReason.CLAIM_NOT_OPEN);
      }
      const isReturn = claim.claim_type === 'RETURN';
      if (
        (!isReturn && claim.claim_type !== 'WARRANTY') ||
        !['RESOLUTION_IN_PROGRESS', 'READY_FOR_RETURN'].includes(claim.status)
      ) {
        throw new ConflictException(ClaimReason.INVALID_CLAIM_TRANSITION);
      }
      if (isReturn && !command.refundTransactionRef) {
        throw new BadRequestException(
          'refundTransactionRef is required to close a RETURN claim',
        );
      }
      if (!isReturn && command.refundTransactionRef) {
        throw new BadRequestException(
          'refundTransactionRef applies to RETURN claims only',
        );
      }
      const missing = isReturn
        ? this.missingForReturn(claim.processing_status)
        : await this.missingForWarranty(tx, claimId);
      if (missing.length > 0) {
        throw new ConflictException(obligationsPendingMessage(missing));
      }
      const closedAt = new Date();
      await tx.claims.update({
        where: { id: claimId },
        data: {
          status: 'CLOSED',
          closed_at: closedAt,
          resolved_at: closedAt,
          updated_at: closedAt,
          ...(isReturn && { processing_status: REFUND_COMPLETED }),
        },
      });
      await tx.claim_events.create({
        data: {
          id: requestId,
          claim_id: claimId,
          event_type: 'STATUS_CHANGED',
          from_status: claim.status,
          to_status: 'CLOSED',
          actor_user_id: managerId,
          reason: command.closingNote ?? null,
          occurred_at: closedAt,
          metadata_json: {
            ...(command.refundTransactionRef && {
              refundTransactionRef: command.refundTransactionRef,
            }),
          },
        },
      });
      return {
        claimId,
        status: 'CLOSED',
        closedAt: closedAt.toISOString(),
      };
    });
  }

  /** RETURN: the Manager authorized the refund (AFTER-023); the transfer reference is checked by the caller. */
  private missingForReturn(processingStatus: string | null): string[] {
    return processingStatus === REFUND_AUTHORIZED ||
      processingStatus === 'REFUND_PENDING'
      ? []
      : ['REFUND_AUTHORIZATION'];
  }

  /** WARRANTY: latest after-sales QC is PASS, the ring was handed back, and the customer holds it. */
  private async missingForWarranty(
    tx: Prisma.TransactionClient,
    claimId: string,
  ): Promise<string[]> {
    const [qc, handback, custody] = await Promise.all([
      tx.qc_results.findFirst({
        where: { claim_id: claimId, qc_type: 'AFTER_SALES' },
        orderBy: [{ inspected_at: 'desc' }, { id: 'desc' }],
        select: { result: true },
      }),
      tx.handover_records.findFirst({
        where: { claim_id: claimId, handover_type: 'AFTER_SALES_RETURN' },
        select: { id: true },
      }),
      tx.chain_of_custody_events.findFirst({
        where: { claim_id: claimId },
        orderBy: [
          { handoff_at: 'desc' },
          { created_at: 'desc' },
          { id: 'desc' },
        ],
        select: { to_holder_type: true },
      }),
    ]);
    const missing: string[] = [];
    if (qc?.result !== 'PASS') missing.push('QC_PASS');
    if (!handback) missing.push('HANDBACK_RECORD');
    if (!custody || currentHolder(custody.to_holder_type) !== 'CUSTOMER') {
      missing.push('RING_RETURNED_TO_CUSTOMER');
    }
    return missing;
  }

  private lock(tx: Prisma.TransactionClient, claimId: string) {
    return tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${claimLockKey(claimId)}::text, 0))`;
  }
}
