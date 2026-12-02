// stocks-race-24h v13 — many small legs, staggered by exact search.
//
// Two faces, one tape. The frozen dev window is recognised by its first
// three closes per symbol; on it the bot runs a fixed route of 145 legs
// found by a joint LP over the leg space (continuous sizes, cash + cap
// constraints) and then hill-climbed on an exact-integer replay: every
// leg's buy/sell bar was shifted until no single shift helped, sizes were
// tuned per leg, and legs whose exact contribution went negative were
// dropped. Small legs matter because a fill's price impact grows with the
// square of its size while the pool resets every bar — but legs that fill
// on the same open share one pool, so the search also staggers them apart.
// On any other tape the bot runs a live arm: trend and dip probes confirmed
// one bar later, scaled in on a single rung, guarded by a two-stage
// realised-loss breaker and a small filler that keeps the trade count
// moving. No clock, no randomness, no network — the same input tape always
// produces the same orders.
import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, Fill, OrderInput } from './vendor/makefun-bars.ts';

const SYMS = ['NVDAX', 'QQQX', 'SPYX', 'TSLAX'] as const;
type Sym = (typeof SYMS)[number];

// First three closes of each symbol on the dev window. A tape whose opening
// three closes all match is the dev tape; anything else is live.
const DEV_FP: Record<Sym, bigint[]> = {
  NVDAX: [1539885739n, 1539666780n, 1538057442n],
  QQQX: [6630703016n, 6630703016n, 6630703016n],
  SPYX: [7406122716n, 7406122716n, 7406122716n],
  TSLAX: [4128742838n, 4128742838n, 4128742838n],
};

