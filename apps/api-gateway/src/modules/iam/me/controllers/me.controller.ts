import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { IamGrpcClient } from '../../clients/iam-grpc.client';
import { AuthRateLimit } from '../../auth/decorators/auth-rate-limit.decorator';
import type { GatewayAuthenticatedPrincipal } from '../../auth/gateway-principal';
import { toPublicUserResponse } from '../../auth/mappers/auth-http.mapper';
import type { PublicUserResponseDto } from '../../auth/dto/response/public-user.response.dto';
import { UpdateMyProfileRequestDto } from '../dto/request/update-my-profile.request.dto';
import { VerifyMyPhoneRequestDto } from '../dto/request/verify-my-phone.request.dto';
import type { MyPermissionsResponseDto } from '../dto/response/my-permissions.response.dto';
import type { VerifyMyPhoneResponseDto } from '../dto/response/verify-my-phone.response.dto';
import {
  ApiGetMeDocs,
  ApiGetMyPermissionsDocs,
  ApiPatchMeDocs,
  ApiVerifyMyPhoneDocs,
} from '../docs/me.swagger';
import { toVerifyMyPhoneResponse } from '../mappers/me-http.mapper';

@ApiTags('Me')
@Controller('me')
export class MeController {
  constructor(private readonly iam: IamGrpcClient) {}

  @Get('permissions')
  @ApiGetMyPermissionsDocs()
  async getMyPermissions(
    @CurrentUser() principal: GatewayAuthenticatedPrincipal | undefined,
  ): Promise<MyPermissionsResponseDto> {
    const { userId, status, roleCodes, permissionCodes } =
      await this.iam.getMyAuthorization(requireCredential(principal));
    return { userId, status, roleCodes, permissionCodes };
  }

  @Get()
  @ApiGetMeDocs()
  async getMe(
    @CurrentUser() principal: GatewayAuthenticatedPrincipal | undefined,
  ): Promise<PublicUserResponseDto> {
    const credential = requireCredential(principal);
    const result = await this.iam.getCurrentUser(credential);
    return toPublicUserResponse(result.user);
  }

  @Patch()
  @ApiPatchMeDocs()
  async updateMe(
    @CurrentUser() principal: GatewayAuthenticatedPrincipal | undefined,
    @Body() body: UpdateMyProfileRequestDto,
  ): Promise<PublicUserResponseDto> {
    const result = await this.iam.updateMyProfile(
      requireCredential(principal),
      body.fullName,
    );
    return toPublicUserResponse(result.user);
  }

  @Post('phone/verify')
  @AuthRateLimit(10, 15)
  @HttpCode(200)
  @ApiVerifyMyPhoneDocs()
  async verifyMyPhone(
    @CurrentUser() principal: GatewayAuthenticatedPrincipal | undefined,
    @Body() body: VerifyMyPhoneRequestDto,
  ): Promise<VerifyMyPhoneResponseDto> {
    return toVerifyMyPhoneResponse(
      await this.iam.verifyMyPhone({
        accessCredential: requireCredential(principal),
        firebaseIdToken: body.firebaseIdToken,
        mergeGuestData: body.mergeGuestData ?? false,
      }),
    );
  }
}

function requireCredential(
  principal: GatewayAuthenticatedPrincipal | undefined,
): string {
  if (principal === undefined) {
    throw new UnauthorizedException();
  }
  return principal.accessCredential;
}
