import { describe, expect, it, vi } from 'vitest';
import {
  createPilotAuth,
  type PilotAuthTransport
} from './pilotAuth';

function setup() {
  const user = {
    id: 'user-1',
    email: 'pilot@example.com'
  };

  const transport = {
    getUser: vi.fn<PilotAuthTransport['getUser']>()
      .mockResolvedValue(user),
    signIn: vi.fn<PilotAuthTransport['signIn']>()
      .mockResolvedValue(user),
    signOut: vi.fn<PilotAuthTransport['signOut']>()
      .mockResolvedValue(undefined),
    checkMembership:
      vi.fn<PilotAuthTransport['checkMembership']>()
        .mockResolvedValue(true)
  };

  return {
    user,
    transport,
    auth: createPilotAuth(transport)
  };
}

describe('Pilot authentication', () => {
  it('restores an authorized session', async () => {
    const { auth, user } = setup();

    expect(await auth.restore()).toEqual({
      status: 'authenticated',
      user
    });
  });

  it('requires login when there is no session', async () => {
    const { auth, transport } = setup();
    transport.getUser.mockResolvedValue(null);

    expect(await auth.restore()).toEqual({
      status: 'signed-out'
    });

    expect(transport.checkMembership)
      .not.toHaveBeenCalled();
  });

  it('signs in an active pilot member', async () => {
    const { auth, transport, user } = setup();

    expect(await auth.signIn(
      ' pilot@example.com ',
      'password'
    )).toEqual({
      status: 'authenticated',
      user
    });

    expect(transport.signIn).toHaveBeenCalledWith(
      'pilot@example.com',
      'password'
    );

    expect(transport.checkMembership)
      .toHaveBeenCalled();
  });

  it('denies access to inactive pilot members', async () => {
    const { auth, transport } = setup();
    transport.checkMembership.mockResolvedValue(false);

    expect(await auth.restore()).toMatchObject({
      status: 'denied'
    });
  });

  it('denies access after login without membership', async () => {
    const { auth, transport } = setup();
    transport.checkMembership.mockResolvedValue(false);

    expect(await auth.signIn(
      'pilot@example.com',
      'password'
    )).toMatchObject({
      status: 'denied'
    });
  });

  it('fails closed when membership cannot be verified', async () => {
    const { auth, transport } = setup();

    transport.checkMembership.mockRejectedValue(
      new Error('Network error')
    );

    expect(await auth.restore()).toMatchObject({
      status: 'error'
    });
  });

  it('handles session restoration failures', async () => {
    const { auth, transport } = setup();

    transport.getUser.mockRejectedValue(
      new Error('Network error')
    );

    expect(await auth.restore()).toMatchObject({
      status: 'error'
    });
  });

  it('handles invalid credentials without granting access', async () => {
    const { auth, transport } = setup();

    transport.signIn.mockRejectedValue(
      Object.assign(new Error('Invalid login credentials'), {
        code: 'invalid_credentials'
      })
    );

    expect(await auth.signIn(
      'pilot@example.com',
      'wrong-password'
    )).toMatchObject({
      status: 'error',
      message: 'Felaktig e-postadress eller lösenord.'
    });

    expect(transport.checkMembership)
      .not.toHaveBeenCalled();
  });

  it('handles login connection failures', async () => {
    const { auth, transport } = setup();

    transport.signIn.mockRejectedValue(
      new Error('Network error')
    );

    expect(await auth.signIn(
      'pilot@example.com',
      'password'
    )).toMatchObject({
      status: 'error'
    });
  });

  it.each([
    ['', 'password'],
    ['pilot@example.com', '']
  ])('rejects missing credentials', async (email, password) => {
    const { auth, transport } = setup();

    expect(await auth.signIn(email, password))
      .toMatchObject({ status: 'error' });

    expect(transport.signIn).not.toHaveBeenCalled();
  });

  it('does not modify passwords', async () => {
    const { auth, transport } = setup();

    await auth.signIn(
      'pilot@example.com',
      ' password '
    );

    expect(transport.signIn).toHaveBeenCalledWith(
      'pilot@example.com',
      ' password '
    );
  });

  it('signs out successfully', async () => {
    const { auth, transport } = setup();

    expect(await auth.signOut()).toEqual({
      status: 'signed-out'
    });

    expect(transport.signOut).toHaveBeenCalledOnce();
  });

  it('does not report successful logout on failure', async () => {
    const { auth, transport } = setup();

    transport.signOut.mockRejectedValue(
      new Error('Network error')
    );

    expect(await auth.signOut()).toMatchObject({
      status: 'error'
    });
  });
});
