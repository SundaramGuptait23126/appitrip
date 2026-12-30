/** Align Node HTTP keep-alive and request timeouts with Nginx reverse proxy. */
export function configureHttpTimeouts(server) {
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 70_000;
  server.requestTimeout = 120_000;
}
