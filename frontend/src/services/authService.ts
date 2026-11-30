import { accountsApiFetch } from './accountsApi';
import type {
  AuthResponse,
  LoginCredentials,
  SignupData,
} from '../types/auth';

export const authService = {
  signup: async (data: SignupData): Promise<{ message: string }> => {
    return accountsApiFetch<{ message: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email: data.email, password: data.password }),
    });
  },

  login: async (credentials: LoginCredentials): Promise<AuthResponse> => {
    // credentials: 'include' lets the accounts API set its httpOnly session
    // cookie, which is what restores the session on reload (audit F6-04).
    // The refresh token in the reply body is ignored.
    return accountsApiFetch<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
      credentials: 'include',
    });
  },

  logout: async (accessToken: string): Promise<{ message: string }> => {
    // credentials: 'include' so the accounts API's reply can clear the
    // httpOnly session cookie; without it a reload would sign the visitor
    // straight back in (audit F6-04).
    return accountsApiFetch<{ message: string }>('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  },
};
