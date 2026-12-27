import type { AuthenticationService } from '../../application/auth/authentication.service';
import type { AuthorizationService } from '../../application/authorization/authorization.service';
import { AuthorizationGrpcController } from './authorization.grpc.controller';

// Plan iam-v3-auth section 6: other services still read `customerIdentityId`.
describe('AuthorizationGrpcController.validateAccessToken', () => {
  const userId = '11111111-1111-4111-8111-111111111111';

  function validate(roleCodes: string[]) {
    const controller = new AuthorizationGrpcController(
      {
        verifyAccessToken: () =>
          Promise.resolve({
            user: { id: userId },
            authorization: { roleCodes },
            claims: { jti: 'jti-1' },
          }),
      } as unknown as AuthenticationService,
      {} as AuthorizationService,
    );
    return controller.validateAccessToken({ accessCredential: 'token' });
  }

  it('fills customerIdentityId with the user id of a customer', async () => {
    await expect(validate(['CUSTOMER', 'MANAGER'])).resolves.toEqual({
      userId,
      tokenId: 'jti-1',
      emailVerified: true,
      customerIdentityId: userId,
    });
  });

  it('leaves it out for staff', async () => {
    await expect(validate(['MANAGER'])).resolves.toEqual({
      userId,
      tokenId: 'jti-1',
      emailVerified: true,
    });
  });
});
