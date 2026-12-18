import { ShipmentModel, type ShipmentStatus } from '../models/Shipment.js';
import {
  buildSupplierReliabilityMap,
  calculateShipmentRiskScore,
  type RiskAssessment,
} from './riskScoringService.js';
import { runExceptionDetection } from './exceptionDetectionService.js';

export interface AssistantReferencedShipment {
  shipmentId: string;
  productName: string;
  status: ShipmentStatus;
  riskScore: number;
  riskClassification: RiskAssessment['classification'];
  detail: string;
}

export interface AssistantQueryResponse {
  query: string;
  matchedRule: string;
  answer: string;
  referencedShipments: AssistantReferencedShipment[];
  suggestedQuestions: string[];
  generatedAt: string;
}

export const SUGGESTED_ASSISTANT_QUESTIONS = [
  'Which shipments are delayed?',
  'Which shipments are missing?',
  'Which shipments are at high risk?',
  'How many shipments are currently in transit?',
  'What should we investigate first?',
];

export async function answerOperationalQuery(rawQuery: string): Promise<AssistantQueryResponse> {
  const query = rawQuery.trim();
  const normalized = query.toLowerCase();

  const [shipments, exceptionsResult] = await Promise.all([
    ShipmentModel.findAll({ sortBy: 'updatedAt', sortOrder: 'desc' }),
    runExceptionDetection(),
  ]);

  const supplierMap = buildSupplierReliabilityMap(shipments);
  const scoredShipments = shipments.map((s) => ({
    shipment: s,
    risk: calculateShipmentRiskScore(s, supplierMap),
  }));

  if (
    normalized.includes('investigate') ||
    normalized.includes('first') ||
    normalized.includes('priority') ||
    normalized.includes('urgent')
  ) {
    const activeRanked = scoredShipments
      .filter(({ shipment }) => shipment.status !== 'Delivered')
      .sort((a, b) => {
        const aMissing = a.shipment.status === 'Missing' ? 1 : 0;
        const bMissing = b.shipment.status === 'Missing' ? 1 : 0;
        if (aMissing !== bMissing) return bMissing - aMissing;
        return b.risk.score - a.risk.score;
      });

    const top = activeRanked.slice(0, 3);
    if (top.length === 0) {
      return {
        query,
        matchedRule: 'RULE_PRIORITY_TRIAGE',
        answer:
          'All tracked shipments are delivered or have zero active transit issues. No immediate investigation is required.',
        referencedShipments: [],
        suggestedQuestions: SUGGESTED_ASSISTANT_QUESTIONS,
        generatedAt: new Date().toISOString(),
      };
    }

    const first = top[0];
    const matchingAlert = exceptionsResult.activeAlerts.find(
      (a) => a.shipmentId === first.shipment.shipmentId
    );

    const lines = top.map(
      ({ shipment, risk }, idx) =>
        `${idx + 1}. ${shipment.shipmentId} (${shipment.status}, Risk ${risk.score}/100 - ${risk.classification}): ${shipment.origin} → ${shipment.destination}`
    );

    return {
      query,
      matchedRule: 'RULE_PRIORITY_TRIAGE',
      answer:
        `Investigate ${first.shipment.shipmentId} first (${first.shipment.status}, Risk Score ${first.risk.score}/100 — ${first.risk.classification}). ` +
        `${matchingAlert ? `Recommended action: ${matchingAlert.recommendedAction}` : ''}\n\nTop priority queue:\n${lines.join('\n')}`,
      referencedShipments: top.map(({ shipment, risk }) => ({
        shipmentId: shipment.shipmentId,
        productName: shipment.productName,
        status: shipment.status,
        riskScore: risk.score,
        riskClassification: risk.classification,
        detail: risk.factors[0]?.detail || shipment.status,
      })),
      suggestedQuestions: SUGGESTED_ASSISTANT_QUESTIONS,
      generatedAt: new Date().toISOString(),
    };
  }

  if (normalized.includes('missing') || normalized.includes('lost')) {
    const missing = scoredShipments.filter(({ shipment }) => shipment.status === 'Missing');
    const answer =
      missing.length === 0
        ? 'There are currently 0 shipments marked as Missing.'
        : `${missing.length} shipment(s) are currently Missing: ${missing
            .map(({ shipment, risk }) => `${shipment.shipmentId} (Risk ${risk.score}/100)`)
            .join(', ')}.`;

    return {
      query,
      matchedRule: 'RULE_MISSING_SHIPMENTS',
      answer,
      referencedShipments: missing.map(({ shipment, risk }) => {
        const last = shipment.trackingHistory[shipment.trackingHistory.length - 1];
        return {
          shipmentId: shipment.shipmentId,
          productName: shipment.productName,
          status: shipment.status,
          riskScore: risk.score,
          riskClassification: risk.classification,
          detail: last?.location || shipment.origin,
        };
      }),
      suggestedQuestions: SUGGESTED_ASSISTANT_QUESTIONS,
      generatedAt: new Date().toISOString(),
    };
  }

  if (normalized.includes('delay') || normalized.includes('late')) {
    const delayed = scoredShipments.filter(({ shipment }) => shipment.status === 'Delayed');
    const answer =
      delayed.length === 0
        ? 'There are currently 0 shipments marked as Delayed.'
        : `${delayed.length} shipment(s) are currently Delayed: ${delayed
            .map(
              ({ shipment, risk }) =>
                `${shipment.shipmentId} (${shipment.destination}, Risk ${risk.score}/100)`
            )
            .join('; ')}.`;

    return {
      query,
      matchedRule: 'RULE_DELAYED_SHIPMENTS',
      answer,
      referencedShipments: delayed.map(({ shipment, risk }) => {
        const last = shipment.trackingHistory[shipment.trackingHistory.length - 1];
        return {
          shipmentId: shipment.shipmentId,
          productName: shipment.productName,
          status: shipment.status,
          riskScore: risk.score,
          riskClassification: risk.classification,
          detail: last?.notes || last?.location || 'Delayed in transit',
        };
      }),
      suggestedQuestions: SUGGESTED_ASSISTANT_QUESTIONS,
      generatedAt: new Date().toISOString(),
    };
  }

  if (
    normalized.includes('high risk') ||
    normalized.includes('risk') ||
    normalized.includes('critical')
  ) {
    const highRisk = scoredShipments
      .filter(({ shipment, risk }) => shipment.status !== 'Delivered' && risk.score >= 61)
      .sort((a, b) => b.risk.score - a.risk.score);

    const answer =
      highRisk.length === 0
        ? 'No active shipments currently have a High Risk or Critical Risk score (61–100).'
        : `${highRisk.length} shipment(s) have High or Critical Risk scores (61–100): ${highRisk
            .map(
              ({ shipment, risk }) =>
                `${shipment.shipmentId} (${risk.score}/100 ${risk.classification})`
            )
            .join(', ')}.`;

    return {
      query,
      matchedRule: 'RULE_HIGH_RISK_SHIPMENTS',
      answer,
      referencedShipments: highRisk.map(({ shipment, risk }) => ({
        shipmentId: shipment.shipmentId,
        productName: shipment.productName,
        status: shipment.status,
        riskScore: risk.score,
        riskClassification: risk.classification,
        detail:
          risk.factors
            .filter((f) => f.points >= 12)
            .map((f) => f.factor)
            .join(', ') || risk.classification,
      })),
      suggestedQuestions: SUGGESTED_ASSISTANT_QUESTIONS,
      generatedAt: new Date().toISOString(),
    };
  }

  if (
    normalized.includes('in transit') ||
    normalized.includes('in-transit') ||
    normalized.includes('transit')
  ) {
    const inTransit = scoredShipments.filter(({ shipment }) => shipment.status === 'In Transit');
    const dispatched = scoredShipments.filter(({ shipment }) => shipment.status === 'Dispatched');

    const answer = `There are currently ${inTransit.length} shipment(s) strictly "In Transit" (plus ${dispatched.length} "Dispatched" outbound).${
      inTransit.length > 0
        ? ` Active in-transit IDs: ${inTransit.map(({ shipment }) => shipment.shipmentId).join(', ')}.`
        : ''
    }`;

    return {
      query,
      matchedRule: 'RULE_IN_TRANSIT_COUNT',
      answer,
      referencedShipments: inTransit.map(({ shipment, risk }) => ({
        shipmentId: shipment.shipmentId,
        productName: shipment.productName,
        status: shipment.status,
        riskScore: risk.score,
        riskClassification: risk.classification,
        detail: `${shipment.origin} → ${shipment.destination}`,
      })),
      suggestedQuestions: SUGGESTED_ASSISTANT_QUESTIONS,
      generatedAt: new Date().toISOString(),
    };
  }

  return {
    query,
    matchedRule: 'RULE_FLEET_SUMMARY',
    answer:
      `Fleet summary from SQLite3 (${shipments.length} total shipments): ` +
      `${scoredShipments.filter((s) => s.shipment.status === 'In Transit').length} In Transit, ` +
      `${exceptionsResult.summary.delayedShipments} Delayed, ` +
      `${exceptionsResult.summary.missingShipments} Missing, ` +
      `${exceptionsResult.summary.highRiskShipments} High/Critical Risk (score ≥ 61), and ` +
      `${exceptionsResult.summary.resolvedExceptions} Resolved exceptions. ` +
      `Ask about delayed, missing, high-risk, in-transit counts, or what to investigate first.`,
    referencedShipments: exceptionsResult.highRiskShipments.slice(0, 3).map((item) => ({
      shipmentId: item.shipmentId,
      productName: item.productName,
      status: item.status,
      riskScore: item.riskAssessment.score,
      riskClassification: item.riskAssessment.classification,
      detail: item.riskAssessment.factors[0]?.detail || item.status,
    })),
    suggestedQuestions: SUGGESTED_ASSISTANT_QUESTIONS,
    generatedAt: new Date().toISOString(),
  };
}
