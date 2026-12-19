import test from 'node:test';
import assert from 'node:assert/strict';

import { createPersistedState, loadPlayerState } from './usePersistence.ts';
import type { Entity, SimulationState } from '../data/ontology.ts';

test('createPersistedState captures current player progress', () => {
    const entity: Entity = {
        id: 7,
        name: 'Test entity',
        type: 'organization',
        threat: 'high',
        risk: 24,
        x: 0,
        y: 0,
        lat: null,
        lng: null,
        city: 'Rome',
        desc: 'Test entity',
        sources: ['SIGINT'],
        investigationLevel: 2,
        playerFlags: {
            priority: true,
            watchlist: false,
            investigated: true,
            resolved: false,
        },
        totalEvidenceQuality: 85,
    };
    const state: SimulationState = {
        entities: [entity],
        connections: [],
        events: [],
        alerts: [],
        sources: [],
        phase: { name: 'Test phase', description: 'Test', day: 1, alertLevel: 'low' },
        elapsedMinutes: 0,
        elapsedHours: 0,
        elapsedDays: 0,
        tick: 0,
        playerResources: {
            budget: 500,
            maxBudget: 1000,
            agents: 5,
            maxAgents: 10,
            dataCredits: 10,
            influence: 5,
        },
        objectives: [],
        consequenceLogs: [{
            id: 'response-8',
            time: 1234,
            type: 'alert_response',
            message: 'Risk reduced',
            entityId: 8,
        }],
        achievements: [],
        totalScore: 125,
    };

    const persisted = createPersistedState(
        {
            ...state,
            entities: [entity, {
                ...entity,
                id: 8,
                name: 'Alert response entity',
                risk: 12,
                threat: 'low',
                investigationLevel: 0,
                playerFlags: undefined,
                totalEvidenceQuality: undefined,
            }],
        },
        new Set([11]),
        new Set(['SIGINT']),
        new Set(['graph', 'timeline']),
        1234
    );

    assert.equal(persisted.entityStates[7].investigationLevel, 2);
    assert.equal(persisted.entityStates[7].risk, 24);
    assert.equal(persisted.entityStates[7].totalEvidenceQuality, 85);
    assert.equal(persisted.entityStates[8].risk, 12);
    assert.equal(persisted.entityStates[8].threat, 'low');
    assert.deepEqual(persisted.dismissedAlerts, [11]);
    assert.deepEqual(persisted.enabledSources, ['SIGINT']);
    assert.deepEqual(persisted.viewsVisited, ['graph', 'timeline']);
    assert.equal(persisted.totalScore, 125);
    assert.equal(persisted.sessionStartTime, 1234);
});

test('loadPlayerState supplies defaults for saves created before progress fields existed', () => {
    const originalWindow = globalThis.window;
    const originalLocalStorage = globalThis.localStorage;
    const legacySave = JSON.stringify({
        playerResources: {
            budget: 500,
            agents: 5,
            dataCredits: 10,
            influence: 5,
        },
        entityStates: {},
        objectiveStates: {},
        savedAt: Date.now(),
    });
    const storage = new Map([['palantir-player-state', legacySave]]);

    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: {
            localStorage: {
                getItem: (key: string) => storage.get(key) ?? null,
                removeItem: (key: string) => storage.delete(key),
                setItem: (key: string, value: string) => storage.set(key, value),
            },
        },
    });
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: (key: string) => storage.get(key) ?? null,
            removeItem: (key: string) => storage.delete(key),
            setItem: (key: string, value: string) => storage.set(key, value),
        },
    });

    try {
        const loaded = loadPlayerState();

        assert.deepEqual(loaded?.dismissedAlerts, []);
        assert.deepEqual(loaded?.trackedAlerts, []);
        assert.deepEqual(loaded?.achievements, []);
        assert.deepEqual(loaded?.viewsVisited, []);
    } finally {
        if (originalWindow === undefined) {
            Reflect.deleteProperty(globalThis, 'window');
        } else {
            Object.defineProperty(globalThis, 'window', {
                configurable: true,
                value: originalWindow,
            });
        }
        if (originalLocalStorage === undefined) {
            Reflect.deleteProperty(globalThis, 'localStorage');
        } else {
            Object.defineProperty(globalThis, 'localStorage', {
                configurable: true,
                value: originalLocalStorage,
            });
        }
    }
});