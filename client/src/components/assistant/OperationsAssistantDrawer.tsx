import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Send, Sparkles, Trash2, X } from 'lucide-react';
import { ApiError, queryAssistant } from '@/lib/api';
import { STORAGE_KEYS, readLocalStorage, writeLocalStorage } from '@/lib/storage';
import type { AssistantQueryResponse } from '@/types/shipment';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RiskScoreBadge, ShipmentStatusBadge } from '@/components/shared/StatusBadge';

const QUICK_QUESTIONS = [
  'Which shipments are delayed?',
  'Which shipments are missing?',
  'Which shipments are at high risk?',
  'How many shipments are currently in transit?',
  'What should we investigate first?',
];

export function OperationsAssistantDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<AssistantQueryResponse[]>(() =>
    readLocalStorage<AssistantQueryResponse[]>(STORAGE_KEYS.ASSISTANT_HISTORY, [])
  );

  useEffect(() => {
    writeLocalStorage(STORAGE_KEYS.ASSISTANT_HISTORY, history.slice(-20));
  }, [history]);

  if (!open) return null;

  const runQuery = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed) return;

    setLoading(true);
    setError(null);
    setInput('');
    try {
      const response = await queryAssistant(trimmed);
      setHistory((prev) => [...prev, response]);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reach Operations Assistant endpoint.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border bg-navy-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold">Operations Assistant</h2>
              <p className="text-[11px] text-slate-300">
                Rule-Based Dispatch Triage &bull; Live SQLite3 Data
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => setHistory([])}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-navy-800 hover:text-white"
                title="Clear conversation history"
                aria-label="Clear conversation history"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-navy-800 hover:text-white"
              aria-label="Close Operations Assistant"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Quick Questions */}
        <div className="border-b border-border bg-slate-50/80 px-4 py-3">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Sparkles className="h-3 w-3 text-primary" />
            Quick Operational Queries
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => void runQuery(q)}
                className="rounded-full border border-border bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-primary hover:text-primary disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Conversation Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {history.length === 0 && !error && (
            <div className="rounded-xl border border-dashed border-border bg-slate-50/60 p-5 text-center">
              <Bot className="mx-auto h-7 w-7 text-primary" />
              <p className="mt-2 text-xs font-semibold text-slate-900">
                Transparent Rule-Based Dispatch Assistant
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                Ask a question above or type below. Answers are computed directly from live
                SQLite3 shipment records, delay risk scores, and automatic exception rules.
              </p>
            </div>
          )}

          {history.map((item, idx) => (
            <div key={`${item.generatedAt}-${idx}`} className="space-y-2.5">
              {/* User Question */}
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-xl rounded-tr-sm bg-navy-900 px-3.5 py-2 text-xs font-medium text-white">
                  {item.query}
                </div>
              </div>

              {/* Assistant Answer */}
              <div className="rounded-xl rounded-tl-sm border border-border bg-slate-50/80 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary border border-blue-200">
                    {item.matchedRule}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    Live DB Query
                  </span>
                </div>

                <p className="whitespace-pre-line text-xs leading-relaxed text-slate-800">
                  {item.answer}
                </p>

                {item.referencedShipments.length > 0 && (
                  <div className="space-y-1.5 border-t border-border/80 pt-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Referenced Shipments
                    </p>
                    {item.referencedShipments.map((s) => (
                      <button
                        key={s.shipmentId}
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(`/shipments/${s.shipmentId}`);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-white px-2.5 py-2 text-left transition hover:border-primary"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[11px] font-bold text-primary">
                              {s.shipmentId}
                            </span>
                            <ShipmentStatusBadge status={s.status} />
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-slate-600">{s.detail}</p>
                        </div>
                        <RiskScoreBadge
                          score={s.riskScore}
                          classification={s.riskClassification}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="rounded-xl border border-border bg-slate-50 p-3 text-xs text-muted-foreground">
              Querying live shipments &amp; evaluating risk rules...
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </div>
          )}
        </div>

        {/* Input Footer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runQuery(input);
          }}
          className="flex items-center gap-2 border-t border-border bg-card p-3.5"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask e.g. What should we investigate first?"
            className="text-xs"
            disabled={loading}
          />
          <Button type="submit" size="icon" disabled={loading || !input.trim()}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </aside>
    </div>
  );
}
