# TypeScript Account State Store for Trading Applications

[![Build & Test](https://github.com/tiagosiebler/accountstate/actions/workflows/test.yml/badge.svg)](https://github.com/tiagosiebler/accountstate/actions/workflows/test.yml)
[![npm version](https://img.shields.io/npm/v/accountstate)][1]
[![npm size](https://img.shields.io/bundlephobia/min/accountstate/latest)][1]
[![npm downloads](https://img.shields.io/npm/dt/accountstate)][1]
[![last commit](https://img.shields.io/github/last-commit/tiagosiebler/accountstate)][1]
[![Telegram](https://img.shields.io/badge/chat-on%20telegram-blue.svg)](https://t.me/nodetraders)

[1]: https://www.npmjs.com/package/accountstate

A TypeScript in-memory account state store for crypto exchange applications.
Feed it the REST snapshots and private WebSocket account events your app already
receives, then query one current account view for positions, open orders,
balances, fills, readiness, and state checks.

## Table of Contents

- [What It Tracks](#what-it-tracks)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Using Exchange Adapters](#using-exchange-adapters)
- [Core Concepts](#core-concepts)
- [Advanced Usage](#advanced-usage)
- [Docs](#docs)
- [Legacy Lightweight Store](#legacy-lightweight-store)
- [Running Examples](#running-examples)
- [Contributions & Thanks](#contributions--thanks)
- [License](#license)

## What It Tracks

`accountstate` keeps one in-memory view of the exchange account state you feed
into it:

- **Positions** from REST snapshots and private WebSocket position updates.
- **Open orders** from REST open-order snapshots and private WebSocket order
  updates, with local accepted submissions kept as provisional rows until REST
  or WebSocket confirmation arrives.
- **Balances** from REST balance snapshots and private WebSocket balance
  updates.
- **Fills/trades** from REST trade history or private WebSocket execution
  events.
- **Readiness** through `readyToTrade`, trust flags, and actionable
  `stateChecks`.
- **Exchange adapter payloads** through subpaths such as `accountstate/binance`
  and `accountstate/bybit`, so raw REST responses and private WebSocket events
  can be passed into the store.
- **Advanced ownership metadata** when your app registers a parser for its own
  custom order IDs.

The store is intentionally exchange-client agnostic. You can map exchange data
yourself, or use an exchange-specific adapter to pass raw REST responses and
private WebSocket events into the store as your client receives them.
`accountstate` keeps one current account view either way.

## Installation

```bash
npm install accountstate
# or
yarn add accountstate
```

Exchange adapter subpaths may have optional peer dependencies. Install the SDK
for the adapter you import, if you haven't already:

```bash
# Binance
npm install accountstate binance

# Bybit
npm install accountstate bybit-api
```

Looking for an adapter we haven't added yet? Build your own, or open an issue
to request it.

## Quick Start

Most exchange applications already have two feeds into account state:

- REST API responses for the latest account snapshot.
- Private WebSocket account events for live changes.

In an ideal system these allow for a powerful event-driven architecture. Use the REST API to backfill initial state. Once your local state store is in sync, use the WebSocket stream to feed realtime updates into the store, passively keeping your local state in sync with exchange state.

When your app needs balances, positions, or order state, read the local store
instead of blocking on a REST call.

The `ExchangeAccountStateStore` is designed around that flow. Your app owns the
REST clients, WebSocket clients, API keys, reconnects, retries, and scheduling.
`accountstate` only applies the account-state facts you give it and exposes a
current read model.

```typescript
import { ExchangeAccountStateStore, type AccountScope } from 'accountstate';

const scope: AccountScope = {
  exchange: 'binance',
  accountId: 'primary',
  product: 'usdm',
  environment: 'mainnet',
};

const state = new ExchangeAccountStateStore();

// Initial and periodic REST snapshots.
state.setPositions(scope, normalizedPositions);
state.setOpenOrders(scope, normalizedOpenOrders);
state.setBalances(scope, normalizedBalances);

// Private WebSocket updates.
state.applyOrderUpdate(scope, normalizedOrderUpdate);
state.applyPositionUpdate(scope, normalizedPositionUpdate);
state.applyBalanceUpdate(scope, normalizedBalanceUpdate);

// Reconnects or known stream gaps mark state that should be checked via REST.
state.recordStreamReconnected(scope, {
  reason: 'private WebSocket stream restarted',
});

const account = state.getAccount(scope); // current account view

if (!account.readyToTrade) {
  for (const check of account.stateChecks) {
    await checkStateFromRest(check);
  }
  return;
}

planner.plan(account);
```

The common query methods are intentionally direct:

```typescript
const positions = state.getPositions(scope);
const openOrders = state.getOpenOrders(scope, { symbol: 'BTCUSDT' });
const order = state.getOrder(scope, { customOrderId: 'my-order-id' });
const balance = state.getBalance(scope, 'USDT');
const targetStillOpen = state.hasOpenOrderIdentity(scope, {
  customOrderId: 'my-order-id',
});
```

Open-order reads default to trusted exchange-confirmed rows. If you need local
accepted submissions for duplicate suppression or diagnostics, opt in:

```typescript
const visibleWhilePending = state.getOpenOrders(scope, {
  trust: 'includeProvisional',
});
```

Positions, open orders, and balances are required for `readyToTrade`. Fills are
refreshed in the background unless you call
`getAccount(scope, { requireFills: true })`.

## Using Exchange Adapters

Adapters let you pass raw exchange SDK/API objects directly into the store. The
adapter normalizes the exchange payload; `ingest()` applies the resulting
updates in order. Your app can still map normalized rows itself, or use one of
the exchange-specific adapters as the place where raw REST responses and private
WebSocket events are passed in as your client receives them.

```typescript
import { ExchangeAccountStateStore, type AccountScope } from 'accountstate';
import { binance } from 'accountstate/binance';

const state = new ExchangeAccountStateStore();
const scope: AccountScope = {
  exchange: 'binance',
  accountId: 'primary',
  product: 'usdm',
  environment: 'mainnet',
};

state.ingest(binance.rest.positions(scope, rawPositionRows));
state.ingest(binance.rest.openOrders(scope, rawOpenOrderRows));
state.ingest(binance.rest.openAlgoOrders(scope, rawOpenAlgoOrderRows));
state.ingest(binance.rest.accountBalances(scope, rawAccountAssetRows));
state.ingest(binance.rest.accountTrades(scope, rawTradeRows));
state.ingest(binance.ws.privateEvent(scope, formattedPrivateEvent));

for (const route of binance.ws.routePrivateEvent(formattedPrivateEvent)) {
  handleRouteInYourApp(route);
}

const account = state.getAccount(scope);
```

The Bybit V5 linear adapter follows the same flow:

```typescript
import { bybit } from 'accountstate/bybit';

state.ingest(bybit.rest.positions(scope, positionResponse.result.list));
state.ingest(bybit.rest.activeOrders(scope, activeOrdersResponse.result.list));
state.ingest(bybit.rest.walletBalances(scope, walletResponse.result.list));
state.ingest(bybit.ws.privateEvent(scope, privateEvent));

for (const route of bybit.ws.routePrivateEvent(privateEvent)) {
  handleRouteInYourApp(route);
}
```

For Binance USD-M private WebSocket events, `binance.ws.privateEvent()` handles
`ACCOUNT_UPDATE` balance/position updates, `ORDER_TRADE_UPDATE` order/fill
updates, Algo updates, and lightweight trade events. When an Algo order
triggers, Binance emits normal order updates for the generated order; the
adapter keeps that regular order separate from the terminal Algo row.

Adapters also expose `ws.routePrivateEvent(event)` for row-level private
WebSocket routing and `ws.summarizePrivateEvent(event)` for small logging
summaries. Route decisions distinguish active order rows, terminal/non-active
order rows, execution fills, position updates, and balance updates. When the
exchange event identifies a position side, keep that side in your workflow key
instead of scheduling only by symbol. Route decisions do not schedule work or
make recovery decisions; your application chooses how to react.

For Binance, pass the SDK-formatted private events emitted on
`formattedMessage`. Do not feed both formatted events and raw one-letter events
for the same stream into accountstate, or your application will process the
same exchange fact twice.

`routePrivateEvent()` only returns facts from the private event rows. The example
`handleRouteInYourApp()` call represents your own scheduling code.

If you only need to react to position opens, size changes, updates, and closes,
read `change.entityChanges` from the store write. Route helpers are optional
for application workflow decisions such as pending order confirmations.

Adapters are pure: they do not create REST clients, WebSocket clients, timers,
retries, API keys, or stream sessions. They only accept objects you already
received from the exchange SDK/API and return account-state updates.
Submission outcome helpers follow the same rule: they translate responses or
errors your app already received, but never submit, cancel, retry, or call the
exchange.

REST balance responses are exchange-specific. Binance USD-M and Bybit V5 linear
have adapter helpers for their common account balance responses. If an adapter
does not expose a helper for the balance endpoint you use, map the response into
`NormalizedBalance[]` and call `setBalances()`.

## Core Concepts

- `setPositions`, `setOpenOrders`, `setBalances`, and `setFills` write
  current-state snapshots, usually from REST.
- `applyPositionUpdate`, `applyOrderUpdate`, `applyBalanceUpdate`, and
  `applyFill` apply private WebSocket updates.
- `recordStreamConnected`, `recordStreamReconnected`,
  `recordStreamDisconnected`, and `recordStreamGap` record private WebSocket
  stream health; reconnects, disconnects, and gaps add REST-backed state checks.
- `recordOrderAccepted`, `recordOrderRejected`, `recordOrderStatusUnknown`,
  `recordOrderCancelled`, and `recordOrderNotFound` record order submission
  outcomes.
- `getAccount(scope)` returns the normal app read model: current state,
  `readyToTrade`, and actionable `stateChecks`.

Method names follow the data flow: `set*` writes a current snapshot, `apply*`
applies a WebSocket update already received by your app, `record*` records an
observed fact or outcome, and `get*` reads the store.

`recordOrderAccepted` records a provisional local row. It suppresses duplicate
submission and is available with `trust: 'includeProvisional'`, but it is not a
trusted active order in the default read model. REST or private WebSocket
confirmation converts it into normal open-order state.

If you deliberately use parseable custom order IDs, register a small parser
once:

```typescript
state.registerManagedOrderParser({
  parse(order) {
    const customId = order.customOrderId ?? order.customTriggerOrderId;
    return customId ? parseMyManagedOrderId(customId) : undefined;
  },
});
```

For simple in-memory managers, prefer opaque unique exchange-visible custom IDs
with only an app ownership prefix. Keep deterministic slot state in your own
runtime registry, such as `customOrderId -> SlotKey`. If that registry is lost
after restart or recovery, cancel app-owned orders by prefix/scope and rebuild
from current positions. Parseable custom IDs are an advanced option; only use
them with durable strategy state and restart tests that cover that path.

## Advanced Usage

Most applications should not need reducer facts or snapshot internals. For
adapter authors, replay tools, fixture runners, and debugging lower-level state
transitions:

- `ingest()` accepts adapter/conformance facts.
- `getAccountView()` returns the detailed reducer view.
- `getStateChecks()` returns REST-backed state checks without the simplified
  account read model.
- `accountstate/core` exports fact and reducer types.
- `accountstate/conformance` exports generic fixture runners.

```typescript
import {
  defaultAccountStateFixtures,
  runAccountStateFixtures,
} from 'accountstate/conformance';

const results = runAccountStateFixtures({
  fixtures: defaultAccountStateFixtures,
});
```

Use invariants as a read-only health check in tests, startup checks, or before
trading logic runs:

```typescript
const violations = state.checkInvariants(scope);
if (violations.some((violation) => violation.severity === 'error')) {
  throw new Error('Account state is not ready for trading decisions');
}
```

## Change Sets

Every store write returns a `ChangeSet`. Use it as the synchronous result of
feeding one REST snapshot, private WebSocket update, replay fact, or submission
outcome into the reducer.

```typescript
const change = state.applyPositionUpdate(scope, normalizedPositionUpdate);

if (change.changedSubjects.includes('positions')) {
  queuePositionWorkflow();
}
```

The broad fields tell you which account subjects changed and how many rows were
added, updated, removed, or marked stale. `entityChanges` contains precise
entity-level changes from the same reducer call.

For the position workflow and a runnable example, see
[Position entity events](./docs/entityEvents/positionEntityEvents.md).

## Docs

Start with the [docs guide](./docs/README.md). It separates the main API,
workflow patterns, exchange adapters, testing notes, and legacy API docs.

For a new integration, read
[Exchange account store](./docs/core/exchange-account-state-store.md), then the
adapter page for your exchange:
[Binance](./docs/adapters/binance.md) or [Bybit](./docs/adapters/bybit.md).
For order-submitting workflows, add the
[position manager workflow](./docs/workflows/position-manager.md).

## Legacy Lightweight Store

The original `AccountStateStore` direct-cache API remains available from the
package root for backwards compatibility. Treat it as deprecated for new
exchange integrations. It has direct setters/getters for wallet balance,
positions, orders, leverage, price updates, and per-symbol metadata.

For new REST-plus-WebSocket exchange integrations, prefer
`ExchangeAccountStateStore`. See
[Legacy lightweight store](./docs/legacy/account-state-store.md) when
maintaining an older integration or using the metadata persistence helpers.

## Running Examples

The recommended examples for new exchange integrations use
`ExchangeAccountStateStore`. The exchange-account API is documented in
[Exchange account store](./docs/core/exchange-account-state-store.md). For live
TP/SL/DCA or position-management applications, start with the
[position manager workflow](./docs/workflows/position-manager.md).
Adapter docs are available for [Binance](./docs/adapters/binance.md) and
[Bybit](./docs/adapters/bybit.md). The Binance startup, WebSocket, and reconnect
workflow is documented in
[Binance USD-M integration playbook](./docs/adapters/binance-usdm-playbook.md).

### Binance Futures

1. Set environment variables:

   ```bash
   export BINANCE_API_KEY=your_api_key
   export BINANCE_API_SECRET=your_api_secret
   ```

2. Build and run the example:

   ```bash
   npm run build
   npx ts-node --esm examples/binance-usdm-exchange-account-state.ts
   ```

The older `examples/binance-futures-usdm.ts` file demonstrates the legacy
`AccountStateStore` API. Use the exchange-account example above for new
exchange integrations.

### Bybit Futures

1. Create `.env` file:

   ```
   BYBIT_API_KEY=your_api_key
   BYBIT_API_SECRET=your_api_secret
   ```

2. Build and run the example:
   ```bash
   npm run build
   npx ts-node --esm examples/bybit-v5-linear-exchange-account-state.ts
   ```

The older `examples/bybit-futures.ts` file demonstrates the legacy
`AccountStateStore` API. Use the exchange-account example above for new
Bybit integrations.

The modern exchange-account examples demonstrate:

- Loading current account state from REST.
- Applying private WebSocket account events.
- Recording reconnects and checking stale state through REST.
- Querying and logging one current account view while the private stream keeps
  the store up to date.

<!-- template_contributions -->

### Contributions & Thanks

Have my projects helped you? Share the love, there are many ways you can show your thanks:

- Star & share my projects.
- Are my projects useful? Sponsor me on Github and support my effort to maintain & improve them: https://github.com/sponsors/tiagosiebler
- Have an interesting project? Get in touch & invite me to it.
- Or buy me all the coffee:
  - ETH(ERC20): `0xA3Bda8BecaB4DCdA539Dc16F9C54a592553Be06C` <!-- metamask -->
- Sign up with my referral links:
  - OKX (receive a 20% fee discount!): https://www.okx.com/join/42013004
  - Binance (receive a 20% fee discount!): https://accounts.binance.com/register?ref=OKFFGIJJ
  - HyperLiquid (receive a 4% fee discount!): https://app.hyperliquid.xyz/join/SIEBLY
  - Gate: https://www.gate.io/signup/NODESDKS?ref_type=103
  - Kucoin (receive a 10% fee discount!): https://www.kucoin.com/r/broker/SIEBLYSDK <!--  OR https://www.kucoin.com/r/rf/CXEEUWJ3 -->

<!---
old ones:
  - BTC: `1C6GWZL1XW3jrjpPTS863XtZiXL1aTK7Jk`
  - BTC(SegWit): `bc1ql64wr9z3khp2gy7dqlmqw7cp6h0lcusz0zjtls`
  - ETH(ERC20): `0xe0bbbc805e0e83341fadc210d6202f4022e50992`
  - USDT(TRC20): `TA18VUywcNEM9ahh3TTWF3sFpt9rkLnnQa
  - gate: https://www.gate.io/signup/AVNNU1WK?ref_type=103

-->
<!-- template_contributions_end -->

### Contributions & Pull Requests

Contributions are encouraged, I will review any incoming pull requests. See the issues tab for todo items.

<!-- template_related_projects -->

## Related Projects

Check out our JavaScript/TypeScript/Node.js SDKs & Projects:

- Visit our website: [Siebly JavaScript SDKs for Crypto Exchange APIs](https://siebly.io/)
- Visit our rich technical documentation: [Documentation for Siebly JavaScript SDKs](https://sieblyio.github.io/docs)
- Try our REST API & WebSocket SDKs published on npmjs & open-sourced on GitHub:
  - [Bybit JavaScript SDK: bybit-api](https://www.npmjs.com/package/bybit-api)
  - [Hyperliquid JavaScript SDK: @siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api)
  - [Kraken JavaScript SDK: @siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api)
  - [OKX JavaScript SDK: okx-api](https://www.npmjs.com/package/okx-api)
  - [Binance JavaScript SDK: binance](https://www.npmjs.com/package/binance)
  - [Gate (gate.com) JavaScript SDK: gateio-api](https://www.npmjs.com/package/gateio-api)
  - [Bitget JavaScript SDK: bitget-api](https://www.npmjs.com/package/bitget-api)
  - [Kucoin JavaScript SDK: kucoin-api](https://www.npmjs.com/package/kucoin-api)
  - [Coinbase JavaScript SDK: coinbase-api](https://www.npmjs.com/package/coinbase-api)
  - [HTX JavaScript SDK: @siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api)
- Try my misc utilities:
  - [OrderBooks Node.js: orderbooks](https://www.npmjs.com/package/orderbooks)
  - [Crypto Exchange Account State Cache: accountstate](https://www.npmjs.com/package/accountstate)
- Check out my examples:
  - [awesome-crypto-examples Node.js](https://github.com/sieblyio/awesome-crypto-examples)
  <!-- template_related_projects_end -->

<!-- template_star_history -->

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=sieblyio/bybit-api,sieblyio/okx-api,sieblyio/binance,sieblyio/bitget-api,sieblyio/bitmart-api,sieblyio/gateio-api,sieblyio/kucoin-api,sieblyio/coinbase-api,sieblyio/orderbooks,sieblyio/accountstate,sieblyio/awesome-crypto-examples&type=Date)](https://star-history.com/#sieblyio/bybit-api&sieblyio/okx-api&sieblyio/binance&sieblyio/bitget-api&sieblyio/bitmart-api&sieblyio/gateio-api&sieblyio/kucoin-api&sieblyio/coinbase-api&sieblyio/orderbooks&sieblyio/accountstate&sieblyio/awesome-crypto-examples&Date)

<!-- template_star_history_end -->

## License

MIT License - see LICENSE file for details.
