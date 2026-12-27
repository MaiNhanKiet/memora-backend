import { Injectable, NotFoundException } from '@nestjs/common';
import type { DataSubjectProfileExport } from '@app/contracts';
import type { User } from '../../../generated/prisma/client';
import { UserRepository } from '../../repositories/user.repository';

function iso(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

/**
 * DATA-01 (WP-C3): read-only profile export of one user (guest or account), called only by the
 * Experience data-rights job after an Admin approved the request. Never exports the password
 * hash, the Google subject or any token.
 */
export function buildDataSubjectProfileExport(
  user: User,
  now: Date,
): DataSubjectProfileExport {
  const data = {
    generatedAt: now.toISOString(),
    user: {
      id: user.id,
      accountType: user.accountType,
      fullName: user.fullName,
      email: user.email,
      emailVerifiedAt: iso(user.emailVerifiedAt),
      phone: user.phone,
      phoneVerifiedAt: iso(user.phoneVerifiedAt),
      hasPassword: user.passwordHash !== null,
      googleLinked: user.googleSub !== null,
      status: user.status,
      termsVersion: user.termsVersion,
      termsAcceptedAt: iso(user.termsAcceptedAt),
      lastLoginAt: iso(user.lastLoginAt),
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    },
  };
  return {
    dataJson: JSON.stringify(data),
    ...(user.email !== null &&
      user.emailVerifiedAt !== null && { verifiedEmail: user.email }),
  };
}

@Injectable()
export class DataSubjectExportService {
  constructor(private readonly users: UserRepository) {}

  async exportProfile(userId: string): Promise<DataSubjectProfileExport> {
    const user = await this.users.findById(userId);
    if (user === null) {
      throw new NotFoundException('User not found');
    }
    return buildDataSubjectProfileExport(user, new Date());
  }
}
