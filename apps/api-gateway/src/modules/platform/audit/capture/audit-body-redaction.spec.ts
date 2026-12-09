import {
  AUDIT_REDACTED_BODY_KEYS,
  REDACTED,
  redactBody,
  summarizeRequestBody,
} from './audit-body-redaction';

describe('audit body redaction', () => {
  it('redacts every listed key at any depth, ignoring case, _ and -', () => {
    const summary = summarizeRequestBody({
      contentType: 'application/json',
      body: {
        note: 'keep',
        PASSWORD: 'p1',
        nested: {
          deeper: [{ access_token: 't1', Refresh_Token: 't2', keep: 1 }],
          bankAccountNumber: '0123',
        },
        'card-number': '4111',
      },
    });
    expect(summary).toEqual({
      note: 'keep',
      PASSWORD: REDACTED,
      nested: {
        deeper: [{ access_token: REDACTED, Refresh_Token: REDACTED, keep: 1 }],
        bankAccountNumber: REDACTED,
      },
      'card-number': REDACTED,
    });
  });

  it('redacts each approved key', () => {
    const body = Object.fromEntries(
      AUDIT_REDACTED_BODY_KEYS.map((key) => [key, 'secret-value']),
    );
    expect(JSON.stringify(redactBody(body))).not.toContain('secret-value');
  });

  it('keeps only field names and file facts for multipart', () => {
    const summary = summarizeRequestBody({
      contentType: 'multipart/form-data; boundary=x',
      body: { note: 'private text', otp: '1234' },
      file: {
        fieldname: 'file',
        originalname: 'proof.jpg',
        mimetype: 'image/jpeg',
        size: 2048,
        buffer: Buffer.from('raw-bytes'),
      },
    });
    expect(summary).toEqual({
      multipart: true,
      fields: ['note', 'otp'],
      files: [
        {
          field: 'file',
          fileName: 'proof.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 2048,
        },
      ],
    });
    expect(JSON.stringify(summary)).not.toContain('private text');
  });

  it('keeps only the size of raw bytes and text bodies', () => {
    expect(
      summarizeRequestBody({ body: Buffer.from('fingerprint-bmp') }),
    ).toEqual({ binary: true, sizeBytes: 15 });
    expect(summarizeRequestBody({ body: 'plain' })).toEqual({
      text: true,
      sizeBytes: 5,
    });
    expect(summarizeRequestBody({ body: undefined })).toEqual({});
  });

  it('truncates a summary over 4 KB with a marker and redacted preview', () => {
    const summary = summarizeRequestBody({
      contentType: 'application/json',
      body: { password: 'hunter2', notes: 'x'.repeat(10_000) },
    });
    expect(summary.truncated).toBe(true);
    expect(summary.originalBytes).toBeGreaterThan(4096);
    expect(
      Buffer.byteLength(JSON.stringify(summary), 'utf8'),
    ).toBeLessThanOrEqual(4096);
    expect(JSON.stringify(summary)).not.toContain('hunter2');
  });
});
