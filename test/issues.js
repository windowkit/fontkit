import * as fontkit from 'fontkit';
import assert from 'assert';

describe('issues', function () {
    describe('#282 - ReferenceError: Cannot access \'c3x\' before initialization', function () {
        it('should not throw a ReferenceError', function () {
            let font = fontkit.openSync(new URL('data/PlayfairDisplay/PlayfairDisplay-Regular.otf', import.meta.url));

            let glyph = font.getGlyph(5);

            glyph.path;
        });
    });

  describe('#383 - running out of memory with Libre Barcode EAN13 Text', function () {
    let font = fontkit.openSync(
      new URL(
        'data/LibreBarcodeEAN13Text/LibreBarcodeEAN13Text-Regular.ttf',
        import.meta.url,
      ),
    );

    it('should lay out an EAN-13 code', function () {
      assert.equal(font.layout('123456789012').glyphs.length, 17);
    });

    it('should lay out an EAN-8 code', function () {
      assert.deepEqual(
        font.layout('12345670').glyphs.map((glyph) => glyph.name),
        [
          'lt.below.quiet',
          'guard.normal.ean8',
          'one.ean8.setA',
          'two.ean8.setA',
          'three.ean8.setA',
          'four.ean8.setA',
          'guard.centre.ean8',
          'five.ean8.setC',
          'six.ean8.setC',
          'seven.ean8.setC',
          'zero.ean8.setC',
          'guard.normal.ean8',
          'gt.below.quiet',
        ],
      );
    });
  });

    describe('#342 - Glyph cache issue with glyphs shared by several code points', function () {
        let openFont = () => fontkit.openSync(new URL('data/NotoSans/NotoKufiArabic-Regular.ttf', import.meta.url));

        it('should keep the code points of each lookup when a glyph is shared', function () {
            let font = openFont();
            assert.equal(font.glyphForCodePoint(0x20).id, font.glyphForCodePoint(0xa0).id);

            assert.deepEqual(font.layout(' ').glyphs[0].codePoints, [0x20]);
            assert.deepEqual(font.layout('\u00a0').glyphs[0].codePoints, [0xa0]);
            assert.deepEqual(font.layout(' ').glyphs[0].codePoints, [0x20]);
        });

        it('should shape text after laying out a presentation form that shares its glyph', function () {
            let word = '\u0628\u0622\u0628';
            let reference = openFont();
            assert.equal(reference.glyphForCodePoint(0x622).id, reference.glyphForCodePoint(0xfe81).id);
            let expected = reference.layout(word).glyphs.map(glyph => glyph.id);

            let font = openFont();
            font.layout('\ufe81');

            let glyphs = font.layout(word).glyphs;
            assert.deepEqual(glyphs.map(glyph => glyph.id), expected);
            assert.deepEqual(glyphs[1].codePoints, [0x622]);
        });
    });
});
