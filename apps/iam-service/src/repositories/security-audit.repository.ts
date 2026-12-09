import { Injectable } from '@nestjs/common';
import type { SecurityAuditEvent } from '../../generated/prisma/client';
import { PrismaService } from '../persistence/prisma/prisma.service';

/**
 * Legacy `iam.security_audit_events` (read only). Since plan platform-audit B4 new events go
 * to `platform.audit_logs` through the `platform-audit` queue; the table is no longer written
 * and is kept (not dropped) for the one-time backfill and the legacy RPC.
 */
@Injectable()
export class SecurityAuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPageByUserId(
    userId: string,
    skip: number,
    take: number,
  ): Promise<[SecurityAuditEvent[], number]> {
    return this.prisma.$transaction([
      this.prisma.securityAuditEvent.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
      }),
      this.prisma.securityAuditEvent.count({ where: { userId } }),
    ]);
  }
}