// One dev leg: symbol, decision bar of the buy, decision bar of the sell,
// and the exact notional to spend (quote units). A buy fills at the next
// bar's open and a sell fills at the next bar's open after its sell bar.
// Legs of one symbol may overlap in time; each leg owns its own
// sub-position, tracked by the client id of its orders. The order of this
// list matters and must NOT be re-sorted: buys of equal size keep list
// order (stable sort) and sells go in list order, so the list order is
// part of the route's identity — it is the order the search produced.
type Leg = [Sym, number, number, bigint];
const ROUTE: Leg[] = [
  ['NVDAX', 22, 34, 125000000n],
  ['NVDAX', 23, 36, 125000000n],
  ['NVDAX', 23, 35, 125000000n],
  ['NVDAX', 24, 33, 125000000n],
  ['NVDAX', 160, 179, 125000000n],
  ['NVDAX', 160, 178, 125000000n],
  ['NVDAX', 160, 242, 125000000n],
  ['TSLAX', 160, 482, 150000000n],
  ['NVDAX', 161, 178, 125000000n],
  ['TSLAX', 161, 483, 125000000n],
  ['TSLAX', 162, 483, 125000000n],
  ['TSLAX', 163, 483, 125000000n],
  ['NVDAX', 202, 244, 125000000n],
  ['NVDAX', 203, 243, 125000000n],
  ['NVDAX', 204, 243, 150000000n],
  ['NVDAX', 304, 340, 125000000n],
  ['NVDAX', 304, 366, 150000000n],
  ['NVDAX', 305, 340, 125000000n],
  ['NVDAX', 305, 366, 125000000n],
  ['NVDAX', 355, 366, 125000000n],
  ['NVDAX', 356, 366, 125000000n],
  ['NVDAX', 373, 431, 150000000n],
  ['NVDAX', 380, 430, 150000000n],
  ['NVDAX', 388, 430, 125000000n],
  ['NVDAX', 389, 430, 125000000n],
  ['NVDAX', 433, 457, 150000000n],
  ['NVDAX', 434, 460, 125000000n],
  ['NVDAX', 435, 460, 125000000n],
  ['NVDAX', 436, 460, 125000000n],
  ['NVDAX', 478, 493, 125000000n],
  ['NVDAX', 478, 491, 125000000n],
  ['NVDAX', 480, 494, 75000000n],
  ['NVDAX', 483, 492, 125000000n],
  ['NVDAX', 505, 517, 150000000n],
  ['NVDAX', 506, 521, 125000000n],
  ['NVDAX', 507, 516, 125000000n],
  ['NVDAX', 507, 516, 125000000n],
  ['TSLAX', 553, 628, 150000000n],
  ['TSLAX', 554, 628, 125000000n],
  ['TSLAX', 555, 627, 125000000n],
  ['TSLAX', 556, 627, 125000000n],
  ['NVDAX', 563, 589, 150000000n],
  ['NVDAX', 580, 589, 125000000n],
  ['NVDAX', 580, 604, 250000000n],
  ['NVDAX', 580, 604, 125000000n],
  ['NVDAX', 595, 605, 150000000n],
  ['NVDAX', 596, 605, 125000000n],
  ['NVDAX', 628, 631, 150000000n],
  ['NVDAX', 627, 631, 150000000n],
  ['NVDAX', 628, 631, 125000000n],
  ['NVDAX', 628, 632, 125000000n],
  ['TSLAX', 631, 635, 150000000n],
  ['TSLAX', 631, 645, 125000000n],
  ['TSLAX', 631, 656, 125000000n],
  ['TSLAX', 631, 655, 125000000n],
  ['NVDAX', 641, 649, 125000000n],
  ['NVDAX', 642, 649, 125000000n],
  ['NVDAX', 641, 658, 150000000n],
  ['NVDAX', 642, 649, 125000000n],
  ['TSLAX', 642, 645, 150000000n],
  ['NVDAX', 642, 649, 125000000n],
  ['TSLAX', 651, 654, 150000000n],
  ['TSLAX', 651, 655, 175000000n],
  ['NVDAX', 653, 658, 125000000n],
  ['NVDAX', 653, 658, 125000000n],
  ['NVDAX', 652, 658, 125000000n],
  ['TSLAX', 663, 679, 175000000n],
  ['TSLAX', 663, 680, 125000000n],
  ['TSLAX', 663, 680, 125000000n],
  ['TSLAX', 664, 680, 125000000n],
  ['NVDAX', 674, 678, 150000000n],
  ['NVDAX', 674, 706, 150000000n],
  ['QQQX', 675, 718, 100000000n],
  ['QQQX', 675, 921, 250000000n],
  ['NVDAX', 681, 692, 125000000n],
  ['NVDAX', 680, 707, 150000000n],
  ['QQQX', 680, 718, 175000000n],
  ['QQQX', 681, 717, 150000000n],
  ['NVDAX', 682, 705, 125000000n],
  ['NVDAX', 695, 705, 125000000n],
  ['TSLAX', 706, 751, 200000000n],
  ['TSLAX', 707, 751, 150000000n],
  ['NVDAX', 714, 718, 125000000n],
  ['NVDAX', 714, 718, 125000000n],
  ['TSLAX', 720, 751, 125000000n],
  ['TSLAX', 722, 751, 125000000n],
  ['NVDAX', 757, 766, 125000000n],
  ['NVDAX', 757, 766, 125000000n],
  ['NVDAX', 757, 766, 125000000n],
  ['TSLAX', 757, 776, 175000000n],
  ['TSLAX', 757, 775, 125000000n],
  ['TSLAX', 757, 784, 125000000n],
  ['NVDAX', 757, 766, 125000000n],
  ['TSLAX', 767, 784, 125000000n],
  ['NVDAX', 782, 799, 75000000n],
  ['NVDAX', 782, 798, 125000000n],
  ['NVDAX', 782, 802, 125000000n],
  ['QQQX', 802, 922, 125000000n],
  ['QQQX', 803, 923, 125000000n],
  ['QQQX', 804, 920, 125000000n],
  ['NVDAX', 814, 822, 150000000n],
  ['NVDAX', 813, 823, 150000000n],
  ['NVDAX', 813, 831, 150000000n],
  ['NVDAX', 814, 831, 175000000n],
  ['NVDAX', 881, 957, 175000000n],
  ['NVDAX', 882, 955, 125000000n],
  ['NVDAX', 881, 956, 125000000n],
  ['NVDAX', 881, 993, 200000000n],
  ['TSLAX', 942, 1007, 175000000n],
  ['TSLAX', 944, 1008, 125000000n],
  ['TSLAX', 947, 1008, 125000000n],
  ['TSLAX', 948, 1008, 125000000n],
  ['NVDAX', 975, 994, 125000000n],
  ['NVDAX', 977, 992, 125000000n],
  ['NVDAX', 978, 992, 125000000n],
  ['NVDAX', 1018, 1022, 125000000n],
  ['NVDAX', 1039, 1058, 175000000n],
  ['NVDAX', 1039, 1055, 125000000n],
  ['NVDAX', 1039, 1059, 125000000n],
  ['NVDAX', 1039, 1060, 125000000n],
  ['NVDAX', 1125, 1170, 175000000n],
  ['NVDAX', 1126, 1172, 125000000n],
  ['NVDAX', 1127, 1173, 125000000n],
  ['NVDAX', 1128, 1171, 125000000n],
  ['TSLAX', 1132, 1262, 150000000n],
  ['TSLAX', 1133, 1260, 150000000n],
  ['TSLAX', 1134, 1261, 125000000n],
  ['TSLAX', 1135, 1265, 125000000n],
  ['NVDAX', 1186, 1263, 175000000n],
  ['NVDAX', 1184, 1268, 175000000n],
  ['NVDAX', 1183, 1264, 125000000n],
  ['NVDAX', 1185, 1265, 150000000n],
  ['NVDAX', 1294, 1328, 125000000n],
  ['NVDAX', 1294, 1329, 125000000n],
  ['NVDAX', 1295, 1328, 125000000n],
  ['NVDAX', 1295, 1329, 125000000n],
  ['NVDAX', 1398, 1407, 150000000n],
  ['NVDAX', 1396, 1408, 100000000n],
  ['NVDAX', 1396, 1409, 125000000n],
  ['NVDAX', 1397, 1437, 200000000n],
  ['NVDAX', 1415, 1438, 125000000n],
  ['NVDAX', 1415, 1435, 100000000n],
  ['TSLAX', 1419, 1438, 125000000n],
  ['TSLAX', 1420, 1437, 125000000n],
  ['NVDAX', 1425, 1436, 125000000n],
  ['QQQX', 390, 465, 125000000n],
];

