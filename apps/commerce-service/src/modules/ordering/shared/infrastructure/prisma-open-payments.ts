import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { OpenPayments } from '../application/open-payments.port';
import { newRequestCode } from '../domain/order-codes';

@Injectable()
export class PrismaOpenPayments implements OpenPayments {
  constructor(private readonly prisma: PrismaService) {}

  async isOpen(paymentId: string, requestCode: string): Promise<boolean> {
    const open = await this.prisma.payments.findFirst({
      where: {
        id: paymentId,
        status: 'PENDING',
        request_code: BigInt(requestCode),
      },
      select: { id: true },
    });
    return open !== null;
  }

  async renewCode(
    paymentId: string,
    requestCode: string,
    now: Date,
  ): Promise<string | undefined> {
    const next = newRequestCode(now);
    const { count } = await this.prisma.payments.updateMany({
      where: {
        id: paymentId,
        status: 'PENDING',
        request_code: BigInt(requestCode),
      },
      data: { request_code: BigInt(next) },
    });
    return count > 0 ? next : undefined;
  }
}
