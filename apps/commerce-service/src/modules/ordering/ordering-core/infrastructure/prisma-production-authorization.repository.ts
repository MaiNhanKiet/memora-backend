import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { WorkOrderStartProof, ProductionOrderRing } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  AuthorizationCandidate,
  ProductionAuthorizationRepository,
} from '../application/production-authorization.repository';

const AUTHORIZED_STATUSES = [
  'PRODUCTION_AUTHORIZED',
  'IN_PRODUCTION',
  'READY_FOR_HANDOVER',
  'COMPLETED',
];
const RING_INCLUDE = {
  orderBy: { item_no: 'asc' as const },
  include: {
    ring_item_versions_ring_items_current_version_idToring_item_versions: {
      include: {
        template_variants: true,
        ring_item_version_gemstones: { include: { gemstone_options: true } },
      },
    },
  },
};

@Injectable()
export class PrismaProductionAuthorizationRepository implements ProductionAuthorizationRepository {
  constructor(private readonly prisma: PrismaService) {}

  getContext(orderId: string) {
    return this.prisma.$transaction((tx) => this.readContext(tx, orderId), {
      isolationLevel: 'RepeatableRead',
    });
  }

  getCandidate(orderId: string, confirmationId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const candidate = await this.readContext(tx, orderId);
      this.requireConfirmation(candidate, confirmationId);
      if (!AUTHORIZED_STATUSES.includes(candidate.status)) {
        await this.requireReservation(tx, candidate);
      }
      return candidate;
    });
  }

  authorize(orderId: string, candidate: AuthorizationCandidate) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const current = await this.readContext(tx, orderId);
      this.requireConfirmation(current, candidate.finalConfirmationId);
      if (
        candidate.finalQuoteId !== current.finalQuoteId ||
        JSON.stringify(candidate.items) !== JSON.stringify(current.items)
      ) {
        throw new ConflictException(
          'The confirmed production snapshot changed',
        );
      }
      if (AUTHORIZED_STATUSES.includes(current.status)) return current.status;
      const ids = await this.requireReservation(tx, current);
      await tx.allocations.updateMany({
        where: { id: { in: ids } },
        data: { expires_at: null },
      });
      await tx.$executeRaw`UPDATE ordering.orders SET status = 'PRODUCTION_AUTHORIZED', updated_at = now() WHERE id = ${orderId}::uuid`;
      return 'PRODUCTION_AUTHORIZED';
    });
  }

  markStarted(proof: WorkOrderStartProof) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, proof.orderId);
      const current = await this.readContext(tx, proof.orderId);
      this.requireConfirmation(current, proof.finalConfirmationId);
      if (
        !current.items.some(
          (item) =>
            item.ringItemId === proof.ringItemId &&
            item.ringItemVersionId === proof.ringItemVersionId,
        ) ||
        !AUTHORIZED_STATUSES.includes(current.status)
      ) {
        throw new ConflictException(
          'Work Order does not match authorized production',
        );
      }
      if (current.status !== 'PRODUCTION_AUTHORIZED') return current.status;
      await tx.$executeRaw`UPDATE ordering.orders SET status = 'IN_PRODUCTION', updated_at = now() WHERE id = ${proof.orderId}::uuid`;
      return 'IN_PRODUCTION';
    });
  }

  private async lockOrder(tx: Prisma.TransactionClient, orderId: string) {
    await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM ordering.ring_items WHERE order_id = ${orderId}::uuid ORDER BY id FOR NO KEY UPDATE`;
  }

  private async readContext(
    tx: Prisma.TransactionClient,
    orderId: string,
  ): Promise<AuthorizationCandidate> {
    const order = await tx.orders.findUnique({
      where: { id: orderId },
      include: {
        ring_items: RING_INCLUDE,
        quotes_orders_current_quote_idToquotes: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    const quote = order.quotes_orders_current_quote_idToquotes;
    const confirmations = await tx.final_confirmations.findMany({
      where: { order_id: orderId },
      include: { final_confirmation_items: true },
    });
    const active = confirmations.find(
      (row) =>
        row.status === 'ACTIVE' &&
        row.quote_id === quote?.id &&
        row.confirmed_by_customer_identity_id ===
          order.owner_customer_identity_id,
    );
    if (
      !active ||
      quote?.quote_type !== 'FINAL' ||
      quote.status !== 'ACCEPTED' ||
      !order.ring_items.length ||
      order.ring_items.length > 2 ||
      active.final_confirmation_items.length !== order.ring_items.length
    ) {
      throw new ConflictException(
        'An accepted Final Quote and matching confirmation are required',
      );
    }
    const items = order.ring_items.map((item): ProductionOrderRing => {
      const version =
        item.ring_item_versions_ring_items_current_version_idToring_item_versions;
      if (
        version?.personalization_package !== 'NONE' ||
        version.status !== 'REVIEW_NOT_REQUIRED' ||
        !active.final_confirmation_items.some(
          (row) =>
            row.ring_item_id === item.id &&
            row.ring_item_version_id === version.id,
        ) ||
        version.ring_item_version_gemstones.some(
          (gem) =>
            gem.gemstone_options.certified_required &&
            !gem.certified_gemstone_id,
        )
      ) {
        throw new ConflictException(
          'Every ring must match its confirmed All-NONE version',
        );
      }
      const { template_variants: variant } = version;
      return {
        ringItemId: item.id,
        ringItemVersionId: version.id,
        ringTemplateId: variant.ring_template_id,
        templateVariantId: variant.id,
        standardSize: Number(variant.standard_size),
        targetSize: Number(version.target_size),
        gemstones: version.ring_item_version_gemstones
          .map((gem) => ({
            gemstoneOptionId: gem.gemstone_option_id,
            certifiedGemstoneId: gem.certified_gemstone_id ?? undefined,
            quantity: 1,
          }))
          .sort((a, b) =>
            (a.gemstoneOptionId + (a.certifiedGemstoneId ?? '')).localeCompare(
              b.gemstoneOptionId + (b.certifiedGemstoneId ?? ''),
            ),
          ),
      };
    });
    return {
      status: order.status,
      finalQuoteId: quote.id,
      finalConfirmationId: active.id,
      items,
      invalidatedConfirmationIds:
        order.status === 'AWAITING_FINAL_CONFIRMATION'
          ? confirmations
              .filter((row) => row.status === 'INVALIDATED')
              .map((row) => row.id)
          : [],
    };
  }

  private requireConfirmation(
    candidate: AuthorizationCandidate,
    confirmationId: string,
  ) {
    if (
      candidate.finalConfirmationId !== confirmationId ||
      (candidate.status !== 'AWAITING_FINAL_CONFIRMATION' &&
        !AUTHORIZED_STATUSES.includes(candidate.status))
    ) {
      throw new ConflictException(
        'Production confirmation is no longer active',
      );
    }
  }

  private async requireReservation(
    tx: Prisma.TransactionClient,
    candidate: AuthorizationCandidate,
  ): Promise<string[]> {
    const gems = candidate.items.flatMap((item) =>
      (item.gemstones ?? []).flatMap((gem) =>
        gem.certifiedGemstoneId
          ? [{ gemId: gem.certifiedGemstoneId, ringItemId: item.ringItemId }]
          : [],
      ),
    );
    if (new Set(gems.map((gem) => gem.gemId)).size !== gems.length)
      throw new ConflictException('Certified stone assigned more than once');
    const ids: string[] = [];
    for (const gem of gems.sort((a, b) => a.gemId.localeCompare(b.gemId))) {
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        SELECT a.id FROM inventory.certified_gemstones g
        JOIN inventory.allocations a ON a.certified_gemstone_id = g.id
        WHERE g.id = ${gem.gemId}::uuid AND a.ring_item_id = ${gem.ringItemId}::uuid
          AND g.status = 'RESERVED' AND a.status = 'RESERVED' AND a.expires_at > clock_timestamp()
        FOR NO KEY UPDATE OF g, a
      `;
      if (!row)
        throw new ConflictException(
          'The confirmed certified stone reservation is not active',
        );
      ids.push(row.id);
    }
    return ids;
  }
}
