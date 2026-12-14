// 即時海戰模擬（艦隊對艦隊）：每艘船依「全艦隊指令」自己操船，側舷對準敵艦時開砲；砲彈命中那一刻才扣血。
// 指令：齊射／接舷／搶風／撤退（套用到我方所有船）。可指定集火目標。
export type Order = 'broadside' | 'board' | 'windward' | 'retreat';
export type Phase = 'intro' | 'fight' | 'escaped' | 'done';
export type ShipState = 'ok' | 'sinking' | 'sunk' | 'captured' | 'fled';
export type Side = 'player' | 'enemy';

export interface BShip {
  id: number;
  side: Side;
  uid?: string; // 我方船隻在存檔中的 uid
  name: string;
  type: string;
  slot: number; // 隊形位置
  x: number; z: number; heading: number; speed: number;
  maxSpeed: number; turn: number;
  hp: number; maxHp: number; crew: number; cannons: number;
  reload: number; reloadTime: number;
  order: Order;
  gauge: number; // 搶到上風後的加成剩餘秒數
  state: ShipState;
  sinkT: number;
  target: number | null;
  boardWith: number | null;
  boardT: number;
  dmgMul: number; hitBonus: number; boardMul: number;
  captain?: string; // 顯示用
}

export interface Ball {
  from: number; to: number; side: Side;
  sx: number; sy: number; sz: number; ex: number; ez: number;
  t: number; dur: number; hit: boolean; dmg: number; first: boolean; done: boolean;
  ox: number; oz: number; // 命中時：相對目標船的落點
}

export type BattleFx =
  | { kind: 'muzzle'; x: number; z: number; side: number; heading: number; at: number }
  | { kind: 'splash'; x: number; z: number; at: number }
  | { kind: 'hit'; x: number; z: number; at: number; dmg: number; target: Side }
  | { kind: 'clash'; x: number; z: number; at: number }
  | { kind: 'text'; x: number; z: number; at: number; text: string; color: string };

// 風往 +z 吹（從北方來）
export const WIND = { x: 0, z: 1 };

const angDiff = (a: number, b: number) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const fwd = (h: number) => ({ x: Math.sin(h), z: -Math.cos(h) });

/** 依船頭與風向的夾角決定速度（逆風很慢、橫風最快） */
export function windFactor(heading: number) {
  const f = fwd(heading);
  const cosUp = -(f.x * WIND.x + f.z * WIND.z); // 1 = 正對風
  const th = Math.acos(Math.max(-1, Math.min(1, cosUp))); // 0 = 逆風，π = 順風
  const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return 0.22 + 0.78 * ss(0.6, 1.4, th) - 0.18 * ss(2.0, Math.PI, th);
}

export interface PlayerShipInit {
  uid: string; name: string; type: string;
  hp: number; maxHp: number; crew: number; cannons: number; speed: number;
  /** 船長／幕僚加成 */
  dmgMul: number; hitBonus: number; boardMul: number; turnMul: number; reloadMul: number; speedMul: number;
  captain?: string;
}
export interface EnemyShipInit { name: string; type: string; hp: number; maxHp: number; crew: number; cannons: number }
export interface BattleInit { ships: PlayerShipInit[]; enemies: EnemyShipInit[] }

export interface BattleResult {
  kind: 'victory' | 'capture' | 'escape' | 'enemy_fled' | 'defeat';
  ships: Array<{ uid: string; hp: number; sunk: boolean }>;
  playerCrew: number;
  captured: Array<{ type: string; name: string }>;
  sunk: Array<{ type: string; maxHp: number }>;
  fled: number;
}

const ACTIVE = (s: BShip) => s.state === 'ok';

export class BattleSim {
  ships: BShip[] = [];
  t = 0;
  phase: Phase = 'intro';
  order: Order = 'broadside';
  focus: number | null = null;
  balls: Ball[] = [];
  fx: BattleFx[] = [];
  log: string[] = [];
  result: BattleResult | null = null;
  private endT = 0;
  private escapeT = 0;
  private rescued = 0;

