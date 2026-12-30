const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

/** Forward validated REST request to an internal microservice and return encrypted JSON. */
export async function forwardToService(baseUrl, targetPath, req, res) {
  try {
    const headers = {
      'x-internal-secret': process.env.INTERNAL_SERVICE_SECRET
    };

    if (req.user) {
      headers['x-user-id'] = String(req.user.id);
      headers['x-user-role'] = String(req.user.role || 'user');
      if (req.user.email) {
        headers['x-user-email'] = String(req.user.email);
      }
    }

    const fetchOptions = {
      method: req.method,
      headers,
      signal: AbortSignal.timeout(115_000)
    };

    if (BODY_METHODS.has(req.method)) {
      headers['content-type'] = 'application/json';
      fetchOptions.body = JSON.stringify(req.decryptedBody || {});
    }

    const response = await fetch(`${baseUrl}${targetPath}`, fetchOptions);
    const text = await response.text();
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { error: 'Invalid response from internal service' };
    }

    return res.sendEncrypted(response.status, data);
  } catch (err) {
    console.error(`[api-gateway] upstream error (${targetPath}):`, err.message);
    return res.sendEncrypted(502, { error: 'Upstream microservice unavailable' });
  }
}
