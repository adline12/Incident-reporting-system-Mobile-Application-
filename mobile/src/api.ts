import { Platform } from 'react-native';

export type UserRole = 'reporter' | 'investigator' | 'admin';
export type AccountStatus = 'active' | 'pending' | 'disabled';

export type AppUser = {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
};

export type AuthResponse = {
  token: string;
  user: AppUser;
};

export type PendingAccount = Pick<AppUser, 'id' | 'fullName' | 'email' | 'role'>;

// Use localhost in web mode; use the Android emulator host in native mode.
// For a physical phone, set EXPO_PUBLIC_API_BASE_URL to the computer's LAN IP.
const configuredApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
const fallbackBaseUrl = Platform.OS === 'web'
  ? 'http://localhost/SRS/api/public/index.php'
  : 'http://10.0.2.2/SRS/api/public/index.php';
const rawUrl = configuredApiBaseUrl && configuredApiBaseUrl !== 'http://10.0.2.2/SRS/api/public/index.php'
  ? configuredApiBaseUrl
  : fallbackBaseUrl;

export const API_BASE_URL = rawUrl
  .replace(/\/+$/, '');

async function request<T>(route: string, options: RequestInit = {}, token?: string): Promise<T> {
  let response: Response;
  const targetUrl = `${API_BASE_URL}?route=${encodeURIComponent(route)}`;

  try {
    response = await fetch(targetUrl, {
      ...options,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
  } catch (err) {
    console.error(`[API Network Error] Failed connecting to ${targetUrl}:`, err);
    throw new Error(`Cannot reach the API at ${API_BASE_URL}. Keep Apache running. For an Android emulator use 10.0.2.2; for a physical phone set EXPO_PUBLIC_API_BASE_URL to this computer's LAN IP and use the same network.`);
  }

  const responseBody = await response.text();
  let payload: unknown;
  if (responseBody) {
    try {
      payload = JSON.parse(responseBody);
    } catch {
      if (response.ok) {
        throw new Error('The API returned an invalid JSON response.');
      }
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'message' in payload &&
      typeof payload.message === 'string'
        ? payload.message
        : `Request failed (${response.status})`;
    throw new Error(message);
  }
  if (payload === undefined) {
    throw new Error('The API returned an empty response.');
  }
  return payload as T;
}

export const authApi = {
  login(email: string, password: string, role: UserRole) {
    return request<AuthResponse>('login', {
      method: 'POST',
      body: JSON.stringify({ email, password, role }),
    });
  },
  register(fullName: string, email: string, password: string, role: UserRole) {
    return request<{ message: string; status: AccountStatus }>('register', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, password, role }),
    });
  },
  logout(token: string) {
    return request<{ message: string }>('logout', { method: 'POST' }, token);
  },
  pendingAccounts(token: string) {
    return request<{ users: PendingAccount[] }>('admin/pending-accounts', { method: 'GET' }, token);
  },
  approveAccount(userId: number, token: string) {
    return request<{ message: string }>('admin/approve-account', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }, token);
  },
  adminSetupStatus() {
    return request<{ adminExists: boolean }>('admin/setup-status', { method: 'GET' });
  },
  createAdmin(fullName: string, email: string, password: string, token?: string) {
    return request<{ message: string }>('admin/create-account', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, password }),
    }, token);
  },
};
