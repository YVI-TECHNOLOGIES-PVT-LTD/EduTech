import { supabase } from '../supabase';
import { notify } from '../../components/feedback/Notifications';
import axios, { AxiosRequestConfig } from 'axios';

import { resetAuthenticatedClientState } from '../auth/sessionReset';

export interface ApiRequestConfig extends AxiosRequestConfig {
  silent?: boolean;
  _retry?: boolean;
  _timeoutRetried?: boolean;
}

let lastForbiddenToastAt = 0;
let lastServerErrorToastAt = 0;
const ERROR_TOAST_COOLDOWN_MS = 3000;

export const errorResponseInterceptor = async (error: any) => {
  const status = error.response?.status;
  const originalRequest = error.config as ApiRequestConfig;

  // Handle 401 Unauthorized globally
  if (status === 401 && !originalRequest?._retry) {
    originalRequest._retry = true;
    const isLoginPage = window.location.pathname.includes('/login');

    if (!isLoginPage) {
      console.warn('[API] Session expired. Executing client reset and redirecting to login...');
      await resetAuthenticatedClientState('api_401_session_expired');
      try {
        await supabase.auth.signOut();
      } catch {}
      window.location.href = '/login?reason=expired';
    }
  }

  // Handle 403 Forbidden (RBAC violation)
  if (status === 403) {
    const now = Date.now();
    if (now - lastForbiddenToastAt > ERROR_TOAST_COOLDOWN_MS) {
      lastForbiddenToastAt = now;
      console.error('[API] Forbidden: Insufficient permissions');
      if (!originalRequest?.silent) {
        notify.error('Access Denied: Insufficient Permissions');
      }
    }
  }

  // Handle 500 Internal Server Error
  if (status >= 500) {
    const now = Date.now();
    if (now - lastServerErrorToastAt > ERROR_TOAST_COOLDOWN_MS) {
      lastServerErrorToastAt = now;
      console.error('[API] Internal Server Exception');
      if (!originalRequest?.silent) {
        notify.error('Server error. Please try again later.');
      }
    }
  }

  // Handle Request Timeouts cleanly with automatic single retry for idempotent GETs
  const isTimeout =
    error?.code === 'ECONNABORTED' ||
    (typeof error?.message === 'string' && error.message.toLowerCase().includes('timeout'));
  if (isTimeout) {
    if (
      originalRequest &&
      originalRequest.method?.toLowerCase() === 'get' &&
      !originalRequest._timeoutRetried
    ) {
      originalRequest._timeoutRetried = true;
      return axios.request(originalRequest);
    }
    error.isTimeout = true;
    error.friendlyMessage =
      'The request took too long to respond. Please refresh or retry to check the latest status.';
    const now = Date.now();
    if (!originalRequest?.silent && now - lastServerErrorToastAt > ERROR_TOAST_COOLDOWN_MS) {
      lastServerErrorToastAt = now;
      notify.error(error.friendlyMessage);
    }
  }

  return Promise.reject(error);
};
export default errorResponseInterceptor;
