const API_BASE = '';

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, headers = {} } = options;
  const isFormData = body instanceof FormData;
  const hasJsonBody = body !== undefined && !isFormData;

  const finalHeaders = {
    ...(hasJsonBody ? { 'Content-Type': 'application/json' } : {}),
    ...headers
  };

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'include',
    headers: finalHeaders,
    body: body !== undefined ? (isFormData ? body : JSON.stringify(body)) : undefined
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : { error: await response.text() };

  if (!response.ok) {
    const err = new Error(data?.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  get: (path) => apiRequest(path, { method: 'GET' }),
  post: (path, body) => apiRequest(path, { method: 'POST', body }),
  put: (path, body) => apiRequest(path, { method: 'PUT', body }),
  patch: (path, body) => apiRequest(path, { method: 'PATCH', body }),
  delete: (path, body) => apiRequest(path, { method: 'DELETE', body })
};
