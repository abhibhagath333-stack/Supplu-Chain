import { ShieldAlert } from 'lucide-react';
import type { RiskAssessment } from '@/types/shipment';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RiskScoreBadge } from '@/components/shared/StatusBadge';

export function RiskAssessmentCard({ assessment }: { assessment: RiskAssessment }) {
  const barColor =
    assessment.classification === 'Critical Risk'
      ? 'bg-red-600'
      : assessment.classification === 'High Risk'
        ? 'bg-amber-500'
        : assessment.classification === 'Medium Risk'
          ? 'bg-blue-600'
          : 'bg-emerald-500';

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <ShieldAlert className="h-4 w-4 text-primary" />
            Explainable Delay Risk Score
          </CardTitle>
          <RiskScoreBadge score={assessment.score} classification={assessment.classification} />
        </div>
        <CardDescription>{assessment.methodology}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* 0-100 Score Meter */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700">Risk Score (0–100)</span>
            <span className="font-mono font-bold text-slate-900">{assessment.score} / 100</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${barColor}`}
              style={{ width: `${assessment.score}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>0–30 Low</span>
            <span>31–60 Medium</span>
            <span>61–80 High</span>
            <span>81–100 Critical</span>
          </div>
        </div>

        {/* Factor Breakdown */}
        <div className="space-y-2 border-t border-border/80 pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Contributing Factors
          </p>
          {assessment.factors.map((f, idx) => (
            <div
              key={`${f.factor}-${idx}`}
              className="flex items-start justify-between gap-3 rounded-lg border border-border/70 bg-slate-50/70 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-semibold text-slate-800">{f.factor}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{f.detail}</p>
              </div>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                  f.points >= 20
                    ? 'bg-red-50 text-red-700'
                    : f.points >= 10
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-slate-200/70 text-slate-700'
                }`}
              >
                +{f.points}
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
