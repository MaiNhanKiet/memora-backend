import {
  Body,
  Controller,
  Get,
  Patch,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { IamGrpcClient } from '../../clients/iam-grpc.client';
import type { GatewayAuthenticatedPrincipal } from '../../auth/gateway-principal';
import { toPublicUserResponse } from '../../auth/mappers/auth-http.mapper';
import type { PublicUserResponseDto } from '../../auth/dto/response/public-user.response.dto';
import { UpdateMyProfileRequestDto } from '../dto/request/update-my-profile.request.dto';
import type { MyPermissionsResponseDto } from '../dto/response/my-permissions.response.dto';
import {
  ApiGetMeDocs,
  ApiGetMyPermissionsDocs,
  ApiPatchMeDocs,
} from '../docs/me.swagger';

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
    const { fullName, phone } = body;
    const result = await this.iam.updateMyProfile({
      accessCredential: requireCredential(principal),
      ...(fullName === undefined ? {} : { fullName }),
      ...(phone === undefined ? {} : phone ? { phone } : { clearPhone: true }),
    });
    return toPublicUserResponse(result.user);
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
