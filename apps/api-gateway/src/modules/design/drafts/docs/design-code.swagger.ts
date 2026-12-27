import { applyDecorators } from '@nestjs/common';
import {
  PreviewDesignCodeResponseDto,
  RedeemDesignCodeResponseDto,
} from '../dto/design-code.dto';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';

const bearer = ApiBearerAuth('bearer');
const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});
const notFound = (res: string) =>
  ApiResponse({
    status: 404,
    description: `${res} not found`,
  });

export function ApiPreviewDesignCode() {
  return applyDecorators(
    ApiOperation({
      summary: 'Preview a design code and calculate current pricing',
    }),
    ApiSuccessResponse({ type: PreviewDesignCodeResponseDto, status: 200 }),
    bearer,
    unauthorized,
    ApiResponse({
      status: 400,
      description: 'Invalid input or gemstone selection',
    }),
    notFound('Design code'),
    ApiResponse({
      status: 409,
      description:
        'The design configuration is unavailable, or DESIGN_CODE_CHANGED:<currentRevision> when expectedSourceRevision no longer matches the source design.',
    }),
    ApiResponse({ status: 429, description: 'Too many code attempts' }),
  );
}

export function ApiRedeemDesignCode() {
  return applyDecorators(
    ApiOperation({ summary: 'Copy a design into the receiving cart' }),
    ApiSuccessResponse({ type: RedeemDesignCodeResponseDto, status: 201 }),
    bearer,
    unauthorized,
    ApiResponse({
      status: 400,
      description: 'Invalid input or gemstone selection',
    }),
    notFound('Design code'),
    ApiResponse({
      status: 409,
      description: 'The design configuration is unavailable',
    }),
    ApiResponse({ status: 429, description: 'Too many code attempts' }),
  );
}
