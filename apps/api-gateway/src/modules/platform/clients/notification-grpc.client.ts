import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  EXPERIENCE_PACKAGE,
  PLATFORM_NOTIFICATION_SERVICE_NAME,
  type CountOwnUnreadNotificationsRequest,
  type InAppNotificationClient,
  type ListOwnNotificationsRequest,
  type MarkAllOwnNotificationsReadRequest,
  type OwnNotificationRequest,
  type SendTestNotificationRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const EXPERIENCE_NOTIFICATION_CLIENT = 'EXPERIENCE_NOTIFICATION_CLIENT';
/** Experience waits for IAM (3.5 s) and Resend (10 s) before it answers. */
const TEST_NOTIFICATION_TIMEOUT_MS = 15_000;

export function experienceNotificationClientOptions() {
  return domainGrpcClientOptions({
    name: EXPERIENCE_NOTIFICATION_CLIENT,
    urlConfigKey: 'apiGateway.experienceGrpcUrl',
    protoPackage: EXPERIENCE_PACKAGE,
    protoFile: 'experience/v1/notification.proto',
    optional: true,
  });
}

@Injectable()
export class NotificationGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: InAppNotificationClient;

  constructor(
    config: ConfigService,
    @Inject(EXPERIENCE_NOTIFICATION_CLIENT) private readonly grpc: ClientGrpc,
  ) {
    super(config, 'apiGateway.experienceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit() {
    this.service = this.grpc.getService<InAppNotificationClient>(
      PLATFORM_NOTIFICATION_SERVICE_NAME,
    );
  }

  list(request: ListOwnNotificationsRequest) {
    return this.unary((metadata) =>
      this.service.listOwnNotifications(request, metadata),
    );
  }

  markRead(request: OwnNotificationRequest) {
    return this.unary((metadata) =>
      this.service.markOwnNotificationRead(request, metadata),
    );
  }

  markAllRead(request: MarkAllOwnNotificationsReadRequest) {
    return this.unary((metadata) =>
      this.service.markAllOwnNotificationsRead(request, metadata),
    );
  }

  sendTest(request: SendTestNotificationRequest) {
    return this.unary(
      (metadata) => this.service.sendTestNotification(request, metadata),
      TEST_NOTIFICATION_TIMEOUT_MS,
    );
  }

  get(request: OwnNotificationRequest) {
    return this.unary((metadata) =>
      this.service.getOwnNotification(request, metadata),
    );
  }

  countUnread(request: CountOwnUnreadNotificationsRequest) {
    return this.unary((metadata) =>
      this.service.countOwnUnreadNotifications(request, metadata),
    );
  }

  markUnread(request: OwnNotificationRequest) {
    return this.unary((metadata) =>
      this.service.markOwnNotificationUnread(request, metadata),
    );
  }
}
