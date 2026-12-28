import WalkCache from './WalkCache';

// How many glyphs a walk has to pass over before it is worth remembering
const LONG_WALK = 32;

export default class GlyphIterator {
  constructor(glyphs, options) {
    this.glyphs = glyphs;
    // made at the first long walk, so most text never has one
    this.walks = null;
    this.reset(options);
  }

  reset(options = {}, index = 0, markFilteringSet = null) {
    this.options = options;
    this.flags = options.flags || {};
    this.markAttachmentType = options.markAttachmentType || 0;
    this.markFilteringSet = markFilteringSet;
    this.index = index;

    // read once here: shouldIgnore is asked of every glyph a walk passes, and
    // a program in a font walks past thousands of them at each step
    let flags = this.flags;
    this.useMarkFilteringSet = !!flags.useMarkFilteringSet;
    this.ignoreMarks = !!flags.ignoreMarks;
    this.ignoreBaseGlyphs = !!flags.ignoreBaseGlyphs;
    this.ignoreLigatures = !!flags.ignoreLigatures;

    // Everything shouldIgnore reads but the glyph. Walks are remembered by it
    this.filter =
      ((markFilteringSet?.number ?? 0) << 12) |
      (this.markAttachmentType << 4) |
      (this.useMarkFilteringSet ? 1 : 0) |
      (this.ignoreMarks ? 2 : 0) |
      (this.ignoreBaseGlyphs ? 4 : 0) |
      (this.ignoreLigatures ? 8 : 0);
  }

  // Called when a glyph is substituted, inserted or deleted: where a walk
  // comes to may have changed
  changed() {
    this.walks?.clear();
  }

  get cur() {
    return this.glyphs[this.index] || null;
  }

  shouldIgnore(glyph) {
    // useMarkFilteringSet (lookup flag 0x10) overrides ignoreMarks and
    // markAttachmentType for marks: a mark is considered only if it is in
    // the filtering set, otherwise it is skipped.
    if (this.useMarkFilteringSet && glyph.isMark) {
      return !this.markFilteringSet?.has(glyph.id);
    }
    return (
      (this.ignoreMarks && glyph.isMark) ||
      (this.ignoreBaseGlyphs && glyph.isBase) ||
      (this.ignoreLigatures && glyph.isLigature) ||
      (this.markAttachmentType &&
        glyph.isMark &&
        glyph.markAttachmentType !== this.markAttachmentType)
    );
  }

  move(dir) {
    let from = this.index;
    let index =
      this.walks === null ? undefined : this.walks.get(from, dir, this.filter);
    if (index === undefined) {
      let glyphs = this.glyphs;
      index = from + dir;
      while (
        0 <= index &&
        index < glyphs.length &&
        this.shouldIgnore(glyphs[index])
      ) {
        index += dir;
      }

      if ((index - from) * dir > LONG_WALK) {
        this.walks ??= new WalkCache();
        this.walks.set(from, dir, this.filter, index);
      }
    }
    this.index = index;

    if (0 > index || index >= this.glyphs.length) {
      return null;
    }

    return this.glyphs[index];
  }

  next() {
    return this.move(+1);
  }

  prev() {
    return this.move(-1);
  }

  peek(count = 1) {
    let idx = this.index;
    let res = this.increment(count);
    this.index = idx;
    return res;
  }

  peekIndex(count = 1) {
    let idx = this.index;
    this.increment(count);
    let res = this.index;
    this.index = idx;
    return res;
  }

  increment(count = 1) {
    let dir = count < 0 ? -1 : 1;
    count = Math.abs(count);
    while (count--) {
      this.move(dir);
    }

    return this.glyphs[this.index];
  }
}
