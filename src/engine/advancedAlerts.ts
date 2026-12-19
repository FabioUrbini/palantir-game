import type { Entity, ResponseOption, TimelineEvent } from '../data/ontology';

const PRIORITY_THRESHOLDS = {
    urgent: 90,
    priority: 72,
    standard: 52,
};

function getSeverityWeight(severity: TimelineEvent['severity']): number {
    switch (severity) {
        case 'critical':
            return 42;
        case 'high':
            return 30;
        case 'medium':
            return 18;
        default:
            return 10;
    }
}

export function getAlertPriority(score: number): TimelineEvent['alertPriority'] {
    if (score >= PRIORITY_THRESHOLDS.urgent) return 'urgent';
    if (score >= PRIORITY_THRESHOLDS.priority) return 'priority';
    if (score >= PRIORITY_THRESHOLDS.standard) return 'standard';
    return 'deferred';
}

export function calculateAlertScore(event: TimelineEvent, entity: Entity): number {
    const sourcePressure = Math.min(entity.sources.length * 4, 16);
    const stagePressure = Math.max(0, (event.alertStage || 1) - 1) * 8;
    return Math.min(100, getSeverityWeight(event.severity) + entity.risk * 0.55 + sourcePressure + stagePressure);
}

function getAdvancedResponseOptions(event: TimelineEvent, entity: Entity): ResponseOption[] {
    if (event.severity === 'critical') {
        return [
            {
                id: 'task_force',
                label: 'Deploy Joint Task Force',
                cost: { budget: 700, agents: 3, dataCredits: 2, influence: 5 },
                effect: 'Coordinate a full-spectrum operation to force a fast resolution window.',
                successRate: 0.82,
                tradeoff: 'High cost, but strongest immediate impact.',
                riskDelta: { min: 28, max: 42 },
            },
            {
                id: 'contain',
                label: 'Establish Containment Ring',
                cost: { budget: 380, agents: 2, dataCredits: 1 },
                effect: 'Stabilize the incident and buy time for a second-stage verification sweep.',
                successRate: 0.74,
                tradeoff: 'Creates a follow-up incident that must still be closed.',
                riskDelta: { min: 16, max: 28 },
                followUp: {
                    label: `Containment window tightening around ${entity.name}`,
                    severity: 'high',
                    deadlineMinutes: 4,
                },
            },
            {
                id: 'counterintel',
                label: 'Run Counter-Intelligence Sweep',
                cost: { budget: 420, dataCredits: 3 },
                effect: 'Use deception, signal shaping, and misinformation to disrupt the threat network.',
                successRate: 0.68,
                tradeoff: 'More volatile outcome, but can create a softer follow-up.',
                riskDelta: { min: 14, max: 32 },
                followUp: {
                    label: `Counter-intelligence echoes detected around ${entity.name}`,
                    severity: 'medium',
                    deadlineMinutes: 5,
                },
            },
            {
                id: 'dismiss',
                label: 'Acknowledge and Defer',
                cost: {},
                effect: 'Leave the incident in motion and accept the escalation risk.',
                successRate: 0.12,
                tradeoff: 'Cheapest option, but very likely to worsen the threat picture.',
                riskDelta: { min: -18, max: -10 },
                followUp: {
                    label: `Escalation spike detected around ${entity.name}`,
                    severity: 'critical',
                    deadlineMinutes: 3,
                },
            },
        ];
    }

    return [
        {
            id: 'investigate',
            label: 'Deep-Dive Investigation',
            cost: { budget: 260, agents: 1, dataCredits: 2 },
            effect: 'Push analysts deeper into the activity pattern to isolate the threat driver.',
            successRate: 0.76,
            tradeoff: 'Balanced option with a good chance of reducing the alert outright.',
            riskDelta: { min: 14, max: 24 },
        },
        {
            id: 'stabilize',
            label: 'Stabilize and Monitor',
            cost: { budget: 160, dataCredits: 1 },
            effect: 'Keep the entity under pressure while preparing a lower-severity follow-up review.',
            successRate: 0.71,
            tradeoff: 'Low cost, but leaves a lingering follow-up task.',
            riskDelta: { min: 8, max: 16 },
            followUp: {
                label: `Residual anomaly review for ${entity.name}`,
                severity: 'medium',
                deadlineMinutes: 6,
            },
        },
        {
            id: 'escalate',
            label: 'Escalate to Policy Cell',
            cost: { budget: 220, influence: 4 },
            effect: 'Use political leverage to accelerate approvals and widen the response envelope.',
            successRate: 0.8,
            tradeoff: 'Consumes influence to prevent a wider escalation.',
            riskDelta: { min: 18, max: 26 },
        },
        {
            id: 'dismiss',
            label: 'Mark as Routine',
            cost: {},
            effect: 'Delay action and accept the risk of a stronger return signal.',
            successRate: 0.2,
            tradeoff: 'No immediate cost, but can turn this into a critical incident.',
            riskDelta: { min: -14, max: -8 },
            followUp: {
                label: `Missed warning signs resurfaced around ${entity.name}`,
                severity: 'high',
                deadlineMinutes: 4,
            },
        },
    ];
}

