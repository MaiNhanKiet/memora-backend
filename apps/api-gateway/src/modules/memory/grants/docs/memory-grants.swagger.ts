import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { MemoryPinResetChallengeDto } from '../../cards/dto/memory-card.dto';
import { MemoryUnlockResponseDto } from '../../contents/dto/memory-content.dto';
import {
  ClaimInvitationResponseDto,
  CreateAccessGrantResponseDto,
  GetMemoryBySessionResponseDto,
  ListAccessGrantsResponseDto,
  RedeemInvitationResponseDto,
  RevokeAccessGrantResponseDto,
} from '../dto/memory-grant.dto';

export function ApiCreateAccessGrantDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MEMOR-010] Mời người thân/bạn bè truy cập thẻ',
      description:
        'Chủ sở hữu thẻ tạo lời mời chia sẻ quyền xem Kỷ Ức Số qua Email. Hệ thống sinh mã token ngẫu nhiên bảo mật.',
    }),
    ApiParam({
      name: 'cardId',
      required: true,
      type: String,
      description: 'ID của Memory Card (UUID v4)',
    }),
    ApiSuccessResponse({
      type: CreateAccessGrantResponseDto,
      status: 201,
      description: 'Tạo lời mời truy cập thành công',
    }),
  );
}

export function ApiListAccessGrantsDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MEMOR-011] Xem danh sách người được chia sẻ quyền',
      description:
        'Chủ sở hữu xem danh sách các lời mời, trạng thái (PENDING, ACTIVE, REVOKED) và lịch sử truy cập.',
    }),
    ApiParam({
      name: 'cardId',
      required: true,
      type: String,
      description: 'ID của Memory Card (UUID v4)',
    }),
    ApiSuccessResponse({
      type: ListAccessGrantsResponseDto,
      status: 200,
      description: 'Danh sách quyền truy cập',
    }),
  );
}

export function ApiRevokeAccessGrantDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MEMOR-012] Thu hồi quyền truy cập của người thân',
      description:
        'Chủ sở hữu lập tức hủy bỏ quyền xem Kỷ Ức Số của một người đã được cấp trước đó.',
    }),
    ApiParam({
      name: 'cardId',
      required: true,
      type: String,
      description: 'ID của Memory Card (UUID v4)',
    }),
    ApiParam({
      name: 'grantId',
      required: true,
      type: String,
      description: 'ID của lượt cấp quyền (UUID v4)',
    }),
    ApiSuccessResponse({
      type: RevokeAccessGrantResponseDto,
      status: 200,
      description: 'Thu hồi quyền thành công',
    }),
  );
}

export function ApiRedeemInvitationDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[MEMOR-013] Đổi mã token lời mời lấy Web Session',
      description:
        'Người được mời kích hoạt liên kết hoặc nhập token để lấy phiên Web Session truy cập kỷ vật. Không bắt buộc đăng nhập tài khoản.',
    }),
    ApiSuccessResponse({
      type: RedeemInvitationResponseDto,
      status: 200,
      description: 'Đổi token thành công, phiên truy cập đã được kích hoạt',
    }),
  );
}

export function ApiGetMemoryBySessionDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[MEMOR-014] Xem nội dung Kỷ Ức Số qua Web Session',
      description:
        'Người được mời xem nội dung bằng phiên chia sẻ. Thẻ có PIN yêu cầu token mở khóa của phiên.',
    }),
    ApiParam({
      name: 'accessSessionId',
      required: true,
      type: String,
      description: 'Mã phiên truy cập (UUID v4)',
    }),
    ApiHeader({
      name: 'X-Memory-Unlock',
      required: false,
      description: 'Token mở khóa còn hạn nếu thẻ có PIN',
    }),
    ApiSuccessResponse({
      type: GetMemoryBySessionResponseDto,
      status: 200,
      description: 'Nội dung Kỷ Ức Số của thẻ',
    }),
  );
}

export function ApiRequestInvitationChallengeDocs() {
  return applyDecorators(
    ApiOperation({ summary: 'Gửi OTP đến đúng email trong lời mời Memory' }),
    ApiSuccessResponse({ type: MemoryPinResetChallengeDto, status: 202 }),
  );
}

export function ApiUnlockMemoryBySessionDocs() {
  return applyDecorators(
    ApiOperation({ summary: 'Người được mời mở khóa phiên chia sẻ bằng PIN' }),
    ApiSuccessResponse({ type: MemoryUnlockResponseDto }),
  );
}

