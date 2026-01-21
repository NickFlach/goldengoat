/**
 * GoldenGoat API Server
 * REST/GraphQL gateway for the GoldenGoat protocol
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer } from 'http';

import { scoreRoutes } from './routes/scores';
import { achievementRoutes } from './routes/achievements';
import { leaderboardRoutes } from './routes/leaderboard';
import { governanceRoutes } from './routes/governance';
import { webhookRoutes } from './routes/webhooks';
import { healthRoutes } from './routes/health';
import { errorHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/requestLogger';
import { GoldenGoatService } from './services/GoldenGoatService';
import { IndexerService } from './services/IndexerService';
import { CacheService } from './services/CacheService';

// Configuration
const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';

// Initialize services
const cache = new CacheService();
const goldenGoatService = new GoldenGoatService(cache);
const indexerService = new IndexerService(goldenGoatService);

// Create Express app
const app = express();

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGINS?.split(',') || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per window
  message: 'Too many requests, please try again later.',
});
app.use(limiter);

// Body parsing
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use(requestLogger);

// Health check (no auth required)
app.use('/health', healthRoutes);

// API routes
app.use('/api/v1/scores', scoreRoutes(goldenGoatService));
app.use('/api/v1/achievements', achievementRoutes(goldenGoatService));
app.use('/api/v1/leaderboard', leaderboardRoutes(goldenGoatService));
app.use('/api/v1/governance', governanceRoutes(goldenGoatService));
app.use('/api/v1/webhooks', webhookRoutes(goldenGoatService));

// Error handling
app.use(errorHandler);

// Create HTTP server
const server = createServer(app);

// Start server
server.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════════════════════════════════╗
║                                                               ║
║     🐐 GoldenGoat API Server                                  ║
║                                                               ║
║     Environment: ${NODE_ENV.padEnd(43)}║
║     Port: ${PORT.toString().padEnd(50)}║
║                                                               ║
║     Endpoints:                                                ║
║       GET  /health                                            ║
║       GET  /api/v1/scores/:address                            ║
║       GET  /api/v1/scores/:address/aggregated                 ║
║       POST /api/v1/achievements                               ║
║       GET  /api/v1/leaderboard                                ║
║       GET  /api/v1/governance/proposals                       ║
║                                                               ║
╚═══════════════════════════════════════════════════════════════╝
  `);

  // Start indexer
  indexerService.start().catch(console.error);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully...');
  server.close(() => {
    indexerService.stop();
    cache.disconnect();
    process.exit(0);
  });
});

export default app;
