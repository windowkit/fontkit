# The windowkit fork of fontkit

[fontkit](https://github.com/foliojs/fontkit) with the fixes
[ntk](https://github.com/sidorares/ntk) needs before upstream has released
them. It is not published to npm. A release is a tarball on GitHub, and a
dependent names its URL:

```json
"fontkit": "https://github.com/windowkit/fontkit/releases/download/v2.0.4-windowkit.1/fontkit-2.0.4-windowkit.1.tgz"
```

## What it carries

| Patch | Upstream |
| --- | --- |
| `getVariation()` for fonts in WOFF and WOFF2 containers (#1) | [foliojs/fontkit#389](https://github.com/foliojs/fontkit/pull/389) |
| Decoded structs hold their hidden fields in private fields of a class, not `Object.defineProperties`: a face's first shaping takes a third less time (#4, `src/restructure.js`) | Not offered. The change belongs in [restructure](https://github.com/foliojs/restructure)'s `Struct#_setup` ([sidorares/ntk#437](https://github.com/sidorares/ntk/issues/437)) |
| Builds for Chrome 91 rather than 70, so those private fields stay native instead of being compiled to WeakMaps (#4) | Fork only |
| A WOFF2 is decompressed by the runtime's own Brotli in the builds for Node, which then do not load brotli.js and its 756 KB static dictionary; the browser builds keep brotli.js, and `fontkit.setBrotliDecompressor` hands them a native one. Data that does not decompress to the size the directory gives is an error (#5, #6) | Not offered yet |
| A feature the caller asks for applies to every glyph, as HarfBuzz applies one asked for over the whole run. The shapers plan `frac`, `numr` and `dnom` for the digits around a fraction slash alone, so `{ numr: 1 }` reached no glyph. And `layout()` no longer writes the features it planned into the object it is handed, which the next layout with the object would then apply to every glyph (#7, `src/opentype/ShapingPlan.js`, `src/layout/GlyphRun.js`) | Fixed on master, not released: [foliojs/fontkit#294](https://github.com/foliojs/fontkit/pull/294) makes the feature global, and [#371](https://github.com/foliojs/fontkit/pull/371) leaves the caller's object as it was. The fork's change is its own, and comes out the same on #294's test |
| A CFF font whose top DICT has `FDSelect` before `CharStrings` is read (#9, `src/cff/CFFTop.js`, [sidorares/ntk#648](https://github.com/sidorares/ntk/issues/648)) | Not offered yet |
| GSUB type 8 (reverse chaining) is read and applied, and chaining backtracks match in the spec's order | On master, not released: [foliojs/fontkit#370](https://github.com/foliojs/fontkit/pull/370), [#372](https://github.com/foliojs/fontkit/pull/372) |
| Lookup mark filtering sets are honoured, and a lookup goes on after the glyphs it matched or inserted | On master, not released: [foliojs/fontkit#373](https://github.com/foliojs/fontkit/pull/373), [#398](https://github.com/foliojs/fontkit/pull/398) |
| A glyph that several characters share has the characters it was asked for with (`src/TTFFont.js`) | On master, not released: [foliojs/fontkit#395](https://github.com/foliojs/fontkit/pull/395) |
| Mark attachments are resolved after mark advances are zeroed | On master, not released: [foliojs/fontkit#407](https://github.com/foliojs/fontkit/pull/407) |
| Composite layers of COLR fonts draw, and outline and colour glyphs are cached apart (`src/TTFFont.js`, `src/WOFF2Font.js`) | On master, not released: [foliojs/fontkit#470](https://github.com/foliojs/fontkit/pull/470), [#483](https://github.com/foliojs/fontkit/pull/483) |
| A context's sequence indices follow the glyphs that nested lookups insert and delete, as in HarfBuzz; a record for a glyph that is gone threw (`src/opentype/OTProcessor.js`) | Not offered yet |
| Reverse chaining substitutions behind extension lookups run from the end of the run (`src/opentype/GSUBProcessor.js`) | Not offered yet |
| A cursive join without the right-to-left flag moves the later glyph (`src/opentype/GPOSProcessor.js`) | Not offered yet |
| Default ignorables, such as zero-width joiners and soft hyphens, are passed over in the input and the context of a rule that does not name them and between the letters of a kerning pair, and a Mongolian variation selector has its letter's features, as in HarfBuzz (`src/opentype/OTProcessor.js`, `src/opentype/GSUBProcessor.js`, `src/opentype/GPOSProcessor.js`, `src/layout/KernProcessor.js`, `src/opentype/shapers/ArabicShaper.js`) | Not offered yet |
| A deleted glyph's characters stay in the run, on a neighbour, as HarfBuzz's clusters do (`src/opentype/GSUBProcessor.js`) | Not offered yet |
| Walks over glyphs a lookup ignores are remembered until a substitution changes the glyphs, the lookup's flags are read once a walk rather than once a glyph, and coverage and class tables are searched as the sorted tables they are. Shaping a font that runs programs is some four times quicker (`src/opentype/GlyphIterator.js`, `src/opentype/WalkCache.js`, `src/opentype/OTProcessor.js`) | Not offered yet |
| A coverage, a class definition or a rule set named by many subtables is decoded once. A font that computes in its rules shaped its first text in over a gigabyte (`src/restructure.js`, `src/tables/opentype.js`) | Not offered yet |

When upstream releases a version with everything in this table, the fork
has done its job: point the dependent back at `fontkit` on npm.

## Cutting a release

```bash
git tag v2.0.4-windowkit.2   # <upstream version>-windowkit.<n>
git push origin v2.0.4-windowkit.2
```

`.github/workflows/release.yml` builds, runs the tests, and attaches
`fontkit-2.0.4-windowkit.2.tgz` to a GitHub release of the tag. The version
comes from the tag and is written into the tarball only: `package.json` on
master stays upstream's, so merging upstream does not conflict there.

## Taking upstream's changes

```bash
git fetch upstream
git merge upstream/master
```

then a release as above, with upstream's version in the tag if it moved.

## Why a tarball

A `github:windowkit/fontkit#<sha>` dependency has no `dist/`, which is
built, not committed. npm builds a git dependency on every install, parcel
and all the devDependencies with it (18 s measured); Bun installs it
unbuilt, and `import 'fontkit'` then fails. The tarball is what
`npm publish` would have uploaded, and installs like any package.
