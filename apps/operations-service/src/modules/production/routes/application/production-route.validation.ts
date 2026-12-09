import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { CreateProductionRouteVersionRequest } from '@app/contracts';
import type {
  RouteLaserProfileRow,
  TemplateVariantInfo,
  ValidatedRouteStep,
} from './production-route.repository';

export const PRODUCTION_ROUTE_INVALID = 'PRODUCTION_ROUTE_INVALID';
export const LASER_PROFILE_NOT_ACTIVE = 'LASER_PROFILE_NOT_ACTIVE';
export const LASER_PROFILE_NOT_FOUND = 'LASER_PROFILE_NOT_FOUND';

const CODE = /^[A-Z][A-Z0-9_]{0,59}$/;
const MACHINE = /^[a-zA-Z0-9_-]{1,80}$/;
const LASER_STEP = 'LASER_ENGRAVE';
const LASER_SKILL = 'LASER_ENGRAVING';

function invalid(detail: string): never {
  throw new BadRequestException(`${PRODUCTION_ROUTE_INVALID}: ${detail}`);
}

/**
 * Ring-independent structural check of route steps. Accepts exactly what
 * `resolveProductionSteps` reads from `steps_json` and returns the steps sorted by
 * sequence with the per-step `requiredPermission` filled in.
 */
export function validateRouteSteps(
  input: CreateProductionRouteVersionRequest['steps'],
): ValidatedRouteStep[] {
  if (!Array.isArray(input) || input.length < 2 || input.length > 100)
    invalid('a route needs between 2 and 100 steps');
  const steps = input
    .map((step): ValidatedRouteStep => {
      const code: unknown = step?.code;
      if (typeof code !== 'string' || !CODE.test(code))
        invalid('step code is invalid');
      if (
        (code.includes('LASER') || code.includes('ENGRAV')) &&
        code !== LASER_STEP
      )
        invalid(`step ${code} may not use laser or engraving in its code`);
      if (
        typeof step.name !== 'string' ||
        !step.name.trim() ||
        step.name.length > 150
      )
        invalid(`step ${code} name is invalid`);
      if (
        !Number.isInteger(step.sequenceNo) ||
        step.sequenceNo < 1 ||
        step.sequenceNo > 32767
      )
        invalid(`step ${code} sequenceNo is invalid`);
      if (
        step.instructions !== undefined &&
        (typeof step.instructions !== 'string' ||
          step.instructions.length > 4000)
      )
        invalid(`step ${code} instructions are invalid`);
      const skills = step.requiredSkills ?? [];
      if (!Array.isArray(skills) || skills.length > 20)
        invalid(`step ${code} requiredSkills are invalid`);
      for (const skill of skills) {
        if (
          typeof skill?.skillCode !== 'string' ||
          !CODE.test(skill.skillCode) ||
          !Number.isInteger(skill.minLevel) ||
          skill.minLevel < 1 ||
          skill.minLevel > 3
        )
          invalid(`step ${code} has an invalid skill requirement`);
      }
      if (new Set(skills.map((s) => s.skillCode)).size !== skills.length)
        invalid(`step ${code} repeats a skill`);
      const bindings = step.laserProfiles ?? [];
      if (code === LASER_STEP) {
        if (!bindings.length)
          invalid('LASER_ENGRAVE needs at least one laser binding');
        if (!skills.some((s) => s.skillCode === LASER_SKILL))
          invalid(`LASER_ENGRAVE requires skill ${LASER_SKILL}`);
        const keys = new Set<string>();
        for (const b of bindings) {
          if (
            !isUUID(b?.templateVariantId) ||
            !isUUID(b.materialId) ||
            !isUUID(b.laserProcessProfileId) ||
            (b.personalizationType !== 'FINGERPRINT' &&
              b.personalizationType !== 'SOUNDWAVE') ||
            typeof b.machineCode !== 'string' ||
            !MACHINE.test(b.machineCode) ||
            typeof b.depthMeasurementRequired !== 'boolean' ||
            typeof b.maximumSafeDepthMm !== 'number' ||
            !Number.isFinite(b.maximumSafeDepthMm) ||
            b.maximumSafeDepthMm <= 0
          )
            invalid('a laser binding is invalid');
          const key = `${b.templateVariantId.toLowerCase()}:${b.personalizationType}`;
          if (keys.has(key))
            invalid(
              'a variant and personalization type has two laser bindings',
            );
          keys.add(key);
        }
      } else if (bindings.length) {
        invalid(`step ${code} may not have laser bindings`);
      }
      return {
        code,
        name: step.name,
        sequenceNo: step.sequenceNo,
        ...(step.instructions !== undefined && {
          instructions: step.instructions,
        }),
        requiredSkills: skills.map(({ skillCode, minLevel }) => ({
          skillCode,
          minLevel,
        })),
        laserProfiles:
          code === LASER_STEP
            ? bindings.map((b) => ({
                templateVariantId: b.templateVariantId.toLowerCase(),
                materialId: b.materialId.toLowerCase(),
                personalizationType: b.personalizationType,
                machineCode: b.machineCode,
                laserProcessProfileId: b.laserProcessProfileId.toLowerCase(),
                depthMeasurementRequired: b.depthMeasurementRequired,
                maximumSafeDepthMm: b.maximumSafeDepthMm,
              }))
            : [],
        requiredPermission:
          code === LASER_STEP ? 'LASER_OPERATE' : 'PRODUCTION_STEP_EXECUTE',
      };
    })
    .sort((a, b) => a.sequenceNo - b.sequenceNo);
  if (
    new Set(steps.map((s) => s.sequenceNo)).size !== steps.length ||
    new Set(steps.map((s) => s.code)).size !== steps.length
  )
    invalid('steps repeat a code or a sequence number');
  if (steps[0].code !== 'PREPARE') invalid('the first step must be PREPARE');
  if (steps[steps.length - 1].code !== 'FINISHING')
    invalid('the last step must be FINISHING');
  return steps;
}

