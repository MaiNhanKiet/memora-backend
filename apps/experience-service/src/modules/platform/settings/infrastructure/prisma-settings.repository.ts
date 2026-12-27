import { Injectable } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import type { Prisma, settings } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { auditEventData } from '../../audit/infrastructure/audit-event.data';
import type {
  SaveSettingInput,
  SaveSettingResult,
  SettingsRepository,
  StoredSetting,
} from '../application/settings.repository';

function toStored(row: settings): StoredSetting {
  return {
    key: row.key,
    value: row.value,
    updatedAt: row.updated_at,
    updatedByUserId: row.updated_by_user_id ?? undefined,
  };
}

@Injectable()
export class PrismaSettingsRepository implements SettingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(keys: readonly string[]): Promise<StoredSetting[]> {
    const rows = await this.prisma.settings.findMany({
      where: { key: { in: [...keys] } },
    });
    return rows.map(toStored);
  }

  save(input: SaveSettingInput): Promise<SaveSettingResult> {
    return this.prisma.$transaction(async (tx): Promise<SaveSettingResult> => {
      // One writer per key at a time, also for a key that has no row to lock yet.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('platform.settings:' || ${input.key}, 0))`;
      const current = await tx.settings.findUnique({
        where: { key: input.key },
      });
      const expected = input.expectedUpdatedAt;
      if (
        expected !== undefined &&
        expected?.getTime() !== current?.updated_at.getTime()
      ) {
        return { outcome: 'STALE' };
      }
      const before = current === null ? input.defaultValue : current.value;
      if (current !== null && isDeepStrictEqual(before, input.value)) {
        return { outcome: 'UNCHANGED', setting: toStored(current) };
      }

      const now = new Date();
      const data = {
        value: input.value as Prisma.InputJsonValue,
        description: input.description,
        updated_by_user_id: input.actorUserId,
        updated_at: now,
      };
      const saved = await tx.settings.upsert({
        where: { key: input.key },
        create: { key: input.key, ...data },
        update: data,
      });
      // `entity_id` is a UUID and a setting has none: its key is the name of the changed field.
      await tx.audit_events.create({
        data: auditEventData({
          actorUserId: input.actorUserId,
          action: 'SETTING_CHANGED',
          entityType: 'settings',
          changes: { [input.key]: [before, input.value] },
          ipAddress: input.ipAddress,
          createdAt: now,
        }),
      });
      return { outcome: 'SAVED', setting: toStored(saved) };
    });
  }
}
