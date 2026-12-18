const LOCAL_DEV_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:5176',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:5175',
  'http://127.0.0.1:5176',
  'http://localhost:3000',
];

const PROJECT_VERCEL_ORIGIN_PATTERN = /^https:\/\/(quicktable|yogi)(-[a-z0-9-]+)?\.vercel\.app$/i;

/**
 * Resolve configured FRONTEND_URL origins and validate production HTTPS schemes.
 */
export function getConfiguredOrigins(): string[] {
  const configuredOrigins = process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(',').map((origin) => origin.trim()).filter(Boolean)
    : [];

  if (process.env.NODE_ENV === 'production' && configuredOrigins.length > 0) {
    if (configuredOrigins.some((origin) => !origin.startsWith('https://') && !origin.includes('localhost'))) {
      throw new Error('FRONTEND_URL must contain only HTTPS origins in production');
    }
  }

  return configuredOrigins;
}

/**
 * Check whether an incoming Origin header is authorized for REST and Socket.IO CORS.
 */
export function isAllowedOrigin(origin: string | undefined, configuredOrigins: string[]): boolean {
  if (!origin) return true;
  if (configuredOrigins.includes(origin)) return true;

  if (process.env.NODE_ENV !== 'production' && LOCAL_DEV_ORIGINS.includes(origin)) {
    return true;
  }

  if (PROJECT_VERCEL_ORIGIN_PATTERN.test(origin)) {
    return true;
  }

  if (process.env.ALLOW_VERCEL_PREVIEWS === 'true' && origin.startsWith('https://') && origin.endsWith('.vercel.app')) {
    return true;
  }

  return false;
}

export function createCorsOriginCallback() {
  const configuredOrigins = getConfiguredOrigins();
  return (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    if (isAllowedOrigin(origin, configuredOrigins)) {
      return callback(null, true);
    }
    return callback(new Error('Origin is not allowed'));
  };
}
