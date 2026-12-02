import assert from 'node:assert/strict';
import { bybitRawSamples as sample } from 'accountstate/bybit';
import {
  linearAccountFeed,
  readLinearSnapshot,
} from './bybit-linear-snapshot.ts';

const scope = { exchange: 'bybit', accountId: 'offline', product: 'linear' };
const page = (list, nextPageCursor = '') => ({
  retCode: 0,
  time: 100,
  result: { list, nextPageCursor },
});
const continuation = Promise.withResolvers();
const pageRequested = Promise.withResolvers();
const rest = {
  async getInstrumentsInfo({ status }) {
    return page(status ? [] : [{ settleCoin: 'USDT' }, { settleCoin: 'USDC' }]);
  },
  async getPositionInfo({ cursor, settleCoin }) {
    if (settleCoin === 'USDC') return page([]);
    if (!cursor) return page([sample.restOneWayLongPosition], 'page-2');
    assert.equal(cursor, 'page-2');
    pageRequested.resolve();
    await continuation.promise;
    return page([{ ...sample.restOneWayLongPosition, symbol: 'ETHUSDT' }]);
  },
  async getActiveOrders({ settleCoin }) {
    return page(settleCoin === 'USDC' ? [sample.restNormalOpenLimitOrder] : []);
  },
  async getWalletBalance() {
    return page([sample.restWalletBalance]);
  },
  async getExecutionList() {
    return page([]);
  },
};

const feed = linearAccountFeed(scope, rest);
const loading = feed.subscribed();
await pageRequested.promise;
assert.equal(feed.account(), undefined);
feed.update(sample.wsZeroPositionEvent);
// This close is already older than the ETH position returned on page two.
feed.update({
  ...sample.wsZeroPositionEvent,
  data: [
    {
      ...sample.wsZeroPositionEvent.data[0],
      symbol: 'ETHUSDT',
      updatedTime: '1',
    },
  ],
});
let walletReads = 0;
rest.getWalletBalance = async () => {
  walletReads++;
  if (walletReads === 1)
    feed.update({
      topic: 'wallet',
      creationTime: 101,
      data: [{ ...sample.restWalletBalance, totalEquity: '1025', coin: [] }],
    });
  return page([
    {
      ...sample.restWalletBalance,
      totalEquity: walletReads === 1 ? '1000' : '1050',
    },
  ]);
};
continuation.resolve();
await loading;
assert.deepEqual(
  feed.account().positions.map((p) => p.symbol),
  ['ETHUSDT'],
);
assert.equal(feed.account().openOrders.length, 1);
assert.equal(feed.account().readyToTrade, true);
assert.equal(feed.account().walletTotals[0].totalEquity, '1050');

feed.disconnect();
const superseded = feed.subscribed();
feed.disconnect();
await superseded;
assert.equal(feed.account(), undefined);
await feed.subscribed();
assert.equal(feed.account().positions.length, 2);
assert.equal(feed.account().readyToTrade, true);

await assert.rejects(
  readLinearSnapshot(
    {
      ...rest,
      getActiveOrders: async () => ({ retCode: 10001, retMsg: 'invalid' }),
    },
    scope,
  ),
  /10001: invalid/,
);
await assert.rejects(
  readLinearSnapshot(
    { ...rest, getPositionInfo: async () => page([], 'again') },
    scope,
  ),
  /repeated a page cursor/,
);
