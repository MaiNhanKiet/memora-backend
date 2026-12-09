import { Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { FailSafeQueueProducer } from './fail-safe-queue-producer';

const redis = {
  host: '127.0.0.1',
  port: 6379,
  password: 'queue-redis-password-ok',
  db: 2,
  cluster: false,
};

function fakeQueue(add: jest.Mock): Queue {
  return {
    add,
    on: jest.fn(),
    close: jest.fn().mockResolvedValue(undefined),
  } as unknown as Queue;
}

describe('FailSafeQueueProducer', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('opens the queue lazily and adds the job', async () => {
    const add = jest.fn().mockResolvedValue({ id: 'a' });
    const factory = jest.fn(() => fakeQueue(add));
    const producer = new FailSafeQueueProducer('platform-audit', redis, {
      factory,
    });
    expect(factory).not.toHaveBeenCalled();
    await producer.add('record', { x: 1 }, { jobId: 'a' });
    expect(factory).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith('record', { x: 1 }, { jobId: 'a' });
  });

  it('after a failure rejects fast, then reconnects with a new queue', async () => {
    let now = 1_000;
    const failing = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const working = jest.fn().mockResolvedValue({ id: 'b' });
    const factory = jest
      .fn()
      .mockReturnValueOnce(fakeQueue(failing))
      .mockReturnValueOnce(fakeQueue(working));
    const producer = new FailSafeQueueProducer('platform-audit', redis, {
      factory,
      retryAfterMs: 30_000,
      now: () => now,
    });

    await expect(producer.add('record', {}, {})).rejects.toThrow(
      'ECONNREFUSED',
    );
    now += 1_000;
    await expect(producer.add('record', {}, {})).rejects.toThrow('unavailable');
    expect(factory).toHaveBeenCalledTimes(1);
    now += 30_000;
    await producer.add('record', {}, {});
    expect(factory).toHaveBeenCalledTimes(2);
    expect(working).toHaveBeenCalledTimes(1);
  });

  it('times out an add that hangs', async () => {
    const hanging = jest.fn(() => new Promise(() => undefined));
    const producer = new FailSafeQueueProducer('platform-audit', redis, {
      factory: () => fakeQueue(hanging),
      addTimeoutMs: 20,
    });
    await expect(producer.add('record', {}, {})).rejects.toThrow('timed out');
  });
});