const SHARED_CARD_PARAM = ApiParam({
  name: 'cardId',
  required: true,
  type: String,
  description: 'ID của Memory Card được chia sẻ (UUID v4)',
});

const SHARED_CARD_NOT_FOUND = ApiNotFoundResponse({
  description:
    'MEMORY_SHARED_CARD_NOT_FOUND: thẻ không được chia sẻ cho tài khoản này, quyền đã bị thu hồi hoặc thẻ không còn hoạt động.',
});

export function ApiClaimInvitationDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Gắn lời mời Kỷ Ức Số vào tài khoản (app)',
      description:
        'Khách hàng đã đăng nhập gắn lời mời vào tài khoản; thẻ hiện trong GET /memory/cards?includeShared=true với accessRole = SHARED. Email đã xác minh của tài khoản phải trùng email được mời. Gọi lại với cùng tài khoản trả kết quả cũ. Không cần OTP email; mỗi lần xem vẫn phải nhập PIN.',
    }),
    ApiSuccessResponse({
      type: ClaimInvitationResponseDto,
      status: 200,
      description: 'Lời mời đã gắn vào tài khoản (hoặc đã gắn trước đó)',
    }),
    ApiBadRequestResponse({
      description:
        'Mã lời mời trống, hoặc lời mời đã hết hạn ("Lời mời này đã hết hạn sử dụng").',
    }),
    ApiForbiddenResponse({
      description:
        'INVITATION_EMAIL_MISMATCH: email đã xác minh của tài khoản khác email được mời (hoặc tài khoản chưa xác minh email). INVITATION_OWNER_CANNOT_CLAIM: chủ thẻ không tự gắn thẻ của mình. Lời mời đã bị thu hồi, thẻ không còn hoạt động, hoặc lời mời không còn sử dụng được (thông điệp sẵn có của luồng lời mời). Thiếu quyền MEMORY_MANAGE_OWN.',
    }),
    ApiNotFoundResponse({
      description: 'Lời mời không tồn tại hoặc đã bị thu hồi',
    }),
    ApiConflictResponse({
      description:
        'INVITATION_ALREADY_CLAIMED: lời mời đã gắn vào một tài khoản khác.',
    }),
    ApiServiceUnavailableResponse({
      description: 'Không kiểm tra được email tài khoản (IAM không sẵn sàng)',
    }),
  );
}

export function ApiUnlockSharedCardDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Mở khóa thẻ được chia sẻ bằng PIN (app)',
      description:
        'Người được chia sẻ đã gắn thẻ vào tài khoản nhập PIN để nhận token mở khóa (15 phút). Dùng chung giới hạn nhập sai PIN của thẻ.',
    }),
    SHARED_CARD_PARAM,
    ApiSuccessResponse({ type: MemoryUnlockResponseDto }),
    ApiBadRequestResponse({
      description: 'PIN sai định dạng hoặc sai PIN (kèm số lần thử còn lại)',
    }),
    ApiForbiddenResponse({
      description: 'Thẻ đang bị tạm khóa do nhập sai PIN nhiều lần',
    }),
    SHARED_CARD_NOT_FOUND,
    ApiConflictResponse({ description: 'Thẻ không có PIN' }),
  );
}

export function ApiListSharedCardContentsDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Xem nội dung thẻ được chia sẻ (app)',
      description:
        'Người được chia sẻ đã gắn thẻ vào tài khoản xem nội dung. Thẻ có PIN yêu cầu token mở khóa từ POST /memory/shared-cards/{cardId}/unlock. Chủ thẻ thu hồi quyền thì lần gọi kế tiếp trả 404.',
    }),
    SHARED_CARD_PARAM,
    ApiHeader({
      name: 'X-Memory-Unlock',
      required: false,
      description: 'Token mở khóa còn hạn nếu thẻ có PIN',
    }),
    ApiSuccessResponse({
      type: GetMemoryBySessionResponseDto,
      status: 200,
      description: 'Nội dung Kỷ Ức Số của thẻ',
    }),
    ApiForbiddenResponse({
      description: 'MEMORY_UNLOCK_REQUIRED: thiếu hoặc sai token mở khóa',
    }),
    SHARED_CARD_NOT_FOUND,
  );
}
