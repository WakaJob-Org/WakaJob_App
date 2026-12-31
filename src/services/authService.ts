import * as SecureStore from 'expo-secure-store';
import { jwtDecode } from 'jwt-decode';
import CONFIG from '../config';
import api from './api';
import { fetchJson, HttpConfig, isFormDataBody } from './httpClient';
import { invalidateEmployerJobs } from './employerJobsCache';

// Dedicated client for Auth and Public routes (no token injection, no 401 retry)
const authApi = {
  get: <T = any>(url: string, config?: HttpConfig) => fetchJson<T>(CONFIG.API_BASE_URL, 'GET', url, undefined, config || {}, CONFIG.TIMEOUT),
  post: <T = any>(url: string, data?: any, config?: HttpConfig) => fetchJson<T>(CONFIG.API_BASE_URL, 'POST', url, data, config || {}, CONFIG.TIMEOUT),
};

let currentToken: string | null = null;

/**
 * Universal error parser for backend responses
 */
/**
 * Universal error parser for backend responses
 */
const parseError = (error: any): string => {
  if (error.response?.data) {
    const data = error.response.data;
    // If it's HTML (likely a 500 error), return a clean message
    if (typeof data === 'string' && data.toLowerCase().includes('<!doctype html>')) {
      return 'Server error (500). Please try again later.';
    }
    // Handle nested structure: { data: { message: "..." } }
    if (data.data?.message) return data.data.message;
    // Handle standard structure: { message: "..." }
    if (data.message) return data.message;
    // Handle structure: { error: "..." }
    if (data.error) return data.error;
    // Fallback to stringified data
    return typeof data === 'string' ? data : JSON.stringify(data);
  }
  
  if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
      return 'Request timed out. The server might be waking up (Render cold start). Please try again.';
  }

  if (!error.response && (error.message === 'Network Error' || error.code === 'ERR_NETWORK')) {
      return 'Network connection error. Please check if your device has internet access and try again.';
  }

  return error.message || 'An unexpected error occurred';
};

