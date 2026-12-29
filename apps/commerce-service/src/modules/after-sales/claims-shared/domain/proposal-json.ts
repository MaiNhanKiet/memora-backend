import type { ClaimCoverage, ClaimProposalKind } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { amountOf, type NewLine, type NewProposal } from './claim-change';

/**
 * A proposal in `changes` of its `CLAIM_PROPOSED` entry. It is the only place that says which stones and how
 * much metal a repair takes.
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

export function toProposalJson({
  resolution,
  note,
  lines,
}: NewProposal): Prisma.InputJsonObject {
  return {
    resolution,
    note,
    amount_vnd: Number(amountOf(lines)),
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
    resolution: changes.resolution as ClaimProposalKind,
    note: changes.note as string,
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
