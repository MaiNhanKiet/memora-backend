import { Injectable, NotFoundException } from '@nestjs/common';
import type { DataSubjectProfileExport } from '@app/contracts';
import type { CustomerIdentity, User } from '../../../generated/prisma/client';
import { CustomerIdentityRepository } from '../../repositories/customer-identity.repository';
import { UserRepository } from '../../repositories/user.repository';

function iso(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

/**
 * DATA-01 (WP-C3): read-only profile export of one customer identity, called only by the
 * Experience data-rights job after an Admin approved the request. Never exports the password
 * hash, the Google subject or any token.
 */
export function buildDataSubjectProfileExport(
  identity: CustomerIdentity,
  account: User | null,
  now: Date,
): DataSubjectProfileExport {
  const data = {
    generatedAt: now.toISOString(),
    customerIdentity: {
      id: identity.id,
      displayName: identity.displayName,
      contactEmail: identity.contactEmail,
      contactPhone: identity.contactPhone,
      emailVerifiedAt: iso(identity.emailVerifiedAt),
      phoneVerifiedAt: iso(identity.phoneVerifiedAt),
      accountLinkedAt: iso(identity.accountLinkedAt),
      isPrimaryForUser: identity.isPrimaryForUser,
      status: identity.status,
      createdAt: identity.createdAt.toISOString(),
      updatedAt: identity.updatedAt.toISOString(),
    },
    ...(account !== null && {
      account: {
        id: account.id,
        email: account.email,
        fullName: account.fullName,
        phone: account.phone,
        authProvider: account.authProvider,
        googleLinked: account.googleSub !== null,
        emailVerifiedAt: iso(account.emailVerifiedAt),
        status: account.status,
        termsVersion: account.termsVersion,
        termsAcceptedAt: iso(account.termsAcceptedAt),
        lastLoginAt: iso(account.lastLoginAt),
        createdAt: account.createdAt.toISOString(),
      },
    }),
  };
  const verifiedEmail =
    account !== null && account.emailVerifiedAt !== null
      ? account.email
      : identity.emailVerifiedAt !== null
        ? identity.contactEmail
        : undefined;
  return {
    dataJson: JSON.stringify(data),
    ...(verifiedEmail !== undefined && { verifiedEmail }),
  };
}

@Injectable()
export class DataSubjectExportService {
  constructor(
    private readonly identities: CustomerIdentityRepository,
    private readonly users: UserRepository,
  ) {}

  async exportProfile(
    customerIdentityId: string,
  ): Promise<DataSubjectProfileExport> {
    const identity = await this.identities.findById(customerIdentityId);
    if (identity === null) {
      throw new NotFoundException('Customer identity not found');
    }
    const account =
      identity.userId === null
        ? null
        : await this.users.findById(identity.userId);
    return buildDataSubjectProfileExport(identity, account, new Date());
  }
}
