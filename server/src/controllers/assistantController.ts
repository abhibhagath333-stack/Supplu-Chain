import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  SUGGESTED_ASSISTANT_QUESTIONS,
  answerOperationalQuery,
} from '../services/assistantService.js';

export const assistantQuerySchema = z.object({
  query: z.string().trim().min(2, 'Please enter a question (at least 2 characters).').max(300),
});

export function getAssistantSuggestions(_req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    data: {
      suggestions: SUGGESTED_ASSISTANT_QUESTIONS,
      methodology: 'Deterministic Rule-Based Operational Assistant (No external AI API)',
    },
  });
}

export async function queryAssistant(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { query } = req.body as { query: string };
    const result = await answerOperationalQuery(query);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
