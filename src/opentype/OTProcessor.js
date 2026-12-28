import GlyphIterator from './GlyphIterator';
import * as Script from '../layout/Script';
import { isDefaultIgnorable } from '../layout/ignorables';

const DEFAULT_SCRIPTS = ['DFLT', 'dflt', 'latn'];

const isGlyph = (id, glyph) => id === glyph.id;

// The range that holds a glyph, of ranges sorted by their first glyph
function findRange(ranges, glyph) {
  let low = 0;
  let high = ranges.length - 1;
  while (low <= high) {
    let mid = (low + high) >> 1;
    let range = ranges[mid];
    if (glyph < range.start) {
      high = mid - 1;
    } else if (glyph > range.end) {
      low = mid + 1;
    } else {
      return range;
    }
  }
}

export default class OTProcessor {
  constructor(font, table) {
    this.font = font;
    this.table = table;

    this.script = null;
    this.scriptTag = null;

    this.language = null;
    this.languageTag = null;

    this.features = {};
    this.lookups = {};

    // Setup variation substitutions. FeatureVariations apply at the font's
    // current location, defaulting to the normalized origin (all-zero coords)
    // when no variation is set — matching HarfBuzz, which always evaluates them.
    // fontkit only builds a _variationProcessor once coords are applied (or for
    // CFF2), so a plain variable font would otherwise skip FeatureVariations
    // (e.g. default-location bracket-layer substitutions) entirely.
    let variationCoords = font._variationProcessor
      ? font._variationProcessor.normalizedCoords
      : font.fvar
        ? new Array(font.fvar.axis.length).fill(0)
        : null;
    this.variationsIndex = variationCoords
      ? this.findVariationsIndex(variationCoords)
      : -1;

    // initialize to default script + language
    this.selectScript();

    // current context (set by applyFeatures)
    this.glyphs = [];
    this.positions = []; // only used by GPOS
    this.ligatureID = 1;
    this.currentFeature = null;
  }

  findScript(script) {
    if (this.table.scriptList == null) {
      return null;
    }

    if (!Array.isArray(script)) {
      script = [script];
    }

    for (let s of script) {
      for (let entry of this.table.scriptList) {
        if (entry.tag === s) {
          return entry;
        }
      }
    }

    return null;
  }

  selectScript(script, language, direction) {
    let changed = false;
    let entry;
    if (!this.script || script !== this.scriptTag) {
      entry = this.findScript(script);
      if (!entry) {
        entry = this.findScript(DEFAULT_SCRIPTS);
      }

      if (!entry) {
        return this.scriptTag;
      }

      this.scriptTag = entry.tag;
      this.script = entry.script;
      this.language = null;
      this.languageTag = null;
      changed = true;
    }

    if (!direction || direction !== this.direction) {
      this.direction = direction || Script.direction(script);
    }

    if (language && language.length < 4) {
      language += ' '.repeat(4 - language.length);
    }

    if (!language || language !== this.languageTag) {
      this.language = null;

      for (let lang of this.script.langSysRecords) {
        if (lang.tag === language) {
          this.language = lang.langSys;
          this.languageTag = lang.tag;
          break;
        }
      }

      if (!this.language) {
        this.language = this.script.defaultLangSys;
        this.languageTag = null;
      }

      changed = true;
    }

    // Build a feature lookup table
    if (changed) {
      this.features = {};
      if (this.language) {
        for (let featureIndex of this.language.featureIndexes) {
          let record = this.table.featureList[featureIndex];
          let substituteFeature =
            this.substituteFeatureForVariations(featureIndex);
          this.features[record.tag] = substituteFeature || record.feature;
        }
      }
    }

    return this.scriptTag;
  }

  lookupsForFeatures(userFeatures = [], exclude) {
    let lookups = [];
    for (let tag of userFeatures) {
      let feature = this.features[tag];
      if (!feature) {
        continue;
      }

      for (let lookupIndex of feature.lookupListIndexes) {
        if (exclude && exclude.indexOf(lookupIndex) !== -1) {
          continue;
        }

        lookups.push({
          feature: tag,
          index: lookupIndex,
          lookup: this.table.lookupList.get(lookupIndex),
        });
      }
    }

    lookups.sort((a, b) => a.index - b.index);
    return lookups;
  }

