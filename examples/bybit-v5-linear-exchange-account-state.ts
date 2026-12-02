import { RestClientV5, WebsocketClient } from 'bybit-api';
import type { AccountScope } from 'accountstate';
import { linearAccountFeed, readLinearSnapshot } from './bybit-linear-snapshot.ts';

const { BYBIT_API_KEY: key, BYBIT_API_SECRET: secret } = process.env;
if (!key || !secret) throw new Error('Set BYBIT_API_KEY and BYBIT_API_SECRET to run the live example.');

const demoTrading = process.env.BYBIT_DEMO_TRADING === 'true';
const testnet = !demoTrading && process.env.BYBIT_TESTNET === 'true';
const scope: AccountScope = {
  exchange: 'bybit', accountId: 'primary', product: 'linear',
  environment: demoTrading ? 'demo' : testnet ? 'testnet' : 'mainnet',
};
const rest = new RestClientV5({ key, secret, demoTrading, testnet });
const ws = new WebsocketClient({ key, secret, demoTrading, testnet });
const feed = linearAccountFeed(scope, () => readLinearSnapshot(rest, scope));

function fail(error: unknown): never {
  console.error(error);
  process.exit(1);
}

ws.on('update', feed.update);
ws.on('reconnect', feed.disconnect);
ws.on('response', response => {
  // These four private topics share a single subscription request.
  if (response.wsKey === 'v5Private' && response.op === 'subscribe' && response.success === true) {
    feed.subscribed().catch(fail);
  }
});
ws.on('exception', fail);
Promise.all(ws.subscribeV5(['position', 'order', 'execution', 'wallet'], 'linear', true)).catch(fail);

setInterval(() => {
  const account = feed.account();
  if (account) console.log(JSON.stringify(account, null, 2));
}, 10_000);
