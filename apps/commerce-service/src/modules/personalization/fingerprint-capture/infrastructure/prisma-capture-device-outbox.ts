import { Injectable } from '@nestjs/common';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  AppendDeviceMessageInput,
  SessionCommandRecord,
  CaptureDeviceOutbox,
  DeviceMessageKind,
  DeviceOutboxMessage,
} from '../application/capture-device-outbox';

@Injectable()
export class PrismaCaptureDeviceOutbox implements CaptureDeviceOutbox {
  constructor(private readonly prisma: LegacyPrismaService) {}

  /**
   * A per-device advisory lock makes seq order equal commit order for one device, so a
   * reader at `after = N` can never skip a row that commits later with a smaller seq.
   */
  async append(input: AppendDeviceMessageInput): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`capture-device:${input.deviceCode}`}))`;
      await tx.capture_device_messages.create({
        data: {
          device_code: input.deviceCode,
          kind: input.kind,
          payload: input.payload,
          session_id: input.sessionId ?? null,
        },
      });
    });
  }

  async listAfter(
    deviceCode: string,
    afterSeq: bigint,
    limit: number,
  ): Promise<DeviceOutboxMessage[]> {
    const rows = await this.prisma.capture_device_messages.findMany({
      where: { device_code: deviceCode, seq: { gt: afterSeq } },
      orderBy: { seq: 'asc' },
      take: limit,
      select: { seq: true, kind: true, payload: true, created_at: true },
    });
    return rows.map((row) => ({
      seq: row.seq,
      kind: row.kind as DeviceMessageKind,
      payload: row.payload,
      createdAt: row.created_at,
    }));
  }

  async latestSeq(deviceCode: string): Promise<bigint> {
    const result = await this.prisma.capture_device_messages.aggregate({
      where: { device_code: deviceCode },
      _max: { seq: true },
    });
    return result._max.seq ?? 0n;
  }

  async listCommandsForSessions(
    sessionIds: readonly string[],
  ): Promise<SessionCommandRecord[]> {
    if (sessionIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.capture_device_messages.findMany({
      where: { kind: 'commands', session_id: { in: [...sessionIds] } },
      orderBy: { seq: 'asc' },
      select: { session_id: true, seq: true, payload: true, created_at: true },
    });
    return rows.map((row) => ({
      sessionId: row.session_id ?? '',
      seq: row.seq,
      payload: row.payload,
      createdAt: row.created_at,
    }));
  }

  async findCommandByRequestId(
    requestId: string,
  ): Promise<SessionCommandRecord | undefined> {
    const row = await this.prisma.capture_device_messages.findFirst({
      where: {
        kind: 'commands',
        session_id: { not: null },
        payload: { path: ['requestId'], equals: requestId },
      },
      orderBy: { seq: 'asc' },
      select: { session_id: true, seq: true, payload: true, created_at: true },
    });
    return row === null
      ? undefined
      : {
          sessionId: row.session_id ?? '',
          seq: row.seq,
          payload: row.payload,
          createdAt: row.created_at,
        };
  }

  async deleteCreatedBefore(cutoff: Date): Promise<number> {
    const result = await this.prisma.capture_device_messages.deleteMany({
      where: { created_at: { lt: cutoff } },
    });
    return result.count;
  }
}