const authService = {
  async signup(data: any): Promise<any> {
    try {
      console.log('--- SIGNUP ATTEMPT ---', data.email);
      const payload = {
        full_name: data.full_name,
        email: data.email,
        password: data.password,
        confirm_password: data.confirm_password,
        role: data.role
      };

      const response = await authApi.post('/auth/signup', payload);
      console.log('Signup success. Response keys:', Object.keys(response.data));
      console.log('Signup data content:', JSON.stringify(response.data.data));

      // Deep scan specialized for Supabase/Nested response structure
      const token = response.data.token ||
        response.data.data?.session?.access_token ||
        response.data.data?.token ||
        response.data.data?.access_token ||
        response.data.access_token;
        
      const refreshToken = response.data.refresh_token ||
        response.data.data?.session?.refresh_token ||
        response.data.data?.refresh_token ||
        response.data.refresh;

      if (token) {
        console.log('--- TOKEN EXTRACTED FROM SIGNUP ---');
        await this.clearChatSession();
        await this.setToken(token);
        if (refreshToken) {
          await SecureStore.setItemAsync('refresh_token', refreshToken);
        }
      } else {
        console.log('--- Signup successful, waiting for OTP verification ---');
      }
      return response.data;
    } catch (error: any) {
      const msg = parseError(error);
      console.error('Signup error:', msg);
      throw new Error(msg);
    }
  },

  async signin(data: any): Promise<any> {
    try {
      console.log('--- SIGNIN ATTEMPT ---', data.email);
      const payload = {
        email: data.email.trim().toLowerCase(),
        password: data.password
      };

      const response = await authApi.post('/auth/signin', payload);
      console.log('Signin success. Response keys:', Object.keys(response.data));
      console.log('Signin data content keys:', response.data.data ? Object.keys(response.data.data) : 'null');

      // Deep scan specialized for Supabase/Nested response structure
      const token = response.data.token ||
        response.data.data?.session?.access_token ||
        response.data.data?.token ||
        response.data.data?.access_token ||
        response.data.access_token;
        
      const refreshToken = response.data.refresh_token ||
        response.data.data?.session?.refresh_token ||
        response.data.data?.refresh_token ||
        response.data.refresh;

      if (token) {
        console.log('--- TOKEN EXTRACTED FROM SIGNIN ---');
        await this.clearChatSession();
        // Never reuse a chat token from a previous account on this device.
        await this.clearChatSession();
        await this.setToken(token);
        if (refreshToken) {
          await SecureStore.setItemAsync('refresh_token', refreshToken);
        }
      } else {
        console.error('FAILED to extract token from Signin structure:', JSON.stringify(response.data));
      }
      return response.data;
    } catch (error: any) {
      const msg = parseError(error);
      console.error('Signin failure:', msg);
      throw new Error(msg);
    }
  },

  async verifyOTP(data: { email: string; otp: string }): Promise<any> {
    try {
      console.log('--- VERIFY OTP ATTEMPT ---', data.email);
      const response = await authApi.post('/auth/verify-otp', {
        email: data.email,
        token: data.otp // Backend expects 'token' for the 6-digit code
      });

      const token = response.data.token ||
        response.data.data?.session?.access_token ||
        response.data.data?.token ||
        response.data.data?.access_token ||
        response.data.access_token;

      const refreshToken = response.data.refresh_token ||
        response.data.data?.session?.refresh_token ||
        response.data.data?.refresh_token ||
        response.data.refresh;

      if (token) {
        console.log('--- TOKEN EXTRACTED FROM OTP ---');
        await this.setToken(token);
        if (refreshToken) {
          await SecureStore.setItemAsync('refresh_token', refreshToken);
        }
      }

      return response.data;
    } catch (error: any) {
      const msg = parseError(error);
      console.error('Verify OTP failure:', msg);
      throw new Error(msg);
    }
  },

  async resendOTP(data: { email: string }): Promise<any> {
    try {
      console.log('--- RESEND OTP ATTEMPT ---', data.email);
      const response = await authApi.post('/auth/resend-otp', data);
      return response.data;
    } catch (error: any) {
      const msg = parseError(error);
      console.error('Resend OTP failure:', msg);
      throw new Error(msg);
    }
  },

  async forgotPassword(data: { email: string }): Promise<any> {
    try {
      console.log('--- FORGOT PASSWORD ATTEMPT ---', data.email);
      const response = await authApi.post('/auth/forgot-password', data);
      return response.data;
    } catch (error: any) {
      const msg = parseError(error);
      console.error('Forgot PW failure:', msg);
      throw new Error(msg);
    }
  },

  async resetPassword(data: any): Promise<any> {
    try {
      console.log('--- RESET PASSWORD ATTEMPT ---', data.email);
      // Map incoming data exactly to the new backend swagger requirements
      const payload = {
        email: data.email,
        token: data.otp || data.token,
        new_password: data.new_password || data.password,
        confirm_password: data.confirm_password || data.new_password || data.password
      };
      
      const response = await authApi.post('/auth/reset-password', payload);
      return response.data;
    } catch (error: any) {
      const msg = parseError(error);
      console.error('Reset PW failure:', msg);
      throw new Error(msg);
    }
  },

  async isAuthenticated(): Promise<boolean> {
    if (currentToken) {
      try {
        const decoded: any = jwtDecode(currentToken);
        if (decoded.exp && decoded.exp * 1000 > Date.now()) {
          return true;
        }
        console.log('--- Memory token expired ---');
        currentToken = null;
      } catch (e) { }
    }

    try {
      const token = await SecureStore.getItemAsync('auth_token');
      console.log('--- Checking storage for token ---:', token ? 'Token exists' : 'Storage EMPTY');
      if (token) {
        try {
          const decoded: any = jwtDecode(token);
          if (decoded.exp && decoded.exp * 1000 > Date.now()) {
            currentToken = token;
            return true;
          }
          console.log('--- Storage token expired, attempting refresh ---');
          const refreshed = await this.refreshToken();
          if (refreshed) return true;
          
          await SecureStore.deleteItemAsync('auth_token');
        } catch (e) {
          // If decode fails, assume it's just a non-JWT string or corrupt and use as is (backward compat)
          // or just delete it if you want strict JWT. Let's be semi-strict.
          currentToken = token;
          return true;
        }
      }
    } catch (e) {
      console.error('--- SecureStore Read Error ---:', e);
    }
    return false;
  },

  async refreshToken(): Promise<boolean> {
    try {
      const refresh = await SecureStore.getItemAsync('refresh_token');
      if (!refresh) return false;
      
      console.log('--- ATTEMPTING TOKEN REFRESH ---');
      // Short timeout here - this must not block app startup for the full
      // cold-start allowance. If it's slow, fail fast and fall back to
      // treating the user as logged out rather than hanging the whole app.
      const response = await authApi.post('/auth/refresh-token', { refresh_token: refresh }, { timeout: 20000 });
      
      const newToken = response.data.token ||
        response.data.data?.session?.access_token ||
        response.data.data?.token ||
        response.data.data?.access_token ||
        response.data.access_token;
        
      const newRefreshToken = response.data.refresh_token ||
        response.data.data?.session?.refresh_token ||
        response.data.data?.refresh_token ||
        response.data.refresh;

      if (newToken) {
        await this.setToken(newToken);
        if (newRefreshToken) {
           await SecureStore.setItemAsync('refresh_token', newRefreshToken);
        }
        return true;
      }
    } catch (e) {
      console.error('--- Token Refresh Failed ---');
    }
    return false;
  },

  async wakeUp(): Promise<void> {
    try {
      await authApi.get('/health', { timeout: 15000 });
    } catch (e) { }
  },

  getToken(): string | null {
    return currentToken;
  },

  clearMemoryToken(): void {
    currentToken = null;
  },

  async logout(): Promise<void> {
    console.log('--- LOGOUT INITIATED ---');
    this.clearMemoryToken();
    await SecureStore.deleteItemAsync('auth_token');
    await SecureStore.deleteItemAsync('refresh_token');
    await SecureStore.deleteItemAsync('cached_user_name');
    await SecureStore.deleteItemAsync('profile_photo_version');
    await invalidateEmployerJobs();
    await this.clearChatSession();
  },

  // The chat microservice uses its own token, tied to whoever was logged in when
  // it was issued. If it survives a logout, the next person to log in on this
  // device talks to the chat service as the previous user and sees their chats.
  async clearChatSession(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync('chat_token');
      await SecureStore.deleteItemAsync('chat_token_expires_at');
    } catch (e) {
      console.warn('Failed to clear chat session:', e);
    }
  },

  async setToken(token: string): Promise<void> {
    try {
      console.log('--- Persisting new token to storage (Length: ' + token.length + ') ---');
      currentToken = token;
      await SecureStore.setItemAsync('auth_token', token);

      // Immediate verification read-back
      const verifyToken = await SecureStore.getItemAsync('auth_token');
      if (verifyToken === token) {
        console.log('--- SESSION PERSISTENCE VERIFIED ---');
      } else {
        console.error('--- SESSION PERSISTENCE FAILURE: Read-back failed ---');
      }
    } catch (e) {
      console.error('--- SecureStore Write Error ---:', e);
    }
  },

  async getUser(forceRefresh = false): Promise<any> {
    try {
      if (!currentToken) {
        const hasToken = await this.isAuthenticated();
        if (!hasToken) {
          console.log('getUser: No token found, skipping profile fetch');
          return null;
        }
      }

      console.log(`getUser: Fetching ${forceRefresh ? 'LIVE' : 'profile'} data via main API...`);
      const response = await api.get('/auth/me');

      console.log('getUser RAW RESPONSE:', JSON.stringify(response.data));

      // Attempt extraction
      let userData = response.data.data?.user || response.data.user || response.data.data || response.data;

      // PUT /profiles/:id (what the profile screen saves to) writes the profile
      // record, while /auth/me can return the account's copy of those fields,
      // which may be stale or cached. Overlay the profile record so what the app
      // shows (especially the photo) is exactly what was last saved.
      if (userData?.id) {
        try {
          const profRes = await api.get(`/profiles/${userData.id}`);
          const prof = profRes.data?.data || profRes.data;
          if (prof && typeof prof === 'object') {
            const merged = { ...userData };
            for (const key of ['profile_image_url', 'bio', 'phone_number', 'date_of_birth', 'skills']) {
              const v = prof[key];
              if (v !== undefined && v !== null && v !== '') merged[key] = v;
            }
            userData = merged;
          }
        } catch {
          // keep the /auth/me data if the profile record can't be read
        }

        // A new photo is often stored at the same URL as the old one, and the
        // image cache would keep showing the old picture. Tag the URL with the
        // time of the last upload so it is fetched fresh.
        try {
          const version = await SecureStore.getItemAsync('profile_photo_version');
          if (version && userData.profile_image_url) {
            const base = String(userData.profile_image_url).replace(/([?&])v=\d+&?/, '$1').replace(/[?&]$/, '');
            userData = { ...userData, profile_image_url: `${base}${base.includes('?') ? '&' : '?'}v=${version}` };
          }
        } catch {
          // cache-busting is best effort
        }
      }

      if (userData && userData.full_name) {
        console.log('getUser: Captured name for cache:', userData.full_name);
        await SecureStore.setItemAsync('cached_user_name', userData.full_name);
      }

      console.log('getUser EXTRACTED DATA:', JSON.stringify(userData));
      return userData;
    } catch (e: any) {
      console.error('getUser error:', e.response?.status || e.message);

      // Try to return a skeleton user with the cached name if API fails.
      // Crucially, this must include `id` - not just full_name - since
      // callers (e.g. filtering "jobs I posted" by employer_id === user.id)
      // silently match nothing without it. The id doesn't need caching
      // separately: it's already embedded in the JWT's `sub` claim, so it
      // can be recovered from the stored token with no extra network call.
      try {
        const cachedName = await SecureStore.getItemAsync('cached_user_name');
        const token = await SecureStore.getItemAsync('auth_token');
        let id: string | undefined;
        if (token) {
          try {
            const decoded: any = jwtDecode(token);
            id = decoded.sub || decoded.id;
          } catch (decodeErr) { }
        }
        if (cachedName || id) {
          console.log('getUser: API failed, falling back to cache:', cachedName, id);
          return { id, full_name: cachedName };
        }
      } catch (cacheErr) { }

      return null;
    }
  },

  // Verified against the live backend: POST /profiles/push-token expects
  // { push_token: string } (not /users/push-token as one might assume),
  // requires auth, returns { status: "success", message: "Push token
  // saved successfully" }.
  async savePushToken(pushToken: string): Promise<void> {
    try {
      await api.post('/profiles/push-token', { push_token: pushToken });
    } catch (error: any) {
      console.error('Failed to save push token:', error.response?.data?.message || error?.message);
    }
  },

  async updateProfile(userId: string, data: any): Promise<any> {
    const dataIsFormData = isFormDataBody(data);
    
    try {
      let activeUserId = userId;
      // Resolve 'me' or null to actual ID. The backend documentation specifically requires the UUID.
      if (!activeUserId || activeUserId === 'me') {
        const user = await this.getUser();
        activeUserId = user?.id || user?._id || 'me';
      }

      if (activeUserId === 'me') {
        throw new Error("Could not resolve your user ID. Please try logging in again.");
      }

      // Payload Preparation
      if (!dataIsFormData) {
        data.id = activeUserId;
      } else if (data.append) {
        const hasId = typeof data.has === 'function' ? data.has('id') : false;
        if (!hasId) data.append('id', activeUserId);
      }

      // Goes through the shared HTTP helper, which sends multipart bodies via
      // XMLHttpRequest (Expo's global fetch cannot send React Native file parts).
      console.log(`--- UPDATING PROFILE at /profiles/${activeUserId} (multipart=${dataIsFormData}) ---`);

      const token = await SecureStore.getItemAsync('auth_token');

      const response = await fetchJson(
        CONFIG.API_BASE_URL,
        'PUT',
        `/profiles/${activeUserId}`,
        data,
        { headers: { Authorization: `Bearer ${token}` } },
        CONFIG.TIMEOUT
      );
      const responseData = response.data;

      console.log(
        `--- PROFILE UPDATE RESPONSE --- status=${response.status} multipart=${dataIsFormData} body=`,
        JSON.stringify(responseData).slice(0, 600)
      );

      if (!dataIsFormData && data.full_name) {
        await SecureStore.setItemAsync('cached_user_name', data.full_name);
      }

      // A multipart update carries a new photo: remember when, so the photo URL
      // can be cache-busted (see getUser).
      if (dataIsFormData) {
        await SecureStore.setItemAsync('profile_photo_version', String(Date.now()));
        console.log('Profile update response (photo):', JSON.stringify(responseData?.data?.profile_image_url ?? responseData?.profile_image_url ?? 'no profile_image_url in response'));
      }

      return responseData;
    } catch (error: any) {
      const msg = parseError(error);
      console.error('Update Profile failure:', msg);
      throw new Error(msg);
    }
  },

  async verifyEmployer(formData: FormData): Promise<any> {
    try {
      // Multipart upload via the shared HTTP helper (XMLHttpRequest under the
      // hood - Expo's global fetch cannot send React Native file parts).
      console.log('--- SUBMITTING EMPLOYER VERIFICATION ---');
      const token = await SecureStore.getItemAsync('auth_token');

      try {
        const response = await fetchJson(
          CONFIG.API_BASE_URL,
          'POST',
          '/auth/verify-employer',
          formData,
          { headers: { Authorization: `Bearer ${token}` } },
          CONFIG.TIMEOUT
        );
        return response.data;
      } catch (uploadError: any) {
        const status = uploadError?.response?.status;
        const body = uploadError?.response?.data;
        if (status) console.error('Verification Error Detail:', JSON.stringify(body));
        if (status === 500) {
          throw new Error("Server error (500) during document upload. Please ensure all required files (Council Permit, Business Photo, and ID images) are selected and the files aren't too large.");
        }
        throw new Error(body?.message || body?.error || body?.data?.message || uploadError?.message || 'Upload failed');
      }
    } catch (error: any) {
      const msg = parseError(error);
      console.error('Employer Verification failure:', msg);
      throw new Error(msg);
    }
  }
};

export default authService;
export { authApi };