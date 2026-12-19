import { createApi } from './server';

const env = (key: string, fallback?: string) => {
  const v = process.env[key] ?? fallback;
  if (v === undefined) throw new Error(`Missing environment variable ${key}`);
  return v;
};

const admin = process.env.MOOVES_ADMIN_EMAIL && process.env.MOOVES_ADMIN_PASSWORD
  ? { email: process.env.MOOVES_ADMIN_EMAIL, name: process.env.MOOVES_ADMIN_NAME ?? 'Mooves Operations', password: process.env.MOOVES_ADMIN_PASSWORD }
  : undefined;

const { server } = createApi({
  databaseFile: env('MOOVES_DB_FILE', './mooves.sqlite'),
  corsOrigins: env('MOOVES_CORS_ORIGINS', 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  bootstrapAdmin: admin,
});

const port = Number(env('PORT', '8787'));
server.listen(port, () => process.stdout.write(`${JSON.stringify({ level: 'info', msg: 'mooves api listening', port })}\n`));
