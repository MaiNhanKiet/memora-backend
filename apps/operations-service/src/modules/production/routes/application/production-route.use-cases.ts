import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  CreateProductionRouteVersionRequest,
  ListProductionRouteVersionsRequest,
  ListProductionRouteVersionsResponse,
  ProductionRouteVersion,
} from '@app/contracts';
import {
  PRODUCTION_ROUTE_CATALOG,
  PRODUCTION_ROUTE_REPOSITORY,
  type ProductionRouteCatalog,
  type ProductionRouteRepository,
} from './production-route.repository';
import {
  PRODUCTION_ROUTE_INVALID,
  validateBindingsAgainstVariants,
  validateRouteHeader,
  validateRouteSteps,
  verifyBindingProfiles,
} from './production-route.validation';

@Injectable()
export class ProductionRouteUseCases {
  constructor(
    @Inject(PRODUCTION_ROUTE_REPOSITORY)
    private readonly routes: ProductionRouteRepository,
    @Inject(PRODUCTION_ROUTE_CATALOG)
    private readonly catalog: ProductionRouteCatalog,
  ) {}

  async createVersion(
    request: CreateProductionRouteVersionRequest,
    actorUserId: string,
  ): Promise<ProductionRouteVersion> {
    validateRouteHeader(request);
    const expectedActiveRouteId = parseExpectedActiveRouteId(
      request.expectedActiveRouteId,
    );
    const steps = validateRouteSteps(request.steps);
    const ringTemplateId = request.ringTemplateId.toLowerCase();
    await this.catalog.assertTemplateExists(request.actor, ringTemplateId);
    const bindings = steps.flatMap((step) => step.laserProfiles);
    if (bindings.length) {
      validateBindingsAgainstVariants(
        steps,
        await this.catalog.listVariants(ringTemplateId),
      );
    }
    return this.routes.createVersion({
      ringTemplateId,
      routeCode: request.routeCode,
      name: request.name.trim(),
      steps,
      expectedActiveRouteId,
      actorUserId,
      profileIds: [...new Set(bindings.map((b) => b.laserProcessProfileId))],
      verifyProfiles: (profiles, now) =>
        verifyBindingProfiles(steps, profiles, now),
    });
  }

  /** The ACTIVE route versions a Manager would replace for one ring template. */
  async listActiveVersions(
    request: ListProductionRouteVersionsRequest,
  ): Promise<ListProductionRouteVersionsResponse> {
    const { ringTemplateId, routeCode } = request;
    if (typeof ringTemplateId !== 'string' || !isUUID(ringTemplateId)) {
      throw new BadRequestException(
        `${PRODUCTION_ROUTE_INVALID}: ringTemplateId is invalid`,
      );
    }
    if (
      routeCode !== undefined &&
      (typeof routeCode !== 'string' || !ROUTE_CODE.test(routeCode))
    ) {
      throw new BadRequestException(
        `${PRODUCTION_ROUTE_INVALID}: routeCode is invalid`,
      );
    }
    return {
      routes: await this.routes.listActiveVersions(
        ringTemplateId.toLowerCase(),
        routeCode,
      ),
    };
  }
}

const ROUTE_CODE = /^[A-Z][A-Z0-9_]{0,59}$/;

function parseExpectedActiveRouteId(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !isUUID(value)) {
    throw new BadRequestException(
      `${PRODUCTION_ROUTE_INVALID}: expectedActiveRouteId is invalid`,
    );
  }
  return value.toLowerCase();
}
