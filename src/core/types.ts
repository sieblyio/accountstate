export type DecimalString = string;
export type TimestampMs = number;

export type ExchangeId = string;
export type AccountId = string;
export type ProductId = string;

export interface AccountScope {
  exchange: ExchangeId;
  accountId: AccountId;
  product: ProductId;
  environment?: 'mainnet' | 'testnet' | 'demo' | string;
}

export type StateSource =
  | 'rest'
  | 'ws'
  | 'local'
  | 'replay'
  | 'manual'
  | 'test';

export interface Provenance {
  source: StateSource;
  receivedAtMs: TimestampMs;
  exchangeEventTimeMs?: TimestampMs;
  snapshotId?: string;
  eventId?: string;
  sequence?: string | number;
}

export type StrategySide = 'LONG' | 'SHORT' | 'FLAT';
export type OrderStrategySide = Exclude<StrategySide, 'FLAT'>;
export type OrderOwner = 'app' | 'manual' | 'unknown';

export interface ManagedOrderMetadata {
  strategyId: string;
  role: 'DCA' | 'TP' | 'SL' | 'TRAIL' | string;
  step?: number;
  exchangePositionSide?: string;
  strategySide?: OrderStrategySide;
}

export interface NormalizedPosition extends AccountScope {
  symbol: string;
  exchangePositionSide: string;
  strategySide: StrategySide;
  quantity: DecimalString;
  signedQuantity?: DecimalString;
  averageEntry?: DecimalString;
  markPrice?: DecimalString;
  liquidationPrice?: DecimalString;
  marginMode?: string;
  leverage?: DecimalString;
  updatedAtMs: TimestampMs;
  source: StateSource;
  provenance?: Provenance;
  raw?: unknown;
}

export interface PositionEntityKey {
  symbol: string;
  exchangePositionSide: string;
  strategySide: StrategySide;
}

export type PositionEntityChangeType =
  | 'position_opened'
  | 'position_quantity_increased'
  | 'position_quantity_decreased'
  | 'position_updated'
  | 'position_closed';

export type PositionChangedField =
  | 'exchangePositionSide'
  | 'strategySide'
  | 'quantity'
  | 'signedQuantity'
  | 'averageEntry'
  | 'markPrice'
  | 'liquidationPrice'
  | 'marginMode'
  | 'leverage';

export interface BasePositionEntityChange {
  entity: 'position';
  type: PositionEntityChangeType;
  scope: AccountScope;
  key: PositionEntityKey;
  changedFields: PositionChangedField[];
  provenance?: Provenance;
  sequence: number;
}

export interface PositionOpenedEntityChange
  extends BasePositionEntityChange {
  type: 'position_opened';
  current: NormalizedPosition;
  previous?: NormalizedPosition;
}

export interface PositionQuantityIncreasedEntityChange
  extends BasePositionEntityChange {
  type: 'position_quantity_increased';
  previous: NormalizedPosition;
  current: NormalizedPosition;
  quantityDelta: DecimalString;
}

export interface PositionQuantityDecreasedEntityChange
  extends BasePositionEntityChange {
  type: 'position_quantity_decreased';
  previous: NormalizedPosition;
  current: NormalizedPosition;
  quantityDelta: DecimalString;
}

export interface PositionUpdatedEntityChange
  extends BasePositionEntityChange {
  type: 'position_updated';
  previous: NormalizedPosition;
  current: NormalizedPosition;
}

export interface PositionClosedEntityChange
  extends BasePositionEntityChange {
  type: 'position_closed';
  previous: NormalizedPosition;
  current?: NormalizedPosition;
}

export type PositionEntityChange =
  | PositionOpenedEntityChange
  | PositionQuantityIncreasedEntityChange
  | PositionQuantityDecreasedEntityChange
  | PositionUpdatedEntityChange
  | PositionClosedEntityChange;

export type AccountEntityChange = PositionEntityChange;

export type NormalizedOrderKind =
  | 'regular'
  | 'algo'
  | 'conditional'
  | 'oco'
  | 'unknown';

