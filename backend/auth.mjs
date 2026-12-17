import { createRemoteJWKSet, jwtVerify } from 'jose';

// Microsoft Enterprise token store: the client that requests tokens on behalf of Copilot/Cowork users.
export const TOKEN_STORE_CLIENT_ID = 'ab3be6b7-f5df-413d-ac2d-abf1e3fd9c0b';

// Validates delegated Microsoft Entra ID access tokens (v2) issued for this MCP server.
export function createEntraValidator({ tenantId, clientId, scope, extraAudience, allowedClients = [TOKEN_STORE_CLIENT_ID] }) {
  if (!tenantId || !clientId || !scope) return null;
  const jwks = createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`));
  const audiences = [clientId, `api://${clientId}`, ...(extraAudience ? [extraAudience] : [])];
  return async function validate(authorizationHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader ?? '');
    if (!match) return null;
    const { payload } = await jwtVerify(match[1], jwks, {
      issuer: `https://login.microsoftonline.com/${tenantId}/v2.0`,
      audience: audiences,
      clockTolerance: 60,
    });
    if (payload.tid !== tenantId || payload.ver !== '2.0') throw new Error('Tenant o versión de token no válidos');
    if (!allowedClients.includes(payload.azp)) throw new Error('Cliente no autorizado');
    if (!String(payload.scp ?? '').split(' ').includes(scope)) throw new Error('Scope insuficiente');
    return {
      kind: 'entra',
      name: String(payload.name ?? payload.preferred_username ?? 'Usuario Entra'),
      user: String(payload.preferred_username ?? payload.oid ?? ''),
    };
  };
}

// RFC 9728 protected-resource metadata so MCP clients know which authorization server and scope to use.
export function protectedResourceMetadata({ publicMcpUrl, tenantId, scopeUri }) {
  return {
    resource: publicMcpUrl,
    authorization_servers: [`https://login.microsoftonline.com/${tenantId}/v2.0`],
    scopes_supported: [scopeUri],
    bearer_methods_supported: ['header'],
  };
}
