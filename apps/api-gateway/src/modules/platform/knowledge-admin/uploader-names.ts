import { HttpException, Injectable } from '@nestjs/common';
import type { KnowledgeDocument } from '@app/contracts';
import { IamGrpcClient } from '../../iam/clients/iam-grpc.client';

/** Who added documents. They are shown without a name rather than not at all. */
@Injectable()
export class UploaderNames {
  constructor(private readonly iam: IamGrpcClient) {}

  /** Full names by user id. One question for each person, and only a few people add documents. */
  async of(
    ...documents: readonly KnowledgeDocument[]
  ): Promise<Map<string, string>> {
    const ids = new Set(documents.map((item) => item.uploadedByUserId));
    const names = await Promise.all(
      [...ids].map(async (id) => [id, await this.nameOf(id)] as const),
    );
    return new Map(names.filter(isKnown));
  }

  private async nameOf(userId: string): Promise<string | undefined> {
    try {
      return (await this.iam.getUserById(userId)).user.fullName;
    } catch (error: unknown) {
      if (!(error instanceof HttpException)) throw error;
      return undefined;
    }
  }
}

function isKnown(
  entry: readonly [string, string | undefined],
): entry is readonly [string, string] {
  return entry[1] !== undefined;
}
