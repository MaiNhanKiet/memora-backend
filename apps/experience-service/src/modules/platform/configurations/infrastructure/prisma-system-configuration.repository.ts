import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  SYSTEM_CONFIGURATIONS,
  SYSTEM_CONFIGURATION_CONFLICT,
  SYSTEM_CONFIGURATION_INVALID_VALUE,
  SYSTEM_CONFIGURATION_NOT_FOUND,
  SYSTEM_CONFIGURATION_REQUEST_ID_IN_USE,
  type SystemConfigurationKey,
} from '@app/contracts';
import type {
  Prisma,
  system_configurations,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  SystemConfigurationRecord,
  SystemConfigurationRepository,
  UpdateSystemConfigurationCommand,
} from '../application/system-configuration.repository';

function toRecord(row: system_configurations): SystemConfigurationRecord {
  return {
    key: row.config_key,
    version: row.version_no,
    value: row.config_value_json,
    status:
      row.status === 'ACTIVE' || row.status === 'DRAFT'
        ? row.status
        : 'INACTIVE',
    ...(row.effective_from && { effectiveFrom: row.effective_from }),
    ...(row.effective_to && { effectiveTo: row.effective_to }),
    ...(row.updated_by_user_id && { updatedByUserId: row.updated_by_user_id }),
    ...(row.request_id && { requestId: row.request_id }),
    updatedAt: row.updated_at,
    createdAt: row.created_at,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

/** The same change again: same key, same normalized value, same Admin. */
function isSameChange(
  row: system_configurations,
  command: UpdateSystemConfigurationCommand,
): boolean {
  return (
    row.config_key === command.key &&
    row.updated_by_user_id === command.actorUserId &&
    row.config_value_json === command.value
  );
}

@Injectable()
export class PrismaSystemConfigurationRepository implements SystemConfigurationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findActive(keys: readonly SystemConfigurationKey[]) {
    const rows = await this.prisma.system_configurations.findMany({
      where: { config_key: { in: [...keys] }, status: 'ACTIVE' },
    });
    return rows.map(toRecord);
  }

  async listVersions(key: SystemConfigurationKey, limit: number) {
    const rows = await this.prisma.system_configurations.findMany({
      where: { config_key: key, status: { in: ['ACTIVE', 'INACTIVE'] } },
      orderBy: { version_no: 'desc' },
      take: limit,
    });
    return rows.map(toRecord);
  }

  async update(command: UpdateSystemConfigurationCommand) {
    try {
      return await this.prisma.$transaction((tx) =>
        this.updateInTransaction(tx, command),
      );
    } catch (error: unknown) {
      if (!isUniqueViolation(error)) throw error;
      // A concurrent change won: the same requestId committed first, or another version.
      const prior = await this.prisma.system_configurations.findFirst({
        where: { request_id: command.requestId },
      });
      if (prior && isSameChange(prior, command)) return toRecord(prior);
      throw new ConflictException(
        prior
          ? SYSTEM_CONFIGURATION_REQUEST_ID_IN_USE
          : SYSTEM_CONFIGURATION_CONFLICT,
      );
    }
  }

  private async updateInTransaction(
    tx: Prisma.TransactionClient,
    command: UpdateSystemConfigurationCommand,
  ): Promise<SystemConfigurationRecord> {
    const lockedKeys = [
      command.key,
      ...(command.linked ? [command.linked.key] : []),
    ];
    // Fixed lock order (by key) so two linked changes never deadlock.
    await tx.$queryRaw`
      SELECT id FROM platform.system_configurations
      WHERE config_key = ANY(${lockedKeys}::text[]) AND status = 'ACTIVE'
      ORDER BY config_key
      FOR UPDATE
    `;
    const prior = await tx.system_configurations.findFirst({
      where: { request_id: command.requestId },
    });
    if (prior) {
      if (!isSameChange(prior, command))
        throw new ConflictException(SYSTEM_CONFIGURATION_REQUEST_ID_IN_USE);
      return toRecord(prior);
    }
    const current = await tx.system_configurations.findFirst({
      where: { config_key: command.key, status: 'ACTIVE' },
    });
    if (!current) throw new NotFoundException(SYSTEM_CONFIGURATION_NOT_FOUND);
    if (current.version_no !== command.expectedVersion)
      throw new ConflictException(SYSTEM_CONFIGURATION_CONFLICT);
    if (command.linked) {
      const partner = await tx.system_configurations.findFirst({
        where: { config_key: command.linked.key, status: 'ACTIVE' },
        select: { config_value_json: true },
      });
      if (!command.linked.allows(partner?.config_value_json))
        throw new BadRequestException(SYSTEM_CONFIGURATION_INVALID_VALUE);
    }
    // Strictly after the current version started (CHECK effective_to > effective_from).
    const changedAt = new Date(
      Math.max(Date.now(), (current.effective_from?.getTime() ?? 0) + 1),
    );
    await tx.system_configurations.update({
      where: { id: current.id },
      data: {
        status: 'INACTIVE',
        effective_to: changedAt,
        updated_at: changedAt,
      },
    });
    const created = await tx.system_configurations.create({
      data: {
        config_key: command.key,
        config_value_json: command.value,
        value_type: SYSTEM_CONFIGURATIONS[command.key].valueType,
        version_no: current.version_no + 1,
        status: 'ACTIVE',
        description: current.description,
        effective_from: changedAt,
        updated_by_user_id: command.actorUserId,
        request_id: command.requestId,
        updated_at: changedAt,
        created_at: changedAt,
      },
    });
    return toRecord(created);
  }
}
