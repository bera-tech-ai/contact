import { describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  BeraHostClient,
  parseAuthUser,
  parseMyLeaderboardScore,
} from '../src/lib/api';
import {
  validateDisplayName,
  validateEmail,
  validatePassword,
  validateSignup,
} from '../src/lib/authValidation';

const HOST = 'https://berahost-fbeiqtj7.manus.space';

function mockClient(body: unknown, status = 200) {
  const fetchImpl = vi.fn(async () =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  );
  return {
    fetchImpl,
    client: new BeraHostClient({
      hostUrl: HOST,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    }),
  };
}

describe('validateEmail', () => {
  it('rejects empty and malformed addresses', () => {
    expect(validateEmail('')).toBeTruthy();
    expect(validateEmail('not-an-email')).toBeTruthy();
    expect(validateEmail('a@b')).toBeTruthy();
  });
  it('accepts a normal address (trimmed)', () => {
    expect(validateEmail('  bruce@example.com ')).toBeNull();
  });
});

describe('validatePassword', () => {
  it('enforces the server rule: at least 6 characters', () => {
    expect(validatePassword('')).toBeTruthy();
    expect(validatePassword('12345')).toBeTruthy();
    expect(validatePassword('123456')).toBeNull();
  });
});

describe('validateSignup', () => {
  it('rejects mismatched passwords and long names', () => {
    expect(
      validateSignup({ name: '', email: 'a@b.com', password: '123456', confirmPassword: '654321' }),
    ).toBe('Passwords do not match.');
    expect(validateDisplayName('x'.repeat(101))).toBeTruthy();
  });
  it('accepts a valid form', () => {
    expect(
      validateSignup({ name: 'Bruce', email: 'a@b.com', password: '123456', confirmPassword: '123456' }),
    ).toBeNull();
  });
});

