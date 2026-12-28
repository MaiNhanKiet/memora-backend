import type { Prisma } from '../../../generated/prisma/client';
import type { PrismaService } from '../../persistence/prisma/prisma.service';

/** The V3 client, or the transaction the caller already opened. */
export type V3Client = PrismaService | Prisma.TransactionClient;
