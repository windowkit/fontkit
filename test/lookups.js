import * as fontkit from 'fontkit';
import assert from 'assert';

// Fonts made here, table by table, for lookup arrangements that no font in
// test/data has. They have no outlines: only glyph ids and positions are read.
// HarfBuzz shapes each of them to what is expected below.

const u16 = (...values) => values.flatMap((v) => [(v >> 8) & 0xff, v & 0xff]);
const u32 = (...values) => values.flatMap((v) => u16(v >>> 16, v & 0xffff));
const tag = (name) => [...name].map((c) => c.charCodeAt(0));

// A table of 16-bit offsets to `parts`, after the words in `head`
function withOffsets(head, parts) {
  let offset = head.length * 2 + 2 + parts.length * 2;
  const offsets = parts.map((part) => {
    const at = offset;
    offset += part.length;
    return at;
  });
  return [...u16(...head, parts.length, ...offsets), ...parts.flat()];
}

const coverage = (...glyphs) => u16(1, glyphs.length, ...glyphs);
const lookup = (type, ...subtables) => withOffsets([type, 0], subtables);

// The glyphs a, b, c and so on are 1, 2, 3. The feature names the first
// lookup alone: the others are for it to call.
function layoutTable(feature, lookups) {
  const script = [...u16(1), ...tag('DFLT'), ...u16(8, 4, 0, 0, 0xffff, 1, 0)];
  const features = [...u16(1), ...tag(feature), ...u16(8, 0, 1, 0)];
  return [
    ...u16(1, 0, 10, 10 + script.length, 10 + script.length + features.length),
    ...script,
    ...features,
    ...withOffsets([], lookups),
  ];
}

function makeFont(tables) {
  const glyphs = 8;
  const all = {
    ...tables,
    cmap: [
      ...u16(0, 1, 3, 10),
      ...u32(12),
      ...u16(12, 0),
      ...u32(28, 0, 1, 97, 97 + glyphs - 2, 1),
    ],
    head: [
      ...u32(0x00010000, 0x00010000, 0, 0x5f0f3cf5),
      ...u16(0, 1000),
      ...u32(0, 0, 0, 0),
      ...u16(0, 0, 1000, 1000, 0, 8, 2, 0, 0),
    ],
    hhea: [
      ...u32(0x00010000),
      ...u16(800, -200, 0, 600, 0, 0, 600, 1, 0, 0, 0, 0, 0, 0, 0, glyphs),
    ],
    hmtx: Array.from({ length: glyphs }, () => u16(600, 0)).flat(),
    maxp: [
      ...u32(0x00010000),
      ...u16(glyphs, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0),
    ],
  };
  const names = Object.keys(all).sort();
  let offset = 12 + names.length * 16;
  const records = [];
  const data = [];
  for (const name of names) {
    const padded = [...all[name]];
    while (padded.length % 4) padded.push(0);
    records.push(...tag(name), ...u32(0, offset, all[name].length));
    offset += padded.length;
    data.push(...padded);
  }
  return fontkit.create(
    Buffer.from([
      ...u32(0x00010000),
      ...u16(names.length, 0, 0, 0),
      ...records,
      ...data,
    ]),
  );
}

