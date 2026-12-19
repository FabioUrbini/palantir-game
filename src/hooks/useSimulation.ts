'use client';

// hooks/useSimulation.ts - Master hook with consequences and objectives

import { useState, useEffect, useCallback, useRef } from 'react';
import { getSimulationState } from '../engine/generator';
import { updateSourceCounters } from '../engine/sources';
import { applyInvestigationConsequences, applyAlertResponseConsequences } from '../engine/consequences';
import { updateObjectiveProgress, applyObjectiveRewards } from '../engine/objectives';
import { checkAchievements, calculateScore } from '../engine/achievements';
import { investigatePath, initializeInvestigationBranches, calculateThreatReduction, getMaxInvestigationLevel } from '../engine/investigation';
import { updateAllConnections, applyNetworkEffects, disruptConnection } from '../engine/relationships';
import { getAlertQueue, mergeAlertEvents } from '../engine/advancedAlerts';
import { createPersistedState, loadPlayerState, savePlayerState, type PersistedState } from './usePersistence';
import { useToast } from './useToast';
import type { SimulationState, Entity, TimelineEvent, Achievement, InvestigationPath } from '../data/ontology';

export interface UseSimulationReturn {
    state: SimulationState;
    selectedEntity: Entity | null;
    selectEntity: (id: number | null) => void;
    enabledSources: Set<string>;
    toggleSource: (sourceId: string) => void;
    activeView: 'graph' | 'map' | 'analytics' | 'timeline' | 'query';
    setActiveView: (view: 'graph' | 'map' | 'analytics' | 'timeline' | 'query') => void;
    timeSpeed: number;
    setTimeSpeed: (speed: number) => void;
    handleEntityAction: (entityId: number, action: string) => void;
    handleAlertResponse: (eventId: number, optionId: string) => void;
    activeAlert: TimelineEvent | null;
    dismissAlert: () => void;
    dismissedAlerts: Set<number>;
    reviewAlert: (event: TimelineEvent) => void;
    newAchievements: Achievement[];
    clearNewAchievements: () => void;
}

function mergeSimulationState(generatedState: SimulationState, previousState: SimulationState): SimulationState {
    const previousEntities = new Map(previousState.entities.map(entity => [entity.id, entity]));
    const previousObjectives = new Map(previousState.objectives.map(objective => [objective.id, objective]));
    const previousAchievements = new Map(previousState.achievements.map(achievement => [achievement.id, achievement]));
    const riskAdjustedEntityIds = new Set(
        previousState.consequenceLogs
            .map(log => log.entityId)
            .filter((entityId): entityId is number => entityId !== undefined)
    );

    return {
        ...generatedState,
        entities: generatedState.entities.map(entity => {
            const previousEntity = previousEntities.get(entity.id);
            if (!previousEntity) {
                return entity;
            }

            return {
                ...entity,
                playerFlags: previousEntity.playerFlags,
                investigationLevel: previousEntity.investigationLevel,
                investigationBranches: previousEntity.investigationBranches,
                lastActionTime: previousEntity.lastActionTime,
                risk: riskAdjustedEntityIds.has(entity.id) ? previousEntity.risk : entity.risk,
                threat: riskAdjustedEntityIds.has(entity.id) ? previousEntity.threat : entity.threat,
                totalEvidenceQuality: previousEntity.totalEvidenceQuality ?? entity.totalEvidenceQuality,
            };
        }),
        events: mergeAlertEvents(generatedState.events, previousState.events),
        playerResources: {
            ...generatedState.playerResources,
            ...previousState.playerResources,
        },
        objectives: generatedState.objectives.map(objective => {
            const previousObjective = previousObjectives.get(objective.id);
            return previousObjective
                ? { ...objective, status: previousObjective.status }
                : objective;
        }),
        achievements: generatedState.achievements.map(achievement => {
            const previousAchievement = previousAchievements.get(achievement.id);
            return previousAchievement
                ? {
                    ...achievement,
                    unlocked: previousAchievement.unlocked,
                    unlockedAt: previousAchievement.unlockedAt,
                    progress: previousAchievement.progress,
                }
                : achievement;
        }),
        consequenceLogs: previousState.consequenceLogs,
        totalScore: previousState.totalScore,
    };
}

/**
 * Master hook that drives the entire simulation dashboard
 * - Ticks every second for counter animations
 * - Regenerates full state every 30 seconds
 * - Manages entity selection and source filtering
 * - Handles player actions and resource management
 * - Regenerates resources over time
 * - Applies action consequences
 * - Tracks objective progress
 */