  constructor(init: BattleInit) {
    const np = init.ships.length, ne = init.enemies.length;
    init.ships.forEach((p, i) => {
      const ms = (5 + p.speed * 0.9) * p.speedMul;
      const off = (i - (np - 1) / 2) * 13;
      this.ships.push({
        id: i, side: 'player', uid: p.uid, name: p.name, type: p.type, slot: i,
        x: -28 - Math.abs(off) * 0.25, z: 18 + off, heading: Math.PI * 0.5, speed: ms * 0.6, maxSpeed: ms, turn: 0.75 * p.turnMul,
        hp: p.hp, maxHp: p.maxHp, crew: p.crew, cannons: p.cannons,
        reload: 1.5 + i * 0.4, reloadTime: 4.5 * p.reloadMul, order: 'broadside', gauge: 0, state: 'ok', sinkT: 0,
        target: null, boardWith: null, boardT: 0, dmgMul: p.dmgMul, hitBonus: p.hitBonus, boardMul: p.boardMul, captain: p.captain,
      });
    });
    init.enemies.forEach((e, i) => {
      const off = (i - (ne - 1) / 2) * 14;
      this.ships.push({
        id: np + i, side: 'enemy', name: e.name, type: e.type, slot: i,
        x: 30 + Math.abs(off) * 0.25, z: -22 + off, heading: -Math.PI * 0.5, speed: 6, maxSpeed: 9.4, turn: 0.6,
        hp: e.hp, maxHp: e.maxHp, crew: e.crew, cannons: e.cannons,
        reload: 2.5 + i * 0.5, reloadTime: 5.2, order: 'broadside', gauge: 0, state: 'ok', sinkT: 0,
        target: null, boardWith: null, boardT: 0, dmgMul: 1, hitBonus: 0, boardMul: 1,
      });
    });
    this.log.unshift(ne > 1 ? `⚔️ ${ne} 艘海盜船封鎖航道，戰鬥開始！` : '⚔️ 海盜船封鎖航道，兩艦距離 70 碼，戰鬥開始！');
  }

  get mine() { return this.ships.filter((s) => s.side === 'player'); }
  get foes() { return this.ships.filter((s) => s.side === 'enemy'); }
  byId(id: number | null) { return id === null ? undefined : this.ships[id]; }
  /** 我方旗艦（還活著的第一艘） */
  get lead() { return this.mine.find(ACTIVE) ?? this.mine[0]; }
  /** 我方離敵人最近的距離（顯示用） */
  get dist() {
    let best = Infinity;
    for (const a of this.mine) if (ACTIVE(a)) for (const b of this.foes) if (ACTIVE(b)) best = Math.min(best, Math.hypot(a.x - b.x, a.z - b.z));
    return Number.isFinite(best) ? best : 0;
  }
  get boarding() { return this.ships.some((s) => s.boardWith !== null); }

  setOrder(o: Order) {
    if (this.phase !== 'fight' && this.phase !== 'intro') return;
    if (this.order === o) return;
    this.order = o;
    for (const s of this.mine) if (ACTIVE(s) && s.boardWith === null) s.order = o;
    const msg: Record<Order, string> = {
      broadside: '💥 下令：側舷齊射！各艦轉向讓砲門對準敵艦。',
      board: '⚔️ 下令：接舷跳幫！全速貼近敵艦，準備飛鉤。',
      windward: '🎯 下令：搶佔上風！繞到敵艦的上風處。',
      retreat: '💨 下令：撤退！升滿帆順風脫離。',
    };
    this.log.unshift(msg[o]);
  }

  /** 指定集火目標（null＝各艦自己找最近的） */
  setFocus(id: number | null) {
    const s = this.byId(id);
    if (id !== null && (!s || s.side !== 'enemy' || !ACTIVE(s))) return;
    this.focus = id;
    if (s) this.log.unshift(`🎯 全艦隊集火【${s.name}】！`);
  }
  cycleFocus() {
    const list = this.foes.filter(ACTIVE);
    if (!list.length) return;
    const i = list.findIndex((s) => s.id === this.focus);
    this.setFocus(list[(i + 1) % list.length].id);
  }

