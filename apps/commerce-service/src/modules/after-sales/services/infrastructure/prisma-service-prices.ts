import { Injectable } from '@nestjs/common';
import { CARE_SERVICE_REASONS, type CareServiceType } from '@app/contracts';
import { Prisma, type services } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { Refusal } from '../../../shared/refusal';
import type {
  NewService,
  PricedService,
  ServicePrices,
  ServiceUpdate,
} from '../application/service-prices.port';

const ENTITY = 'services';

@Injectable()
export class PrismaServicePrices implements ServicePrices {
  constructor(private readonly prisma: PrismaService) {}

  async list({
    isActive,
  }: {
    readonly isActive?: boolean;
  }): Promise<PricedService[]> {
    const rows = await this.prisma.services.findMany({
      where: { is_active: isActive },
      orderBy: [{ service_type: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toService);
  }

  async create(
    service: NewService,
    actorUserId: string,
  ): Promise<PricedService> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.services.create({
          data: {
            code: service.code,
            name: service.name,
            service_type: service.type,
            price_vnd: service.priceVnd,
            duration_days: service.durationDays,
            price_note: service.priceNote,
            is_active: service.isActive,
          },
        });
        await recordAudit(tx, {
          actorUserId,
          action: 'SERVICE_CREATED',
          entityType: ENTITY,
          entityId: row.id,
          changes: factsOf(toService(row)),
        });
        return toService(row);
      });
    } catch (error: unknown) {
      const isTaken =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002';
      throw isTaken ? new Refusal(CARE_SERVICE_REASONS.CODE_TAKEN) : error;
    }
  }

  update(
    serviceId: string,
    update: ServiceUpdate,
    actorUserId: string,
    check: Parameters<ServicePrices['update']>[3],
  ): Promise<PricedService> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM after_sales.services
        WHERE id = ${serviceId}::uuid FOR UPDATE`;
      const row = await tx.services.findUnique({ where: { id: serviceId } });
      if (!row) throw new Refusal(CARE_SERVICE_REASONS.NOT_FOUND);
      const before = toService(row);
      const after: PricedService = {
        ...before,
        name: update.name ?? before.name,
        priceVnd: update.priceVnd ?? before.priceVnd,
        durationDays: update.durationDays ?? before.durationDays,
        priceNote:
          update.priceNote === undefined
            ? before.priceNote
            : update.priceNote || undefined,
        isActive: update.isActive ?? before.isActive,
      };
      check(before, after);
      const changes = changesOf(factsOf(before), factsOf(after));
      if (Object.keys(changes).length === 0) return before;
      const saved = await tx.services.update({
        where: { id: serviceId },
        data: {
          name: after.name,
          price_vnd: after.priceVnd ?? null,
          duration_days: after.durationDays,
          price_note: after.priceNote ?? null,
          is_active: after.isActive,
          updated_at: new Date(),
        },
      });
      await recordAudit(tx, {
        actorUserId,
        action: 'SERVICE_UPDATED',
        entityType: ENTITY,
        entityId: serviceId,
        changes,
      });
      return toService(saved);
    });
  }
}

function toService(row: services): PricedService {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    type: row.service_type as CareServiceType,
    priceVnd: row.price_vnd ?? undefined,
    durationDays: row.duration_days,
    priceNote: row.price_note ?? undefined,
    isActive: row.is_active,
  };
}

type Facts = Record<string, string | number | boolean | null>;

function factsOf(service: PricedService): Facts {
  return {
    code: service.code,
    name: service.name,
    service_type: service.type,
    price_vnd: service.priceVnd === undefined ? null : Number(service.priceVnd),
    duration_days: service.durationDays,
    price_note: service.priceNote ?? null,
    is_active: service.isActive,
  };
}

function changesOf(before: Facts, after: Facts): Prisma.InputJsonObject {
  return Object.fromEntries(
    Object.keys(after)
      .filter((key) => before[key] !== after[key])
      .map((key) => [key, [before[key], after[key]]]),
  );
}