describe('lookups in synthetic fonts', function () {
  // A font that computes in its rules names a few hundred rule sets thousands
  // of times, and a copy of each for every naming took gigabytes
  it('decodes a table named twice once', function () {
    let font = makeFont({
      GSUB: layoutTable('calt', [
        lookup(6, [
          // one class table for all three, and one set for classes 1 and 2
          ...u16(2, 18, 26, 26, 26, 3, 0, 42, 42),
          ...coverage(1, 2),
          ...u16(2, 2, 1, 1, 1, 2, 2, 2),
          ...u16(1, 4),
          ...u16(0, 1, 0, 1, 0, 1),
        ]),
        lookup(1, [...u16(2, 10, 2, 3, 4), ...coverage(1, 2)]),
      ]),
    });
    let [table] = font.GSUB.lookupList.get(0).subTables;
    assert.equal(table.inputClassDef, table.backtrackClassDef);
    assert.equal(table.inputClassDef, table.lookaheadClassDef);
    assert.equal(table.chainClassSet[1], table.chainClassSet[2]);
    let ids = font.layout('ab').glyphs.map((g) => g.id);
    assert.deepEqual(ids, [3, 4]);
  });

  it('skips a record for a glyph a nested lookup took away', function () {
    // a b c: a b becomes d, then the third glyph of the match is asked for
    let font = makeFont({
      GSUB: layoutTable('calt', [
        lookup(5, [
          ...u16(3, 3, 2, 20, 26, 32, 0, 1, 2, 2),
          ...coverage(1),
          ...coverage(2),
          ...coverage(3),
        ]),
        lookup(4, [...u16(1, 8, 1, 14), ...coverage(1), ...u16(1, 4, 4, 2, 2)]),
        lookup(1, [...u16(2, 8, 1, 5), ...coverage(3)]),
      ]),
    });
    let ids = font.layout('abc').glyphs.map((g) => g.id);
    assert.deepEqual(ids, [4, 3]);
  });

  it('runs an extension of reverse chaining from the end', function () {
    // a becomes b before a b, through an extension record
    let reverse = [
      ...u16(1, 14, 0, 1, 20, 1, 2),
      ...coverage(1),
      ...coverage(2),
    ];
    let font = makeFont({
      GSUB: layoutTable('calt', [
        lookup(7, [...u16(1, 8), ...u32(8), ...reverse]),
      ]),
    });
    let ids = font.layout('aaab').glyphs.map((g) => g.id);
    assert.deepEqual(ids, [2, 2, 2, 2]);
  });

  it('moves the later glyph of a left to right cursive join', function () {
    // a leaves at (500, -200) and b enters at (0, 0)
    let font = makeFont({
      GPOS: layoutTable('curs', [
        lookup(3, [
          // coverage, then an entry and an exit anchor for each of a and b
          ...u16(1, 14, 2, 0, 22, 28, 0),
          ...coverage(1, 2),
          ...u16(1, 500, -200),
          ...u16(1, 0, 0),
        ]),
      ]),
    });
    let { positions } = font.layout('abab', { curs: true });
    assert.deepEqual(
      positions.map((p) => [p.xAdvance, p.yOffset]),
      // b enters and does not leave, so each a starts on the baseline again
      [
        [500, 0],
        [600, -200],
        [500, 0],
        [600, -200],
      ],
    );
  });

  // a sequence of no glyphs deletes, and of two makes both
  const multiple = (glyph, ...sequence) => [
    ...u16(1, 8, 1, 14),
    ...coverage(glyph),
    ...u16(sequence.length, ...sequence),
  ];
  const characters = (run) =>
    run.glyphs.map((g) => [g.id, String.fromCodePoint(...g.codePoints)]);

  it('keeps the characters of a deleted glyph on the one before it', function () {
    let font = makeFont({
      GSUB: layoutTable('calt', [lookup(2, multiple(2))]),
    });
    assert.deepEqual(characters(font.layout('abc')), [
      [1, 'ab'],
      [3, 'c'],
    ]);
  });

  it('gives a deleted first glyph’s characters to the one after it', function () {
    let font = makeFont({
      GSUB: layoutTable('calt', [lookup(2, multiple(1))]),
    });
    assert.deepEqual(characters(font.layout('ab')), [[2, 'ab']]);
  });

  it('keeps them in what replaced the glyph, where that goes on', function () {
    // a becomes d e, then d is deleted
    let font = makeFont({
      GSUB: layoutTable('calt', [
        lookup(5, [...u16(3, 1, 2, 16, 0, 1, 0, 2), ...coverage(1)]),
        lookup(2, multiple(1, 4, 5)),
        lookup(2, multiple(4)),
      ]),
    });
    assert.deepEqual(characters(font.layout('ba')), [
      [2, 'b'],
      [5, 'a'],
    ]);
  });

  it('walks ignored glyphs again once a substitution changes which those are', function () {
    // a, forty marks, b, c. A rule that ignores marks matches a b, makes b a
    // mark, and calls another that looks past a for c. Walks as long as this
    // are remembered, and the one from a no longer comes to where it did
    const ignoringMarks = (type, subtable) =>
      withOffsets([type, 8], [subtable]);
    let font = makeFont({
      GDEF: [
        ...u32(0x00010000),
        ...u16(12, 0, 0, 0),
        // a to d are bases and e is a mark
        ...u16(1, 1, 5, 1, 1, 1, 1, 3),
      ],
      GSUB: layoutTable('calt', [
        ignoringMarks(6, [
          ...u16(3, 0, 2, 22, 28, 0, 2, 1, 1, 0, 2),
          ...coverage(1),
          ...coverage(2),
        ]),
        // b becomes e
        lookup(1, [...u16(2, 8, 1, 5), ...coverage(2)]),
        ignoringMarks(6, [
          ...u16(3, 0, 1, 18, 1, 24, 1, 0, 3),
          ...coverage(1),
          ...coverage(3),
        ]),
        // a becomes d
        lookup(1, [...u16(2, 8, 1, 4), ...coverage(1)]),
      ]),
    });
    let marks = 'e'.repeat(40);
    let ids = font.layout(`a${marks}bc`).glyphs.map((g) => g.id);
    assert.deepEqual(ids, [4, ...Array(41).fill(5), 3]);
  });

  describe('default ignorables in the context of a rule', function () {
    // the last lookup, called by each rule: b becomes d
    const toD = lookup(1, [...u16(2, 8, 1, 4), ...coverage(2)]);
    const ids = (font, text) => font.layout(text).glyphs.map((g) => g.id);
    // an ignorable is drawn as the space, which these fonts do not have
    const drawn = (font, text) => ids(font, text).filter((id) => id !== 0);

    // b after a, c and before c, by glyph, by class and by coverage
    const rules = {
      glyphs: [
        ...u16(1, 8, 1, 14),
        ...coverage(2),
        ...u16(1, 4, 2, 3, 1, 1, 1, 3, 1, 0, 1),
      ],
      classes: [
        ...u16(2, 18, 24, 36, 48, 3, 0, 0, 60),
        ...coverage(2),
        ...u16(1, 1, 3, 1, 2, 3),
        ...u16(1, 1, 3, 1, 2, 3),
        ...u16(1, 1, 3, 1, 2, 3),
        ...u16(1, 4, 2, 3, 1, 1, 1, 3, 1, 0, 1),
      ],
      coverages: [
        ...u16(3, 2, 24, 30, 1, 36, 1, 42, 1, 0, 1, 0),
        ...coverage(3),
        ...coverage(1),
        ...coverage(2),
        ...coverage(3),
      ],
    };

    for (let [name, rule] of Object.entries(rules)) {
      it(`passes over them in a rule by ${name}`, function () {
        let font = makeFont({
          GSUB: layoutTable('calt', [lookup(6, rule), toD]),
        });
        assert.deepEqual(ids(font, 'acbc'), [1, 3, 4, 3]);
        assert.deepEqual(ids(font, 'cabc'), [3, 1, 2, 3]);
        // joiners, a non-joiner and a soft hyphen
        assert.deepEqual(
          drawn(font, 'a\u200dc\u200d\u200db\u200dc'),
          [1, 3, 4, 3],
        );
        assert.deepEqual(drawn(font, 'ac\u200cb\u00adc'), [1, 3, 4, 3]);
        // a variation selector may be there for the font to see
        assert.deepEqual(drawn(font, 'acb\u180bc'), [1, 3, 2, 3]);
      });
    }

    it('passes over them in reverse chaining, whose backtrack is nearest first', function () {
      let reverse = [
        ...u16(1, 20, 2, 26, 32, 1, 38, 1, 4),
        ...u16(0),
        ...coverage(2),
        ...coverage(3),
        ...coverage(1),
        ...coverage(3),
      ];
      let font = makeFont({ GSUB: layoutTable('calt', [lookup(8, reverse)]) });
      assert.deepEqual(ids(font, 'acbc'), [1, 3, 4, 3]);
      assert.deepEqual(ids(font, 'cabc'), [3, 1, 2, 3]);
      assert.deepEqual(drawn(font, 'a\u200dc\u200db\u200dc'), [1, 3, 4, 3]);
    });

    it('passes over them in the context of a positioning rule', function () {
      let font = makeFont({
        GPOS: layoutTable('kern', [
          lookup(8, rules.coverages),
          // b is 50 wider
          lookup(1, [...u16(1, 8, 4, 50), ...coverage(2)]),
        ]),
      });
      for (let text of ['acbc', 'ac\u200db\u200cc', 'acb\u180bc']) {
        let { positions } = font.layout(text);
        assert.equal(positions[text.indexOf('b')].xAdvance, 650, escape(text));
      }
    });
  });

  describe('default ignorables between the letters of a pair', function () {
    // c after b is 50 nearer
    const pairs = {
      'pairs of glyphs': {
        GPOS: layoutTable('kern', [
          lookup(2, [
            ...u16(1, 12, 4, 0, 1, 18),
            ...coverage(2),
            ...u16(1, 3, -50),
          ]),
        ]),
      },
      'pairs of classes': {
        GPOS: layoutTable('kern', [
          lookup(2, [
            ...u16(2, 24, 4, 0, 30, 38, 2, 2, 0, 0, 0, -50),
            ...coverage(2),
            ...u16(1, 2, 1, 1),
            ...u16(1, 3, 1, 1),
          ]),
        ]),
      },
      'a kern table': {
        kern: u16(0, 1, 0, 20, 1, 1, 6, 0, 0, 2, 3, -50),
      },
    };

    for (let [name, tables] of Object.entries(pairs)) {
      it(`kerns across them with ${name}`, function () {
        let font = makeFont(tables);
        let kerning = (text) =>
          font.layout(text).positions.reduce((sum, p) => sum + p.xAdvance, 0) -
          600 * text.replace(/[^a-z]/g, '').length;
        assert.equal(kerning('abcd'), -50);
        for (let between of ['\u00ad', '\u200d\u200d', '\u200c', '\u180b']) {
          let text = `ab${between}cd`;
          assert.equal(kerning(text), -50, escape(text));
        }
        assert.equal(kerning('b\u00adbc\u00adc'), -50);
        assert.equal(kerning('b\u00ad'), 0);
      });
    }

    it('moves the second glyph of a pair and not what is between', function () {
      let font = makeFont({
        GPOS: layoutTable('kern', [
          lookup(2, [
            ...u16(1, 12, 4, 1, 1, 18),
            ...coverage(2),
            ...u16(1, 3, -50, 7),
          ]),
        ]),
      });
      let { positions } = font.layout('b\u00adc');
      assert.deepEqual(
        positions.map((p) => p.xOffset),
        [0, 0, 7],
      );
      assert.equal(positions[0].xAdvance, 550);
    });
  });
});
