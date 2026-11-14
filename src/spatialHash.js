// 2D 공간 해시 그리드. 셀 배열을 재사용해 매 스텝 할당을 피한다.
export class SpatialHash {
  constructor(cellSize) {
    this.cell = cellSize;
    this.map = new Map();
    this.used = [];
  }

  key(cx, cy) {
    return (cx + 1024) * 4096 + (cy + 1024);
  }

  clear() {
    for (const a of this.used) a.length = 0;
    this.used.length = 0;
  }

  insert(index, x, y) {
    const k = this.key(Math.floor(x / this.cell), Math.floor(y / this.cell));
    let a = this.map.get(k);
    if (!a) { a = []; this.map.set(k, a); }
    if (a.length === 0) this.used.push(a);
    a.push(index);
  }

  // (x, y) 반경 r 안의 셀에 든 인덱스를 out에 채운다 (거리 판정은 호출자 몫).
  query(x, y, r, out) {
    out.length = 0;
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const a = this.map.get(this.key(cx, cy));
        if (a) for (let i = 0; i < a.length; i++) out.push(a[i]);
      }
    }
    return out;
  }
}
