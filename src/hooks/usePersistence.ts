'use client';

// hooks/usePersistence.ts - localStorage persistence for game state

import type {
    Achievement,
    ConsequenceLog,
    Entity,
    PlayerResources,
    SimulationState,
    TimelineEvent,
} from '../data/ontology';

const STORAGE_KEY = 'palantir-player-state';
const TUTORIAL_KEY = 'palantir-tutorial-completed';

export interface PersistedState {
    playerResources: PlayerResources;
    entityStates: {
        [entityId: number]: {
            investigationLevel: number;
            flags: {
                priority: boolean;
                watchlist: boolean;
                investigated: boolean;
                resolved: boolean;
            };
            investigationBranches?: Entity['investigationBranches'];
            lastActionTime?: number;
            risk?: number;
            threat?: Entity['threat'];
            totalEvidenceQuality?: number;
        };
    };
    dismissedAlerts: number[];
    trackedAlerts: TimelineEvent[];
    objectiveStates: {
        [objectiveId: string]: 'active' | 'completed' | 'failed';
    };
    achievements: Achievement[];
    consequenceLogs: ConsequenceLog[];
    enabledSources: string[];
    totalScore: number;
    viewsVisited: string[];
    sessionStartTime: number;
    savedAt: number;
}

export function createPersistedState(
    state: SimulationState,
    dismissedAlerts: Set<number>,
    enabledSources: Set<string>,
    viewsVisited: Set<string>,
    sessionStartTime: number
): PersistedState {
    const entityStates: PersistedState['entityStates'] = {};
    const riskAdjustedEntityIds = new Set(
        state.consequenceLogs
            .map(log => log.entityId)
            .filter((entityId): entityId is number => entityId !== undefined)
    );
    state.entities.forEach(entity => {
        if (
            entity.playerFlags ||
            entity.investigationLevel ||
            entity.investigationBranches ||
            riskAdjustedEntityIds.has(entity.id)
        ) {
            entityStates[entity.id] = {
                investigationLevel: entity.investigationLevel || 0,
                flags: entity.playerFlags || {
                    priority: false,
                    watchlist: false,
                    investigated: false,
                    resolved: false,
                },
                investigationBranches: entity.investigationBranches,
                lastActionTime: entity.lastActionTime,
                risk: entity.risk,
                threat: entity.threat,
                totalEvidenceQuality: entity.totalEvidenceQuality,
            };
        }
    });

    const objectiveStates: PersistedState['objectiveStates'] = {};
    state.objectives.forEach(objective => {
        objectiveStates[objective.id] = objective.status;
    });

    return {
        playerResources: state.playerResources,
        entityStates,
        dismissedAlerts: Array.from(dismissedAlerts),
        trackedAlerts: state.events.filter(event =>
            event.requiresResponse ||
            Boolean(event.playerResponse) ||
            event.alertStatus === 'dismissed' ||
            (event.alertStage || 1) > 1
        ),
        objectiveStates,
        achievements: state.achievements,
        consequenceLogs: state.consequenceLogs,
        enabledSources: Array.from(enabledSources),
        totalScore: state.totalScore,
        viewsVisited: Array.from(viewsVisited),
        sessionStartTime,
        savedAt: Date.now(),
    };
}

export function savePlayerState(state: PersistedState): void {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
        console.warn('Failed to save player state:', error);
    }
}

export function loadPlayerState(): PersistedState | null {
    if (typeof window === 'undefined') return null;
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (!saved) return null;

        const state = JSON.parse(saved) as Partial<PersistedState>;

        // Check if save is too old (older than 24 hours)
        const maxAge = 24 * 60 * 60 * 1000;
        if (typeof state.savedAt !== 'number' || Date.now() - state.savedAt > maxAge) {
            clearPlayerState();
            return null;
        }

        if (!state.playerResources) return null;

        return {
            ...state,
            playerResources: state.playerResources,
            entityStates: state.entityStates || {},
            dismissedAlerts: state.dismissedAlerts || [],
            trackedAlerts: state.trackedAlerts || [],
            objectiveStates: state.objectiveStates || {},
            achievements: state.achievements || [],
            consequenceLogs: state.consequenceLogs || [],
            enabledSources: state.enabledSources || [],
            totalScore: state.totalScore || 0,
            viewsVisited: state.viewsVisited || [],
            sessionStartTime: state.sessionStartTime || state.savedAt,
            savedAt: state.savedAt,
        };
    } catch (error) {
        console.warn('Failed to load player state:', error);
        return null;
    }
}

export function clearPlayerState(): void {
    if (typeof window === 'undefined') return;
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
        console.warn('Failed to clear player state:', error);
    }
}

export function isTutorialCompleted(): boolean {
    if (typeof window === 'undefined') return true;
    try {
        return localStorage.getItem(TUTORIAL_KEY) === 'true';
    } catch {
        return false;
    }
}

export function setTutorialCompleted(completed: boolean): void {
    if (typeof window === 'undefined') return;
    try {
        if (completed) {
            localStorage.setItem(TUTORIAL_KEY, 'true');
        } else {
            localStorage.removeItem(TUTORIAL_KEY);
        }
    } catch (error) {
        console.warn('Failed to save tutorial state:', error);
    }
}
