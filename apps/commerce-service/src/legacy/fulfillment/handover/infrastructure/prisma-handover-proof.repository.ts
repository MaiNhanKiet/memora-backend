import { Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  DeliveryProofDetail,
  GetFullOrderHandoverForRingItemResponse,
  HandoverRingVersion,
} from '@app/contracts';
import { readDeliveryPoint } from '../../appointments/application/delivery-feasibility.port';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  HandoverProofRepository,
  VerifiedHandoverProof,
} from '../application/handover-proof.repository';

interface HandoverProofRow {
  readonly order_id: string;
  readonly snapshot: unknown;
}

interface VerifiedProofRow extends HandoverProofRow {
  readonly id: string;
  readonly completed_at: Date;
  readonly handover_type: VerifiedHandoverProof['handoverType'];
}

function hasValidRingItems(snapshot: unknown): boolean {
  if (
    snapshot === null ||
    typeof snapshot !== 'object' ||
    !('items' in snapshot) ||
    !Array.isArray(snapshot.items)
  ) {
    return false;
  }

  const items: readonly unknown[] = snapshot.items;
  if (items.length < 1 || items.length > 2) return false;

  const ringItemIds = new Set<string>();
  for (const item of items) {
    if (
      item === null ||
      typeof item !== 'object' ||
      !('ringItemId' in item) ||
      typeof item.ringItemId !== 'string' ||
      !isUUID(item.ringItemId)
    ) {
      return false;
    }
    ringItemIds.add(item.ringItemId.toLowerCase());
  }
  return ringItemIds.size === items.length;
}