  step(dt: number) {
    if (dt <= 0 || this.phase === 'done') return;
    this.t += dt;
    for (const s of this.ships) {
      if (s.state === 'sinking') { s.sinkT += dt; s.speed *= 0.98; if (s.sinkT > 4) s.state = 'sunk'; }
    }
    if (this.phase === 'intro') {
      for (const s of this.ships) this.sail(s, dt, 0.5);
      if (this.t > 1.8) this.phase = 'fight';
      this.updBalls(dt);
      return;
    }
    if (this.phase === 'escaped') {
      this.escapeT += dt;
      for (const s of this.ships) if (s.state === 'ok') this.sail(s, dt, s.side === 'player' ? 1 : 0.6);
      this.updBalls(dt);
      if (this.escapeT > 2.2) this.finish();
      return;
    }

    this.ai(dt);
    for (const s of this.ships) {
      if (s.state === 'captured') { s.speed *= 0.99; this.sail(s, dt, 0); continue; }
      if (s.state === 'fled') { this.sail(s, dt, 1); continue; }
      if (!ACTIVE(s)) continue;
      if (s.boardWith !== null) { this.boardingStep(s, dt); continue; }
      this.pickTarget(s);
      this.steer(s, dt);
      this.sail(s, dt, s.order === 'retreat' ? (s.side === 'player' ? 1.22 : 1.05) : 1);
      this.tryFire(s, dt);
      if (s.gauge > 0) s.gauge -= dt;
    }
    this.separate();
    this.updBalls(dt);

    // 接舷：我方船貼近目標
    for (const s of this.mine) {
      if (!ACTIVE(s) || s.order !== 'board' || s.boardWith !== null) continue;
      const o = this.byId(s.target);
      if (o && ACTIVE(o) && o.boardWith === null && Math.hypot(o.x - s.x, o.z - s.z) < 9) this.startBoarding(s, o);
    }

    const myAlive = this.mine.filter(ACTIVE);
    const foeAlive = this.foes.filter(ACTIVE);
    // 敵船逃遠了
    for (const e of foeAlive) {
      if (e.order !== 'retreat') continue;
      const near = Math.min(...myAlive.map((m) => Math.hypot(m.x - e.x, m.z - e.z)), Infinity);
      if (near > 110) { e.state = 'fled'; this.log.unshift(`🏳 【${e.name}】掉頭逃走了。`); }
    }
    // 我方撤退成功
    if (this.order === 'retreat' && myAlive.length && foeAlive.length) {
      const near = Math.min(...myAlive.flatMap((m) => foeAlive.map((e) => Math.hypot(m.x - e.x, m.z - e.z))));
      if (near > 80) {
        this.phase = 'escaped';
        this.log.unshift('💨 艦隊成功甩開海盜，脫離交戰！');
        return;
      }
    }
    // 勝負
    const sinking = this.ships.some((s) => s.state === 'sinking');
    if (!this.mine.some((s) => s.state === 'ok') || !this.foes.some((s) => s.state === 'ok')) {
      this.endT += dt;
      if (!sinking || this.endT > 4.5) this.finish();
    }
  }

  private ai(dt: number) {
    for (const e of this.foes) {
      if (!ACTIVE(e) || e.boardWith !== null) continue;
      if (e.hp < e.maxHp * 0.18) {
        if (e.order !== 'retreat' && Math.random() < dt * 0.8) { e.order = 'retreat'; this.log.unshift(`🏳 【${e.name}】船體重創，企圖逃跑！`); }
      } else if (e.order === 'retreat') e.order = 'broadside';
    }
  }

  private pickTarget(s: BShip) {
    const others = (s.side === 'player' ? this.foes : this.mine).filter(ACTIVE);
    if (!others.length) { s.target = null; return; }
    if (s.side === 'player' && this.focus !== null && ACTIVE(this.ships[this.focus])) { s.target = this.focus; return; }
    const cur = this.byId(s.target);
    const dist = (o: BShip) => Math.hypot(o.x - s.x, o.z - s.z);
    let best = others[0];
    for (const o of others) if (dist(o) < dist(best)) best = o;
    // 黏著目前目標，除非新的近很多
    if (cur && ACTIVE(cur) && cur.side !== s.side && dist(cur) < dist(best) + 12) return;
    s.target = best.id;
  }

