import type {
  AccountOrderV5,
  ExecutionV5,
  PositionV5,
  WalletBalanceV5,
  WSAccountOrderEventV5,
  WSAccountOrderV5,
  WSExecutionEventV5,
  WSExecutionV5,
  WSPositionEventV5,
  WSPositionV5,
  WSWalletEventV5,
  WSWalletV5,
} from 'bybit-api';

export type BybitV5LinearPositionRow = PositionV5;
export type BybitV5LinearOrderRow = AccountOrderV5;
export type BybitV5LinearExecutionRow = ExecutionV5;
export type BybitV5WalletBalanceRow = WalletBalanceV5;

export type BybitV5WsPositionRow = WSPositionV5;

// SDK releases can add fields to a full position row. The adapter also accepts
// captured rows containing the fields it reads, including linear-only pushes.
type PositionFields =
  | 'symbol'
  | 'positionIdx'
  | 'side'
  | 'size'
  | 'markPrice'
  | 'liqPrice'
  | 'leverage'
  | 'tradeMode'
  | 'updatedTime';
export type RestPositionInput = Pick<PositionV5, PositionFields | 'avgPrice'> &
  Partial<PositionV5>;
export type StreamPositionInput = Pick<
  WSPositionV5,
  PositionFields | 'entryPrice' | 'seq' | 'category'
> &
  Partial<WSPositionV5>;

export type BybitV5WsOrderRow = WSAccountOrderV5;
export type BybitV5WsExecutionRow = WSExecutionV5;
export type BybitV5WsWalletRow = WSWalletV5;

export type BybitV5PrivateEvent =
  | (Omit<WSPositionEventV5, 'data'> & {
      readonly data: readonly StreamPositionInput[];
    })
  | WSAccountOrderEventV5
  | WSExecutionEventV5
  | WSWalletEventV5;