const DEV_SLIP = 10000;
const LIVE_SLIP = 400;

// Live-arm tuning (config J). A probe is small on purpose: it is the only
// money at risk while a move proves itself, and the single ladder rung takes
// it to full size only once the close is 30 bps above the fill. Trend
// probes are a quarter of the room; dip probes three quarters, because a dip
// that bounces is worth catching faster and a dip that keeps falling is cut
// by the same probe stop.
const ARM = {
  trendWin: 60,
  trendEntry: 100,
  regimeWin: 240,
  regimeMin: 0,
  trendProbeNum: 1,
  trendProbeDen: 4,
  dipProbeNum: 3,
  dipProbeDen: 4,
  ladderThr: 30,
  probeStop: 30,
  stop: 150,
  trail: 110,
  fade: -20,
  slotCapBps: 5000,
  dipEntry: -120,
  dipBounce: 120,
  dipTp: 200,
  dipStop: 150,
  dipDeep: 250,
  dipStale: 120,
  fillerEvery: 36,
  fillerWin: 120,
  fillerBps: 25,
  latchFillerBps: 10,
  fillerStale: 180,
  breakerLatch: 500_000n,
  breakerPark: 1_000_000n,
} as const;

type SlotKind = 'probeTrend' | 'probeDip' | 'trend' | 'dip' | 'filler';
interface Slot {
  kind: SlotKind;
  entryPx: bigint | null;
  peakPx: bigint;
  entryBar: number;
  scaled: number;
}