describe('parseAuthUser', () => {
  it('parses the serializeUser shape', () => {
    const u = parseAuthUser({
      id: 7,
      email: 'bruce@example.com',
      displayName: 'Bruce',
      avatarUrl: null,
      phone: '254700000000',
      isVerified: true,
      isBanned: false,
      isAdmin: false,
      referralCode: 'ABC123',
      subscriptionPlan: 'starter',
      subscriptionExpiresAt: null,
      githubConnected: true,
      githubLogin: 'bera-tech-ai',
      googleConnected: false,
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    expect(u?.email).toBe('bruce@example.com');
    expect(u?.displayName).toBe('Bruce');
    expect(u?.subscriptionPlan).toBe('starter');
  });
  it('rejects records without id/email', () => {
    expect(parseAuthUser({})).toBeNull();
    expect(parseAuthUser({ id: 1 })).toBeNull();
  });
});

describe('loginWithPassword (POST /auth/login-key)', () => {
  it('posts credentials and returns the user plus the minted key', async () => {
    const { fetchImpl, client } = mockClient({
      user: { id: 7, email: 'bruce@example.com', displayName: 'Bruce' },
      apiKey: { id: 3, key: 'bh_testkey', name: 'BeraHost app', scopes: ['read', 'write'], createdAt: '2026-12-11T00:00:00.000Z' },
      message: 'Login successful',
    });
    const r = await client.loginWithPassword({ email: 'bruce@example.com', password: 'secret1' });
    expect(r.user.email).toBe('bruce@example.com');
    expect(r.apiKey.key).toBe('bh_testkey');
    expect(r.apiKey.scopes).toEqual(['read', 'write']);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.body).toBe(JSON.stringify({ email: 'bruce@example.com', password: 'secret1' }));
  });

  it('surfaces the server 401 verbatim', async () => {
    const { client } = mockClient({ error: 'Invalid email or password' }, 401);
    await expect(
      client.loginWithPassword({ email: 'bruce@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ status: 401, message: 'Invalid email or password' } satisfies Partial<ApiError>);
  });

  it('does not call onUnauthorized for a login 401 (transient client has no handler)', async () => {
    const { client } = mockClient({ error: 'Invalid email or password' }, 401);
    const handler = vi.fn();
    // A handler is only set by the session layer on the session client;
    // a fresh client has none, so a wrong password never signs anyone out.
    expect(client.onUnauthorized).toBeUndefined();
    await expect(client.loginWithPassword({ email: 'a@b.com', password: 'wrong' })).rejects.toBeInstanceOf(ApiError);
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('registerAccount (POST /auth/register)', () => {
  it('sends displayName and surfaces "Email already registered" verbatim', async () => {
    const { client } = mockClient({ error: 'Email already registered' }, 400);
    await expect(
      client.registerAccount({ email: 'a@b.com', password: '123456', displayName: 'Bruce' }),
    ).rejects.toMatchObject({ status: 400, message: 'Email already registered' } satisfies Partial<ApiError>);
  });
});

describe('password reset OTP flow', () => {
  it('requests an OTP and resets with it', async () => {
    const { fetchImpl, client } = mockClient({ message: 'OTP sent to your registered WhatsApp number' });
    const r = await client.requestPasswordResetOtp('bruce@example.com');
    expect(r.message).toContain('OTP sent');
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe(`${HOST}/api/auth/otp/forgot-password`);
  });
  it('surfaces a bad OTP verbatim', async () => {
    const { client } = mockClient({ error: 'Invalid or expired OTP. Please request a new one.' }, 400);
    await expect(
      client.resetPasswordWithOtp({ email: 'a@b.com', otp: '000000', newPassword: 'newpass1' }),
    ).rejects.toMatchObject({ status: 400, message: 'Invalid or expired OTP. Please request a new one.' } satisfies Partial<ApiError>);
  });
});

describe('getMe / profile / change-password', () => {
  it('getMe returns the user', async () => {
    const { client } = mockClient({ id: 7, email: 'bruce@example.com', displayName: null });
    const me = await client.getMe();
    expect(me.email).toBe('bruce@example.com');
  });
  it('updateProfile PUTs displayName and phone', async () => {
    const { fetchImpl, client } = mockClient({
      user: { id: 7, email: 'bruce@example.com', displayName: 'Bruce Bera' },
      message: 'Profile updated',
    });
    const r = await client.updateProfile({ displayName: 'Bruce Bera', phone: '254700000000' });
    expect(r.user.displayName).toBe('Bruce Bera');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${HOST}/api/auth/profile`);
    expect(init.method).toBe('PUT');
  });
  it('changePassword surfaces a wrong current password verbatim', async () => {
    const { client } = mockClient({ error: 'Current password is incorrect' }, 401);
    await expect(
      client.changePassword({ currentPassword: 'nope', newPassword: 'newpass1' }),
    ).rejects.toMatchObject({ status: 401, message: 'Current password is incorrect' } satisfies Partial<ApiError>);
  });
});

describe('referral claim + my-score', () => {
  it('claimReferralReward posts to the claim endpoint', async () => {
    const { fetchImpl, client } = mockClient({ plan: 'starter', expiresAt: '2027-01-10T00:00:00.000Z' });
    const r = await client.claimReferralReward(5);
    expect(r.plan).toBe('starter');
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe(`${HOST}/api/referrals/rewards/5/claim`);
  });
  it('parses my-score', () => {
    expect(
      parseMyLeaderboardScore({ totalDeployments: 3, runningBots: 2, totalRestarts: 1, healthScore: 98 }),
    ).toEqual({ totalDeployments: 3, runningBots: 2, totalRestarts: 1, healthScore: 98 });
    expect(parseMyLeaderboardScore({})).toEqual({
      totalDeployments: 0,
      runningBots: 0,
      totalRestarts: 0,
      healthScore: 0,
    });
  });
});

describe('401 handling on the session client', () => {
  it('fires onUnauthorized on a 401 so the session can sign out', async () => {
    const { client } = mockClient({ error: 'Invalid or expired API key' }, 401);
    const handler = vi.fn();
    client.onUnauthorized = handler;
    await expect(client.listBotDeployments()).rejects.toMatchObject({ status: 401 });
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
