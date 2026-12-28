import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { MemoryUnlockResponseDto } from '../../contents/dto/memory-content.dto';
import { GetMemoryBySessionResponseDto } from '../../grants/dto/memory-grant.dto';
import { MemoryArScanResponseDto } from '../dto/memory-ar-scan.dto';

const SCAN_TOKEN = ApiParam({
  name: 'scanToken',
  required: true,
  type: String,
  description:
    'Scan session token from POST /memory/ar-scan (64 hex, 15 minutes)',
});

export function ApiScanMemoryArDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Quét AR một chiếc nhẫn (công khai)',
      description:
        'Không cần đăng nhập. Gửi một khung hình camera (multipart `frame`, JPEG/PNG, tối đa 3 MB). Khung hình được so với hình khắc (vân tay/sóng âm) của mọi thẻ Kỷ Ức Số đang ACTIVE có mẫu AR và có PIN; thẻ không có PIN không bao giờ được quét. Khớp thì trả `scanToken` (15 phút) và `quad` (4 góc hình khắc để vẽ khung); nội dung chỉ mở sau khi nhập đúng PIN (khóa 15 phút sau 5 lần sai). Khung hình không được lưu. Giới hạn 90 lần/phút mỗi IP (gửi tối đa một request đang chạy, khoảng 1 khung/giây; 429 kèm Retry-After). Cache-Control: private, no-store.',
    }),
    ApiConsumes('multipart/form-data'),
    ApiBody({
      schema: {
        type: 'object',
        required: ['frame'],
        properties: { frame: { type: 'string', format: 'binary' } },
      },
    }),
    ApiBadRequestResponse({
      description:
        'AR_FRAME_INVALID (thiếu file hoặc không phải JPEG/PNG), AR_FRAME_TOO_LARGE, AR_FRAME_UNREADABLE',
    }),
    ApiTooManyRequestsResponse({
      description: 'Quá 90 lần quét/phút; header Retry-After (giây)',
    }),
    ApiServiceUnavailableResponse({
      description: 'AR_SCAN_UNAVAILABLE (AR worker không trả lời)',
    }),
    ApiSuccessResponse({
      type: MemoryArScanResponseDto,
      status: 200,
      description: 'Kết quả quét (matched=false khi không nhận ra nhẫn)',
    }),
  );
}

export function ApiUnlockMemoryByArScanDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Mở khóa thẻ vừa quét bằng PIN',
      description:
        'Không cần đăng nhập. Đúng PIN trả `unlockToken` (15 phút, gắn với phiên quét này) để gửi qua header X-Memory-Unlock. Sai PIN 5 lần khóa thẻ 15 phút (dùng chung bộ đếm với mọi cách mở khác).',
    }),
    SCAN_TOKEN,
    ApiBadRequestResponse({ description: 'PIN không đúng định dạng' }),
    ApiForbiddenResponse({ description: 'Sai PIN / thẻ đang bị khóa' }),
    ApiNotFoundResponse({
      description:
        'AR_SCAN_SESSION_NOT_FOUND (phiên hết hạn hoặc thẻ không còn hoạt động)',
    }),
    ApiTooManyRequestsResponse({ description: 'Quá 10 lần/phút' }),
    ApiSuccessResponse({ type: MemoryUnlockResponseDto, status: 200 }),
  );
}

export function ApiGetMemoryByArScanDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Xem nội dung thẻ vừa quét',
      description:
        'Không cần đăng nhập. Cần `X-Memory-Unlock` lấy từ bước mở khóa của cùng phiên quét. Trả nội dung, mẫu giao diện và (nếu có) URL mẫu AR để vẽ lớp AR.',
    }),
    SCAN_TOKEN,
    ApiHeader({
      name: 'X-Memory-Unlock',
      required: true,
      description: 'Token mở khóa của phiên quét',
    }),
    ApiForbiddenResponse({ description: 'MEMORY_UNLOCK_REQUIRED' }),
    ApiNotFoundResponse({ description: 'AR_SCAN_SESSION_NOT_FOUND' }),
    ApiSuccessResponse({
      type: GetMemoryBySessionResponseDto,
      status: 200,
      description: 'Nội dung Kỷ Ức Số của thẻ',
    }),
  );
}
