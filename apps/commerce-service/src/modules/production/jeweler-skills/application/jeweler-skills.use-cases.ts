import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import type {
  JewelerSkill,
  ListJewelerSkillsRequest,
  ListJewelerSkillsResponse,
  UpsertJewelerSkillRequest,
} from '@app/contracts';
import {
  JEWELER_SKILL_ELIGIBILITY,
  JEWELER_SKILLS_REPOSITORY,
  type JewelerSkillEligibility,
  type JewelerSkillRecord,
  type JewelerSkillsRepository,
} from './jeweler-skills.repository';

const SKILL_CODE = /^[A-Z][A-Z0-9_]{0,59}$/;

export function isEffectiveSkill(
  row: Pick<JewelerSkillRecord, 'active' | 'verified_at' | 'expires_at'>,
  now: Date,
): boolean {
  return (
    row.active &&
    row.verified_at !== null &&
    (row.expires_at === null || row.expires_at.getTime() > now.getTime())
  );
}

export function toJewelerSkill(
  row: JewelerSkillRecord,
  now: Date,
): JewelerSkill {
  return {
    skillId: row.id,
    jewelerId: row.jeweler_user_id,
    skillCode: row.skill_code,
    level: row.level,
    active: row.active,
    ...(row.verified_by_user_id && {
      verifiedByUserId: row.verified_by_user_id,
    }),
    ...(row.verified_at && { verifiedAt: row.verified_at.toISOString() }),
    ...(row.expires_at && { expiresAt: row.expires_at.toISOString() }),
    ...(row.notes !== null && { notes: row.notes }),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    effective: isEffectiveSkill(row, now),
  };
}

@Injectable()
export class JewelerSkillsUseCases {
  constructor(
    @Inject(JEWELER_SKILLS_REPOSITORY)
    private readonly skills: JewelerSkillsRepository,
    @Inject(JEWELER_SKILL_ELIGIBILITY)
    private readonly eligibility: JewelerSkillEligibility,
  ) {}

  async list(
    request: ListJewelerSkillsRequest,
  ): Promise<ListJewelerSkillsResponse> {
    const { jewelerId, skillCode, active, effectiveOnly, page, limit } =
      request;
    if (
      (jewelerId !== undefined && !isUUID(jewelerId)) ||
      (skillCode !== undefined && !SKILL_CODE.test(skillCode)) ||
      (active !== undefined && typeof active !== 'boolean') ||
      (effectiveOnly !== undefined && typeof effectiveOnly !== 'boolean') ||
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !Number.isSafeInteger((page - 1) * limit)
    ) {
      throw new BadRequestException('Invalid Jeweler skill filters');
    }
    const now = new Date();
    const { items, total } = await this.skills.list({
      jewelerId: jewelerId?.toLowerCase(),
      skillCode,
      active,
      effectiveOnly: effectiveOnly === true,
      now,
      page,
      limit,
    });
    return {
      items: items.map((row) => toJewelerSkill(row, now)),
      page,
      limit,
      total,
    };
  }

  async upsert(
    request: UpsertJewelerSkillRequest,
    actorId: string,
  ): Promise<JewelerSkill> {
    const now = new Date();
    const input = this.parseUpsert(request, now);
    if (!(await this.eligibility.canExecuteSteps(input.jewelerId))) {
      throw new NotFoundException('JEWELER_NOT_FOUND');
    }
    const row = await this.skills.upsert({ ...input, actorId, now });
    return toJewelerSkill(row, now);
  }

  private parseUpsert(request: UpsertJewelerSkillRequest, now: Date) {
    const { jewelerId, skillCode, level, active, expiresAt, notes } = request;
    const expected = request.expectedUpdatedAt;
    if (
      typeof jewelerId !== 'string' ||
      !isUUID(jewelerId) ||
      typeof skillCode !== 'string' ||
      !SKILL_CODE.test(skillCode) ||
      !Number.isInteger(level) ||
      level < 1 ||
      level > 3 ||
      (active !== undefined && typeof active !== 'boolean') ||
      (notes !== undefined &&
        (typeof notes !== 'string' || notes.length > 2000))
    ) {
      throw new BadRequestException('Invalid Jeweler skill');
    }
    let expiresAtDate: Date | null = null;
    if (expiresAt !== undefined) {
      if (
        typeof expiresAt !== 'string' ||
        !isISO8601(expiresAt, { strict: true })
      ) {
        throw new BadRequestException('Invalid Jeweler skill expiry');
      }
      expiresAtDate = new Date(expiresAt);
      if (
        Number.isNaN(expiresAtDate.getTime()) ||
        expiresAtDate.getTime() <= now.getTime()
      ) {
        throw new BadRequestException(
          'Jeweler skill expiry must be in the future',
        );
      }
    }
    let expectedUpdatedAt: Date | undefined;
    if (expected !== undefined) {
      if (
        typeof expected !== 'string' ||
        !isISO8601(expected, { strict: true })
      ) {
        throw new BadRequestException('Invalid expectedUpdatedAt');
      }
      expectedUpdatedAt = new Date(expected);
    }
    return {
      jewelerId: jewelerId.toLowerCase(),
      skillCode,
      level,
      active: active ?? true,
      expiresAt: expiresAtDate,
      notes: notes ?? null,
      expectedUpdatedAt,
    };
  }
}
