import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { ShipmentModel } from '../src/models/Shipment.js';
import { ExceptionRecordModel } from '../src/models/ExceptionRecord.js';
import { seedShipmentsData } from '../src/seed/seedShipments.js';
import {
  buildSupplierReliabilityMap,
  calculateShipmentRiskScore,
  classifyRiskScore,
  type RiskScopingShipment,
} from '../src/services/riskScoringService.js';

describe('CHAIN SIGHT Risk Scoring, Exception Detection & Operations Assistant (SQLite3)', () => {
  const app = createApp();

  before(async () => {
    await connectDatabase(':memory:');
    await ShipmentModel.deleteAll();
    await ExceptionRecordModel.deleteAll();
    await ShipmentModel.insertMany(seedShipmentsData);
  });

  after(async () => {
    await disconnectDatabase();
  });

  it('classifies risk scores cleanly across 0-30, 31-60, 61-80, and 81-100', () => {
    assert.equal(classifyRiskScore(0), 'Low Risk');
    assert.equal(classifyRiskScore(30), 'Low Risk');
    assert.equal(classifyRiskScore(31), 'Medium Risk');
    assert.equal(classifyRiskScore(60), 'Medium Risk');
    assert.equal(classifyRiskScore(61), 'High Risk');
    assert.equal(classifyRiskScore(80), 'High Risk');
    assert.equal(classifyRiskScore(81), 'Critical Risk');
    assert.equal(classifyRiskScore(100), 'Critical Risk');
  });

  it('calculates explainable risk scores for low, medium, high, and critical scenarios', () => {
    const now = new Date();
    const hours = (h: number) => new Date(now.getTime() + h * 3600 * 1000);

    const scenarios: RiskScopingShipment[] = [
      {
        shipmentId: 'TEST-LOW',
        supplierName: 'Reliable Mill',
        status: 'Delivered',
        priority: 'Low',
        delayRisk: 'Low',
        estimatedDelivery: hours(-2),
        actualDelivery: hours(-2.5),
        trackingHistory: [{ status: 'Delivered', location: 'Dock', timestamp: hours(-2.5) }],
      },
      {
        shipmentId: 'TEST-MED',
        supplierName: 'Mixed Mill',
        status: 'In Transit',
        priority: 'Medium',
        delayRisk: 'Medium',
        estimatedDelivery: hours(1.5),
        trackingHistory: [
          { status: 'Delayed', location: 'Midpoint', timestamp: hours(-3) },
          { status: 'In Transit', location: 'Highway', timestamp: hours(-0.2) },
        ],
      },
      {
        shipmentId: 'TEST-HIGH',
        supplierName: 'Mixed Mill',
        status: 'Delayed',
        priority: 'High',
        delayRisk: 'Medium',
        estimatedDelivery: hours(8.0),
        trackingHistory: [{ status: 'Delayed', location: 'Bridge', timestamp: hours(-0.5) }],
      },
      {
        shipmentId: 'TEST-CRIT',
        supplierName: 'Mixed Mill',
        status: 'Missing',
        priority: 'Critical',
        delayRisk: 'High',
        estimatedDelivery: hours(-3),
        trackingHistory: [{ status: 'Missing', location: 'Route 2', timestamp: hours(-4.5) }],
      },
    ];

    const supplierMap = buildSupplierReliabilityMap(scenarios);

    const low = calculateShipmentRiskScore(scenarios[0], supplierMap, now);
    const med = calculateShipmentRiskScore(scenarios[1], supplierMap, now);
    const high = calculateShipmentRiskScore(scenarios[2], supplierMap, now);
    const crit = calculateShipmentRiskScore(scenarios[3], supplierMap, now);

    assert.equal(low.classification, 'Low Risk');
    assert.ok(low.score <= 30);

    assert.equal(med.classification, 'Medium Risk');
    assert.ok(med.score >= 31 && med.score <= 60);

    assert.equal(high.classification, 'High Risk');
    assert.ok(high.score >= 61 && high.score <= 80);

    assert.equal(crit.classification, 'Critical Risk');
    assert.ok(crit.score >= 81 && crit.score <= 100);
    assert.ok(crit.factors.length >= 4);
    assert.ok(crit.methodology.includes('Rule-Based'));
  });

  it('GET /api/shipments enriches shipments with riskAssessment scores and factors', async () => {
    const res = await request(app).get('/api/shipments?limit=5');
    assert.equal(res.status, 200);
    assert.ok(res.body.data.length > 0);
    const first = res.body.data[0];
    assert.ok(typeof first.riskAssessment?.score === 'number');
    assert.ok(first.riskAssessment?.classification);
    assert.ok(Array.isArray(first.riskAssessment?.factors));
  });

  it('GET /api/alerts returns only Delayed and Missing exceptions for resolution and supports resolve/reopen', async () => {
    const res = await request(app).get('/api/alerts');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.summary.criticalExceptions >= 2);
    assert.ok(res.body.summary.delayedShipments >= 3);
    assert.ok(res.body.summary.missingShipments >= 2);
    assert.ok(res.body.highRiskShipments.length >= 3);
    assert.ok(
      res.body.data.every(
        (a: { status: string }) => a.status === 'Delayed' || a.status === 'Missing'
      ),
      'Active exceptions must only include Delayed and Missing shipments'
    );

    const firstAlert = res.body.data[0];
    assert.ok(firstAlert.exceptionType);
    assert.ok(firstAlert.detectionTime);
    assert.ok(firstAlert.recommendedAction);
    assert.ok(typeof firstAlert.riskScore === 'number');

    const resolveRes = await request(app)
      .patch(`/api/alerts/${firstAlert.alertId}/resolve`)
      .send({ resolutionNote: 'Dispatcher confirmed alternate route.' });
    assert.equal(resolveRes.status, 200);

    const afterResolve = await request(app).get('/api/alerts');
    assert.equal(afterResolve.status, 200);
    assert.ok(afterResolve.body.summary.resolvedExceptions >= 1);
    assert.ok(
      afterResolve.body.resolvedAlerts.some(
        (a: { alertId: string }) => a.alertId === firstAlert.alertId
      )
    );

    const reopenRes = await request(app).patch(`/api/alerts/${firstAlert.alertId}/reopen`);
    assert.equal(reopenRes.status, 200);
  });

  it('POST /api/assistant/query answers all 5 operational questions using real SQLite3 data', async () => {
    const questions = [
      { q: 'Which shipments are delayed?', rule: 'RULE_DELAYED_SHIPMENTS' },
      { q: 'Which shipments are missing?', rule: 'RULE_MISSING_SHIPMENTS' },
      { q: 'Which shipments are at high risk?', rule: 'RULE_HIGH_RISK_SHIPMENTS' },
      { q: 'How many shipments are currently in transit?', rule: 'RULE_IN_TRANSIT_COUNT' },
      { q: 'What should we investigate first?', rule: 'RULE_PRIORITY_TRIAGE' },
    ];

    for (const item of questions) {
      const res = await request(app).post('/api/assistant/query').send({ query: item.q });
      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.matchedRule, item.rule);
      assert.ok(typeof res.body.data.answer === 'string' && res.body.data.answer.length > 10);
      assert.ok(Array.isArray(res.body.data.referencedShipments));
    }
  });
});
