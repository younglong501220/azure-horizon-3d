// 即時海戰模擬：兩艘船依「指令」自己操船，側舷對準時開砲；砲彈命中那一刻才扣血。
export type Order = 'broadside' | 'board' | 'windward' | 'retreat';
export type Phase = 'intro' | 'fight' | 'boarding' | 'sinking' | 'escaped' | 'done';

export interface BShip {
  side: 'player' | 'enemy';
  x: number; z: number; heading: number; speed: number;
  maxSpeed: number; turn: number;
  hp: number; maxHp: number; crew: number; cannons: number;
  reload: number; reloadTime: number;
  order: Order;
  gauge: number; // 搶到上風後的加成剩餘秒數
  sinkT: number;
}

export interface Ball {
  from: 'player' | 'enemy';
  sx: number; sy: number; sz: number; ex: number; ez: number;
  t: number; dur: number; hit: boolean; dmg: number; first: boolean; done: boolean;
  ox: number; oz: number; // 命中時：相對目標船的落點
}

export type BattleFx =
  | { kind: 'muzzle'; x: number; z: number; side: number; heading: number; at: number }
  | { kind: 'splash'; x: number; z: number; at: number }
  | { kind: 'hit'; x: number; z: number; at: number; dmg: number; target: 'player' | 'enemy' }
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

export interface BattleInit {
  playerHp: number; playerMaxHp: number; playerCrew: number; playerCannons: number; playerSpeed: number;
  enemyHp: number; enemyMaxHp: number; enemyCrew: number; enemyCannons: number;
  hasVasco: boolean; hasPedro: boolean;
}

export interface BattleResult { kind: 'victory' | 'capture' | 'escape' | 'enemy_fled' | 'defeat'; playerHp: number; playerCrew: number }

export class BattleSim {
  p: BShip; e: BShip;
  t = 0;
  phase: Phase = 'intro';
  balls: Ball[] = [];
  fx: BattleFx[] = [];
  log: string[] = [];
  boardT = 0;
  result: BattleResult | null = null;
  hasVasco: boolean; hasPedro: boolean;
  private escapeT = 0;
  private enemyFleeT = 0;

  constructor(init: BattleInit) {
    this.hasVasco = init.hasVasco;
    this.hasPedro = init.hasPedro;
    const ms = 5 + init.playerSpeed * 0.9;
    this.p = { side: 'player', x: -26, z: 18, heading: Math.PI * 0.5, speed: ms * 0.6, maxSpeed: ms, turn: 0.75, hp: init.playerHp, maxHp: init.playerMaxHp, crew: init.playerCrew, cannons: init.playerCannons, reload: 1.5, reloadTime: 4.5, order: 'broadside', gauge: 0, sinkT: 0 };
    this.e = { side: 'enemy', x: 30, z: -22, heading: -Math.PI * 0.5, speed: 6, maxSpeed: 9.4, turn: 0.6, hp: init.enemyHp, maxHp: init.enemyMaxHp, crew: init.enemyCrew, cannons: init.enemyCannons, reload: 2.5, reloadTime: 5.2, order: 'broadside', gauge: 0, sinkT: 0 };
    this.log.unshift('⚔️ 海盜船封鎖航道，兩艦距離 70 碼，戰鬥開始！');
  }

  get dist() { return Math.hypot(this.e.x - this.p.x, this.e.z - this.p.z); }

  setOrder(o: Order) {
    if (this.phase !== 'fight' && this.phase !== 'intro') return;
    if (this.p.order === o) return;
    this.p.order = o;
    const msg: Record<Order, string> = {
      broadside: '💥 下令：側舷齊射！轉向讓砲門對準敵艦。',
      board: '⚔️ 下令：接舷跳幫！全速貼近敵艦，準備飛鉤。',
      windward: '🎯 下令：搶佔上風！繞到敵艦的上風處。',
      retreat: '💨 下令：撤退！升滿帆順風脫離。',
    };
    this.log.unshift(msg[o]);
  }

  step(dt: number) {
    if (dt <= 0 || this.phase === 'done') return;
    this.t += dt;
    if (this.phase === 'intro') { this.sail(this.p, dt, 0.5); this.sail(this.e, dt, 0.5); if (this.t > 1.8) this.phase = 'fight'; this.updBalls(dt); return; }
    if (this.phase === 'sinking') {
      const loser = this.p.hp <= 0 ? this.p : this.e;
      loser.sinkT += dt;
      const other = loser === this.p ? this.e : this.p;
      this.sail(other, dt, 0.4);
      this.updBalls(dt);
      if (loser.sinkT > 4) this.finish();
      return;
    }
    if (this.phase === 'escaped') { this.escapeT += dt; this.sail(this.p, dt, 1); this.sail(this.e, dt, 0.6); if (this.escapeT > 2.2) this.finish(); return; }
    if (this.phase === 'boarding') { this.boarding(dt); this.updBalls(dt); return; }

    this.ai(dt);
    this.steer(this.p, this.e, dt);
    this.steer(this.e, this.p, dt);
    this.sail(this.p, dt, this.p.order === 'retreat' ? 1.22 : 1);
    this.sail(this.e, dt, this.e.order === 'retreat' ? 1.05 : 1);
    this.separate();
    this.tryFire(this.p, this.e, dt);
    this.tryFire(this.e, this.p, dt);
    if (this.p.gauge > 0) this.p.gauge -= dt;
    this.updBalls(dt);

    // 接舷
    if (this.p.order === 'board' && this.dist < 9) this.startBoarding();
    // 撤退成功
    if (this.p.order === 'retreat' && this.dist > 80) {
      this.phase = 'escaped';
      this.log.unshift('💨 成功甩開海盜船，脫離交戰！');
      this.result = { kind: 'escape', playerHp: this.p.hp, playerCrew: this.p.crew };
    }
    if (this.e.order === 'retreat' && this.dist > 110) {
      this.phase = 'escaped';
      this.log.unshift('🏳 海盜船見勢不妙，掉頭逃走了。');
      this.result = { kind: 'enemy_fled', playerHp: this.p.hp, playerCrew: this.p.crew };
    }
  }

