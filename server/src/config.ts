import 'dotenv/config';

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  db: {
    host: required('DB_HOST', '127.0.0.1'),
    port: Number(process.env.DB_PORT ?? 3307),
    user: required('DB_USER', 'medcenter'),
    password: required('DB_PASSWORD', 'medcenter_dev'),
    database: required('DB_NAME', 'medcenter'),
  },
  jwtSecret: required('JWT_SECRET', 'dev-only-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  /** All appointment times are interpreted in the clinic's time zone. */
  timeZone: 'Europe/Athens',
  /** How far ahead patients can book. */
  bookingHorizonDays: 60,
};
