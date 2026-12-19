// data/ontology.ts - Type definitions for the Palantir simulation

export type InvestigationPath = 'financial' | 'cyber' | 'humint';

export interface Evidence {
    id: string;
    type: 'document' | 'recording' | 'transaction' | 'communication' | 'witness';
    title: string;
    description: string;
    quality: 'low' | 'medium' | 'high';
    discoveredAt: number;  // timestamp
    relatedPath: InvestigationPath;
    impact: number;  // 0-100, affects investigation success
}

export interface InvestigationBranch {
    path: InvestigationPath;
    level: number;  // 0-3
    evidence: Evidence[];
    unlocked: boolean;
    insights: string[];  // Discovered insights from this path
}

export interface Entity {
    id: number;
    name: string;
    type: 'person' | 'organization' | 'company' | 'location' |
    'financial' | 'cyber' | 'comms' | 'asset' | 'operation';
    threat: 'critical' | 'high' | 'medium' | 'low';
    risk: number;           // 0-100
    x: number;              // graph x position
    y: number;              // graph y position
    lat: number | null;     // map latitude
    lng: number | null;     // map longitude
    city: string;
    desc: string;
    sources: string[];
    spawnedAt?: number;     // hour index when this entity appeared
    // Player interaction fields
    playerFlags?: {
        priority: boolean;
        watchlist: boolean;
        investigated: boolean;
        resolved: boolean;
    };
    investigationLevel?: number;  // 0-3 (legacy, for backwards compatibility)
    lastActionTime?: number;      // timestamp
    // Multi-stage investigation fields
    investigationBranches?: InvestigationBranch[];
    totalEvidenceQuality?: number;  // Combined evidence quality score
}

export type ConnectionType =
    | 'business_partnership'
    | 'family_tie'
    | 'criminal_association'
    | 'digital_communication'
    | 'financial_transaction'
    | 'personal_relationship'
    | 'organizational_link';

export interface ConnectionMetadata {
    createdAt: number;           // timestamp when connection was discovered
    lastActive: number;          // timestamp of last activity
    activityFrequency: number;   // 0-100, how often this connection is used
    disrupted: boolean;          // whether connection has been disrupted
    disruptedAt?: number;        // when it was disrupted
    canReform: boolean;          // whether connection can be restored
    reformProgress?: number;     // 0-100, progress towards reformation
}

export interface Connection {
    from: number;           // entity ID
    to: number;             // entity ID
    type: string;           // relationship label (legacy)
    connectionType?: ConnectionType;  // detailed connection type
    strength: number;       // 0.0 - 1.0 (dynamic)
    baseStrength?: number;  // original strength before modifications
    evidence: number;       // supporting evidence count
    metadata?: ConnectionMetadata;
}

export interface TimelineEvent {
    id: number;
    time: string;           // ISO 8601
    label: string;
    entity: number;         // related entity ID
    severity: 'critical' | 'high' | 'medium' | 'low';
    source: string;         // originating data source ID
    // Interactive alert fields
    requiresResponse?: boolean;
    responseOptions?: ResponseOption[];
    responseDeadline?: string;  // ISO 8601
    playerResponse?: string;    // selected option id
    alertStatus?: 'open' | 'resolved' | 'dismissed';
    alertPriority?: 'urgent' | 'priority' | 'standard' | 'deferred';
    alertScore?: number;
    alertStage?: number;
    alertChainId?: string;
    alertOutcome?: string;
    recommendedResponseId?: string;
}

export interface Achievement {
    id: string;
    title: string;
    description: string;
    icon: string;           // emoji icon
    category: 'investigation' | 'strategy' | 'speed' | 'mastery' | 'special';
    tier: 'bronze' | 'silver' | 'gold' | 'platinum';
    unlocked: boolean;
    unlockedAt?: number;    // timestamp
    progress?: number;      // 0-100 for progressive achievements
    maxProgress?: number;   // total needed
    hidden?: boolean;       // hidden until unlocked
    points: number;         // achievement points
}

export interface ResponseCost {
    budget?: number;
    agents?: number;
    dataCredits?: number;
    influence?: number;
}

export interface AlertFollowUp {
    label: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
    deadlineMinutes: number;
}

export interface ResponseOption {
    id: string;
    label: string;
    cost: ResponseCost;
    effect: string;  // description of consequence
    successRate?: number;
    tradeoff?: string;
    riskDelta?: {
        min: number;
        max: number;
    };
    followUp?: AlertFollowUp;
}

export interface DataSource {
    id: string;
    name: string;
    type: string;
    status: 'active' | 'degraded';
    records: number;
    rate: number;           // records per second
    confidence: number;     // 0.0 - 1.0
}

export interface Alert {
    id: number;
    message: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
    time: string;
    entityId: number;
}

export interface Phase {
    name: string;
    description: string;
    day: number;
    alertLevel: string;
}

export interface PlayerResources {
    budget: number;
    maxBudget: number;
    agents: number;
    maxAgents: number;
    dataCredits: number;
    influence: number;
}

export interface SimulationState {
    entities: Entity[];
    connections: Connection[];
    events: TimelineEvent[];
    alerts: Alert[];
    sources: DataSource[];
    phase: Phase;
    elapsedMinutes: number;
    elapsedHours: number;
    elapsedDays: number;
    tick: number;
    playerResources: PlayerResources;
    objectives: GameObjective[];
    consequenceLogs: ConsequenceLog[];
    achievements: Achievement[];
    totalScore: number;
}

export interface GameObjective {
    id: string;
    title: string;
    description: string;
    type: 'prevent' | 'investigate' | 'resolve' | 'maintain';
    target: {
        entityId?: number;
        threatLevel?: 'critical' | 'high';
        count?: number;
        timeLimit?: number;
    };
    reward: {
        influence?: number;
        budget?: number;
    };
    status: 'active' | 'completed' | 'failed';
    progress?: number;
    isProcedural?: boolean;      // Generated dynamically
    isHidden?: boolean;          // Hidden until discovered
    isChainObjective?: boolean;  // Part of an objective chain
    chainId?: string;            // Parent chain ID
    failureConsequence?: string; // Description of what happens if failed
}

export interface ConsequenceLog {
    id: string;
    time: number;
    type: 'investigation' | 'alert_response' | 'objective';
    message: string;
    entityId?: number;
}

