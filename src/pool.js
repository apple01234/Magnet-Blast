// 사전 할당 오브젝트 풀. 가득 차면 가장 오래된 슬롯을 덮어쓴다.
export class Pool {
  constructor(size, make) {
    this.items = Array.from({ length: size }, () => {
      const o = make();
      o.active = false;
      return o;
    });
    this.cursor = 0;
  }

  spawn() {
    const n = this.items.length;
    for (let k = 0; k < n; k++) {
      const i = (this.cursor + k) % n;
      if (!this.items[i].active) {
        this.cursor = (i + 1) % n;
        this.items[i].active = true;
        return this.items[i];
      }
    }
    const o = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % n;
    o.active = true;
    return o;
  }

  clear() {
    for (const o of this.items) o.active = false;
  }

  countActive() {
    let n = 0;
    for (const o of this.items) if (o.active) n++;
    return n;
  }
}