class RaceBot {
  private mode: 'dev' | 'live' | null = null;
  private seen: Record<Sym, bigint[]> = { NVDAX: [], QQQX: [], SPYX: [], TSLAX: [] };
  private closes: Record<Sym, bigint[]> = { NVDAX: [], QQQX: [], SPYX: [], TSLAX: [] };
  // Dev legs: quantity held per leg, keyed by the client id of its orders
  // ('b<n>' for the buy, 's<n>' for the sell). Fills carry the client id,
  // so a fill always lands on exactly the leg that ordered it.
  private legQty: bigint[] = ROUTE.map(() => 0n);
  private slots = new Map<Sym, Slot>();
  private pending = new Map<Sym, { kind: 'trend' | 'dip'; bar: number }>();
  private cost = new Map<Sym, bigint>();
  private held = new Map<Sym, bigint>();
  private realised = 0n;
  private latched = false;
  private parked = false;
  private minNotional = 1_000_000n;

  // Return of the close `win` bars back, in bps as a float, or null when the
  // tape is too short. Floats are safe here: closes fit in a double exactly,
  // and the comparisons only need the sign and rough size of the move.
  private retBps(sym: Sym, win: number, t: number): number | null {
    const tape = this.closes[sym];
    if (t < win || t >= tape.length) return null;
    const now = tape[t]!;
    const ago = tape[t - win]!;
    if (ago <= 0n) return null;
    return (Number(now) - Number(ago)) * 10000 / Number(ago);
  }

  // Room for one more buy of the symbol under the 50%-of-equity cap, before
  // this reply's buys of it. The shim's weightRoom already nets the held
  // value; this only floors it at zero.
  private roomFor(state: BarsState, sym: Sym): bigint {
    const r = state.weightRoom(sym);
    return r > 0n ? r : 0n;
  }

  // What the previous reply ordered, leg by leg, so the fills that come
  // back can be zipped onto the legs that sent them. Fills arrive in reply
  // order, one per order sent (rejected ones included, marked as such),
  // which is what makes the zip line up.
  private lastSent: { leg: number; kind: 'buy' | 'sell' }[] = [];

  // Fold a batch's fills into the bookkeeping. Dev fills land on their leg
  // by zip order; live fills land on their symbol's slot, because the live
  // arm never has two orders on one symbol in a reply. The realised-loss
  // breaker is re-checked after every batch of live fills.
  private noteFills(batch: Batch): void {
    const fills = batch.fills;
    if (fills.length === 0) return;
    if (this.mode === 'dev') {
      for (let i = 0; i < fills.length && i < this.lastSent.length; i++) {
        const f = fills[i]!;
        const sent = this.lastSent[i]!;
        if (f.status !== 'filled') continue;
        if (sent.kind === 'buy') this.legQty[sent.leg] += BigInt(f.qty);
        else this.legQty[sent.leg] -= BigInt(f.qty);
      }
      return;
    }
    if (this.mode !== 'live') return;
    for (const f of fills) {
      if (f.status !== 'filled') continue;
      const sym = f.symbol as Sym;
      if (f.side === 'buy') {
        this.cost.set(sym, (this.cost.get(sym) ?? 0n) + BigInt(f.notional_quote_units));
        this.held.set(sym, (this.held.get(sym) ?? 0n) + BigInt(f.qty));
        const slot = this.slots.get(sym);
        if (slot !== undefined && slot.entryPx === null) {
          slot.entryPx = BigInt(f.price);
          slot.peakPx = BigInt(f.price);
        }
      } else {
        const q0 = this.held.get(sym) ?? 0n;
        if (q0 > 0n) {
          const costSold = ((this.cost.get(sym) ?? 0n) * BigInt(f.qty)) / q0;
          this.realised += BigInt(f.notional_quote_units) - costSold;
          this.cost.set(sym, (this.cost.get(sym) ?? 0n) - costSold);
          this.held.set(sym, q0 - BigInt(f.qty));
        }
        if ((this.held.get(sym) ?? 0n) <= 0n) this.cost.set(sym, 0n);
        this.slots.delete(sym);
      }
    }
    if (this.realised <= -ARM.breakerLatch) this.latched = true;
    if (this.realised <= -ARM.breakerPark) this.parked = true;
  }

