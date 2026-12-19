import test from 'node:test';
import assert from 'node:assert/strict';

import { createFollowUpEvent, enhanceInteractiveEvent, getAlertQueue, mergeAlertEvents } from './advancedAlerts.ts';
import type { Entity, TimelineEvent } from '../data/ontology.ts';

const entity: Entity = {
    id: 7,
    name: 'Orion Exchange',
    type: 'organization',
    threat: 'critical',
    risk: 86,
    x: 0,
    y: 0,
    lat: null,
    lng: null,
    city: 'Rome',
    desc: 'Synthetic test entity',
    sources: ['SIGINT', 'FININT', 'HUMINT'],
};

test('enhanceInteractiveEvent adds advanced metadata and options', () => {
    const event: TimelineEvent = {
        id: 99,
        time: '2026-03-10T00:00:00.000Z',
        label: 'Critical traffic spike detected',
        entity: entity.id,
        severity: 'critical',
        source: 'SIGINT',
        requiresResponse: true,
        responseDeadline: '2026-03-10T00:03:00.000Z',
    };

    const enhanced = enhanceInteractiveEvent(event, entity);

    assert.equal(enhanced.alertStage, 1);
    assert.equal(enhanced.alertChainId, 'chain-99');
    assert.ok(enhanced.alertScore && enhanced.alertScore > 80);
    assert.equal(enhanced.alertPriority, 'urgent');
    assert.equal(enhanced.responseOptions?.length, 4);
    assert.equal(enhanced.recommendedResponseId, 'task_force');
});

test('createFollowUpEvent creates a chained follow-up incident', () => {
    const seedEvent = enhanceInteractiveEvent({
        id: 40,
        time: '2026-03-10T00:00:00.000Z',
        label: 'High anomaly cluster detected',
        entity: entity.id,
        severity: 'high',
        source: 'HUMINT',
        requiresResponse: true,
        responseDeadline: '2026-03-10T00:04:00.000Z',
    }, entity);

    const followUp = createFollowUpEvent(seedEvent, seedEvent.responseOptions![1], entity);

    assert.ok(followUp);
    assert.equal(followUp?.alertStage, 2);
    assert.equal(followUp?.alertChainId, seedEvent.alertChainId);
    assert.equal(followUp?.severity, 'medium');
    assert.ok(followUp?.responseOptions?.length);
});

test('mergeAlertEvents preserves resolved state and queued follow-ups', () => {
    const baseEvent = enhanceInteractiveEvent({
        id: 12,
        time: '2026-03-10T00:00:00.000Z',
        label: 'Critical alert',
        entity: entity.id,
        severity: 'critical',
        source: 'CYBER',
        requiresResponse: true,
        responseDeadline: '2026-03-10T00:03:00.000Z',
    }, entity);
    const followUp = createFollowUpEvent(baseEvent, baseEvent.responseOptions![1], entity)!;
    const previousEvents: TimelineEvent[] = [
        {
            ...baseEvent,
            playerResponse: 'contain',
            alertStatus: 'resolved',
            alertOutcome: 'Containment ring held.',
        },
        followUp,
    ];

    const merged = mergeAlertEvents([baseEvent], previousEvents);
    const mergedBaseEvent = merged.find(event => event.id === baseEvent.id);

    assert.equal(mergedBaseEvent?.playerResponse, 'contain');
    assert.equal(mergedBaseEvent?.alertStatus, 'resolved');
    assert.ok(merged.some(event => event.id === followUp.id));
});

test('getAlertQueue orders open incidents by score and deadline', () => {
    const high = enhanceInteractiveEvent({
        id: 1,
        time: '2026-03-10T00:00:00.000Z',
        label: 'High alert',
        entity: entity.id,
        severity: 'high',
        source: 'SIGINT',
        requiresResponse: true,
        responseDeadline: '2026-03-10T00:05:00.000Z',
    }, entity);
    const urgent = enhanceInteractiveEvent({
        id: 2,
        time: '2026-03-10T00:01:00.000Z',
        label: 'Critical alert',
        entity: entity.id,
        severity: 'critical',
        source: 'SIGINT',
        requiresResponse: true,
        responseDeadline: '2026-03-10T00:04:00.000Z',
    }, entity);

    const queue = getAlertQueue([high, urgent], new Set<number>());

    assert.equal(queue[0]?.id, urgent.id);
    assert.equal(queue[1]?.id, high.id);
});