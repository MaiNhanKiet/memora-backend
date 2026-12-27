import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { ListAuditLogsResponseDto } from '../dto';

export function ApiListAuditLogsDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[PLATF-017] Nhật ký các việc quan trọng',
      description:
        'Cần quyền `audit.read`. Mới nhất trước. Nhật ký chỉ ghi thêm: không ai sửa hay xoá được. Chỉ ghi việc quan trọng (đăng nhập, mật khẩu, trạng thái tài khoản, vai trò, quyền, cài đặt...), không ghi mọi yêu cầu.',
    }),
    ApiSuccessResponse({ type: ListAuditLogsResponseDto }),
    ApiBadRequestResponse({ description: 'Bộ lọc không hợp lệ' }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse(),
  );
}