  substituteFeatureForVariations(featureIndex) {
    if (this.variationsIndex === -1) {
      return null;
    }

    let record =
      this.table.featureVariations.featureVariationRecords[
        this.variationsIndex
      ];
    let substitutions = record.featureTableSubstitution.substitutions;
    for (let substitution of substitutions) {
      if (substitution.featureIndex === featureIndex) {
        return substitution.alternateFeatureTable;
      }
    }

    return null;
  }

  findVariationsIndex(coords) {
    let variations = this.table.featureVariations;
    if (!variations) {
      return -1;
    }

    let records = variations.featureVariationRecords;
    for (let i = 0; i < records.length; i++) {
      let conditions = records[i].conditionSet.conditionTable;
      if (this.variationConditionsMatch(conditions, coords)) {
        return i;
      }
    }

    return -1;
  }

  variationConditionsMatch(conditions, coords) {
    return conditions.every((condition) => {
      let coord =
        condition.axisIndex < coords.length ? coords[condition.axisIndex] : 0;
      return (
        condition.filterRangeMinValue <= coord &&
        coord <= condition.filterRangeMaxValue
      );
    });
  }

  applyFeatures(featureTags, glyphs, advances, userFeatures) {
    this.userFeatures = userFeatures;
    let lookups = this.lookupsForFeatures(featureTags);
    this.applyLookups(lookups, glyphs, advances);
  }

  applyLookups(lookups, glyphs, positions) {
    this.glyphs = glyphs;
    this.positions = positions;
    this.glyphIterator = new GlyphIterator(glyphs);

    for (let { feature, lookup } of lookups) {
      this.currentFeature = feature;

      let direction = this.isReverseLookup(lookup) ? -1 : 1;
      let startIndex = direction === -1 ? glyphs.length - 1 : 0;

      this.glyphIterator.reset(
        lookup.flags,
        startIndex,
        this.getMarkFilteringSet(lookup),
      );

      while (
        this.glyphIterator.index >= 0 &&
        this.glyphIterator.index < glyphs.length
      ) {
        if (feature in this.glyphIterator.cur.features) {
          for (let table of lookup.subTables) {
            if (this.applyLookup(lookup.lookupType, table)) {
              break;
            }
          }
        }
        this.glyphIterator.move(direction);
      }
    }
  }

  // Return whether a subtable matched. On success, leave glyphIterator immediately
  // before the continuation position: applyLookups calls next() after the lookup.
  // Contextual lookups reset the cursor and flags before each nested lookup and
  // determine their own continuation after the matched input sequence.
  applyLookup(lookup, table) {
    throw new Error('applyLookup must be implemented by subclasses');
  }

  // Return whether a lookup is applied right-to-left
  isReverseLookup(lookup) {
    return false;
  }

  // `positions` says where each glyph of the matched input sequence is. A
  // record names a glyph by its place in that sequence, and a lookup that
  // inserts or deletes glyphs moves the places after it, as in HarfBuzz.
  applyLookupList(lookupRecords, positions) {
    let options = this.glyphIterator.options;
    let markFilteringSet = this.glyphIterator.markFilteringSet;

    // Index just past the matched input sequence
    let end = positions[positions.length - 1] + 1;

    for (let { sequenceIndex, lookupListIndex } of lookupRecords) {
      let index = positions[sequenceIndex];
      if (index === undefined || index >= this.glyphs.length) {
        continue;
      }

      // Setup flags for the lookup's subtables
      let lookup = this.table.lookupList.get(lookupListIndex);
      this.glyphIterator.reset(
        lookup.flags,
        index,
        this.getMarkFilteringSet(lookup),
      );

      // Apply lookup subtables until one matches
      let length = this.glyphs.length;
      for (let table of lookup.subTables) {
        if (this.applyLookup(lookup.lookupType, table)) {
          break;
        }
      }

      let delta = this.glyphs.length - length;
      if (delta === 0) {
        continue;
      }

      // Like HarfBuzz, never move the end before the glyph this lookup applied to
      end += delta;
      if (end < index) {
        delta += index - end;
        end = index;
      }

      // Glyphs that were inserted follow the one the lookup applied to, and
      // those that were deleted take the next places with them
      let next = sequenceIndex + 1;
      if (delta > 0) {
        for (let i = 0; i < delta; i++) {
          positions.splice(next, 0, 0);
        }
      } else {
        delta = Math.max(delta, next - positions.length);
        positions.splice(next, -delta);
      }

      next += delta;
      for (let i = sequenceIndex + 1; i < next; i++) {
        positions[i] = positions[i - 1] + 1;
      }
      for (
        let i = Math.max(next, sequenceIndex + 1);
        i < positions.length;
        i++
      ) {
        positions[i] += delta;
      }
    }

    // Continue after the input sequence, so this lookup is not applied
    // again to glyphs it already matched or produced
    this.glyphIterator.reset(options, end - 1, markFilteringSet);
    return true;
  }

