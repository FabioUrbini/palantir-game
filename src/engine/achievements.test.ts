import test from 'node:test';
import assert from 'node:assert/strict';

import { checkAchievements, getInitialAchievements } from './achievements.ts';
import type { Entity, PlayerResources } from '../data/ontology.ts';

const resources: PlayerResources = {
    budget: 500,
    maxBudget: 1000,
    agents: 5,
    maxAgents: 10,
    dataCredits: 10,
    influence: 5,
};

function makeEntity(id: number): Entity {
    return {
        id,
        name: `Entity ${id}`,
        type: 'organization',
        threat: 'high',
        risk: 50,
        x: 0,
        y: 0,
        lat: null,
        lng: null,
        city: 'Rome',
        desc: 'Test entity',
        sources: ['SIGINT'],
        investigationLevel: 1,
    };
}

test('checkAchievements updates progress without mutating its input', () => {
    const achievements = getInitialAchievements();
    const deepDive = achievements.find(achievement => achievement.id === 'deep_dive');

    const result = checkAchievements(
        achievements,
        [makeEntity(1), makeEntity(2), makeEntity(3)],
        [],
        [],
        resources,
        new Set(['graph']),
        new Set(['SIGINT']),
        Date.now()
    );

    const updatedDeepDive = result.achievements.find(achievement => achievement.id === 'deep_dive');
    assert.equal(deepDive?.progress, 0);
    assert.equal(updatedDeepDive?.progress, 3);
    assert.notEqual(updatedDeepDive, deepDive);
});