/** Bindings must name a variant of the template whose material matches. */
export function validateBindingsAgainstVariants(
  steps: ValidatedRouteStep[],
  variants: TemplateVariantInfo[],
): void {
  const byId = new Map(variants.map((v) => [v.id.toLowerCase(), v]));
  for (const step of steps) {
    for (const b of step.laserProfiles) {
      const variant = byId.get(b.templateVariantId);
      if (!variant)
        invalid(
          `variant ${b.templateVariantId} does not belong to the template`,
        );
      if (variant.materialId.toLowerCase() !== b.materialId)
        invalid(
          `binding material does not match variant ${b.templateVariantId}`,
        );
    }
  }
}

/** Runs inside the route transaction against the profiles read under the lock. */
export function verifyBindingProfiles(
  steps: ValidatedRouteStep[],
  profiles: RouteLaserProfileRow[],
  now: Date,
): void {
  const byId = new Map(profiles.map((p) => [p.id, p]));
  for (const step of steps) {
    for (const b of step.laserProfiles) {
      const p = byId.get(b.laserProcessProfileId);
      if (!p) throw new NotFoundException(LASER_PROFILE_NOT_FOUND);
      if (
        p.status !== 'ACTIVE' ||
        !p.approvedAt ||
        (p.effectiveFrom && p.effectiveFrom > now) ||
        (p.effectiveTo && p.effectiveTo <= now)
      )
        throw new ConflictException(LASER_PROFILE_NOT_ACTIVE);
      if (
        p.materialId !== b.materialId ||
        p.machineCode !== b.machineCode ||
        p.personalizationType !== b.personalizationType
      )
        throw new ConflictException(
          `${PRODUCTION_ROUTE_INVALID}: profile ${p.id} does not match the binding material, machine or type`,
        );
      if (p.expectedDepthMm > b.maximumSafeDepthMm)
        throw new ConflictException(
          `${PRODUCTION_ROUTE_INVALID}: profile ${p.id} depth exceeds the binding safe limit`,
        );
    }
  }
}

export function validateRouteHeader(
  request: CreateProductionRouteVersionRequest,
): void {
  if (
    typeof request.ringTemplateId !== 'string' ||
    !isUUID(request.ringTemplateId)
  )
    throw new BadRequestException('Invalid ring template id');
  if (typeof request.routeCode !== 'string' || !CODE.test(request.routeCode))
    throw new BadRequestException('Invalid route code');
  if (
    typeof request.name !== 'string' ||
    !request.name.trim() ||
    request.name.length > 150
  )
    throw new BadRequestException('Invalid route name');
}