  private ai(dt: number) {
    const e = this.e;
    if (e.hp < e.maxHp * 0.18 && this.p.order !== 'board') { this.enemyFleeT += dt; if (this.enemyFleeT > 1 && e.order !== 'retreat') { e.order = 'retreat'; this.log.unshift('🏳 海盜船船體重創，企圖逃跑！'); } }
    else if (e.order === 'retreat' && e.hp >= e.maxHp * 0.18) e.order = 'broadside';
  }

  /** 依指令決定想去的方向 */
  private steer(s: BShip, o: BShip, dt: number) {
    const dx = o.x - s.x, dz = o.z - s.z;
    const d = Math.hypot(dx, dz) || 1;
    const bearing = Math.atan2(dx, -dz);
    let want = s.heading;
    if (s.order === 'broadside') {
      // 讓敵艦在正橫方向，距離維持 22～34
      const a1 = bearing + Math.PI / 2, a2 = bearing - Math.PI / 2;
      want = Math.abs(angDiff(a1, s.heading)) < Math.abs(angDiff(a2, s.heading)) ? a1 : a2;
      const corr = d > 34 ? 0.55 : d < 20 ? -0.55 : 0;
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
        this.log.unshift('🎯 搶到上風！12 秒內砲擊更準、更快、更痛！');
        this.fx.push({ kind: 'text', x: s.x, z: s.z, at: this.t, text: '搶到上風！', color: '#9ff0c0' });
      }
    } else if (s.order === 'retreat') {
      const away = Math.atan2(-dx, dz);
      const down = Math.atan2(WIND.x, -WIND.z);
      want = away + angDiff(down, away) * 0.35;
    }
    // 迎風死角：硬要逆風就斜著走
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

  /** 兩船不要重疊 */
  private separate() {
    const dx = this.e.x - this.p.x, dz = this.e.z - this.p.z;
    const d = Math.hypot(dx, dz);
    if (d < 6.5 && d > 0.01) {
      const push = (6.5 - d) / 2;
      this.p.x -= (dx / d) * push; this.p.z -= (dz / d) * push;
      this.e.x += (dx / d) * push; this.e.z += (dz / d) * push;
    }
  }

  private tryFire(s: BShip, o: BShip, dt: number) {
    s.reload -= dt * (s.gauge > 0 ? 1.3 : 1);
    if (s.reload > 0 || s.order === 'board' || (s.order === 'retreat' && s.side === 'player')) return;
    const dx = o.x - s.x, dz = o.z - s.z;
    const d = Math.hypot(dx, dz);
    if (d > 48) return;
    const bearing = Math.atan2(dx, -dz);
    const rel = angDiff(bearing, s.heading);
    const abeam = Math.abs(Math.abs(rel) - Math.PI / 2);
    if (abeam > 0.55) return;
    s.reload = s.reloadTime;
    const sideSign = rel > 0 ? 1 : -1; // 右舷 +1
    let hitChance = Math.max(0.3, Math.min(0.92, 1.05 - d / 55)) + (s.gauge > 0 ? 0.12 : 0) - (o.gauge > 0 ? 0.08 : 0);
    if (s.side === 'enemy') hitChance -= 0.08;
    const hit = Math.random() < hitChance;
    let dmg: number;
    if (s.side === 'player') {
      dmg = s.cannons * (Math.floor(Math.random() * 8) + 6);
      if (this.hasVasco) dmg = Math.floor(dmg * 1.35);
      if (s.gauge > 0) dmg = Math.floor(dmg * 1.3);
    } else {
      dmg = Math.floor(Math.random() * 20) + 10;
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
      this.balls.push({ from: s.side, sx, sy: 2.2, sz, ex, ez, t: -i * 0.07, dur: 0.6 + d / 40, hit, dmg, first: i === 0, done: false, ox: (Math.random() - 0.5) * 3, oz: (Math.random() - 0.5) * 3 });
    }
    this.fx.push({ kind: 'muzzle', x: s.x, z: s.z, side: sideSign, heading: s.heading, at: this.t });
  }

