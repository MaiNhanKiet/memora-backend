import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OPERATIONAL_SETTING_CONFLICT,
  OPERATIONAL_SETTING_KEYS,
  type OperationalSetting,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  OperationalSettingsRepository,
  UpdateOperationalSettingCommand,
} from '../application/operational-settings.repository';

const REQUEST_REUSED =
  'The same operational setting request has different data';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

function toSetting(
  key: string,
  value: Prisma.JsonValue,
  updatedAt: Date,
  updatedByUserId: string | null,
): OperationalSetting {
  if (typeof value !== 'number')
    throw new Error(`Operational setting ${key} does not hold a number`);
  return {
    key,
    value,
    updatedAt: updatedAt.toISOString(),
    ...(updatedByUserId ? { updatedByUserId } : {}),
  };
}

@Injectable()
export class PrismaOperationalSettingsRepository implements OperationalSettingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const rows = await this.prisma.operational_settings.findMany({
      where: { key: { in: [...OPERATIONAL_SETTING_KEYS] } },
      orderBy: { key: 'asc' },
    });
    return rows.map((row) =>
      toSetting(
        row.key,
        row.value_json,
        row.updated_at,
        row.updated_by_user_id,
      ),
    );
  }

  async update(command: UpdateOperationalSettingCommand) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ key: string }[]>`
          SELECT key FROM fulfillment.operational_settings
          WHERE key = ${command.key}
          FOR UPDATE
        `;
        const prior = await tx.operational_setting_changes.findUnique({
          where: { request_id: command.requestId },
        });
        if (prior) {
          if (
            prior.key !== command.key ||
            prior.changed_by_user_id !== command.actorUserId ||
            prior.new_value_json !== command.value
          )
            throw new ConflictException(REQUEST_REUSED);
          return toSetting(
            prior.key,
            prior.new_value_json,
            prior.changed_at,
            prior.changed_by_user_id,
          );
        }
        if (locked.length === 0)
          throw new NotFoundException('Operational setting not found');
        const current = await tx.operational_settings.findUniqueOrThrow({
          where: { key: command.key },
        });
        if (
          current.updated_at.getTime() !== command.expectedUpdatedAt.getTime()
        )
          throw new ConflictException(OPERATIONAL_SETTING_CONFLICT);
        // Strictly later than the previous version, so a stale expectedUpdatedAt never matches.
        const changedAt = new Date(
          Math.max(Date.now(), current.updated_at.getTime() + 1),
        );
        await tx.operational_settings.update({
          where: { key: command.key },
          data: {
            value_json: command.value,
            updated_by_user_id: command.actorUserId,
            updated_at: changedAt,
          },
        });
        await tx.operational_setting_changes.create({
          data: {
            key: command.key,
            old_value_json: current.value_json ?? Prisma.DbNull,
            new_value_json: command.value,
            changed_by_user_id: command.actorUserId,
            request_id: command.requestId,
            changed_at: changedAt,
          },
        });
        return toSetting(
          command.key,
          command.value,
          changedAt,
          command.actorUserId,
        );
      });
    } catch (error: unknown) {
      // The same requestId committed concurrently for another setting.
      if (isUniqueViolation(error)) throw new ConflictException(REQUEST_REUSED);
      throw error;
    }
  }
}
