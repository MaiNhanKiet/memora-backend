import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  InitiateMediaUploadResponseDto,
  ListCardContentsResponseDto,
  MemoryUnlockResponseDto,
  UpdateCardContentsResponseDto,
} from '../dto/memory-content.dto';

export function ApiListCardContentsDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MEMOR-007] Danh sách nội dung Ký Ức Số',
      description:
        'Chủ thẻ xem nội dung. Thẻ có PIN yêu cầu token từ POST contents/unlock.',
    }),
    ApiParam({
      name: 'cardId',
      required: true,
      type: String,
      description: 'ID của Memory Card (UUID v4)',
    }),
    ApiHeader({
      name: 'X-Memory-Unlock',
      required: false,
      description: 'Token mở khóa còn hạn nếu thẻ có PIN',
    }),
    ApiSuccessResponse({
      type: ListCardContentsResponseDto,
      status: 200,
      description: 'Danh sách nội dung kỷ niệm của thẻ',
    }),
  );
}

export function ApiUnlockCardContentsDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Chủ thẻ mở khóa nội dung bằng PIN',
    }),
    ApiSuccessResponse({ type: MemoryUnlockResponseDto }),
  );
}

export function ApiUpdateCardContentsDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MEMOR-008] Cập nhật toàn bộ nội dung Ký Ức Số',
      description:
        'Chủ sở hữu thêm mới, chỉnh sửa, hoặc sắp xếp lại thứ tự các kỷ niệm (Text, Image, Video, Audio). Tối đa 50 mục (400 MEMORY_CONTENT_LIMIT_EXCEEDED). layoutJson phải là JSON object, tối đa 8 KB (400 MEMORY_LAYOUT_INVALID). Mục có assetKey mới hoặc đổi: loại file đã upload (image/, audio/, video/) phải khớp contentType (400 MEMORY_MEDIA_TYPE_MISMATCH); mục giữ nguyên assetKey không bị kiểm lại. MK-05: khi thẻ có template, mục TEXT có layoutJson.field trùng một field của template (sampleSections có maxLength) không được dài quá maxLength, đếm theo ký tự sau khi chuẩn hoá NFC (400 MEMORY_FIELD_TOO_LONG:<field>); field template không có thì không kiểm.',
    }),
    ApiParam({
      name: 'cardId',
      required: true,
      type: String,
      description: 'ID của Memory Card (UUID v4)',
    }),
    ApiSuccessResponse({
      type: UpdateCardContentsResponseDto,
      status: 200,
      description: 'Cập nhật nội dung thành công',
    }),
  );
}

export function ApiInitiateMediaUploadDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MEMOR-009] Khởi tạo upload file kỷ niệm lên S3',
      description:
        'Chủ sở hữu yêu cầu lấy Presigned PUT URL để tải trực tiếp ảnh/video/audio dung lượng tối đa 100MB lên Garage Object Storage. contentType cho phép: image/jpeg, image/png, image/webp, image/heic, audio/mpeg, audio/mp4, audio/aac, audio/wav, video/mp4, video/quicktime; khác thì 400 MEMORY_MEDIA_TYPE_NOT_ALLOWED. PUT file với đúng Content-Type đã khai báo (URL được ký kèm Content-Type).',
    }),
    ApiParam({
      name: 'cardId',
      required: true,
      type: String,
      description: 'ID của Memory Card (UUID v4)',
    }),
    ApiSuccessResponse({
      type: InitiateMediaUploadResponseDto,
      status: 200,
      description: 'Khởi tạo upload URL thành công',
    }),
  );
}