@Injectable()
export class PrismaHandoverProofRepository implements HandoverProofRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async findProofForRing(
    ringItemId: string,
    handoverId: string,
  ): Promise<GetFullOrderHandoverForRingItemResponse> {
    const [row] = await this.readVerifiedProofs({ handoverId });
    const proof = row && this.parseVerifiedProof(row);
    if (!proof?.items.some((item) => item.ringItemId === ringItemId)) {
      return { completed: false };
    }
    return {
      completed: true,
      orderId: proof.orderId,
      handoverId,
      handoverType: proof.handoverType,
      completedAt: proof.completedAt.toISOString(),
      finalConfirmationId: proof.finalConfirmationId,
      items: [...proof.items],
      deliveryProof: proof.deliveryProof,
    };
  }

  async findFullOrderProofByOrder(orderId: string) {
    const [row, duplicate] = await this.readVerifiedProofs({ orderId });
    return row && !duplicate ? this.parseVerifiedProof(row) : undefined;
  }

  private readVerifiedProofs({
    orderId = null,
    handoverId = null,
  }: {
    orderId?: string | null;
    handoverId?: string | null;
  }) {
    return this.prisma.$queryRaw<VerifiedProofRow[]>`
      SELECT proof.id, proof.order_id, proof.completed_at, proof.handover_type,
        proof.handed_over_items_snapshot_json AS snapshot
      FROM fulfillment.handover_records AS proof
      JOIN fulfillment.handover_sessions AS session
        ON session.id = proof.handover_session_id
        AND session.order_id = proof.order_id AND session.handover_type = proof.handover_type
      WHERE (${handoverId}::uuid IS NULL OR proof.id = ${handoverId}::uuid)
        AND (${orderId}::uuid IS NULL OR proof.order_id = ${orderId}::uuid)
        AND proof.handover_scope = 'ORDER'
        AND proof.ring_item_id IS NULL AND proof.claim_id IS NULL AND session.claim_id IS NULL
        AND session.status = 'COMPLETED'
        AND (
          proof.handover_type = 'SALE_PICKUP' OR (
            proof.handover_type = 'SALE_DELIVERY'
            AND proof.completed_at <= session.verified_at + interval '15 minutes'
            AND proof.handover_actor_user_id = session.verified_by_user_id
            AND EXISTS (
              SELECT 1 FROM fulfillment.deliveries attempt
              JOIN fulfillment.appointments appointment ON appointment.id = session.appointment_id
              WHERE attempt.order_id = proof.order_id AND attempt.claim_id IS NULL
                AND attempt.handover_session_id = session.id AND attempt.handover_record_id = proof.id
                AND attempt.assigned_delivery_staff_id = session.verified_by_user_id
                AND attempt.status = 'DELIVERED' AND appointment.mode = 'DELIVERY'
                AND appointment.order_id = proof.order_id
            )
          )
        )
        AND proof.verification_method = 'QR' AND proof.verification_reference = session.id::text
        AND session.verified_via = 'QR' AND session.verified_by_user_id IS NOT NULL
        AND session.verified_at < session.expires_at AND session.verified_at <= proof.completed_at
      LIMIT 2
    `;
  }

  private parseVerifiedProof(
    row: VerifiedProofRow,
  ): VerifiedHandoverProof | undefined {
    const items = this.readVersionedItems(row.snapshot);
    if (
      !items ||
      row.snapshot === null ||
      typeof row.snapshot !== 'object' ||
      !('finalConfirmationId' in row.snapshot) ||
      typeof row.snapshot.finalConfirmationId !== 'string' ||
      !isUUID(row.snapshot.finalConfirmationId)
    )
      return undefined;
    return {
      handoverType: row.handover_type,
      orderId: row.order_id,
      handoverId: row.id,
      completedAt: row.completed_at,
      finalConfirmationId: row.snapshot.finalConfirmationId,
      items,
      deliveryProof:
        row.handover_type === 'SALE_DELIVERY'
          ? this.readDeliveryProof(row.snapshot)
          : undefined,
    };
  }

  private readDeliveryProof(snapshot: object): DeliveryProofDetail | undefined {
    const text = (key: string) => {
      const value: unknown = (snapshot as Record<string, unknown>)[key];
      return typeof value === 'string' ? value : undefined;
    };
    const saved: unknown = (snapshot as Record<string, unknown>)
      .deliveredAddress;
    const point = readDeliveryPoint(saved);
    const address =
      point &&
      saved &&
      typeof saved === 'object' &&
      'street' in saved &&
      typeof saved.street === 'string' &&
      'city' in saved &&
      typeof saved.city === 'string'
        ? {
            ...point,
            street: saved.street,
            city: saved.city,
            ward:
              'ward' in saved && typeof saved.ward === 'string'
                ? saved.ward
                : undefined,
            district:
              'district' in saved && typeof saved.district === 'string'
                ? saved.district
                : undefined,
            wardCode:
              'wardCode' in saved && typeof saved.wardCode === 'string'
                ? saved.wardCode
                : undefined,
          }
        : undefined;
    const actualRecipientName = text('actualRecipientName');
    const actualRecipientRelation = text('actualRecipientRelation');
    return actualRecipientName || actualRecipientRelation || address
      ? {
          actualRecipientName,
          actualRecipientRelation,
          deliveredAddress: address,
        }
      : undefined;
  }

  private readVersionedItems(
    snapshot: unknown,
  ): HandoverRingVersion[] | undefined {
    if (
      snapshot === null ||
      typeof snapshot !== 'object' ||
      !('items' in snapshot) ||
      !Array.isArray(snapshot.items) ||
      !hasValidRingItems(snapshot)
    )
      return undefined;
    const values: unknown[] = snapshot.items;
    const items: HandoverRingVersion[] = [];
    for (const item of values) {
      if (
        item === null ||
        typeof item !== 'object' ||
        !('ringItemId' in item) ||
        typeof item.ringItemId !== 'string' ||
        !('ringItemVersionId' in item) ||
        typeof item.ringItemVersionId !== 'string' ||
        !isUUID(item.ringItemVersionId)
      )
        return undefined;
      items.push({
        ringItemId: item.ringItemId.toLowerCase(),
        ringItemVersionId: item.ringItemVersionId.toLowerCase(),
      });
    }
    return items;
  }

  async findCompletedOrderIdByRingItemId(
    ringItemId: string,
  ): ReturnType<HandoverProofRepository['findCompletedOrderIdByRingItemId']> {
    const candidates = await this.prisma.$queryRaw<
      (HandoverProofRow & {
        completed_at: Date;
        memory_activation_outcome: 'RETRYING' | 'FAILED' | null;
      })[]
    >`
      SELECT proof.order_id, proof.completed_at, proof.handed_over_items_snapshot_json AS snapshot,
        CASE
          WHEN activation.id IS NOT NULL AND activation.processed_at IS NULL THEN 'RETRYING'
          WHEN activation.payload_json ->> 'memoryActivationResult' = 'FAILED' THEN 'FAILED'
        END AS memory_activation_outcome
      FROM fulfillment.handover_records AS proof
      JOIN fulfillment.handover_sessions AS session
        ON session.id = proof.handover_session_id
        AND session.order_id = proof.order_id
        AND session.handover_type = proof.handover_type
      LEFT JOIN fulfillment.fulfillment_events AS activation
        ON activation.dedupe_key = 'memory-activation:' || proof.id::text || ':' || ${ringItemId}
        AND activation.order_id = proof.order_id
        AND activation.event_type = 'MEMORY_ACTIVATION_PENDING'
      WHERE proof.handover_scope = 'ORDER'
        AND proof.claim_id IS NULL
        AND session.claim_id IS NULL
        AND proof.handover_type IN ('SALE_PICKUP', 'SALE_DELIVERY')
        AND session.status = 'COMPLETED'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(
            CASE
              WHEN jsonb_typeof(proof.handed_over_items_snapshot_json -> 'items') = 'array'
              THEN proof.handed_over_items_snapshot_json -> 'items'
              ELSE '[]'::jsonb
            END
          ) AS item(value)
          WHERE lower(item.value ->> 'ringItemId') = ${ringItemId}
        )
      ORDER BY proof.completed_at DESC, proof.id DESC
    `;
    const found = candidates.find(({ snapshot }) =>
      hasValidRingItems(snapshot),
    );
    return (
      found && {
        orderId: found.order_id,
        completedAt: found.completed_at,
        memoryActivationOutcome: found.memory_activation_outcome ?? undefined,
      }
    );
  }
}
