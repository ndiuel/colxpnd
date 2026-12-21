import { beforeAll, describe, expect, it } from 'vitest';

let validateWebhookUrl: (url: string) => Promise<URL>;

beforeAll(async () => {
  (process.env as Record<string, string>).NODE_ENV = 'production';
  process.env.API_SECRET = 'a'.repeat(64);
  process.env.WEBHOOK_SIGNING_SECRET = 'b'.repeat(64);
  const mod = await import('@/lib/services/webhooks');
  validateWebhookUrl = mod.validateWebhookUrl;
});

describe('validateWebhookUrl (production)', () => {
  const blocked = [
    'http://example.com/hook',
    'http://localhost:3000/hook',
    'https://user:pass@93.184.216.34/hook',
    'https://127.0.0.1/hook',
    'https://10.0.0.1/hook',
    'https://172.16.0.1/hook',
    'https://192.168.1.1/hook',
    'https://169.254.169.254/latest/meta-data/',
    'https://100.64.0.1/hook',
    'https://0.0.0.0/hook',
    'https://[::1]/hook',
    'https://[::ffff:127.0.0.1]/hook',
    'https://[fe80::1]/hook',
    'https://[fc00::1]/hook',
    'https://localhost/hook',
    'https://foo.localhost/hook',
    'https://foo.local/hook',
    'https://api.internal/hook',
    'https://printer.home.arpa/hook',
    'not-a-url',
  ];

  for (const url of blocked) {
    it(`rejects ${url}`, async () => {
      await expect(validateWebhookUrl(url)).rejects.toMatchObject({
        status: 400,
        code: 'invalid_webhook_url',
      });
    });
  }

  it('accepts a public HTTPS literal IP target', async () => {
    const result = await validateWebhookUrl('https://93.184.216.34/hook');
    expect(result.toString()).toBe('https://93.184.216.34/hook');
  });
});
