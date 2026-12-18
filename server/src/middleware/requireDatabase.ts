import type { NextFunction, Request, Response } from 'express';
import { getDatabaseStatus } from '../config/db.js';

export function requireDatabase(_req: Request, res: Response, next: NextFunction): void {
  const status = getDatabaseStatus();

  if (!status.connected) {
    res.status(503).json({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message:
          status.error ||
          'SQLite3 database is not initialized. Restart the backend server or verify write permissions for SQLITE_DB_PATH.',
      },
    });
    return;
  }

  next();
}
