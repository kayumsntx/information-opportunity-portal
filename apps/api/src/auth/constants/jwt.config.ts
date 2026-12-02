const DEV_FALLBACK_JWT_SECRET = 'information_portal_jwt_secret_key';

/**
 * Returns the JWT signing secret.
 * In production, a strong JWT_SECRET (>= 32 chars) is strictly required.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret.length < 32 || secret === DEV_FALLBACK_JWT_SECRET) {
      throw new Error(
        'FATAL SECURITY ERROR: JWT_SECRET must be set to a strong secret (>= 32 chars) in production.',
      );
    }
    return secret;
  }
  return secret || DEV_FALLBACK_JWT_SECRET;
}