export type NormalizedOrderStatus =
  | 'new'
  | 'partially_filled'
  | 'filled'
  | 'cancelled'
  | 'expired'
  | 'rejected'
  | 'pending_cancel'
  | 'provisional'
  | 'stale'
  | 'unknown';

export interface NormalizedOrder extends AccountScope {
  symbol: string;
  kind: NormalizedOrderKind;
  exchangeOrderId?: string;
  customOrderId?: string;
  customTriggerOrderId?: string;
  exchangeTriggerOrderId?: string;
  side: 'BUY' | 'SELL';
  type: string;
  status: NormalizedOrderStatus;
  exchangePositionSide?: string;
  strategySide?: OrderStrategySide;
  quantity?: DecimalString;
  executedQuantity?: DecimalString;
  remainingQuantity?: DecimalString;
  price?: DecimalString;
  averagePrice?: DecimalString;
  triggerPrice?: DecimalString;
  reduceOnly?: boolean;
  closePosition?: boolean;
  timeInForce?: string;
  workingType?: string;
  priceProtect?: boolean;
  owner?: OrderOwner;
  metadata?: ManagedOrderMetadata;
  acceptedAtMs?: TimestampMs;
  createdAtMs?: TimestampMs;
  updatedAtMs: TimestampMs;
  source: StateSource;
  provenance?: Provenance;
  raw?: unknown;
}

/** Account-level amounts reported by the venue, in the indicated currency. */
export interface WalletTotals extends AccountScope {
  accountType: string;
  currency: string;
  totalEquity: DecimalString;
  totalWalletBalance: DecimalString;
  totalMarginBalance: DecimalString;
  totalAvailableBalance: DecimalString;
  totalInitialMargin: DecimalString;
  totalMaintenanceMargin: DecimalString;
}

export interface NormalizedBalance extends AccountScope {
  asset: string;
  walletBalance?: DecimalString;
  availableBalance?: DecimalString;
  lockedBalance?: DecimalString;
  unrealizedPnl?: DecimalString;
  updatedAtMs: TimestampMs;
  source: StateSource;
  provenance?: Provenance;
  raw?: unknown;
}

export interface NormalizedFill extends AccountScope {
  symbol: string;
  exchangeTradeId?: string;
  exchangeOrderId?: string;
  customOrderId?: string;
  customTriggerOrderId?: string;
  side: 'BUY' | 'SELL';
  price: DecimalString;
  quantity: DecimalString;
  quoteQuantity?: DecimalString;
  fee?: DecimalString;
  feeAsset?: string;
  realizedPnl?: DecimalString;
  exchangePositionSide?: string;
  strategySide?: OrderStrategySide;
  executedAtMs: TimestampMs;
  updatedAtMs: TimestampMs;
  source: StateSource;
  provenance?: Provenance;
  raw?: unknown;
}

export interface PositionLifecycle extends AccountScope {
  symbol: string;
  exchangePositionSide: string;
  strategySide: OrderStrategySide;
  lifecycleEpoch: string;
  openedAtMs?: TimestampMs;
  lastQuantity?: DecimalString;
  lastAverageEntry?: DecimalString;
  status: 'open' | 'closing' | 'closed' | 'cleanup_pending' | 'settled';
}

export type ConfidenceState =
  | 'unknown'
  | 'local_only'
  | 'stream_only'
  | 'synced'
  | 'rest_and_stream'
  | 'stale'
  | 'conflicted'
  | 'paused';

export interface AccountViewConfidence {
  positions: ConfidenceState;
  openOrders: ConfidenceState;
  balances: ConfidenceState;
  fills: ConfidenceState;
  filters?: ConfidenceState;
  stream?: ConfidenceState;
}

export interface SubjectWatermark {
  source: StateSource;
  asOfMs: TimestampMs;
  receivedAtMs?: TimestampMs;
  snapshotId?: string;
  eventId?: string;
  sequence?: string | number;
}

export interface AccountWatermarks {
  positions?: SubjectWatermark;
  openOrders?: SubjectWatermark;
  balances?: SubjectWatermark;
  fills?: SubjectWatermark;
  filters?: SubjectWatermark;
  stream?: SubjectWatermark;
}