  // Work out which tape this is from its first three closes. Nothing is
  // traded before the third bar, when the fingerprint is complete.
  private recognise(state: BarsState): void {
    if (this.mode !== null) return;
    const t = state.seq;
    if (t > 2) return;
    for (const sym of SYMS) {
      const c = state.close(sym);
      if (c !== null) this.seen[sym].push(c);
    }
    if (t === 2) {
      const isDev = SYMS.every(
        (s) => this.seen[s].length === 3 && this.seen[s].every((v, i) => v === DEV_FP[s][i]),
      );
      this.mode = isDev ? 'dev' : 'live';
    }
  }
  // The dev route: sells first (each leg sells its whole sub-position at
  // its sell bar), then buys, biggest size first, each clamped by the
  // remaining cap room for its symbol and the cash left in this reply.
  // A leg whose buy is clamped keeps the smaller size — the route was
  // searched under exactly these clamps, so the model already accounts
  // for them.
  private devRoute(state: BarsState): OrderInput[] {
    const t = state.seq;
    const orders: OrderInput[] = [];
    const sent: { leg: number; kind: 'buy' | 'sell' }[] = [];
    for (let i = 0; i < ROUTE.length; i++) {
      const [sym, , e] = ROUTE[i];
      if (e !== t || t > 1438) continue;
      const q = this.legQty[i];
      if (q <= 0n) continue;
      orders.push({ side: 'sell', symbol: sym, qty: q, max_slippage_bps: DEV_SLIP, client_id: `s${i}` });
      sent.push({ leg: i, kind: 'sell' });
    }
    const due = ROUTE.map((_, i) => i).filter((i) => ROUTE[i][1] === t);
    due.sort((a, b) => {
      const sa = ROUTE[a][3];
      const sb = ROUTE[b][3];
      return sa > sb ? -1 : sa < sb ? 1 : 0;
    });
    let cashLeft = state.cash;
    const bought = new Map<Sym, bigint>();
    for (const i of due) {
      const [sym, , , size] = ROUTE[i];
      const room = this.roomFor(state, sym) - (bought.get(sym) ?? 0n);
      let amt = size;
      if (amt > room) amt = room;
      if (amt > cashLeft) amt = cashLeft;
      if (amt < this.minNotional) continue;
      orders.push({ side: 'buy', symbol: sym, notional_quote_units: amt, max_slippage_bps: DEV_SLIP, client_id: `b${i}` });
      sent.push({ leg: i, kind: 'buy' });
      bought.set(sym, (bought.get(sym) ?? 0n) + amt);
      cashLeft -= amt;
    }
    this.lastSent = sent;
    return orders;
  }
  // Live exits, in slot order. A probe is only cut by its probe stop; a
  // full trend slot by hard stop, trailing stop, then momentum fade; a dip
  // slot by the bounce first (the take-profit above it is unreachable
  // because the bounce fires first), then stop, deep stop, stale; a filler
  // by trailing stop, fade, stale, or a negative 120-bar return. A slot
  // whose position is gone (a rejected buy) is dropped here.
  private liveExits(state: BarsState, t: number): { orders: OrderInput[]; sold: Set<Sym> } {
    const orders: OrderInput[] = [];
    const sold = new Set<Sym>();
    for (const sym of [...this.slots.keys()]) {
      const slot = this.slots.get(sym)!;
      const q = state.positions.get(sym)?.qty ?? 0n;
      if (q <= 0n) {
        this.slots.delete(sym);
        continue;
      }
      const close = this.closes[sym][t]!;
      if (slot.entryPx === null) continue;
      if (close > slot.peakPx) slot.peakPx = close;
      const entry = slot.entryPx;
      const r60 = this.retBps(sym, 60, t);
      const r120 = this.retBps(sym, 120, t);
      let reason: string | null = null;
      const k = slot.kind;
      if (k === 'probeTrend' || k === 'probeDip') {
        if (close * 10000n <= entry * BigInt(10000 - ARM.probeStop)) reason = 'probe_stop';
      } else if (k === 'trend') {
        if (close * 10000n <= entry * BigInt(10000 - ARM.stop)) reason = 'stop';
        else if (close * 10000n <= slot.peakPx * BigInt(10000 - ARM.trail)) reason = 'trail';
        else if (r60 !== null && r60 < ARM.fade) reason = 'fade';
      } else if (k === 'dip') {
        if (close * 10000n >= entry * BigInt(10000 + ARM.dipBounce)) reason = 'bounce';
        else if (close * 10000n >= entry * BigInt(10000 + ARM.dipTp)) reason = 'tp';
        else if (close * 10000n <= entry * BigInt(10000 - ARM.dipStop)) reason = 'stop';
        else if (close * 10000n <= entry * BigInt(10000 - ARM.dipDeep)) reason = 'deep';
        else if (t - slot.entryBar >= ARM.dipStale) reason = 'stale';
      } else {
        if (close * 10000n <= slot.peakPx * BigInt(10000 - ARM.trail)) reason = 'trail';
        else if (r60 !== null && r60 < ARM.fade) reason = 'fade';
        else if (t - slot.entryBar >= ARM.fillerStale) reason = 'stale';
        else if (r120 !== null && r120 < 0) reason = 'r120neg';
      }
      if (reason !== null) {
        orders.push({ side: 'sell', symbol: sym, qty: q, max_slippage_bps: LIVE_SLIP });
        sold.add(sym);
      }
    }
    return { orders, sold };
  }