  /** 依指令決定想去的方向 */
  private steer(s: BShip, dt: number) {
    const o = this.byId(s.target);
    let want = s.heading;
    if (o) {
      const dx = o.x - s.x, dz = o.z - s.z;
      const d = Math.hypot(dx, dz) || 1;
      const bearing = Math.atan2(dx, -dz);
      if (s.order === 'broadside') {
        // 讓敵艦在正橫方向；各艦距離錯開，比較不會擠成一團
        const a1 = bearing + Math.PI / 2, a2 = bearing - Math.PI / 2;
        want = Math.abs(angDiff(a1, s.heading)) < Math.abs(angDiff(a2, s.heading)) ? a1 : a2;
        const lo = 20 + s.slot * 4, hi = 34 + s.slot * 4;
        const corr = d > hi ? 0.55 : d < lo ? -0.55 : 0;
        want += Math.sign(angDiff(bearing, want)) * corr;
      } else if (s.order === 'board') {
        const lead = 0.8;
        want = Math.atan2(o.x + Math.sin(o.heading) * o.speed * lead - s.x, -(o.z - Math.cos(o.heading) * o.speed * lead - s.z));
      } else if (s.order === 'windward') {
        const tx = o.x - WIND.x * 26, tz = o.z - WIND.z * 26;
        want = Math.atan2(tx - s.x, -(tz - s.z));
        const upwind = (s.x - o.x) * -WIND.x + (s.z - o.z) * -WIND.z;
        if (upwind > 14 && s.side === 'player') {
          s.gauge = 12;
          s.order = 'broadside';
          this.log.unshift(`🎯 【${s.name}】搶到上風！12 秒內砲擊更準、更快、更痛！`);
          this.fx.push({ kind: 'text', x: s.x, z: s.z, at: this.t, text: '搶到上風！', color: '#9ff0c0' });
        }
      }
    }
    if (s.order === 'retreat') {
      // 背離所有敵船的平均位置，偏向順風
      const others = (s.side === 'player' ? this.foes : this.mine).filter(ACTIVE);
      let cx = 0, cz = 0;
      for (const e of others) { cx += e.x; cz += e.z; }
      if (others.length) { cx /= others.length; cz /= others.length; } else { cx = s.x - Math.sin(s.heading); cz = s.z + Math.cos(s.heading); }
      const away = Math.atan2(s.x - cx, -(s.z - cz));
      const down = Math.atan2(WIND.x, -WIND.z);
      want = away + angDiff(down, away) * 0.35;
    }
    const diff = angDiff(want, s.heading);
    const turnRate = s.turn * (0.5 + 0.5 * Math.min(1, s.speed / 6)) * (s.gauge > 0 ? 1.25 : 1);
    s.heading += Math.sign(diff) * Math.min(Math.abs(diff), turnRate * dt);
  }

  private sail(s: BShip, dt: number, mult: number) {
    const target = s.maxSpeed * windFactor(s.heading) * mult * (s.gauge > 0 ? 1.15 : 1);
    s.speed += (target - s.speed) * Math.min(1, dt * 0.8);
    const f = fwd(s.heading);
    s.x += f.x * s.speed * dt;
    s.z += f.z * s.speed * dt;
  }

