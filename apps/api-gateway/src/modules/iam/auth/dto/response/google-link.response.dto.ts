import { ApiPropertyOptional } from '@nestjs/swagger';
import { PublicUserResponseDto } from './public-user.response.dto';

export class GoogleLinkResponseDto {
  @ApiPropertyOptional({
    description:
      'Returned when the body contains password. Open this URL in the browser.',
    example: 'https://accounts.google.com/o/oauth2/v2/auth?state=example',
  })
  authorizationUrl?: string;

  @ApiPropertyOptional({
    description:
      'Returned with authorizationUrl. The OAuth state value, so a BFF can correlate the Google callback; it is single use and expires with the sign-in window. The PKCE verifier is never returned.',
    example: 'qX3k...state',
  })
  state?: string;

  @ApiPropertyOptional({
    type: PublicUserResponseDto,
    description:
      'Returned when the body contains confirmationId and linking has completed.',
  })
  user?: PublicUserResponseDto;
}
