import { supabase } from '../supabase';

let inFlightSessionPromise: Promise<string | null> | null = null;

async function getSupabaseAccessTokenOnce(): Promise<string | null> {
  if (!inFlightSessionPromise) {
    inFlightSessionPromise = supabase.auth
      .getSession()
      .then(({ data: { session } }) => session?.access_token || null)
      .catch(() => null)
      .finally(() => {
        inFlightSessionPromise = null;
      });
  }
  return inFlightSessionPromise;
}

export const authRequestInterceptor = async (config: any) => {
  // 1. Read Native EduTrack JWT Token from localStorage
  let token = localStorage.getItem('edutrack_access_token');

  // 2. Fallback to deduplicated Supabase session access_token if native token not found
  if (!token) {
    token = await getSupabaseAccessTokenOnce();
  }

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  // 3. Attach Tenant ID if present in localStorage and not explicitly provided in headers
  if (!config.headers['x-tenant-id'] && !config.headers['X-Tenant-Id']) {
    const tenantId =
      localStorage.getItem('edutrack_tenant_id') || localStorage.getItem('tenant_org_id');
    if (tenantId) {
      config.headers['x-tenant-id'] = tenantId;
    }
  }

  // If payload is FormData, remove Content-Type header so the browser automatically computes the boundary
  if (config.data instanceof FormData && config.headers) {
    delete config.headers['Content-Type'];
    delete config.headers['content-type'];
  }

  return config;
};
export default authRequestInterceptor;