  getMarkFilteringSet(lookup) {
    if (!lookup.flags.flags.useMarkFilteringSet) {
      return null;
    }
    let coverage =
      this.font.GDEF?.markGlyphSetsDef?.coverage?.[lookup.markFilteringSet];
    if (!coverage) {
      return null;
    }
    let cache = (this._coverageSetCache ??= new Map());
    let set = cache.get(coverage);
    if (!set) {
      set = new Set();
      // told apart by it where walks are remembered (GlyphIterator)
      set.number = cache.size + 1;
      if (coverage.glyphs) {
        for (let id of coverage.glyphs) set.add(id);
      } else if (coverage.rangeRecords) {
        for (let { start, end } of coverage.rangeRecords) {
          for (let id = start; id <= end; id++) set.add(id);
        }
      }
      cache.set(coverage, set);
    }
    return set;
  }

  coverageIndex(coverage, glyph) {
    if (glyph == null) {
      glyph = this.glyphIterator.cur.id;
    }

    // both forms are sorted by glyph, as the spec requires of them
    switch (coverage.version) {
      case 1: {
        let glyphs = coverage.glyphs;
        let low = 0;
        let high = glyphs.length - 1;
        while (low <= high) {
          let mid = (low + high) >> 1;
          let found = glyphs[mid];
          if (glyph < found) {
            high = mid - 1;
          } else if (glyph > found) {
            low = mid + 1;
          } else {
            return mid;
          }
        }

        break;
      }

      case 2: {
        let range = findRange(coverage.rangeRecords, glyph);
        if (range) {
          return range.startCoverageIndex + glyph - range.start;
        }

        break;
      }
    }

    return -1;
  }

  /**
   * Matches items `from` on of a rule's input sequence against the glyphs
   * after the current one, which is its first. Answers where each glyph of
   * the input is, or null.
   */
  matchInput(sequence, fn, from = 0) {
    let positions = [this.glyphIterator.index];
    return this.matchSequence(1, sequence, fn, from, false, positions)
      ? positions
      : null;
  }

  /**
   * Matches the backtrack (`direction` -1) or the lookahead (1) of a rule,
   * which are both in order of distance from the input, `positions`.
   */
  matchContext(direction, positions, sequence, fn) {
    let index = this.glyphIterator.index;
    if (direction > 0) {
      this.glyphIterator.index = positions[positions.length - 1];
    }

    let matches = this.matchSequence(direction, sequence, fn, 0, true);
    this.glyphIterator.index = index;
    return matches;
  }

  // A default ignorable that is not what the rule asks for is passed over, as
  // in HarfBuzz: letters take the forms and the ligatures they have without a
  // zero-width joiner or a soft hyphen between them.
  matchSequence(direction, sequence, fn, from, isContext, positions) {
    let index = this.glyphIterator.index;
    let i = from;
    while (i < sequence.length) {
      let glyph = this.glyphIterator.move(direction);
      if (!glyph) {
        break;
      }

      if (fn(sequence[i], glyph)) {
        i++;
        if (positions) {
          positions.push(this.glyphIterator.index);
        }
      } else if (!this.mayPassOver(glyph, isContext)) {
        break;
      }
    }

    this.glyphIterator.index = index;
    return i >= sequence.length;
  }

