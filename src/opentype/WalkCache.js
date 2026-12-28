const BITS = 14;
const SIZE = 1 << BITS;

/**
 * Where walks over ignored glyphs came to, for GlyphIterator. A rule set tries
 * its rules one after another from the same glyph, each over the same stretch
 * of glyphs its lookup ignores, and in a font that keeps the state of a program
 * in such glyphs the stretch is thousands long.
 *
 * A fixed number of places, each holding the last walk that fell there, so it
 * costs the same however much is shaped. Clearing it counts up `epoch`, which
 * every entry is stamped with.
 */
export default class WalkCache {
  constructor() {
    this.epoch = 1;
    this.epochs = new Int32Array(SIZE);
    this.froms = new Int32Array(SIZE);
    this.filters = new Int32Array(SIZE);
    this.ends = new Int32Array(SIZE);
  }

  clear() {
    this.epoch++;
  }

  slot(from, filter) {
    return (
      (Math.imul(from, 0x9e3779b1) ^ Math.imul(filter, 0x85ebca6b)) >>>
      (32 - BITS)
    );
  }

  // `from` doubled, and one more for a walk backwards
  get(from, dir, filter) {
    let key = from * 2 + (dir < 0 ? 1 : 0);
    let i = this.slot(key, filter);
    if (
      this.epochs[i] === this.epoch &&
      this.froms[i] === key &&
      this.filters[i] === filter
    ) {
      return this.ends[i];
    }
  }

  set(from, dir, filter, end) {
    let key = from * 2 + (dir < 0 ? 1 : 0);
    let i = this.slot(key, filter);
    this.epochs[i] = this.epoch;
    this.froms[i] = key;
    this.filters[i] = filter;
    this.ends[i] = end;
  }
}
