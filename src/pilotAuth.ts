export type PilotUser = {
  id: string;
  email: string;
};

export type PilotAuthState =
  | { status: 'signed-out' }
  | { status: 'authenticated'; user: PilotUser }
  | { status: 'denied'; message: string }
  | { status: 'error'; message: string };

export interface PilotAuthTransport {
  getUser(): Promise<PilotUser | null>;
  signIn(email: string, password: string): Promise<PilotUser>;
  signOut(): Promise<void>;
  checkMembership(): Promise<boolean>;
}

export interface PilotAuth {
  restore(): Promise<PilotAuthState>;
  signIn(email: string, password: string): Promise<PilotAuthState>;
  signOut(): Promise<PilotAuthState>;
}

function failure(message: string): PilotAuthState {
  return { status: 'error', message };
}

function errorCode(error: unknown): unknown {
  if (
    error !== null &&
    typeof error === 'object' &&
    'code' in error
  ) {
    return error.code;
  }

  return undefined;
}

export function createPilotAuth(
  transport: PilotAuthTransport
): PilotAuth {
  async function authorize(
    user: PilotUser
  ): Promise<PilotAuthState> {
    try {
      if (!(await transport.checkMembership())) {
        return {
          status: 'denied',
          message: 'Du saknar aktiv behörighet till piloten.'
        };
      }

      return {
        status: 'authenticated',
        user
      };
    } catch {
      return failure(
        'Din behörighet kunde inte verifieras. Försök igen.'
      );
    }
  }

  return {
    async restore() {
      try {
        const user = await transport.getUser();

        if (!user) {
          return { status: 'signed-out' };
        }

        return await authorize(user);
      } catch {
        return failure(
          'Din session kunde inte återställas. Försök igen.'
        );
      }
    },

    async signIn(email, password) {
      const normalizedEmail = email.trim();

      if (!normalizedEmail || !password) {
        return failure(
          'Ange e-postadress och lösenord.'
        );
      }

      try {
        const user = await transport.signIn(
          normalizedEmail,
          password
        );

        return await authorize(user);
      } catch (error) {
        if (errorCode(error) === 'invalid_credentials') {
          return failure(
            'Felaktig e-postadress eller lösenord.'
          );
        }

        return failure(
          'Inloggningen misslyckades. Försök igen.'
        );
      }
    },

    async signOut() {
      try {
        await transport.signOut();

        return { status: 'signed-out' };
      } catch {
        return failure(
          'Utloggningen kunde inte bekräftas. Försök igen.'
        );
      }
    }
  };
}
