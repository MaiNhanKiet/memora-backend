import type { ClaimCoverage, ClaimResolution } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import {
  amountOfProposal,
  type MoneyBack,
  type NewLine,
  type NewProposal,
} from './claim-change';

/**
 * A proposal in `changes` of its `CLAIM_PROPOSED` entry. It is the only place that says which stones and how
 * much metal a repair takes, how long a new ring takes and why it is free, and which account money goes back to.
 */
interface ServiceJson {
  readonly service_id: string;
  readonly name: string;
  readonly coverage_type: ClaimCoverage;
  readonly quantity: number;
  readonly unit_price_vnd: number;
  readonly material_fee_vnd: number;
  readonly note?: string;
  readonly metal_grams?: string;
  readonly stones?: readonly {
    readonly component_id: string;
    readonly quantity: number;
  }[];
}

interface RefundJson {
  readonly source_payment_id?: string;
  readonly not_repairable?: boolean;
  readonly fee_vnd?: number;
}

export function toProposalJson(proposal: NewProposal): Prisma.InputJsonObject {
  const { resolution, note, lines, days, isStoreFault, refund } = proposal;
  return {
    resolution,
    note,
    amount_vnd: Number(amountOfProposal(proposal)),
    ...(days !== undefined && { days }),
    ...(isStoreFault && { store_fault: true }),
    ...(refund?.sourcePaymentId && {
      source_payment_id: refund.sourcePaymentId,
    }),
    ...(refund?.isNotRepairable && { not_repairable: true }),
    ...(refund?.feeBackVnd && { fee_vnd: Number(refund.feeBackVnd) }),
    services: lines.map((line) => ({
      service_id: line.serviceId,
      name: line.serviceName,
      coverage_type: line.coverage,
      quantity: line.quantity,
      unit_price_vnd: Number(line.unitPriceVnd),
      material_fee_vnd: Number(line.materialFeeVnd),
      ...(line.note && { note: line.note }),
      ...(line.metalGrams && { metal_grams: line.metalGrams }),
      ...(line.stones.length > 0 && {
        stones: line.stones.map(({ componentId, quantity }) => ({
          component_id: componentId,
          quantity,
        })),
      }),
    })),
  };
}

export function readProposalJson(
  changes: Readonly<Record<string, unknown>>,
): NewProposal {
  const services = (changes.services ?? []) as readonly ServiceJson[];
  return {
    resolution: changes.resolution as ClaimResolution,
    note: changes.note as string,
    days: changes.days as number | undefined,
    isStoreFault: changes.store_fault === true || undefined,
    refund: changes.resolution === 'REFUND' ? readRefund(changes) : undefined,
    lines: services.map((line): NewLine => ({
      serviceId: line.service_id,
      serviceName: line.name,
      coverage: line.coverage_type,
      quantity: line.quantity,
      unitPriceVnd: BigInt(line.unit_price_vnd),
      materialFeeVnd: BigInt(line.material_fee_vnd),
      note: line.note,
      metalGrams: line.metal_grams,
      stones: (line.stones ?? []).map(({ component_id, quantity }) => ({
        componentId: component_id,
        quantity,
      })),
    })),
  };
}

function readRefund(changes: Readonly<Record<string, unknown>>): MoneyBack {
  const { source_payment_id, not_repairable, fee_vnd } = changes as RefundJson;
  return {
    amountVnd: BigInt(changes.amount_vnd as number),
    sourcePaymentId: source_payment_id,
    isNotRepairable: not_repairable === true,
    feeBackVnd: fee_vnd === undefined ? undefined : BigInt(fee_vnd),
  };
}
