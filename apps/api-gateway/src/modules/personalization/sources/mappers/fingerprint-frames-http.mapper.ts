import type { ListFingerprintFramesResponse } from '@app/contracts';
import type { FingerprintFramesResponseDto } from '../dto/fingerprint-frames.response.dto';

export function toFingerprintFramesResponse(
  response: ListFingerprintFramesResponse,
): FingerprintFramesResponseDto {
  return {
    defaultShape: response.defaultShape,
    shapes: (response.shapes ?? []).map((shape) => ({
      code: shape.code,
      name: shape.name,
      description: shape.description,
      sampleSvg: shape.sampleSvg,
    })),
  };
}
