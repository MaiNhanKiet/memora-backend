import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { UserRepository } from '../../repositories/user.repository';
import { normalizeFullName } from '../auth/identity-input';
import { toPublicUser, type PublicUser } from './users.mapper';

@Injectable()
export class UsersService {
  constructor(private readonly users: UserRepository) {}

  async findById(id: string): Promise<PublicUser | null> {
    const user = await this.users.findById(id);
    return user === null ? null : toPublicUser(user);
  }

  /** The phone is not a profile field: it changes only through a phone proof. */
  async updateOwnProfile(
    userId: string,
    input: { fullName: string },
  ): Promise<PublicUser> {
    const fullName = normalizeFullName(input.fullName);
    try {
      return toPublicUser(await this.users.updateById(userId, { fullName }));
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('User not found');
      }
      throw error;
    }
  }
}
