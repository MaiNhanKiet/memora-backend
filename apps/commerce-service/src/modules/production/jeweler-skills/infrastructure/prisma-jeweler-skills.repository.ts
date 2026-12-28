import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  JewelerSkillListQuery,
  JewelerSkillRecord,
  JewelerSkillsRepository,
  JewelerSkillUpsertInput,
} from '../application/jeweler-skills.repository';

const CHANGED = 'JEWELER_SKILL_CHANGED';

@Injectable()
export class PrismaJewelerSkillsRepository implements JewelerSkillsRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async list(query: JewelerSkillListQuery) {
    const where: Prisma.jeweler_skillsWhereInput = {
      ...(query.jewelerId && { jeweler_user_id: query.jewelerId }),
      ...(query.skillCode && { skill_code: query.skillCode }),
      ...(query.active !== undefined && { active: query.active }),
      ...(query.effectiveOnly && {
        active: true,
        verified_at: { not: null },
        OR: [{ expires_at: null }, { expires_at: { gt: query.now } }],
      }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.jeweler_skills.findMany({
        where,
        orderBy: [{ jeweler_user_id: 'asc' }, { skill_code: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.jeweler_skills.count({ where }),
    ]);
    return { items, total };
  }

  async upsert(input: JewelerSkillUpsertInput): Promise<JewelerSkillRecord> {
    const data = {
      level: input.level,
      active: input.active,
      expires_at: input.expiresAt,
      notes: input.notes,
      verified_by_user_id: input.actorId,
      verified_at: input.now,
      updated_at: input.now,
    };
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (input.expectedUpdatedAt) {
          const existing = await tx.jeweler_skills.findUnique({
            where: {
              jeweler_user_id_skill_code: {
                jeweler_user_id: input.jewelerId,
                skill_code: input.skillCode,
              },
            },
          });
          if (!existing) {
            throw new ConflictException(CHANGED);
          }
          // Conditional write: only the caller holding the current revision wins. The column keeps
          // microseconds while clients echo milliseconds, so match the whole millisecond.
          const expectedMs = input.expectedUpdatedAt.getTime();
          const updated = await tx.jeweler_skills.updateMany({
            where: {
              id: existing.id,
              updated_at: {
                gte: new Date(expectedMs),
                lt: new Date(expectedMs + 1),
              },
            },
            data,
          });
          if (updated.count !== 1) {
            throw new ConflictException(CHANGED);
          }
          return tx.jeweler_skills.findUniqueOrThrow({
            where: { id: existing.id },
          });
        }
        // Without expectedUpdatedAt the call may only create. An existing skill
        // (also one created concurrently) raises P2002, mapped to the conflict below.
        return tx.jeweler_skills.create({
          data: {
            ...data,
            jeweler_user_id: input.jewelerId,
            skill_code: input.skillCode,
            created_at: input.now,
          },
        });
      });
    } catch (cause: unknown) {
      if (
        cause instanceof Prisma.PrismaClientKnownRequestError &&
        cause.code === 'P2002'
      ) {
        throw new ConflictException(CHANGED, { cause });
      }
      throw cause;
    }
  }
}