  private updBalls(dt: number) {
    for (const b of this.balls) {
      if (b.done) continue;
      b.t += dt;
      if (b.hit) { const tg = b.from === 'player' ? this.e : this.p; b.ex = tg.x + b.ox; b.ez = tg.z + b.oz; }
      if (b.t >= b.dur) {
        b.done = true;
        if (b.hit) {
          this.fx.push({ kind: 'hit', x: b.ex, z: b.ez, at: this.t, dmg: b.first ? b.dmg : 0, target: b.from === 'player' ? 'enemy' : 'player' });
          if (b.first) this.applyDamage(b.from === 'player' ? this.e : this.p, b.dmg);
        } else this.fx.push({ kind: 'splash', x: b.ex, z: b.ez, at: this.t });
      }
    }
    this.balls = this.balls.filter((b) => !b.done || this.t < 0);
    this.fx = this.fx.filter((f) => this.t - f.at < 3);
  }

  private applyDamage(target: BShip, dmg: number) {
    if (this.phase === 'sinking' || this.phase === 'done' || this.phase === 'escaped') return;
    target.hp = Math.max(0, target.hp - dmg);
    this.log.unshift(target.side === 'enemy' ? `💥 齊射命中敵艦！造成 ${dmg} 點破壞。` : `💥 敵艦砲火命中！我方船體 -${dmg}。`);
    if (target.hp <= 0) {
      this.phase = 'sinking';
      this.log.unshift(target.side === 'enemy' ? '🎉 敵艦主桅折斷，開始下沉！' : '☠️ 我方旗艦進水嚴重，正在下沉……');
      this.result = { kind: target.side === 'enemy' ? 'victory' : 'defeat', playerHp: this.p.hp, playerCrew: this.p.crew };
    }
  }

  private startBoarding() {
    this.phase = 'boarding';
    this.boardT = 0;
    this.log.unshift('🪝 拋出飛鉤！兩艦靠攏，水手們跳上敵艦肉搏！');
  }

  private boarding(dt: number) {
    this.boardT += dt;
    // 兩船靠攏並排
    const e = this.e, p = this.p;
    const mx = (e.x + p.x) / 2, mz = (e.z + p.z) / 2;
    const f = fwd(p.heading), r = { x: -f.z, z: f.x };
    const side = (e.x - p.x) * r.x + (e.z - p.z) * r.z > 0 ? 1 : -1;
    const k = Math.min(1, dt * 2);
    p.x += (mx - r.x * side * 3.6 - p.x) * k; p.z += (mz - r.z * side * 3.6 - p.z) * k;
    e.x += (mx + r.x * side * 3.6 - e.x) * k; e.z += (mz + r.z * side * 3.6 - e.z) * k;
    e.heading += angDiff(p.heading, e.heading) * k;
    p.speed *= 0.95; e.speed *= 0.95;
    if (Math.floor(this.boardT * 5) !== Math.floor((this.boardT - dt) * 5)) {
      this.fx.push({ kind: 'clash', x: mx + (Math.random() - 0.5) * 6, z: mz + (Math.random() - 0.5) * 6, at: this.t });
    }
    if (this.boardT >= 3.6) {
      // 結算（沿用 2D 版的接舷公式）
      const crewLost = Math.floor(Math.random() * 3) + 1;
      const base = Math.floor(p.crew * 0.7) + 6;
      const enemyLost = this.hasPedro ? Math.floor(base * 1.25) : base;
      p.crew = Math.max(1, p.crew - crewLost);
      e.crew = Math.max(0, e.crew - enemyLost);
      e.hp = Math.max(0, e.hp - enemyLost * 2);
      this.log.unshift(`⚔️ 接舷肉搏！斬殺敵水手 ${enemyLost} 人，我方損失 ${crewLost} 人。`);
      this.fx.push({ kind: 'text', x: e.x, z: e.z, at: this.t, text: `敵船員 -${enemyLost}`, color: '#ffd98a' });
      this.fx.push({ kind: 'text', x: p.x, z: p.z, at: this.t, text: `我方船員 -${crewLost}`, color: '#ffb4a0' });
      if (e.crew <= 0) {
        this.phase = 'done';
        this.log.unshift('🏴 敵艦船員全數投降！我們奪下了海盜船！');
        this.result = { kind: 'capture', playerHp: p.hp, playerCrew: p.crew };
        return;
      }
      if (e.hp <= 0) {
        this.phase = 'sinking';
        this.result = { kind: 'victory', playerHp: p.hp, playerCrew: p.crew };
        return;
      }
      // 分開，回到砲戰
      this.phase = 'fight';
      p.order = 'broadside';
      p.heading += side * 0.6;
      p.x -= r.x * side * 3; p.z -= r.z * side * 3;
      p.reload = 1.2;
      e.reload = 2;
    }
  }

  private finish() {
    this.phase = 'done';
    if (!this.result) this.result = { kind: 'escape', playerHp: this.p.hp, playerCrew: this.p.crew };
    this.result.playerHp = this.p.hp;
    this.result.playerCrew = this.p.crew;
  }
}
