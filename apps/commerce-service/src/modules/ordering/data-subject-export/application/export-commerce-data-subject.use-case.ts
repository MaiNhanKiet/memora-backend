import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  CommerceDataSubjectExport,
  ExportCommerceDataSubjectRequest,
} from '@app/contracts';
import {
  COMMERCE_DATA_SUBJECT_EXPORT_REPOSITORY,
  type CommerceDataSubjectExportRepository,
} from './data-subject-export.repository';

/**
 * DATA-01 (WP-C3): orders and payments of one customer identity, as one JSON document. Internal
 * system RPC called only by the Experience data-rights job after an Admin approved the request.
 */
@Injectable()
export class ExportCommerceDataSubjectUseCase {
  constructor(
    @Inject(COMMERCE_DATA_SUBJECT_EXPORT_REPOSITORY)
    private readonly repository: CommerceDataSubjectExportRepository,
  ) {}

  async execute(
    request: ExportCommerceDataSubjectRequest,
    now: Date = new Date(),
  ): Promise<CommerceDataSubjectExport> {
    const value = request?.customerIdentityId;
    if (typeof value !== 'string' || !isUUID(value))
      throw new BadRequestException('Invalid customer identity id');
    const customerIdentityId = value.toLowerCase();
    const records =
      await this.repository.readCustomerRecords(customerIdentityId);
    return {
      dataJson: JSON.stringify({
        generatedAt: now.toISOString(),
        customerIdentityId,
        orders: records.orders,
        payments: records.payments,
        ...(records.ordersTruncated || records.paymentsTruncated
          ? {
              truncated: {
                orders: records.ordersTruncated,
                payments: records.paymentsTruncated,
              },
            }
          : {}),
      }),
    };
  }
}
