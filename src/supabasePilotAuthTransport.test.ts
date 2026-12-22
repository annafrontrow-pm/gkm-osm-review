import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabasePilotAuthTransport }
  from './supabasePilotAuthTransport';

function setup() {
  const user = {
    id: 'user-1',
    email: 'pilot@example.com'
  };

  const getUser = vi.fn().mockResolvedValue({
    data: { user },
    error: null
  });

  const signInWithPassword = vi.fn().mockResolvedValue({
    data: { user },
    error: null
  });

  const signOut = vi.fn().mockResolvedValue({
    error: null
  });

  const maybeSingle = vi.fn().mockResolvedValue({
    data: { active: true },
    error: null
  });

  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });

  const client = {
    auth: {
      getUser,
      signInWithPassword,
      signOut
    },
    from
  } as unknown as SupabaseClient;

  return {
    user,
    getUser,
    signInWithPassword,
    signOut,
    maybeSingle,
    eq,
    select,
    from,
    transport: createSupabasePilotAuthTransport(client)
  };
}

describe('Supabase pilot authentication transport', () => {
  it('returns the authenticated user', async () => {
    const { transport, user, getUser } = setup();

    expect(await transport.getUser()).toEqual(user);
    expect(getUser).toHaveBeenCalledOnce();
  });

  it('returns null when no session exists', async () => {
    const { transport, getUser } = setup();

    getUser.mockResolvedValue({
      data: { user: null },
      error: { name: 'AuthSessionMissingError' }
    });

    expect(await transport.getUser()).toBeNull();
  });

  it('returns null when the user is absent', async () => {
    const { transport, getUser } = setup();

    getUser.mockResolvedValue({
      data: { user: null },
      error: null
    });

    expect(await transport.getUser()).toBeNull();
  });

  it('propagates unexpected authentication errors', async () => {
    const { transport, getUser } = setup();
    const error = new Error('Network error');

    getUser.mockResolvedValue({
      data: { user: null },
      error
    });

    await expect(transport.getUser()).rejects.toBe(error);
  });

  it('signs in with email and password', async () => {
    const { transport, signInWithPassword, user } = setup();

    expect(await transport.signIn(
      'pilot@example.com',
      'password'
    )).toEqual(user);

    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'pilot@example.com',
      password: 'password'
    });
  });

  it('preserves the authentication error code', async () => {
    const { transport, signInWithPassword } = setup();

    const error = {
      code: 'invalid_credentials',
      message: 'Invalid login credentials'
    };

    signInWithPassword.mockResolvedValue({
      data: { user: null },
      error
    });

    await expect(transport.signIn(
      'pilot@example.com',
      'wrong-password'
    )).rejects.toBe(error);
  });

  it('rejects login responses without a user', async () => {
    const { transport, signInWithPassword } = setup();

    signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: null
    });

    await expect(transport.signIn(
      'pilot@example.com',
      'password'
    )).rejects.toThrow();
  });

  it('rejects users without an email address', async () => {
    const { transport, getUser } = setup();

    getUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null
    });

    await expect(transport.getUser()).rejects.toThrow();
  });

  it('checks active membership for the current user', async () => {
    const { transport, from, select, eq } = setup();

    expect(await transport.checkMembership()).toBe(true);

    expect(from).toHaveBeenCalledWith('pilot_members');
    expect(select).toHaveBeenCalledWith('active');
    expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
  });

  it('rejects inactive membership', async () => {
    const { transport, maybeSingle } = setup();

    maybeSingle.mockResolvedValue({
      data: { active: false },
      error: null
    });

    expect(await transport.checkMembership()).toBe(false);
  });

  it('rejects missing membership', async () => {
    const { transport, maybeSingle } = setup();

    maybeSingle.mockResolvedValue({
      data: null,
      error: null
    });

    expect(await transport.checkMembership()).toBe(false);
  });

  it('propagates membership lookup failures', async () => {
    const { transport, maybeSingle } = setup();
    const error = new Error('Database unavailable');

    maybeSingle.mockResolvedValue({
      data: null,
      error
    });

    await expect(
      transport.checkMembership()
    ).rejects.toBe(error);
  });

  it('signs out the current session locally', async () => {
    const { transport, signOut } = setup();

    await transport.signOut();

    expect(signOut).toHaveBeenCalledWith({
      scope: 'local'
    });
  });

  it('propagates logout failures', async () => {
    const { transport, signOut } = setup();
    const error = new Error('Logout failed');

    signOut.mockResolvedValue({ error });

    await expect(transport.signOut()).rejects.toBe(error);
  });
});
