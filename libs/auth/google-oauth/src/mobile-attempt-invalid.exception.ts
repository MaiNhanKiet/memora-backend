import { BadRequestException } from '@nestjs/common';

/** The mobile login attempt is unknown, expired or already used. */
export class GoogleOAuthMobileAttemptInvalidException extends BadRequestException {
  constructor() {
    super('Mobile login attempt is invalid');
  }
}