export interface AccountView {
  scope: AccountScope;
  positions: NormalizedPosition[];
  openOrders: NormalizedOrder[];
  balances: NormalizedBalance[];
  walletTotals: WalletTotals[];
  fills: NormalizedFill[];
  lifecycles: PositionLifecycle[];
  confidence: AccountViewConfidence;
  watermarks: AccountWatermarks;
  hasStateChecks: boolean;
  stateCheckReasons: string[];
}

export type SnapshotSubject =
  | 'positions'
  | 'openOrders'
  | 'balances'
  | 'fills'
  | 'filters';

export type SnapshotMode = 'replace-scope' | 'replace-symbols' | 'upsert-only';

export interface SnapshotCoverage {
  symbols?: string[];
  orderKinds?: NormalizedOrderKind[];
  positionSides?: string[];
  assets?: string[];
}

export interface SnapshotInput<T> {
  scope: AccountScope;
  subject: SnapshotSubject;
  mode: SnapshotMode;
  rows: T[];
  walletTotals?: WalletTotals[];
  asOfMs: TimestampMs;
  source: StateSource;
  coverage?: SnapshotCoverage;
  provenance?: Provenance;
  emitEntityChanges?: 'default' | 'none';
}

export interface StateWarning {
  name: string;
  scope: AccountScope;
  message: string;
  context?: Record<string, unknown>;
}

export interface InvariantViolation {
  name: string;
  severity: 'error' | 'warn';
  scope: AccountScope;
  message: string;
  context?: Record<string, unknown>;
}

export interface ChangeSet {
  scope: AccountScope;
  /**
   * True when the operation changed account state, readiness/confidence, or
   * warnings.
   */
  changed: boolean;
  /**
   * Normal account subjects affected by this operation. Use this for
   * application scheduling or projections without inspecting reducer internals.
   */
  changedSubjects: AccountChangeSubject[];
  /**
   * Number of account-state items added by this operation.
   */
  itemsAdded: number;
  /**
   * Number of existing account-state items updated by this operation.
   */
  itemsUpdated: number;
  /**
   * Number of active account-state items removed because they are closed,
   * absent from an authoritative snapshot, or otherwise known not to be open.
   */
  itemsRemoved: number;
  /**
   * Number of account-state items kept but marked stale.
   */
  itemsMarkedStale: number;
  /**
   * True when the account confidence/readiness changed.
   */
  confidenceChanged: boolean;
  /**
   * Entity-level changes produced by this exact reducer operation.
   *
   * This is a deterministic outbox for applications that want precise
   * before/after information without callbacks or hidden async delivery.
   */
  entityChanges: AccountEntityChange[];
  warnings: StateWarning[];
}

export type StateCheckSubject =
  | 'positions'
  | 'openOrders'
  | 'balances'
  | 'fills'
  | 'filters';

export type AccountChangeSubject =
  | StateCheckSubject
  | 'stateChecks';

export type StateCheckReason =
  | 'startup'
  | 'stream_reconnected'
  | 'stream_gap'
  | 'submission_unknown'
  | 'provisional_stale'
  | 'stale_state'
  | 'conflicting_state'
  | 'operator_requested';

export interface StateCheck {
  scope: AccountScope;
  subject: StateCheckSubject;
  reason: StateCheckReason;
  priority: 'immediate' | 'soon' | 'background';
  detectedAtMs?: TimestampMs;
}

export interface OrderIdentityFilter {
  exchangeOrderId?: string;
  customOrderId?: string;
  customTriggerOrderId?: string;
  exchangeTriggerOrderId?: string;
}

export type OrderIdentity =
  | (OrderIdentityFilter & { exchangeOrderId: string })
  | (OrderIdentityFilter & { customOrderId: string })
  | (OrderIdentityFilter & { customTriggerOrderId: string })
  | (OrderIdentityFilter & { exchangeTriggerOrderId: string });

export type TerminalReason =
  | 'filled'
  | 'triggered'
  | 'cancelled'
  | 'expired'
  | 'rejected'
  | 'absent_from_open_order_snapshot'
  | 'order_not_found'
  | 'manual_operator_terminal';
