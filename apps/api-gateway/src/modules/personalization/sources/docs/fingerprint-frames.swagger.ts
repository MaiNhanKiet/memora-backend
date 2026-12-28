import { applyDecorators } from '@nestjs/common';
import { ApiOperation, ApiServiceUnavailableResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { FingerprintFramesResponseDto } from '../dto/fingerprint-frames.response.dto';

export function ApiListFingerprintFramesDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-036] List the fingerprint frames (public)',
      description:
        'No authentication. The frames (NATURAL, CIRCLE, HEART, SQUARE) come from the processing worker and are cached by Commerce for 10 minutes. Send the chosen code as `style` of a FINGERPRINT engraving of a design; without one it is NATURAL.',
    }),
    ApiSuccessResponse({
      type: FingerprintFramesResponseDto,
      description: 'Available frames',
    }),
    ApiServiceUnavailableResponse({
      description:
        'The processing worker is unavailable and no cached list exists (PROCESSING_WORKER_UNAVAILABLE)',
    }),
  );
}
