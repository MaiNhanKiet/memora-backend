import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { UserRepository } from '../../repositories/user.repository';
import { normalizeFullName, normalizePhone } from '../auth/identity-input';
import { toPublicUser, type PublicUser } from './users.mapper';

@Injectable()
export class UsersService {
  constructor(private readonly users: UserRepository) {}

  async findById(id: string): Promise<PublicUser | null> {
    const user = await this.users.findById(id);
    return user === null ? null : toPublicUser(user);
  }

  /** Only what is given changes; `phone: null` removes it. The phone is contact data, never proven. */
  async updateOwnProfile(
    userId: string,
    input: { fullName?: string; phone?: string | null },
  ): Promise<PublicUser> {
    if (input.fullName === undefined && input.phone === undefined) {
      throw new BadRequestException('fullName or phone is required');
    }
    const data: Prisma.UserUncheckedUpdateInput = {};
    if (input.fullName !== undefined) {
      data.fullName = normalizeFullName(input.fullName);
    }
    if (input.phone !== undefined) {
      data.phone = input.phone === null ? null : normalizePhone(input.phone);
      data.phoneVerifiedAt = null;
    }
    try {
      return toPublicUser(await this.users.updateById(userId, data));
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
