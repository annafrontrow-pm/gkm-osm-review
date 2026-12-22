import type {
  SupabaseClient,
  User
} from '@supabase/supabase-js';

import type {
  PilotAuthTransport,
  PilotUser
} from './pilotAuth';

import {
  createSupabaseReviewTransport
} from './supabaseReviewTransport';

function toPilotUser(user: User): PilotUser {
  if (
    typeof user.id !== 'string' ||
    !user.id.trim() ||
    typeof user.email !== 'string' ||
    !user.email.trim()
  ) {
    throw new Error('Ogiltig pilotanvändare.');
  }

  return {
    id: user.id,
    email: user.email
  };
}

export function createSupabasePilotAuthTransport(
  client: SupabaseClient
): PilotAuthTransport {
  const reviewTransport =
    createSupabaseReviewTransport(client);

  return {
    async getUser() {
      const { data, error } = await client.auth.getUser();

      if (error) {
        if (error.name === 'AuthSessionMissingError') {
          return null;
        }

        throw error;
      }

      return data.user
        ? toPilotUser(data.user)
        : null;
    },

    async signIn(email, password) {
      const { data, error } =
        await client.auth.signInWithPassword({
          email,
          password
        });

      if (error) {
        throw error;
      }

      if (!data.user) {
        throw new Error(
          'Inloggningen returnerade ingen användare.'
        );
      }

      return toPilotUser(data.user);
    },

    async signOut() {
      const { error } = await client.auth.signOut({
        scope: 'local'
      });

      if (error) {
        throw error;
      }
    },

    checkMembership() {
      return reviewTransport.checkMembership();
    }
  };
}