export function useSimulation(): UseSimulationReturn {
    const { showToast } = useToast();
    const [savedState] = useState<PersistedState | null>(() => loadPlayerState());
    const [state, setState] = useState<SimulationState>(() => {
        const generatedState = getSimulationState();

        if (!savedState) {
            return generatedState;
        }

        return mergeSimulationState(generatedState, {
            ...generatedState,
            entities: generatedState.entities.map(entity => {
                const savedEntity = savedState.entityStates[entity.id];
                if (!savedEntity) {
                    return entity;
                }

                return {
                    ...entity,
                    investigationLevel: savedEntity.investigationLevel,
                    playerFlags: savedEntity.flags,
                    investigationBranches: savedEntity.investigationBranches,
                    lastActionTime: savedEntity.lastActionTime,
                    risk: savedEntity.risk ?? entity.risk,
                    threat: savedEntity.threat ?? entity.threat,
                    totalEvidenceQuality: savedEntity.totalEvidenceQuality,
                };
            }),
            events: mergeAlertEvents(generatedState.events, savedState.trackedAlerts || []),
            playerResources: {
                ...generatedState.playerResources,
                ...savedState.playerResources,
            },
            objectives: generatedState.objectives.map(objective => {
                const savedStatus = savedState.objectiveStates[objective.id];
                return savedStatus
                    ? { ...objective, status: savedStatus }
                    : objective;
            }),
            achievements: savedState.achievements,
            consequenceLogs: savedState.consequenceLogs,
            totalScore: savedState.totalScore,
        });
    });
    const [selectedEntityId, setSelectedEntityId] = useState<number | null>(null);
    const [enabledSources, setEnabledSources] = useState<Set<string>>(() => new Set(
        savedState?.enabledSources.length
            ? savedState.enabledSources
            : ['SIGINT', 'FININT', 'OSINT', 'HUMINT', 'GEOINT', 'CYBER', 'SATCOM', 'SOCMED']
    ));
    const [activeView, setActiveView] = useState<'graph' | 'map' | 'analytics' | 'timeline' | 'query'>('graph');
    const [timeSpeed, setTimeSpeed] = useState<number>(1);
    const [activeAlert, setActiveAlert] = useState<TimelineEvent | null>(null);
    const [dismissedAlerts, setDismissedAlerts] = useState<Set<number>>(() => {
        return new Set(savedState?.dismissedAlerts ?? []);
    });
    const [viewsVisited, setViewsVisited] = useState<Set<string>>(() => new Set(
        savedState?.viewsVisited.length ? savedState.viewsVisited : ['graph']
    ));
    const [newAchievements, setNewAchievements] = useState<Achievement[]>([]);
    const sessionStartTime = useRef<number>(savedState?.sessionStartTime ?? Date.now());
    const timeSpeedRef = useRef(timeSpeed);
    const stateRef = useRef(state);
    const dismissedAlertsRef = useRef(dismissedAlerts);
    const enabledSourcesRef = useRef(enabledSources);
    const viewsVisitedRef = useRef(viewsVisited);

    timeSpeedRef.current = timeSpeed;
    stateRef.current = state;
    dismissedAlertsRef.current = dismissedAlerts;
    enabledSourcesRef.current = enabledSources;
    viewsVisitedRef.current = viewsVisited;

    const saveCurrentState = useCallback(() => {
        savePlayerState(createPersistedState(
            stateRef.current,
            dismissedAlertsRef.current,
            enabledSourcesRef.current,
            viewsVisitedRef.current,
            sessionStartTime.current
        ));
    }, []);

    useEffect(() => {
        // Tick every second for counter animations (faster at higher speeds)
        const fastInterval = setInterval(() => {
            setState(prev => ({
                ...prev,
                tick: Date.now(),
                sources: updateSourceCounters(prev.sources, timeSpeedRef.current),
            }));
        }, 1000);

        return () => clearInterval(fastInterval);
    }, []);

    useEffect(() => {
        // Tick for full state regeneration (more frequently at higher speeds)
        const slowInterval = setInterval(() => {
            setState(prev => {
                const currentSpeed = timeSpeedRef.current;
                const newState = getSimulationState(currentSpeed);
                // Update connection dynamics
                const updatedConnections = updateAllConnections(
                    newState.connections,
                    newState.entities,
                    Math.max(1000, 30000 / currentSpeed)
                );
                return mergeSimulationState({
                    ...newState,
                    connections: updatedConnections,
                }, prev);
            });
        }, Math.max(1000, 30000 / timeSpeed));

        return () => clearInterval(slowInterval);
    }, [timeSpeed]);

    // Resource regeneration system
    useEffect(() => {
        const regenInterval = setInterval(() => {
            setState(prev => ({
                ...prev,
                playerResources: {
                    ...prev.playerResources,
                    budget: Math.min(
                        prev.playerResources.budget + 100,
                        prev.playerResources.maxBudget
                    ),
                }
            }));
        }, 60000); // Every minute

        const agentInterval = setInterval(() => {
            setState(prev => ({
                ...prev,
                playerResources: {
                    ...prev.playerResources,
                    agents: Math.min(
                        prev.playerResources.agents + 1,
                        prev.playerResources.maxAgents
                    ),
                }
            }));
        }, 300000); // 5 minutes

        const creditInterval = setInterval(() => {
            setState(prev => ({
                ...prev,
                playerResources: {
                    ...prev.playerResources,
                    dataCredits: Math.min(
                        prev.playerResources.dataCredits + 1,
                        20
                    ),
                }
            }));
        }, 120000); // 2 minutes

        return () => {
            clearInterval(regenInterval);
            clearInterval(agentInterval);
            clearInterval(creditInterval);
        };
    }, []);

    // Objective progress tracking
    useEffect(() => {
        const objectiveInterval = setInterval(() => {
            setState(prev => {
                const updatedObjectives = updateObjectiveProgress(
                    prev.objectives,
                    prev.entities,
                    prev.playerResources
                );

                // Check for newly completed objectives and apply rewards
                let updatedResources = { ...prev.playerResources };
                updatedObjectives.forEach((obj, idx) => {
                    const oldObj = prev.objectives[idx];
                    if (oldObj?.status === 'active' && obj.status === 'completed') {
                        updatedResources = applyObjectiveRewards(obj, updatedResources);
                        const rewardText = [
                            obj.reward.budget ? `+$${obj.reward.budget}` : '',
                            obj.reward.influence ? `+${obj.reward.influence} influence` : ''
                        ].filter(Boolean).join(', ');
                        showToast({
                            type: 'success',
                            message: `Mission Complete: ${obj.title}! Rewards: ${rewardText}`,
                            duration: 6000
                        });
                    }
                });

                return {
                    ...prev,
                    objectives: updatedObjectives,
                    playerResources: updatedResources,
                };
            });
        }, 5000); // Check every 5 seconds

        return () => clearInterval(objectiveInterval);
    }, [showToast]);

    // Achievement checking
    useEffect(() => {
        const achievementInterval = setInterval(() => {
            const currentState = stateRef.current;
            const result = checkAchievements(
                currentState.achievements,
                currentState.entities,
                currentState.objectives,
                currentState.events,
                currentState.playerResources,
                viewsVisitedRef.current,
                enabledSourcesRef.current,
                sessionStartTime.current
            );

            setState(prev => ({
                ...prev,
                achievements: result.achievements,
                totalScore: calculateScore(
                    result.achievements,
                    prev.objectives,
                    prev.entities,
                    prev.playerResources
                ),
            }));

            if (result.newlyUnlocked.length > 0) {
                setNewAchievements(prev => [...prev, ...result.newlyUnlocked]);

                // Show toast for each new achievement
                result.newlyUnlocked.forEach(achievement => {
                    showToast({
                        type: 'success',
                        message: `Achievement Unlocked: ${achievement.icon} ${achievement.title}!`,
                        duration: 5000,
                    });
                });
            }
        }, 3000); // Check every 3 seconds

        return () => clearInterval(achievementInterval);
    }, [showToast]);

    // Periodic state persistence (every 15 seconds)
    useEffect(() => {
        const saveInterval = setInterval(saveCurrentState, 15000);
        window.addEventListener('beforeunload', saveCurrentState);

        return () => {
            clearInterval(saveInterval);
            window.removeEventListener('beforeunload', saveCurrentState);
        };
    }, [saveCurrentState]);

    // Track view changes for achievements
    useEffect(() => {
        setViewsVisited(prev => {
            const next = new Set(prev);
            next.add(activeView);
            return next;
        });
    }, [activeView]);

    // Auto-trigger interactive alerts
    useEffect(() => {
        if (activeAlert) return;

        const interactiveEvents = getAlertQueue(state.events, dismissedAlerts);

        if (interactiveEvents.length > 0) {
            setActiveAlert(interactiveEvents[0]);
        }
    }, [state.events, dismissedAlerts, activeAlert]);

    const selectEntity = useCallback((id: number | null) => {
        setSelectedEntityId(id);
    }, []);

    const toggleSource = useCallback((sourceId: string) => {
        setEnabledSources(prev => {
            const next = new Set(prev);
            if (next.has(sourceId)) {
                next.delete(sourceId);
            } else {
                next.add(sourceId);
            }
            return next;
        });
    }, []);

    const handleEntityAction = useCallback((entityId: number, action: string) => {
        setState(prev => {
            // Calculate resource costs
            let budgetCost = 0;
            let agentCost = 0;
            let dataCreditCost = 0;

            const targetEntity = prev.entities.find(e => e.id === entityId);
            if (!targetEntity) return prev;

            switch (action) {
                case 'investigate':
                    budgetCost = 100;
                    dataCreditCost = 1;
                    break;
                case 'investigate_financial':
                case 'investigate_cyber':
                case 'investigate_humint':
                    const branches = targetEntity.investigationBranches || initializeInvestigationBranches();
                    const path = action.replace('investigate_', '') as InvestigationPath;
                    const branch = branches.find(b => b.path === path);
                    const level = branch ? branch.level : 0;
                    budgetCost = 100 + (level * 100);
                    dataCreditCost = 1 + level;
                    break;
                case 'watchlist':
                    const isOnWatchlist = targetEntity.playerFlags?.watchlist || false;
                    agentCost = isOnWatchlist ? -1 : 1;
                    break;
            }

            // Validate resources
            if (prev.playerResources.budget < budgetCost) return prev;
            if (prev.playerResources.agents < agentCost) return prev;
            if (prev.playerResources.dataCredits < dataCreditCost) return prev;

            let updatedConnections = prev.connections;
            let consequenceLog = null;

            const updatedEntities = prev.entities.map(entity => {
                if (entity.id !== entityId) return entity;

                const flags = entity.playerFlags || {
                    priority: false,
                    watchlist: false,
                    investigated: false,
                    resolved: false,
                };

                switch (action) {
                    case 'priority':
                        flags.priority = !flags.priority;
                        break;
                    case 'investigate':
                        flags.investigated = true;
                        entity.investigationLevel = (entity.investigationLevel || 0) + 1;
                        entity.investigationLevel = Math.min(entity.investigationLevel, 3);

                        // APPLY CONSEQUENCES for level 2 and 3
                        if (entity.investigationLevel >= 2) {
                            const consequences = applyInvestigationConsequences(
                                entity,
                                prev.entities,
                                prev.connections,
                                entity.investigationLevel
                            );
                            updatedConnections = consequences.connections;
                            entity = consequences.entity;
                            consequenceLog = consequences.log;
                        }
                        break;
                    case 'investigate_financial':
                    case 'investigate_cyber':
                    case 'investigate_humint':
                        flags.investigated = true;
                        const path = action.replace('investigate_', '') as InvestigationPath;
                        const existingBranches = entity.investigationBranches || initializeInvestigationBranches();

                        const result = investigatePath(entity, path, existingBranches);
                        entity.investigationBranches = result.branches;
                        entity.investigationLevel = getMaxInvestigationLevel(result.branches);
                        entity.totalEvidenceQuality = result.branches.reduce((sum, b) =>
                            sum + b.evidence.reduce((eSum, e) => eSum + e.impact, 0), 0
                        ) / Math.max(1, result.branches.reduce((sum, b) => sum + b.evidence.length, 0));

                        // Apply threat reduction based on evidence quality
                        const threatReduction = calculateThreatReduction(result.branches);
                        entity.risk = Math.max(0, entity.risk - threatReduction);

                        // Log the investigation
                        consequenceLog = {
                            id: `inv-${entityId}-${path}-${Date.now()}`,
                            time: Date.now(),
                            type: 'investigation' as const,
                            message: `${path.toUpperCase()} investigation revealed ${result.newEvidence.length} new evidence. ${result.newInsights.join(' ')}`,
                            entityId: entityId,
                        };

                        // Show toast notification
                        showToast({
                            type: 'success',
                            message: `Investigation: ${result.newEvidence.length} evidence collected. ${result.unlockedConnections ? 'New connections revealed!' : ''}`,
                        });
                        break;
                    case 'watchlist':
                        flags.watchlist = !flags.watchlist;
                        break;
                    case 'resolve':
                        flags.resolved = !flags.resolved;

                        // Apply network effects when resolving an entity
                        if (flags.resolved) {
                            const networkResult = applyNetworkEffects(
                                entityId,
                                prev.entities,
                                prev.connections
                            );
                            updatedConnections = networkResult.connections;

                            if (networkResult.effects.length > 0) {
                                showToast({
                                    type: 'info',
                                    message: `Network disrupted: ${networkResult.effects[0]}`,
                                });
                            }
                        }
                        break;
                }

                entity.playerFlags = flags;
                entity.lastActionTime = Date.now();

                return entity;
            });

            const updatedResources = {
                ...prev.playerResources,
                budget: prev.playerResources.budget - budgetCost,
                agents: prev.playerResources.agents - agentCost,
                dataCredits: prev.playerResources.dataCredits - dataCreditCost,
            };

            const updatedLogs = consequenceLog
                ? [...prev.consequenceLogs, consequenceLog]
                : prev.consequenceLogs;

            return {
                ...prev,
                entities: updatedEntities,
                connections: updatedConnections,
                playerResources: updatedResources,
                consequenceLogs: updatedLogs,
            };
        });
    }, []);

    const handleAlertResponse = useCallback((eventId: number, optionId: string) => {
        setState(prev => {
            const event = prev.events.find(e => e.id === eventId);
            if (!event) return prev;

            const option = event.responseOptions?.find(o => o.id === optionId);
            if (!option) return prev;

            // Validate resources
            const budgetCost = option.cost.budget || 0;
            const agentCost = option.cost.agents || 0;
            const dataCreditCost = option.cost.dataCredits || 0;
            const influenceCost = option.cost.influence || 0;

            if (prev.playerResources.budget < budgetCost) return prev;
            if (prev.playerResources.agents < agentCost) return prev;
            if (prev.playerResources.dataCredits < dataCreditCost) return prev;
            if (prev.playerResources.influence < influenceCost) return prev;

            // APPLY CONSEQUENCES
            const consequences = applyAlertResponseConsequences(
                event,
                optionId,
                prev.entities
            );

            const updatedEvents = prev.events.map(e => {
                if (e.id === eventId) {
                    return {
                        ...e,
                        playerResponse: optionId,
                        alertStatus: 'resolved' as const,
                        alertOutcome: consequences.log?.message,
                    };
                }
                return e;
            });

            if (consequences.followUpEvent && !updatedEvents.some(e => e.id === consequences.followUpEvent?.id)) {
                updatedEvents.push(consequences.followUpEvent);
                updatedEvents.sort((left, right) => new Date(left.time).getTime() - new Date(right.time).getTime());
            }

            const updatedResources = {
                ...prev.playerResources,
                budget: prev.playerResources.budget - budgetCost,
                agents: prev.playerResources.agents - agentCost,
                dataCredits: prev.playerResources.dataCredits - dataCreditCost,
                influence: prev.playerResources.influence - influenceCost,
            };

            const updatedLogs = consequences.log
                ? [...prev.consequenceLogs, consequences.log]
                : prev.consequenceLogs;

            return {
                ...prev,
                entities: consequences.entities,
                events: updatedEvents,
                playerResources: updatedResources,
                consequenceLogs: updatedLogs,
            };
        });

        setActiveAlert(null);
    }, []);

    const dismissAlert = useCallback(() => {
        if (activeAlert) {
            setDismissedAlerts(prev => {
                const next = new Set(prev);
                next.add(activeAlert.id);
                return next;
            });
            setState(prev => ({
                ...prev,
                events: prev.events.map(event =>
                    event.id === activeAlert.id
                        ? { ...event, alertStatus: 'dismissed' as const }
                        : event
                ),
            }));
        }
        setActiveAlert(null);
    }, [activeAlert]);

    const reviewAlert = useCallback((event: TimelineEvent) => {
        setDismissedAlerts(prev => {
            const next = new Set(prev);
            next.delete(event.id);
            return next;
        });
        setState(prev => ({
            ...prev,
            events: prev.events.map(currentEvent =>
                currentEvent.id === event.id
                    ? { ...currentEvent, alertStatus: 'open' as const }
                    : currentEvent
            ),
        }));
        setActiveAlert(event);
    }, []);

    const selectedEntity = selectedEntityId !== null
        ? state.entities.find(e => e.id === selectedEntityId) || null
        : null;

    const clearNewAchievements = useCallback(() => {
        setNewAchievements([]);
    }, []);

    return {
        state,
        selectedEntity,
        selectEntity,
        enabledSources,
        toggleSource,
        activeView,
        setActiveView,
        timeSpeed,
        setTimeSpeed,
        handleEntityAction,
        handleAlertResponse,
        activeAlert,
        dismissAlert,
        dismissedAlerts,
        reviewAlert,
        newAchievements,
        clearNewAchievements,
    };
}