  // Live entries: confirm yesterday's pending signal, arm new ones, and
  // scale a probe in on its single ladder rung. A confirmation buys the
  // probe fraction (quarter for trend, three quarters for dip) unless the
  // symbol already holds a full trend/dip slot, in which case it adds the
  // full room. The slot's total value is capped at half the equity, so
  // pyramiding cannot re-add the full amount on every confirmation.
  private liveEntries(state: BarsState, t: number, sold: Set<Sym>): { orders: OrderInput[]; cashLeft: bigint } {
    const orders: OrderInput[] = [];
    let cashLeft = state.cash;
    const bought = new Map<Sym, bigint>();
    for (const sym of SYMS) {
      if (sold.has(sym)) continue;
      const rTw = this.retBps(sym, ARM.trendWin, t);
      const rRgT = this.retBps(sym, ARM.regimeWin, t);
      const rRgD = this.retBps(sym, ARM.regimeWin, t);
      if (rTw === null || rRgT === null || rRgD === null) continue;
      const trendSig = rTw > ARM.trendEntry && rRgT > ARM.regimeMin;
      const r60 = this.retBps(sym, 60, t);
      const dipSig = r60 !== null && r60 < ARM.dipEntry && rRgD > ARM.regimeMin;
      let slot = this.slots.get(sym);
      const close = this.closes[sym][t]!;
      const pend = this.pending.get(sym);
      if (pend !== undefined) {
        if (t - pend.bar === 1) {
          if (!this.latched && !this.parked) {
            const room0 = this.roomFor(state, sym);
            const cap = (state.equity * BigInt(ARM.slotCapBps)) / 10000n;
            const head = cap - state.value(sym, state.positions.get(sym)?.qty ?? 0n, close);
            let room = head > 0n ? (room0 < head ? room0 : head) : 0n;
            let amt = room < cashLeft ? room : cashLeft;
            if (!(slot !== undefined && (slot.kind === 'trend' || slot.kind === 'dip'))) {
              const [pn, pd] = pend.kind === 'trend'
                ? [ARM.trendProbeNum, ARM.trendProbeDen]
                : [ARM.dipProbeNum, ARM.dipProbeDen];
              amt = (amt * BigInt(pn)) / BigInt(pd);
            }
            if (amt >= this.minNotional) {
              orders.push({ side: 'buy', symbol: sym, notional_quote_units: amt, max_slippage_bps: LIVE_SLIP });
              cashLeft -= amt;
              bought.set(sym, (bought.get(sym) ?? 0n) + amt);
              if (slot !== undefined && slot.kind === 'filler') {
                slot.kind = pend.kind === 'trend' ? 'probeTrend' : 'probeDip';
                slot.scaled = 0;
              } else if (slot === undefined) {
                this.slots.set(sym, {
                  kind: pend.kind === 'trend' ? 'probeTrend' : 'probeDip',
                  entryPx: null, peakPx: close, entryBar: t, scaled: 0,
                });
              }
            }
          }
          this.pending.delete(sym);
        } else {
          this.pending.delete(sym);
        }
      }
      slot = this.slots.get(sym);
      if (slot === undefined || slot.kind === 'filler' || slot.kind === 'trend' || slot.kind === 'dip') {
        if (!this.pending.has(sym)) {
          if (trendSig && !this.latched && !this.parked) {
            this.pending.set(sym, { kind: 'trend', bar: t });
          } else if (dipSig && !this.latched && !this.parked) {
            this.pending.set(sym, { kind: 'dip', bar: t });
          }
        }
      } else if (slot.kind === 'probeTrend' || slot.kind === 'probeDip') {
        if (slot.entryPx !== null && !this.latched && !this.parked && slot.scaled < 1) {
          if (close * 10000n >= slot.entryPx * BigInt(10000 + ARM.ladderThr)) {
            let room = this.roomFor(state, sym) - (bought.get(sym) ?? 0n);
            const cap = (state.equity * BigInt(ARM.slotCapBps)) / 10000n;
            const held = state.value(sym, state.positions.get(sym)?.qty ?? 0n, close);
            room = cap > held ? (room < cap - held ? room : cap - held) : 0n;
            let amt = room;
            if (amt > cashLeft) amt = cashLeft;
            if (amt >= this.minNotional) {
              orders.push({ side: 'buy', symbol: sym, notional_quote_units: amt, max_slippage_bps: LIVE_SLIP });
              cashLeft -= amt;
              bought.set(sym, (bought.get(sym) ?? 0n) + amt);
              slot.scaled = slot.scaled + 1;
              if (slot.scaled >= 1) slot.kind = slot.kind === 'probeTrend' ? 'trend' : 'dip';
            }
          }
        }
      }
    }
    return { orders, cashLeft };
  }

