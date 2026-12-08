import { Inject, Injectable } from '@nestjs/common';
import type {
  CreateProductionRouteVersionRequest,
  ProductionRouteVersion,
} from '@app/contracts';
import {
  PRODUCTION_ROUTE_CATALOG,
  PRODUCTION_ROUTE_REPOSITORY,
  type ProductionRouteCatalog,
  type ProductionRouteRepository,
} from './production-route.repository';
import {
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
      actorUserId,
      profileIds: [...new Set(bindings.map((b) => b.laserProcessProfileId))],
      verifyProfiles: (profiles, now) =>
        verifyBindingProfiles(steps, profiles, now),
    });
  }
}
