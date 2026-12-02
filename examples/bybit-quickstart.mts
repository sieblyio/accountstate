import { ExchangeAccountStateStore } from 'accountstate';
import { bybit, bybitRawSamples } from 'accountstate/bybit';

const scope = { exchange: 'bybit', accountId: 'demo', product: 'linear' };
const state = new ExchangeAccountStateStore();

state.ingest(bybit.rest.positions(scope, [bybitRawSamples.restOneWayLongPosition]));
console.log(state.getPosition(scope, { symbol: 'IPUSDT' })?.quantity); // 24.2

state.ingest(bybit.ws.privateEvent(scope, bybitRawSamples.wsZeroPositionEvent));
console.log(state.getPositions(scope)); // []
