## fontkit changelog

### Unreleased

- Shape a font that keeps the state of a program in glyphs its lookups ignore several times faster: remember where walks over ignored glyphs came to, and search coverage and class tables as sorted, like HarfBuzz.
- Keep the characters of a glyph that a multiple substitution deletes on a neighbouring glyph, like HarfBuzz keeps its cluster, so glyphs still map back to all of the text.
- Kern two letters with a default ignorable character between them, such as a soft hyphen or a zero-width joiner, like HarfBuzz.
- Pass over default ignorable characters, such as zero-width joiners and soft hyphens, in the input and the context of a substitution or positioning rule that does not name them, like HarfBuzz.
- Give a Mongolian variation selector the features of its letter, like HarfBuzz, so that a font's variant is picked.
- Keep the places of a context's input sequence as the lookups it calls insert and delete glyphs, like HarfBuzz, so a record for a glyph that is gone is skipped instead of throwing.
- Apply reverse chaining substitutions that are reached through extension lookups from the end of the run.
- Move the later glyph of a cursive join in a lookup without the right-to-left flag, which had moved the earlier one.
- Fix a crash when drawing a COLR layer that is a composite glyph, as in the Twemoji and OpenMoji fonts built with nanoemoji, and the empty layers it left in color glyphs drawn after it.
- Return a WOFF2 glyph that is already loaded from `_getBaseGlyph`, so the layers of a WOFF2 COLR glyph no longer lose their glyph the second time they are read.
- Fix a stack overflow in `bbox` and `render` for glyphs of COLR fonts that have no color record, a crash for COLR version 1 fonts that have only paint records, which now fall back to their outlines, and a crash when subsetting COLR fonts.
- Return a glyph with metrics and an empty path in fonts without outlines, such as bitmap-only emoji fonts, instead of crashing in `layout`.
- Shape Tai Tham sakot followed by a consonant after vowel signs like HarfBuzz, instead of inserting a dotted circle
- Reverse right-to-left text, kern it in visual order and position its marks like HarfBuzz in fonts without GSUB, GPOS or morx (#39)
- Round HVAR advance deltas to whole units like HarfBuzz, so subsets of fonts with set variations no longer truncate advances such as 851.9999 to 851
- Fix glyphs in subsets of fonts with set variations: write the count of repeated flags at the end of a glyph, flatten composite glyphs, and take the left side bearings from the varied outlines
- Take the ascent, descent and line gap from the typo metrics when the font sets useTypoMetrics, like HarfBuzz, and fix the vhea structure, 16.16 table versions, and boxes of empty glyphs (#305, #306)
- Use non-default variation sequences when the variation selector also has default ones
- Add `fontkit/core` and `fontkit/formats/{format}` entry points with named format exports for explicit format registration, sharing state with the default entries
- Remove the fast-deep-equal runtime dependency
- Decode the names of Windows symbol fonts (encoding ID 0) as UTF-16BE
- Ignore the advances of marks zeroed after GPOS when positioning attached marks
- Position marks like HarfBuzz in fonts without GPOS (#409)
- Fix canonical composition fallback, Arabic mark ordering, and positioning in fonts without GSUB
- Reorder combining marks like HarfBuzz, with its modified combining classes and Arabic modifier marks first
- Fix extra quadratic segments in TrueType contours with off-curve endpoints
- [BREAKING] Browser build is now ESM-only
- [BREAKING] Node build is now ESM-only
- [BREAKING] Node builds now targets Node 22+, Browser build targets Firefox 115+, Safari 16+, Chrome 120+
- Replace cache decorators with specialized lazy caching
- Fix crash when using TrueType font with empty glyphs (#353, #378, #303, #312). Based on #379
- Read hdmx device records at their padded size
- Encode subsets of fonts with set variations (#308)
- Map space and missing code points correctly with a legacy Mac cmap (#394)
- Keep a glyph's variation metrics stable when several composites use it
- Fix repha, pre-base vowel and dotted circle placement in the Universal Shaping Engine
- Return the requested code points for glyphs shared by several code points (#342) (#395)
- Map glyphs back to code points for cmap formats 6 and 10 (#392)
- Fix crash in the Universal Shaping Engine on characters outside a syllable, such as ZWNJ and ZWJ
- Size cmap format 10 glyph indices by entryCount (#391)
- Leave code points mapped to .notdef out of characterSet (#390)
- Fix glyph code point cache after composite decomposition (#387)
- Fix off-diagonal coefficients in composite glyph transforms (#388)
- Continue after the glyphs a lookup matched or inserted instead of applying it to them again (#383)
- Use native decompression lib in node. Replace tiny-inflate by fflate

### [v2.0.4] - 08-09-2024
