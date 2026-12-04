export const getApiBaseUrl = (): string => {
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && !envUrl.includes('localhost')) {
    return envUrl.replace(/\/+$/, '');
  }
  if (
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    const host = window.location.hostname;
    const backendHost = host.includes('pharma-erp-frontend')
      ? host.replace('pharma-erp-frontend', 'pharma-test-backend')
      : host.replace('frontend', 'backend');
    return `https://${backendHost}/api`;
  }
  return 'http://localhost:5000/api';
};

const BASE_URL = getApiBaseUrl();



interface RequestOptions extends RequestInit {
  bodyData?: any;
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const token = localStorage.getItem('authToken');
  
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const fetchOptions: RequestInit = {
    ...options,
    headers,
  };

  if (options.bodyData) {
    fetchOptions.body = JSON.stringify(options.bodyData);
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, fetchOptions);

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    
    if (
      response.status === 401 &&
      (errorBody.code === 'SESSION_TERMINATED' ||
        errorBody.message?.includes('Session terminated') ||
        errorBody.message?.includes('another device'))
    ) {
      localStorage.removeItem('authToken');
      localStorage.removeItem('authUser');
      localStorage.removeItem('activeRole');
      localStorage.removeItem('workspaceRole');
      localStorage.removeItem('userId');
      localStorage.removeItem('mrId');
      localStorage.removeItem('mrCode');
      localStorage.removeItem('mrTerritory');
      
      alert("Your session has been terminated because you logged in from another device.");
      window.location.href = '/workspace';
    }

    throw new Error(errorBody.message || errorBody.error || `Request failed with status ${response.status}`);
  }

  return response.json();
}
