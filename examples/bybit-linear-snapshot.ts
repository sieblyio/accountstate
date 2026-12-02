import type { APIResponseV3WithTime, RestClientV5 } from 'bybit-api';
import { ExchangeAccountStateStore, type AccountScope } from 'accountstate';
import { bybit, type BybitV5PrivateEvent } from 'accountstate/bybit';

function result<T>(response: APIResponseV3WithTime<T>): T {
  if (response.retCode !== 0) throw new Error(`Bybit ${response.retCode}: ${response.retMsg}`);
  return response.result;
}

async function pages<T>(
  fetch: (cursor?: string) => Promise<APIResponseV3WithTime<{ list: T[]; nextPageCursor?: string }>>,
): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = result(await fetch(cursor));
    for (const row of page.list) rows.push(row);
    cursor = page.nextPageCursor;
    if (cursor && seen.has(cursor)) throw new Error('Bybit repeated a page cursor');
    if (cursor) seen.add(cursor);
  } while (cursor);
  return rows;
}

type AccountRest = Pick<RestClientV5,
  'getInstrumentsInfo' | 'getPositionInfo' | 'getActiveOrders' | 'getWalletBalance' | 'getExecutionList'>;

export async function readLinearSnapshot(rest: AccountRest, scope: AccountScope) {
  // Linear positions and open orders require a settlement coin or symbol.
  const coins = new Set<string>();
  for (const status of [undefined, 'PreLaunch', 'Delivering'] as const) {
    const instruments = await pages(cursor => rest.getInstrumentsInfo({ category: 'linear', status, cursor }));
    for (const instrument of instruments) coins.add(instrument.settleCoin);
  }
  const positions = [];
  const orders = [];
  for (const settleCoin of coins) {
    const query = { category: 'linear', settleCoin } as const;
    const [positionRows, orderRows] = await Promise.all([
      pages(cursor => rest.getPositionInfo({ ...query, cursor })),
      pages(cursor => rest.getActiveOrders({ ...query, openOnly: 0, cursor })),
    ]);
    for (const row of positionRows) positions.push(row);
    for (const row of orderRows) orders.push(row);
  }
  const [wallet, fills] = await Promise.all([
    rest.getWalletBalance({ accountType: 'UNIFIED' }),
    pages(cursor => rest.getExecutionList({ category: 'linear', cursor })),
  ]);
  return [
    bybit.rest.positions(scope, positions, { mode: 'replace-scope' }),
    bybit.rest.activeOrders(scope, orders),
    bybit.rest.walletBalances(scope, result(wallet).list, { asOfMs: wallet.time }),
    bybit.rest.executions(scope, fills),
  ];
}

// Each acknowledged subscription gets its own buffer. A disconnect discards
// that buffer and prevents a slow REST request from publishing an old snapshot.
export function linearAccountFeed(scope: AccountScope, read: () => ReturnType<typeof readLinearSnapshot>) {
  const state = new ExchangeAccountStateStore();
  let pending: BybitV5PrivateEvent[] | undefined = [];

  function apply(event: BybitV5PrivateEvent) {
    state.ingest(bybit.ws.privateEvent(scope, event));
  }

  return {
    update(event: BybitV5PrivateEvent) {
      // Bybit sends all product categories on these private topics.
      switch (event.topic) {
        case 'order': event = { ...event, data: event.data.filter(row => row.category === 'linear') }; break;
        case 'position': event = { ...event, data: event.data.filter(row => row.category === 'linear') }; break;
        case 'execution': event = { ...event, data: event.data.filter(row => row.category === 'linear') }; break;
        case 'wallet': event = { ...event, data: event.data.filter(row => row.accountType === 'UNIFIED') }; break;
        default: return;
      }
      if (pending) pending.push(event);
      else apply(event);
    },
    disconnect() {
      pending = [];
      state.recordStreamDisconnected(scope, { reason: 'private connection interrupted' });
    },
    async subscribed() {
      const buffer = pending;
      if (!buffer) return;
      const snapshot = await read();
      if (pending !== buffer) return;
      state.recordStreamConnected(scope);
      state.ingest(snapshot);
      for (const event of buffer) apply(event);
      pending = undefined;
    },
    account() {
      return pending ? undefined : state.getAccount(scope);
    },
  };
}