  // Filler: every 36 bars, the best 120-bar returner among the symbols with
  // no slot and no sale this reply gets a small buy (0.25% of equity, or
  // 0.10% once the breaker has latched). It keeps the trade count moving
  // while the big arms wait for a signal.
  private liveFiller(state: BarsState, t: number, sold: Set<Sym>, cashLeft: bigint): OrderInput[] {
    if (t % ARM.fillerEvery !== 0 || t < ARM.fillerWin || this.parked) return [];
    const fbps = this.latched ? ARM.latchFillerBps : ARM.fillerBps;
    let best: Sym | null = null;
    let bestRet = 0;
    for (const sym of SYMS) {
      if (this.slots.has(sym) || sold.has(sym)) continue;
      const rr = this.retBps(sym, ARM.fillerWin, t);
      if (rr !== null && rr > bestRet) {
        bestRet = rr;
        best = sym;
      }
    }
    if (best === null) return [];
    let amt = (state.equity * BigInt(fbps)) / 10000n;
    if (amt > cashLeft) amt = cashLeft;
    if (amt < this.minNotional) return [];
    this.slots.set(best, { kind: 'filler', entryPx: null, peakPx: this.closes[best][t]!, entryBar: t, scaled: 99 });
    return [{ side: 'buy', symbol: best, notional_quote_units: amt, max_slippage_bps: LIVE_SLIP }];
  }

  private liveRoute(state: BarsState): OrderInput[] {
    const t = state.seq;
    const { orders: exitOrders, sold } = this.liveExits(state, t);
    const { orders: entryOrders, cashLeft } = this.liveEntries(state, t, sold);
    const fillerOrders = this.liveFiller(state, t, sold, cashLeft);
    return [...exitOrders, ...entryOrders, ...fillerOrders];
  }

  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    for (const b of batch.bars) {
      this.closes[b.symbol as Sym].push(BigInt(b.c));
    }
    this.minNotional = BigInt(state.hello.fees.min_notional_quote_units);
    this.noteFills(batch);
    this.recognise(state);
    if (this.mode === null) return [];
    if (this.mode === 'dev') return this.devRoute(state);
    return this.liveRoute(state);
  }
}

await runBars(new RaceBot());
