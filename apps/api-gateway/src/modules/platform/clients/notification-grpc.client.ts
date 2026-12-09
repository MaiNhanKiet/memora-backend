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
  type MarkOwnNotificationReadRequest,
  type OwnNotificationRequest,
  type RegisterOwnPushDeviceRequest,
  type UnregisterOwnPushDeviceRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const EXPERIENCE_NOTIFICATION_CLIENT = 'EXPERIENCE_NOTIFICATION_CLIENT';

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

  markRead(request: MarkOwnNotificationReadRequest) {
    return this.unary((metadata) =>
      this.service.markOwnNotificationRead(request, metadata),
    );
  }

  markAllRead(request: MarkAllOwnNotificationsReadRequest) {
    return this.unary((metadata) =>
      this.service.markAllOwnNotificationsRead(request, metadata),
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

  delete(request: OwnNotificationRequest) {
    return this.unary((metadata) =>
      this.service.deleteOwnNotification(request, metadata),
    );
  }

  registerDevice(request: RegisterOwnPushDeviceRequest) {
    return this.unary((metadata) =>
      this.service.registerOwnPushDevice(request, metadata),
    );
  }

  unregisterDevice(request: UnregisterOwnPushDeviceRequest) {
    return this.unary((metadata) =>
      this.service.unregisterOwnPushDevice(request, metadata),
    );
  }
}