export function enhanceInteractiveEvent(event: TimelineEvent, entity: Entity): TimelineEvent {
    if (!event.requiresResponse) {
        return event;
    }

    const responseOptions = event.responseOptions && event.responseOptions.length > 0
        ? event.responseOptions
        : getAdvancedResponseOptions(event, entity);
    const alertStage = event.alertStage || 1;
    const alertScore = calculateAlertScore({ ...event, alertStage }, entity);
    const recommended = [...responseOptions]
        .sort((left, right) => (right.successRate || 0) - (left.successRate || 0))[0];

    return {
        ...event,
        responseOptions,
        alertStage,
        alertChainId: event.alertChainId || `chain-${event.id}`,
        alertScore,
        alertPriority: getAlertPriority(alertScore),
        alertStatus: event.alertStatus || 'open',
        recommendedResponseId: recommended?.id,
    };
}

function mergeEventState(event: TimelineEvent, previousEvent: TimelineEvent | undefined): TimelineEvent {
    if (!previousEvent) {
        return event;
    }

    return {
        ...event,
        playerResponse: previousEvent.playerResponse,
        alertStatus: previousEvent.alertStatus || event.alertStatus,
        alertOutcome: previousEvent.alertOutcome,
        alertPriority: previousEvent.alertPriority || event.alertPriority,
        alertScore: previousEvent.alertScore || event.alertScore,
        alertStage: previousEvent.alertStage || event.alertStage,
        alertChainId: previousEvent.alertChainId || event.alertChainId,
        recommendedResponseId: previousEvent.recommendedResponseId || event.recommendedResponseId,
    };
}

export function mergeAlertEvents(nextEvents: TimelineEvent[], previousEvents: TimelineEvent[]): TimelineEvent[] {
    const previousById = new Map(previousEvents.map(event => [event.id, event]));

    const merged = nextEvents.map(event => mergeEventState(event, previousById.get(event.id)));
    const existingIds = new Set(merged.map(event => event.id));

    const carriedForward = previousEvents.filter(event =>
        event.requiresResponse &&
        !existingIds.has(event.id) &&
        (
            (event.alertStage || 1) > 1 ||
            event.playerResponse ||
            event.alertStatus === 'dismissed' ||
            event.alertStatus === 'resolved'
        )
    );

    return [...merged, ...carriedForward]
        .sort((left, right) => new Date(left.time).getTime() - new Date(right.time).getTime())
        .slice(-220);
}

export function getAlertQueue(events: TimelineEvent[], dismissedAlerts: Set<number>): TimelineEvent[] {
    return events
        .filter(event => event.requiresResponse && !event.playerResponse && !dismissedAlerts.has(event.id))
        .sort((left, right) => {
            const scoreDelta = (right.alertScore || 0) - (left.alertScore || 0);
            if (scoreDelta !== 0) {
                return scoreDelta;
            }

            const deadlineDelta = new Date(left.responseDeadline || left.time).getTime() - new Date(right.responseDeadline || right.time).getTime();
            if (deadlineDelta !== 0) {
                return deadlineDelta;
            }

            return new Date(right.time).getTime() - new Date(left.time).getTime();
        });
}

export function createFollowUpEvent(
    event: TimelineEvent,
    option: ResponseOption,
    entity: Entity,
    stageOffset: number = 1
): TimelineEvent | null {
    if (!option.followUp) {
        return null;
    }

    const stage = (event.alertStage || 1) + stageOffset;
    const eventTime = new Date(event.time).getTime();
    const followUpTime = eventTime + stageOffset * 60000;
    const followUpDeadline = followUpTime + option.followUp.deadlineMinutes * 60000;

    return enhanceInteractiveEvent({
        id: event.id * 100 + stage,
        time: new Date(followUpTime).toISOString(),
        label: option.followUp.label,
        entity: entity.id,
        severity: option.followUp.severity,
        source: event.source,
        requiresResponse: true,
        responseDeadline: new Date(followUpDeadline).toISOString(),
        alertStage: stage,
        alertChainId: event.alertChainId || `chain-${event.id}`,
    }, entity);
}