import express, { type Request, Response, NextFunction } from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import cookieParser from "cookie-parser";
import { registerRoutes } from "./routes";
import { initializeScheduler } from "./scheduler";
import { setupVite, serveStatic, log } from "./vite";
import { storage } from "./storage";

const app = express();

// Trust proxy (required for correct IP detection behind reverse proxy)
app.set("trust proxy", 1);

// HTTPS enforcement in production (HIPAA 164.312(e)(1))
// Excludes /api/health so Railway startup probes are never redirected
app.use((req, res, next) => {
  if (
    req.path !== "/api/health" &&
    req.headers["x-forwarded-proto"] !== "https" &&
    process.env.NODE_ENV === "production" &&
    process.env.DISABLE_HTTPS_REDIRECT !== "true"
  ) {
    return res.redirect(301, `https://${req.headers.host}${req.url}`);
  }
  next();
});

const isDev = process.env.NODE_ENV !== "production";

// Security headers via helmet
app.use(helmet({
  contentSecurityPolicy: isDev ? false : {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://www.googletagmanager.com", "https://www.google-analytics.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:", "blob:"],
      connectSrc: ["'self'", "https://www.google-analytics.com", "https://api.secure.thoroughcare.com", "wss://*.twilio.com", "https://*.twilio.com", "https://eventgw.twilio.com"],
      mediaSrc: ["'self'", "blob:", "https://media.twiliocdn.com"],
      frameSrc: ["'none'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: isDev ? false : { policy: "same-origin" as const },
  crossOriginResourcePolicy: isDev ? false : undefined,
  hsts: isDev ? false : {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
  frameguard: isDev ? false : { action: "sameorigin" as const },
}));

// CORS configuration - restrict to explicit origins in production
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map(o => o.trim())
    : isDev ? true : false,
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 86400,
}));

// Global rate limiter — 1000 requests per 15 minutes per IP.
// The admin dashboard polls sync status every 2.5 s and makes several
// API calls per page interaction, so 100 was far too restrictive.
// The login endpoint has its own tighter limit (5/15 min) for security.
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests, please try again later." },
  skip: (req) => !req.path.startsWith("/api"),
}));

// Cookie parser (for httpOnly session cookies -- HIPAA 164.312(d))
app.use(cookieParser());

// Request body size limits (50mb for audio uploads)
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(express.raw({ type: ["audio/*"], limit: "50mb" }));

// Cache-control headers middleware for static assets
app.use((req, res, next) => {
  const requestPath = req.path;

  // Service worker, version.json, and manifest should never be cached
  if (requestPath === '/sw.js' || requestPath === '/version.json' || requestPath === '/manifest.json') {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  // Cache static assets with hashed filenames for 1 year
  else if (requestPath.match(/\.(js|css)$/) && requestPath.includes('-')) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
  // Cache images and fonts for 1 year
  else if (requestPath.match(/\.(jpg|jpeg|png|gif|webp|ico|woff2?|ttf|eot|svg)$/)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
  // Don't cache HTML files and API responses
  else if (requestPath.match(/\.html$/) || requestPath === '/' || requestPath.startsWith('/api')) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }

  next();
});

// PHI-safe request logging (HIPAA -- never log response bodies that may contain PHI/PII)
const PHI_ENDPOINTS = [
  "/api/admin/inquiries",
  "/api/admin/dashboard",
  "/api/admin/tc/sample-enrollments",
  "/api/referrals/wound-care",
  "/api/contact",
  "/api/contact-night-coverage",
  "/api/contact-inquiries",
  "/api/admin/users",
  "/api/admin/audit-logs",
  "/api/admin/calls",
  "/api/admin/time-entries",
  "/api/voice/call-logs",
  "/api/voice/patient-lookup",
];

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      const isPhi = PHI_ENDPOINTS.some((ep) => path.startsWith(ep));
      const logLine = isPhi
        ? `${req.method} ${path} ${res.statusCode} in ${duration}ms :: [REDACTED]`
        : `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      log(logLine);
    }
  });

  next();
});

(async () => {
  const server = await registerRoutes(app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    // Don't leak internal error details to clients in production
    const message = status >= 500 ? "Internal Server Error" : (err.message || "Internal Server Error");

    if (status >= 500) {
      console.error("[Error]", err);
    }

    if (!res.headersSent) {
      res.status(status).json({ message });
    }
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // Initialize automated scheduler (nightly TC sync, revenue sync, session cleanup, audit retention)
  initializeScheduler();

  // Use PORT env var (required by Railway, Render, and other PaaS hosts)
  // Falls back to 5000 for local development
  const port = parseInt(process.env.PORT || "5000", 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true,
  }, () => {
    log(`serving on port ${port}`);
  });
})();
