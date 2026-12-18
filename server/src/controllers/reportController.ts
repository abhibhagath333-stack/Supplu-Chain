import type { NextFunction, Request, Response } from 'express';
import { ReportModel, REPORT_TYPES } from '../models/ReportRecord.js';
import { AppError } from '../middleware/validate.js';
import { listAllReports } from '../services/reportService.js';

export async function getReports(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const reportType =
      typeof req.query.reportType === 'string' ? req.query.reportType : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;

    const result = await listAllReports({ reportType, status });

    res.status(200).json({
      success: true,
      data: result.reports,
      summary: result.summary,
    });
  } catch (error) {
    next(error);
  }
}

export async function createReport(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as {
      reportType?: (typeof REPORT_TYPES)[number];
      title?: string;
      summary?: string;
      shipmentId?: string | null;
      productId?: string | null;
      warehouse?: string | null;
      payload?: Record<string, unknown>;
    };

    if (!body.title || !body.summary) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Report title and summary are required.');
    }

    const reportType =
      body.reportType && REPORT_TYPES.includes(body.reportType)
        ? body.reportType
        : 'warehouse_alert';

    const saved = await ReportModel.upsert({
      reportId: `RPT-USR-${Date.now()}`,
      reportType,
      title: body.title.trim(),
      summary: body.summary.trim(),
      status: 'Recorded',
      shipmentId: body.shipmentId ?? null,
      productId: body.productId ?? null,
      warehouse: body.warehouse ?? null,
      payload: body.payload ?? {},
    });

    res.status(201).json({
      success: true,
      data: saved,
    });
  } catch (error) {
    next(error);
  }
}
