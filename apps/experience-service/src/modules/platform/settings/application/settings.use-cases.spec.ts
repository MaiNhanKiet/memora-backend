import {
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SETTINGS, SETTING_KEYS } from '@app/contracts';
import { ANONYMOUS_ACTOR, runWithCorrelation, setClientIp } from '@app/logger';
import { SettingsUseCases } from './settings.use-cases';

const ACTOR = { userId: '11111111-1111-4111-8111-111111111111' };
const SAVED_AT = new Date('2026-12-27T08:00:00.000Z');

describe('SettingsUseCases', () => {
  const repository = { find: jest.fn(), save: jest.fn() };
  const useCases = new SettingsUseCases(repository);

  beforeEach(() => {
    jest.resetAllMocks();
    repository.find.mockResolvedValue([]);
  });

  it('returns every key, with the default for a key that was never saved', async () => {
    repository.find.mockResolvedValue([
      {
        key: 'deposit_percent',
        value: 40,
        updatedAt: SAVED_AT,
        updatedByUserId: ACTOR.userId,
      },
    ]);
    const { items } = await useCases.get({ keys: [] });
    expect(items.map(({ key }) => key)).toEqual(SETTING_KEYS);
    expect(items[0]).toEqual({
      key: 'deposit_percent',
      valueJson: '40',
      updatedAt: SAVED_AT.toISOString(),
      updatedByUserId: ACTOR.userId,
    });
    expect(items[1]).toEqual({
      key: 'deposit_payment_minutes',
      valueJson: '15',
    });
  });

  it('skips a key it does not know, so a newer caller still reads the rest', async () => {
    const { items } = await useCases.get({
      keys: ['quote_valid_days', 'a_newer_key'],
    });
    expect(items).toEqual([{ key: 'quote_valid_days', valueJson: '3' }]);
  });

  it('uses the default when the stored value breaks its rule', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    repository.find.mockResolvedValue([
      { key: 'deposit_percent', value: 500, updatedAt: SAVED_AT },
    ]);
    const { items } = await useCases.get({ keys: ['deposit_percent'] });
    expect(items[0].valueJson).toBe('50');
    expect(warn).toHaveBeenCalled();
  });

  it.each([
    [undefined, undefined],
    ['', null],
    [SAVED_AT.toISOString(), SAVED_AT],
  ])('saves with expectedUpdatedAt %j', async (sent, expected) => {
    repository.save.mockResolvedValue({
      outcome: 'SAVED',
      setting: { key: 'deposit_percent', value: 40, updatedAt: SAVED_AT },
    });
    const saved = await useCases.update({
      actor: ACTOR,
      key: 'deposit_percent',
      valueJson: '40',
      ...(sent !== undefined && { expectedUpdatedAt: sent }),
    });
    expect(saved.valueJson).toBe('40');
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'deposit_percent',
        value: 40,
        defaultValue: 50,
        description: SETTINGS.deposit_percent.description,
        actorUserId: ACTOR.userId,
        expectedUpdatedAt: expected,
      }),
    );
  });

  it('records the address of the caller', async () => {
    repository.save.mockResolvedValue({ outcome: 'UNCHANGED' });
    await runWithCorrelation(
      { requestId: 'r-1', actor: ANONYMOUS_ACTOR },
      async () => {
        setClientIp('203.0.113.10');
        await useCases.update({
          actor: ACTOR,
          key: 'deposit_percent',
          valueJson: '50',
        });
      },
    );
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({ ipAddress: '203.0.113.10' }),
    );
  });

  it.each([
    ['unknown', '1', NotFoundException, 'SETTING_NOT_FOUND'],
    ['toString', '1', NotFoundException, 'SETTING_NOT_FOUND'],
    ['deposit_percent', '0', BadRequestException, 'SETTING_INVALID_VALUE'],
    ['deposit_percent', '{', BadRequestException, 'SETTING_INVALID_VALUE'],
  ])('refuses %s = %s', async (key, valueJson, type, message) => {
    const attempt = useCases.update({ actor: ACTOR, key, valueJson });
    await expect(attempt).rejects.toThrow(type);
    await expect(attempt).rejects.toThrow(message);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('answers 409 when somebody saved the key in between', async () => {
    repository.save.mockResolvedValue({ outcome: 'STALE' });
    const attempt = useCases.update({
      actor: ACTOR,
      key: 'deposit_percent',
      valueJson: '40',
      expectedUpdatedAt: SAVED_AT.toISOString(),
    });
    await expect(attempt).rejects.toThrow(ConflictException);
    await expect(attempt).rejects.toThrow('SETTING_CHANGED');
  });

  it('needs a user', async () => {
    await expect(
      useCases.update({ actor: {}, key: 'deposit_percent', valueJson: '40' }),
    ).rejects.toThrow();
    expect(repository.save).not.toHaveBeenCalled();
  });
});
