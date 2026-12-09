import type {
  ArCheck,
  ArWarning,
  DesignTransitionResponse,
  PlacementInput,
  PlacementView,
  StoredPlacement,
  ValidatePlacementResponse,
} from '@app/contracts';
import type {
  ArCheckResponseDto,
  ArWarningResponseDto,
  DesignTransitionResponseDto,
  PlacementRequestDto,
  PlacementResponseDto,
  StoredPlacementResponseDto,
  ValidatePlacementResponseDto,
} from '../dto/placement.dto';

/** Explicit pick: only the documented placement fields reach the RPC. */
export function toPlacementInput(body: PlacementRequestDto): PlacementInput {
  return {
    surfaceId: body.surfaceId,
    centerUMm: body.centerUMm,
    centerAngleDeg: body.centerAngleDeg,
    centerVMm: body.centerVMm,
    sizeMm: body.sizeMm,
    rotationDeg: body.rotationDeg,
    segmentStartMs: body.segmentStartMs,
    waveStyle: body.waveStyle,
  };
}

/** AR result fields shared by the placement and the Manager review responses. */
export function toArResponse(source: {
  arCheck?: ArCheck;
  arWarning?: ArWarning;
}): { arCheck?: ArCheckResponseDto; arWarning?: ArWarningResponseDto } {
  const { arCheck, arWarning } = source;
  return {
    ...(arCheck === undefined
      ? {}
      : {
          arCheck: {
            verdict: arCheck.verdict,
            label: arCheck.label,
            passed: arCheck.passed,
            total: arCheck.total,
            checkedAt: arCheck.checkedAt,
          },
        }),
    ...(arWarning === undefined
      ? {}
      : {
          arWarning: {
            verdict: arWarning.verdict,
            suggestion: arWarning.suggestion,
          },
        }),
  };
}

export function toStoredPlacementResponse(
  placement: StoredPlacement,
): StoredPlacementResponseDto {
  return {
    surfaceId: placement.surfaceId,
    surfaceType: placement.surfaceType,
    centerUMm: placement.centerUMm,
    centerAngleDeg: placement.centerAngleDeg,
    centerVMm: placement.centerVMm,
    sizeMm: placement.sizeMm,
    rotationDeg: placement.rotationDeg,
    segmentStartMs: placement.segmentStartMs,
    segmentEndMs: placement.segmentEndMs,
    waveStyle: placement.waveStyle,
    placementHash: placement.placementHash,
    updatedAt: placement.updatedAt,
    ...toArResponse(placement),
  };
}

export function toPlacementResponse(view: PlacementView): PlacementResponseDto {
  const constraints = view.constraints;
  const placement = view.placement;
  return {
    ringItemId: view.ringItemId,
    ringItemVersionId: view.ringItemVersionId,
    personalizationPackage: view.personalizationPackage,
    versionStatus: view.versionStatus,
    sourceId: view.sourceId,
    editable: view.editable,
    constraints: {
      surfaces: (constraints.surfaces ?? []).map((surface) => ({
        surfaceId: surface.surfaceId,
        surfaceType: surface.surfaceType,
      })),
      sizeMinMm: constraints.sizeMinMm,
      sizeMaxMm: constraints.sizeMaxMm,
      rotationMinDeg: constraints.rotationMinDeg,
      rotationMaxDeg: constraints.rotationMaxDeg,
      defaultPlacement:
        constraints.defaultPlacement === undefined
          ? undefined
          : {
              centerUMm: constraints.defaultPlacement.centerUMm,
              centerVMm: constraints.defaultPlacement.centerVMm,
              sizeMm: constraints.defaultPlacement.sizeMm,
              rotationDeg: constraints.defaultPlacement.rotationDeg,
            },
      mappingVersion: constraints.mappingVersion,
      constraintsHash: constraints.constraintsHash,
    },
    placement:
      placement === undefined
        ? undefined
        : toStoredPlacementResponse(placement),
    ...(view.preview === undefined
      ? {}
      : {
          preview: {
            svgUrl: view.preview.svgUrl,
            expiresInSeconds: view.preview.expiresInSeconds,
            ringItemVersionId: view.preview.ringItemVersionId,
            placementHash: view.preview.placementHash,
          },
        }),
    ...(view.previewUnavailableReason === undefined ||
    view.previewUnavailableReason === ''
      ? {}
      : { previewUnavailableReason: view.previewUnavailableReason }),
  };
}

export function toValidatePlacementResponse(
  response: ValidatePlacementResponse,
): ValidatePlacementResponseDto {
  return {
    valid: response.valid,
    violations: (response.violations ?? []).map((violation) => ({
      code: violation.code,
      message: violation.message,
    })),
    placementHash: response.placementHash,
  };
}

export function toDesignTransitionResponse(
  response: DesignTransitionResponse,
): DesignTransitionResponseDto {
  return {
    ringItemId: response.ringItemId,
    ringItemVersionId: response.ringItemVersionId,
    status: response.status,
  };
}
