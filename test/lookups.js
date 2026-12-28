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
});
