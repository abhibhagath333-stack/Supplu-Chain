import type { NextFunction, Request, Response } from 'express';
import { ExceptionRecordModel } from '../models/ExceptionRecord.js';
import { AppError } from '../middleware/validate.js';
import { runExceptionDetection } from '../services/exceptionDetectionService.js';

export async function getAlerts(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const severityFilter =
      typeof req.query.severity === 'string' ? req.query.severity : undefined;
    const statusFilter =
      typeof req.query.status === 'string' ? req.query.status : undefined;

    const result = await runExceptionDetection({
      severity: severityFilter,
      status: statusFilter,
    });

    res.status(200).json({
      success: true,
      data: result.activeAlerts,
      resolvedAlerts: result.resolvedAlerts,
      highRiskShipments: result.highRiskShipments,
      summary: result.summary,
      meta: {
        total: result.activeAlerts.length,
        criticalCount: result.activeAlerts.filter((a) => a.severity === 'Critical').length,
        warningCount: result.activeAlerts.filter((a) => a.severity === 'Warning').length,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function resolveAlert(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawId = req.params.alertId;
    const alertId = Array.isArray(rawId) ? rawId[0] : rawId;
    const note =
      typeof req.body?.resolutionNote === 'string' && req.body.resolutionNote.trim()
        ? req.body.resolutionNote.trim()
        : 'Marked resolved by dispatcher.';

    await runExceptionDetection();

    const updated = await ExceptionRecordModel.resolve(alertId, note);

    if (!updated) {
      throw new AppError(404, 'ALERT_NOT_FOUND', `Exception alert "${alertId}" not found.`);
    }

    res.status(200).json({
      success: true,
      message: `Exception ${alertId} marked as Resolved.`,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function reopenAlert(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawId = req.params.alertId;
    const alertId = Array.isArray(rawId) ? rawId[0] : rawId;

    const updated = await ExceptionRecordModel.reopen(alertId);

    if (!updated) {
      throw new AppError(404, 'ALERT_NOT_FOUND', `Exception alert "${alertId}" not found.`);
    }

    res.status(200).json({
      success: true,
      message: `Exception ${alertId} reopened.`,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}