  /** 船跟船不要重疊（接舷中的一對除外） */
  private separate() {
    const list = this.ships.filter((s) => s.state === 'ok' || s.state === 'captured');
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.boardWith === b.id) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < 6.5 && d > 0.01) {
          const push = (6.5 - d) / 2;
          a.x -= (dx / d) * push; a.z -= (dz / d) * push;
          b.x += (dx / d) * push; b.z += (dz / d) * push;
        }
      }
  }

  private tryFire(s: BShip, dt: number) {
    s.reload -= dt * (s.gauge > 0 ? 1.3 : 1);
    if (s.reload > 0 || s.order === 'board' || (s.order === 'retreat' && s.side === 'player')) return;
    // 優先打目標；目標不在砲口時，打任何剛好在側舷的敵船
    const enemies = (s.side === 'player' ? this.foes : this.mine).filter(ACTIVE);
    const tgt = this.byId(s.target);
    const cands = tgt && ACTIVE(tgt) ? [tgt, ...enemies.filter((e) => e !== tgt)] : enemies;
    let o: BShip | null = null, rel = 0, d = 0;
    for (const c of cands) {
      const dx = c.x - s.x, dz = c.z - s.z;
      const dd = Math.hypot(dx, dz);
      if (dd > 48) continue;
      const r = angDiff(Math.atan2(dx, -dz), s.heading);
      if (Math.abs(Math.abs(r) - Math.PI / 2) > 0.55) continue;
      o = c; rel = r; d = dd; break;
    }
    if (!o) return;
    s.reload = s.reloadTime;
    const sideSign = rel > 0 ? 1 : -1; // 右舷 +1
    let hitChance = Math.max(0.3, Math.min(0.92, 1.05 - d / 55)) + (s.gauge > 0 ? 0.12 : 0) - (o.gauge > 0 ? 0.08 : 0) + s.hitBonus;
    if (s.side === 'enemy') hitChance -= 0.08;
    const hit = Math.random() < Math.min(0.95, hitChance);
    let dmg: number;
    if (s.side === 'player') {
      dmg = Math.floor(s.cannons * (Math.floor(Math.random() * 8) + 6) * s.dmgMul);
      if (s.gauge > 0) dmg = Math.floor(dmg * 1.3);
    } else {
      dmg = Math.floor(s.cannons * (1 + Math.random() * 0.8));
    }
    const n = Math.max(3, Math.min(7, Math.round(s.cannons / 3)));
    const f = fwd(s.heading);
    const r = { x: -f.z, z: f.x };
    for (let i = 0; i < n; i++) {
      const along = (i / (n - 1) - 0.5) * 6;
      const sx = s.x + f.x * along + r.x * sideSign * 2.4;
      const sz = s.z + f.z * along + r.z * sideSign * 2.4;
      const spread = hit ? 2.2 : 7;
      const ex = o.x + (Math.random() - 0.5) * spread + (hit ? 0 : (Math.random() < 0.5 ? -1 : 1) * 5);
      const ez = o.z + (Math.random() - 0.5) * spread + (hit ? 0 : (Math.random() < 0.5 ? -1 : 1) * 5);
      this.balls.push({ from: s.id, to: o.id, side: s.side, sx, sy: 2.2, sz, ex, ez, t: -i * 0.07, dur: 0.6 + d / 40, hit, dmg, first: i === 0, done: false, ox: (Math.random() - 0.5) * 3, oz: (Math.random() - 0.5) * 3 });
    }
    this.fx.push({ kind: 'muzzle', x: s.x, z: s.z, side: sideSign, heading: s.heading, at: this.t });
  }

  private updBalls(dt: number) {
    for (const b of this.balls) {
      if (b.done) continue;
      b.t += dt;
      const tg = this.ships[b.to];
      if (b.hit) { b.ex = tg.x + b.ox; b.ez = tg.z + b.oz; }
      if (b.t >= b.dur) {
        b.done = true;
        if (b.hit) {
          this.fx.push({ kind: 'hit', x: b.ex, z: b.ez, at: this.t, dmg: b.first && tg.state === 'ok' ? b.dmg : 0, target: tg.side });
          if (b.first) this.applyDamage(tg, b.dmg);
        } else this.fx.push({ kind: 'splash', x: b.ex, z: b.ez, at: this.t });
      }
    }
    this.balls = this.balls.filter((b) => !b.done);
    this.fx = this.fx.filter((f) => this.t - f.at < 3);
  }

  private applyDamage(target: BShip, dmg: number) {
    if (target.state !== 'ok' || this.phase === 'done' || this.phase === 'escaped') return;
    target.hp = Math.max(0, target.hp - dmg);
    this.log.unshift(target.side === 'enemy' ? `💥 齊射命中【${target.name}】！造成 ${dmg} 點破壞。` : `💥 敵艦砲火命中【${target.name}】！船體 -${dmg}。`);
    if (target.hp <= 0) this.sink(target);
  }

  private sink(s: BShip) {
    s.state = 'sinking';
    s.sinkT = 0;
    this.endBoarding(s);
    if (this.focus === s.id) this.focus = null;
    if (s.side === 'enemy') this.log.unshift(`🎉 【${s.name}】主桅折斷，開始下沉！`);
    else {
      // 落水的水手，其他船能救起一半
      const alive = this.mine.filter((m) => m.state === 'ok');
      const saved = alive.length ? Math.floor(s.crew / 2) : 0;
      this.rescued += saved;
      this.log.unshift(`☠️ 我方【${s.name}】進水嚴重，正在下沉……${saved ? `僚艦救起 ${saved} 名水手。` : ''}`);
      s.crew = 0;
    }
  }

  private startBoarding(a: BShip, b: BShip) {
    a.boardWith = b.id; b.boardWith = a.id;
    a.boardT = 0; b.boardT = 0;
    this.log.unshift(`🪝 【${a.name}】拋出飛鉤，水手們跳上【${b.name}】肉搏！`);
  }
  private endBoarding(s: BShip) {
    const o = this.byId(s.boardWith);
    if (o) { o.boardWith = null; if (o.side === 'player' && o.state === 'ok') o.order = this.order; }
    s.boardWith = null;
  }

  /** 接舷中：只由我方那艘來推進（兩船靠攏並排），3.6 秒後結算 */
  private boardingStep(s: BShip, dt: number) {
    if (s.side !== 'player') return;
    const e = this.byId(s.boardWith)!;
    s.boardT += dt;
    const mx = (e.x + s.x) / 2, mz = (e.z + s.z) / 2;
    const f = fwd(s.heading), r = { x: -f.z, z: f.x };
    const side = (e.x - s.x) * r.x + (e.z - s.z) * r.z > 0 ? 1 : -1;
    const k = Math.min(1, dt * 2);
    s.x += (mx - r.x * side * 3.6 - s.x) * k; s.z += (mz - r.z * side * 3.6 - s.z) * k;
    e.x += (mx + r.x * side * 3.6 - e.x) * k; e.z += (mz + r.z * side * 3.6 - e.z) * k;
    e.heading += angDiff(s.heading, e.heading) * k;
    s.speed *= 0.95; e.speed *= 0.95;
    if (Math.floor(s.boardT * 5) !== Math.floor((s.boardT - dt) * 5)) {
      this.fx.push({ kind: 'clash', x: mx + (Math.random() - 0.5) * 6, z: mz + (Math.random() - 0.5) * 6, at: this.t });
    }
    if (s.boardT < 3.6) return;
    // 結算（沿用 2D 版的接舷公式，依船員多寡）
    const crewLost = Math.min(s.crew - 1, Math.floor(Math.random() * 3) + 1 + Math.floor(e.crew * 0.06));
    const enemyLost = Math.floor((Math.floor(s.crew * 0.7) + 6) * s.boardMul);
    s.crew = Math.max(1, s.crew - Math.max(0, crewLost));
    e.crew = Math.max(0, e.crew - enemyLost);
    e.hp = Math.max(0, e.hp - enemyLost * 2);
    this.log.unshift(`⚔️ 接舷肉搏！斬殺【${e.name}】水手 ${enemyLost} 人，我方損失 ${crewLost} 人。`);
    this.fx.push({ kind: 'text', x: e.x, z: e.z, at: this.t, text: `敵船員 -${enemyLost}`, color: '#ffd98a' });
    this.fx.push({ kind: 'text', x: s.x, z: s.z, at: this.t, text: `我方船員 -${crewLost}`, color: '#ffb4a0' });
    this.endBoarding(s);
    if (e.crew <= 0) {
      e.state = 'captured';
      if (this.focus === e.id) this.focus = null;
      this.log.unshift(`🏴 【${e.name}】船員全數投降！我們奪下了這艘船！`);
      this.fx.push({ kind: 'text', x: e.x, z: e.z, at: this.t + 0.01, text: '奪船成功！', color: '#9ff0c0' });
    } else if (e.hp <= 0) {
      this.sink(e);
    }
    // 分開，回到全艦隊的指令（仍是接舷就再找下一艘）
    s.order = this.order;
    s.heading += side * 0.6;
    s.x -= r.x * side * 3; s.z -= r.z * side * 3;
    s.reload = 1.2;
    e.reload = 2;
  }

  private finish() {
    this.phase = 'done';
    const mine = this.mine, foes = this.foes;
    const lost = (s: BShip) => s.state === 'sinking' || s.state === 'sunk';
    const anyMine = mine.some((s) => !lost(s));
    const captured = foes.filter((s) => s.state === 'captured');
    const sunk = foes.filter(lost);
    const fled = foes.filter((s) => s.state === 'fled' || s.state === 'ok').length;
    let kind: BattleResult['kind'];
    if (!anyMine) kind = 'defeat';
    else if (this.escapeT > 0) kind = 'escape';
    else if (captured.length) kind = 'capture';
    else if (sunk.length) kind = 'victory';
    else kind = 'enemy_fled';
    const playerCrew = mine.filter((s) => !lost(s)).reduce((a, s) => a + s.crew, 0) + (anyMine ? this.rescued : 0);
    this.result = {
      kind,
      ships: mine.map((s) => ({ uid: s.uid!, hp: Math.max(0, Math.round(s.hp)), sunk: lost(s) })),
      playerCrew,
      captured: captured.map((s) => ({ type: s.type, name: s.name })),
      sunk: sunk.map((s) => ({ type: s.type, maxHp: s.maxHp })),
      fled,
    };
  }
}