  // Whether a rule may pass over a glyph in its input or its context
  mayPassOver(glyph, isContext) {
    return !glyph.substituted && isDefaultIgnorable(glyph.codePoints[0]);
  }

  // Predicates for the items of a rule
  inCoverage = (coverage, glyph) => this.coverageIndex(coverage, glyph.id) >= 0;

  inClass(classDef) {
    return (classID, glyph) => classID === this.getClassID(glyph.id, classDef);
  }

  getClassID(glyph, classDef) {
    switch (classDef.version) {
      case 1: // Class array
        let i = glyph - classDef.startGlyph;
        if (i >= 0 && i < classDef.classValueArray.length) {
          return classDef.classValueArray[i];
        }

        break;

      case 2: {
        let range = findRange(classDef.classRangeRecord, glyph);
        if (range) {
          return range.class;
        }

        break;
      }
    }

    return 0;
  }

  applyContext(table) {
    let index, set, positions;
    switch (table.version) {
      case 1:
        index = this.coverageIndex(table.coverage);
        if (index === -1) {
          return false;
        }

        set = table.ruleSets[index];
        for (let rule of set) {
          if ((positions = this.matchInput(rule.input, isGlyph))) {
            return this.applyLookupList(rule.lookupRecords, positions);
          }
        }

        break;

      case 2:
        if (this.coverageIndex(table.coverage) === -1) {
          return false;
        }

        index = this.getClassID(this.glyphIterator.cur.id, table.classDef);
        if (index === -1) {
          return false;
        }

        set = table.classSet[index];
        let inClass = this.inClass(table.classDef);
        for (let rule of set) {
          if ((positions = this.matchInput(rule.classes, inClass))) {
            return this.applyLookupList(rule.lookupRecords, positions);
          }
        }

        break;

      case 3:
        if (
          this.inCoverage(table.coverages[0], this.glyphIterator.cur) &&
          (positions = this.matchInput(table.coverages, this.inCoverage, 1))
        ) {
          return this.applyLookupList(table.lookupRecords, positions);
        }

        break;
    }

    return false;
  }

  applyChainingContext(table) {
    let index, positions;
    switch (table.version) {
      case 1:
        index = this.coverageIndex(table.coverage);
        if (index === -1) {
          return false;
        }

        let set = table.chainRuleSets[index];
        for (let rule of set) {
          if (
            (positions = this.matchInput(rule.input, isGlyph)) &&
            this.matchContext(-1, positions, rule.backtrack, isGlyph) &&
            this.matchContext(1, positions, rule.lookahead, isGlyph)
          ) {
            return this.applyLookupList(rule.lookupRecords, positions);
          }
        }

        break;

      case 2:
        if (this.coverageIndex(table.coverage) === -1) {
          return false;
        }

        index = this.getClassID(this.glyphIterator.cur.id, table.inputClassDef);
        let rules = table.chainClassSet[index];
        if (!rules) {
          return false;
        }

        let inInput = this.inClass(table.inputClassDef);
        let inBacktrack = this.inClass(table.backtrackClassDef);
        let inLookahead = this.inClass(table.lookaheadClassDef);
        for (let rule of rules) {
          if (
            (positions = this.matchInput(rule.input, inInput)) &&
            this.matchContext(-1, positions, rule.backtrack, inBacktrack) &&
            this.matchContext(1, positions, rule.lookahead, inLookahead)
          ) {
            return this.applyLookupList(rule.lookupRecords, positions);
          }
        }

        break;

      case 3:
        if (
          this.inCoverage(table.inputCoverage[0], this.glyphIterator.cur) &&
          (positions = this.matchInput(
            table.inputCoverage,
            this.inCoverage,
            1,
          )) &&
          this.matchContext(
            -1,
            positions,
            table.backtrackCoverage,
            this.inCoverage,
          ) &&
          this.matchContext(
            1,
            positions,
            table.lookaheadCoverage,
            this.inCoverage,
          )
        ) {
          return this.applyLookupList(table.lookupRecords, positions);
        }

        break;
    }

    return false;
  }
}
