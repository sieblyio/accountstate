import type { APIResponseV3WithTime, RestClientV5 } from 'bybit-api';
import { ExchangeAccountStateStore, type AccountScope } from 'accountstate';
import { bybit, type BybitV5PrivateEvent } from 'accountstate/bybit';

function result<T>(response: APIResponseV3WithTime<T>): T {
  if (response.retCode !== 0)
    throw new Error(`Bybit ${response.retCode}: ${response.retMsg}`);
  return response.result;
}

async function pages<T>(
  fetch: (
    cursor?: string,
  ) => Promise<APIResponseV3WithTime<{ list: T[]; nextPageCursor?: string }>>,
): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = result(await fetch(cursor));
    for (const row of page.list) rows.push(row);
    cursor = page.nextPageCursor;
    if (cursor && seen.has(cursor))
      throw new Error('Bybit repeated a page cursor');
    if (cursor) seen.add(cursor);
  } while (cursor);
  return rows;
}

type AccountRest = Pick<
  RestClientV5,
  | 'getInstrumentsInfo'
  | 'getPositionInfo'
  | 'getActiveOrders'
  | 'getWalletBalance'
  | 'getExecutionList'
>;

export async function readLinearSnapshot(
  rest: AccountRest,
  scope: AccountScope,
) {
  // Linear positions and open orders require a settlement coin or symbol.
  const coins = new Set<string>();
  for (const status of [undefined, 'PreLaunch', 'Delivering'] as const) {
    const instruments = await pages((cursor) =>
      rest.getInstrumentsInfo({ category: 'linear', status, cursor }),
    );
    for (const instrument of instruments) coins.add(instrument.settleCoin);
  }
  const positions = [];
  const orders = [];
  for (const settleCoin of coins) {
    const query = { category: 'linear', settleCoin } as const;
    const [positionRows, orderRows] = await Promise.all([
      pages((cursor) => rest.getPositionInfo({ ...query, cursor })),
      pages((cursor) =>
        rest.getActiveOrders({ ...query, openOnly: 0, cursor }),
      ),
    ]);
    for (const row of positionRows) positions.push(row);
    for (const row of orderRows) orders.push(row);
  }
  const fills = await pages((cursor) =>
    rest.getExecutionList({ category: 'linear', cursor }),
  );
  return {
    positions: bybit.rest.positions(scope, positions, {
      mode: 'replace-scope',
    }),
    orders: bybit.rest.activeOrders(scope, orders),
    fills: bybit.rest.executions(scope, fills),
  };
}

// Each acknowledged subscription gets its own buffer. A disconnect discards
// that buffer and prevents a slow REST request from publishing an old snapshot.
export function linearAccountFeed(scope: AccountScope, rest: AccountRest) {
  const state = new ExchangeAccountStateStore();
  type Loading = { events: BybitV5PrivateEvent[]; walletUpdates: number };
  let pending: Loading | undefined = { events: [], walletUpdates: 0 };

  return {
    update(event: BybitV5PrivateEvent) {
      // Bybit sends all product categories on these private topics.
      switch (event.topic) {
        case 'order':
          event = {
            ...event,
            data: event.data.filter((row) => row.category === 'linear'),
          };
          break;
        case 'position':
          event = {
            ...event,
            data: event.data.filter((row) => row.category === 'linear'),
          };
          break;
        case 'execution':
          event = {
            ...event,
            data: event.data.filter((row) => row.category === 'linear'),
          };
          break;
        case 'wallet':
          event = {
            ...event,
            data: event.data.filter((row) => row.accountType === 'UNIFIED'),
          };
          break;
        default:
          return;
      }
      if (!event.data.length) return;
      if (!pending) state.ingest(bybit.ws.privateEvent(scope, event));
      else if (event.topic === 'wallet') pending.walletUpdates++;
      else pending.events.push(event);
    },
    disconnect() {
      pending = { events: [], walletUpdates: 0 };
      state.recordStreamDisconnected(scope, {
        reason: 'private connection interrupted',
      });
    },
    async subscribed() {
      const buffer = pending;
      if (!buffer) return;
      try {
        const { positions, orders, fills } = await readLinearSnapshot(
          rest,
          scope,
        );
        if (pending !== buffer) return;

        // Bybit does not give wallet rows an update time. An overlapping push
        // can be older or newer than the REST row. Re-read just the wallet.
        let wallet;
        let walletUpdates;
        do {
          walletUpdates = buffer.walletUpdates;
          wallet = await rest.getWalletBalance({ accountType: 'UNIFIED' });
          if (pending !== buffer) return;
          result(wallet);
        } while (walletUpdates !== buffer.walletUpdates);

        state.recordStreamConnected(scope);
        state.ingest([
          positions,
          orders,
          fills,
          bybit.rest.walletBalances(scope, wallet.result.list, {
            asOfMs: wallet.time,
          }),
        ]);

        // A late REST page can already include a newer version of a buffered row.
        const orderTimes = new Map(
          orders.rows.map((o) => [o.exchangeOrderId, o.updatedAtMs]),
        );
        const positionTimes = new Map(
          positions.rows.map((p) => [
            `${p.symbol}:${p.exchangePositionSide}`,
            p.updatedAtMs,
          ]),
        );
        for (const event of buffer.events) {
          for (const fact of bybit.ws.privateEvent(scope, event)) {
            if (fact.type === 'position_updated') {
              const p = fact.position;
              if (
                (positionTimes.get(`${p.symbol}:${p.exchangePositionSide}`) ??
                  0) > p.updatedAtMs
              )
                continue;
            } else if (fact.type === 'order_updated') {
              if (
                (orderTimes.get(fact.order.exchangeOrderId) ?? 0) >
                fact.order.updatedAtMs
              )
                continue;
            } else if (fact.type === 'terminal_evidence') {
              if (
                (orderTimes.get(fact.identity.exchangeOrderId) ?? 0) > fact.atMs
              )
                continue;
            }
            state.ingest(fact);
          }
        }
        pending = undefined;
      } catch (error) {
        // A request from a disconnected session may finish after the next one.
        if (pending === buffer) throw error;
      }
    },
    account() {
      return pending ? undefined : state.getAccount(scope);
    },
  };
}
