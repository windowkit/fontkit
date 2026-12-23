The fonts in this directory are free and open source fonts used for testing purposes.
The goal is to test as much of fontkit's functionality as possible. The licenses for these
fonts are included in the subfolders for each family, along with the font files themselves.

`colr-composite.ttf` is a synthetic fixture made with fontTools' FontBuilder. It is a COLRv0 font with a CPAL palette. Its U+2764 has one layer, `moved`, a composite glyph of the 200-unit `square` offset by (100, 50). Its U+1F498 has two layers, `square` and `moved`. Like the Twemoji and OpenMoji fonts built with nanoemoji, neither layer glyph is in the cmap.

`colr-paint.ttf` and `no-outlines.ttf` are synthetic fixtures made with fontTools' FontBuilder from rectangular glyphs. The first is a COLR version 1 font whose U+2764 has only a paint record, so its table has no base glyph records. The second has no outline table at all, like fonts with only CBDT bitmaps.
