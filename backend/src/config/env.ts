import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'], {
      errorMap: () => ({ message: "NODE_ENV must be 'development', 'test', or 'production'" }),
    })
    .default('development'),

  PORT: z.preprocess(
    (val) => (val === undefined || val === '' ? 4000 : val),
    z.coerce
      .number({ invalid_type_error: 'PORT must be an integer between 1 and 65535' })
      .int('PORT must be an integer')
      .min(1, 'PORT must be between 1 and 65535')
      .max(65535, 'PORT must be between 1 and 65535')
  ),

  FRONTEND_ORIGIN: z.preprocess(
    (val) => (val === undefined || val === '' ? 'http://localhost:5173' : val),
    z
      .string()
      .refine((val) => {
        try {
          const url = new URL(val);
          return url.protocol === 'http:' || url.protocol === 'https:';
        } catch {
          return false;
        }
      }, 'FRONTEND_ORIGIN must be a valid HTTP or HTTPS origin (e.g. http://localhost:5173)')
      .transform((val) => new URL(val).origin)
  ),

  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'], {
      errorMap: () => ({
        message: "LOG_LEVEL must be one of: 'fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'",
      }),
    })
    .default('info'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('\n[Configuration Error] Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    const key = issue.path.join('.') || 'Configuration';
    console.error(`  - ${key}: ${issue.message}`);
  }
  console.error('Please verify your .env file or environment variables before starting.\n');
  process.exit(1);
}

export const env = parsed.data;
export type Env = z.infer<typeof envSchema>;
