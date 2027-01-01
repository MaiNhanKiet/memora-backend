import { ApiProperty } from '@nestjs/swagger';

export class CurrentPoliciesResponseDto {
  @ApiProperty({
    example: 'v1',
    description:
      'Consent policy version in force. Send it as consentVersion in `POST /engraving-sources`.',
  })
  consentPolicyVersion!: string;

  @ApiProperty({
    example: 'v1',
    description:
      'Privacy notice version in force. Send it as preP1Acknowledgement.noticeVersion at checkout.',
  })
  privacyNoticeVersion!: string;
}
