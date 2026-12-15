import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { requestIdMiddleware } from './middlewares/request-id.middleware';
import { requestLoggerMiddleware } from './utils/logger';
import { publicRateLimiter, authRateLimiter } from './middlewares/rate-limit.middleware';
import { errorHandlerMiddleware } from './middlewares/error.middleware';
import { healthRouter } from './routes/health.routes';
import { router } from './routes';
import { razorpayRouter } from './routes/razorpay.routes';
import { env } from './config/env';

export const app = express();

// Trust Proxy (Required for Render/Heroku/Reverse Proxies)
app.set('trust proxy', 1);

// Gzip Compression
app.use(compression());

// 1. Request ID Correlation Middleware
app.use(requestIdMiddleware);

// 2. Security Headers (Helmet)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);

// 3. Centralized CORS Configuration
const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://eduaisys.netlify.app',
  'https://edulyf.netlify.app',
  'https://edulyfe.netlify.app',
  'https://edutrackcom.netlify.app',
  'https://appsms.netlify.app',
  'https://edutrack-backend-0fyq.onrender.com',
  'https://appsms-076a.onrender.com',
  ...(env.FRONTEND_URL
    ? env.FRONTEND_URL.split(',').map((url: string) => url.trim().replace(/\/+$/, ''))
    : []),
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      const isLocal =
        env.NODE_ENV !== 'production' &&
        (normalized.startsWith('http://localhost:') || normalized.startsWith('http://127.0.0.1:'));

      if (isLocal || allowedOrigins.includes(normalized)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'x-expected-updated-at',
      'idempotency-key',
      'x-tenant-id',
    ],
  }),
);

// Body Parser (with rawBody capture for cryptographic webhook signature verification)
app.use(
  express.json({
    limit: '10mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

// 4. Rate Limiting
app.use('/api/auth/login', authRateLimiter);
app.use('/api/v1/auth/login', authRateLimiter);
app.use('/api/auth/refresh', authRateLimiter);
app.use('/api/v1/auth/refresh', authRateLimiter);
app.use('/api/auth/verify-otp', authRateLimiter);
app.use('/api/v1/admission/verify-otp', authRateLimiter);
app.use('/api', publicRateLimiter);

// 5. Structured Request Logger & Slow-Endpoint Telemetry
app.use(requestLoggerMiddleware);
app.use((req, res, next) => {
  const reqId =
    (req.headers['x-correlation-id'] as string) ||
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  res.setHeader('x-request-id', reqId);
  const startHr = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startHr) / 1e6;
    if (durationMs > 2500 || res.statusCode >= 500) {
      console.warn(
        `[PerfTelemetry] ${req.method} ${req.originalUrl} status=${res.statusCode} duration=${durationMs.toFixed(0)}ms requestId=${reqId}`,
      );
    }
  });
  next();
});

// Health Check Probes
app.use('/health', healthRouter);

// API Routes
app.use('/api', router);
app.use(razorpayRouter);

// 404 Handler
app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: 'RESOURCE_NOT_FOUND',
    message: `Route ${req.method} ${req.path} not found`,
    timestamp: new Date().toISOString(),
    requestId: (req as any).id || 'req-unknown',
  });
});

// 6. Centralized Error Handler (Phase 2.3 Compliant)
app.use(errorHandlerMiddleware);
