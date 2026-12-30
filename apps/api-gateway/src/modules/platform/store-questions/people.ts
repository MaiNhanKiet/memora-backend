import { HttpException, Injectable } from '@nestjs/common';
import type { StoreQuestion } from '@app/contracts';
import { IamGrpcClient } from '../../iam/clients/iam-grpc.client';

export interface Person {
  readonly name: string;
  readonly phone?: string;
  readonly email?: string;
}

/** Who asked and who answered. They are shown without a name rather than not at all. */
@Injectable()
export class StoreQuestionPeople {
  constructor(private readonly iam: IamGrpcClient) {}

  /** By user id. One question for each person. */
  async of(
    ...questions: readonly StoreQuestion[]
  ): Promise<ReadonlyMap<string, Person>> {
    const ids = new Set(
      questions.flatMap(({ customerUserId, answeredByUserId }) =>
        answeredByUserId ? [customerUserId, answeredByUserId] : customerUserId,
      ),
    );
    const people = new Map<string, Person>();
    await Promise.all(
      [...ids].map(async (id) => {
        const person = await this.find(id);
        if (person) people.set(id, person);
      }),
    );
    return people;
  }

  private async find(userId: string): Promise<Person | undefined> {
    try {
      const { user } = await this.iam.getUserById(userId);
      return { name: user.fullName, phone: user.phone, email: user.email };
    } catch (error: unknown) {
      if (!(error instanceof HttpException)) throw error;
      return undefined;
    }
  }
}
