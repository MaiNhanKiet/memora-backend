import { RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { AUTHORIZATION_METADATA } from '@app/auth';
import { AUTH_METADATA } from '@app/common';
import { AuthController } from './auth/controllers/auth.controller';
import { GoogleMobileAuthController } from './auth/controllers/google-mobile-auth.controller';
import { GoogleOAuthController } from './auth/controllers/google-oauth.controller';
import { GuestIdentityController } from './guest-identity/controllers/guest-identity.controller';
import { MeController } from './me/controllers/me.controller';
import { PermissionManagementController } from './permission-management/controllers/permission-management.controller';
import { RoleManagementController } from './role-management/controllers/role-management.controller';
import { UserManagementController } from './user-management/controllers/user-management.controller';

// Published as ESM only, which Jest cannot load; the routes do not depend on it.
jest.mock('@nestjs/passport', () => ({
  AuthGuard: () => class {},
  PassportStrategy: () => class {},
  PassportModule: class {},
}));

const CONTROLLERS: Type[] = [
  AuthController,
  GoogleOAuthController,
  GoogleMobileAuthController,
  GuestIdentityController,
  MeController,
  UserManagementController,
  RoleManagementController,
  PermissionManagementController,
];

/** `METHOD /path` and who may call it: public, user, or the required permissions. */
function routesOf(controller: Type): [string, string][] {
  const base = Reflect.getMetadata(PATH_METADATA, controller) as string;
  return Object.getOwnPropertyNames(controller.prototype).flatMap((name) => {
    const handler = Object.getOwnPropertyDescriptor(controller.prototype, name)
      ?.value as object;
    const method = Reflect.getMetadata(METHOD_METADATA, handler) as
      RequestMethod | undefined;
    if (method === undefined) return [];
    const path = Reflect.getMetadata(PATH_METADATA, handler) as string;
    const route = `${RequestMethod[method]} /${base}/${path}`
      .replace(/\/+/g, '/')
      .replace(/ \/$/, ' /')
      .replace(/(.)\/$/, '$1');
    return [[route, accessOf(handler)] as [string, string]];
  });
}

function accessOf(handler: object): string {
  if (Reflect.getMetadata(AUTH_METADATA.PUBLIC, handler) === true) {
    return 'public';
  }
  const all = Reflect.getMetadata(
    AUTHORIZATION_METADATA.PERMISSIONS,
    handler,
  ) as string[] | undefined;
  const any = Reflect.getMetadata(
    AUTHORIZATION_METADATA.PERMISSIONS_ANY,
    handler,
  ) as string[] | undefined;
  return all?.join(' AND ') ?? any?.join(' OR ') ?? 'user';
}

// docs/plans/active/iam-v3-auth.md section 2, and E1 and E2 of docs/plans/active/after-sales-v3.md.
describe('IAM routes', () => {
  it('are exactly the 39 approved APIs with their access rule', () => {
    expect(Object.fromEntries(CONTROLLERS.flatMap(routesOf))).toEqual({
      'POST /auth/register': 'public',
      'POST /auth/register/confirm': 'public',
      'POST /auth/register/resend': 'public',
      'POST /auth/login': 'public',
      'GET /auth/csrf': 'public',
      'POST /auth/refresh': 'public',
      'POST /auth/logout': 'public',
      'POST /auth/logout-all': 'user',
      'POST /auth/password/change': 'user',
      'POST /auth/password/forgot': 'public',
      'POST /auth/password/reset': 'public',
      'GET /auth/google': 'public',
      'GET /auth/google/callback': 'public',
      'POST /auth/google/mobile/start': 'public',
      'POST /auth/google/mobile/exchange': 'public',
      'POST /auth/google/link': 'user',
      'DELETE /auth/google/link': 'user',
      'POST /guest/sessions': 'public',
      'POST /guest/phone/verify': 'public',
      'POST /guest/email/code': 'public',
      'POST /guest/email/verify': 'public',
      'GET /me': 'user',
      'PATCH /me': 'user',
      'GET /me/permissions': 'user',
      'POST /me/phone/verify': 'user',
      'GET /admin/users': 'user.manage',
      'POST /admin/users': 'user.manage AND role.manage',
      'GET /admin/users/:userId': 'user.manage',
      'PATCH /admin/users/:userId': 'user.manage',
      'GET /admin/users/:userId/authorization': 'user.manage',
      'POST /admin/users/:userId/roles': 'role.manage',
      'DELETE /admin/users/:userId/roles/:roleCode': 'role.manage',
      'PATCH /admin/users/:userId/status': 'user.manage',
      'POST /admin/users/:userId/password/reset': 'user.manage',
      'GET /admin/roles': 'user.manage OR role.manage',
      'GET /admin/roles/:roleCode/permissions': 'role.manage',
      'POST /admin/roles/:roleCode/permissions': 'role.manage',
      'DELETE /admin/roles/:roleCode/permissions/:permissionCode':
        'role.manage',
      'GET /admin/permissions': 'role.manage',
    });
  });
});
