/**
 * Layer 2: Strict Biola University Pechenik Citation Style Linter,
 * Biological Naming Checker, and Bidirectional Citation Cross-Check.
 */

import { resolveGradingStandard } from '../data/gradingStandard.js';

const SINGLE_WORD_JOURNALS = new Set([
  'science',
  'nature',
  'cell',
  'oecologia',
  'ecology',
  'evolution',
  'genetics',
  'elife',
  'microbiome',
  'environment',
  'neuron',
  'immunity',
  'biochemistry',
  'microbiology',
  'neuroscience',
  'physiology',
  'immunology',
  'aging',
  'nutrients',
  'gut',
  'brain',
  'stroke',
  'lancet',
  'blood',
  'gastroenterology',
  'hepatology',
  'biomolecules',
  'cells',
  'metabolites',
  'pathogens',
  'microorganisms',
  'diagnostics',
  'life',
  'plos',
  'bioinformatics',
  'genomics',
  'proteomics',
  'epigenetics',
  'cytokine',
  'glia',
  'synapse',
  'hippocampus',
  'cortex',
  'pain',
  'sleep',
  'obesity',
  'diabetes',
]);

// Words that must be abbreviated in multi-word Pechenik journal titles
const UNABBREVIATED_JOURNAL_WORDS = [
  'Journal',
  'Biology',
  'Biological',
  'Ecology',
  'Ecological',
  'Science',
  'Sciences',
  'Scientific',
  'Chemistry',
  'Chemical',
  'Bulletin',
  'Neuroscience',
  'Experimental',
  'Medicine',
  'Medical',
  'Metabolism',
  'Metabolic',
  'Physiology',
  'Physiological',
  'Endocrinology',
  'Immunology',
  'Microbiology',
  'Molecular',
  'Cellular',
  'Frontiers',
  'Reviews',
  'Review',
  'Reports',
  'Research',
  'Proceedings',
  'National',
  'Academy',
  'Association',
  'American',
  'Annual',
  'Archives',
  'Clinical',
  'Developmental',
  'Environmental',
  'Pharmacology',
  'Biochemistry',
  'Gastroenterology',
  'Hepatology',
  'Communications',
  'International',
  'European',
  'Canadian',
  'Forestry',
  'Geography',
  'Geographers',
];

const MINOR_TITLE_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'nor',
  'of', 'on', 'or', 'per', 'the', 'to', 'via', 'with', 'without', 'through',
]);

const SCIENTIFIC_PROPER_TOKENS = new Set([
  'abeta', 'aβ', 'ad', 'pd', 'cns', 'ens', 'bbb', 'scfa', 'scfas', 'dna', 'rna',
  'mrna', 'lps', 'tnf', 'il', 'nf', 'apoe', 'apoe4', 'apoe3', 'apoe2', 'tlr2', 'tlr4',
  'hpa', 'hdac', 'ffar2', 'ffar3', 'mct1', 'mct4', 'csf1r', 'galt', 'tmao', 'ros',
  'gf', 'spf', 'aso', 'tbi', 'sci', 'ms', 'asd', 'gba', 'mgba', 'alzheimer', 'parkinson',
  'alzheimer\'s', 'parkinson\'s', 'escherichia', 'lactobacillus', 'bifidobacterium',
  'akkermansia', 'clostridium', 'roseburia', 'mus', 'homo', 'drosophila', 'alnus',
  'salix', 'mirounga', 'ivorian', 'savanna', 'california', 'barclay\'s', 'african',
  'european', 'american', 'asian', 'atlantic', 'pacific', 'indian', 'arctic',
  'christian', 'bible', 'biblical', 'scripture', 'god', 'christ', 'roman', 'greek',
  'psalm', 'genesis', 'colossians', 'corinthians',
]);

const NON_PEER_REVIEWED_DOMAINS = [
  /wikipedia\.org/i,
  /webmd\.com/i,
  /healthline\.com/i,
  /mayoclinic\.org/i,
  /clevelandclinic\.org/i,
  /medicalnewstoday\.com/i,
  /verywellmind\.com/i,
  /psychologytoday\.com/i,
  /medium\.com/i,
  /wordpress\.com/i,
  /blogspot\.com/i,
  /britannica\.com/i,
  /sciencedaily\.com/i,
  /youtube\.com/i,
  /reddit\.com/i,
  /bbc\.(?:com|co\.uk)/i,
  /nytimes\.com/i,
];

const HTML_DB_PATTERNS = [
  /\bEBSCOhost\b/i,
  /\bProQuest\b/i,
  /\bAcademic\s+Search\s+Premier\b/i,
  /\[database\s+on\s+the\s+Internet\]/i,
  /\bAvailable\s+from\s*<https?:\/\//i,
  /\[accessed\s+\d{4}\b/i,
  /\bRetrieved\s+from\s+https?:\/\//i,
];

// Common species names that should NOT be capitalized mid-sentence
const COMMON_SPECIES_NAMES = [
  'humpback whale', 'ponderosa pine', 'mountain hemlock', 'red alder', 'net-leaf willow',
  'southern elephant seal', 'elephant seal', 'great white shark', 'white shark', 'blue whale',
  'house mouse', 'laboratory mouse', 'fruit fly', 'honey bee', 'honeybee', 'monarch butterfly',
  'bald eagle', 'gray wolf', 'grey wolf', 'red fox', 'brown bear', 'polar bear', 'grizzly bear',
  'green sea turtle', 'loggerhead turtle', 'spotted owl', 'snowy owl', 'white-tailed deer',
  'rainbow trout', 'largemouth bass', 'zebra fish', 'zebrafish', 'common frog', 'bullfrog',
  'eastern cottontail', 'barn owl', 'peregrine falcon', 'bottlenose dolphin', 'sea otter',
  'killer whale', 'king penguin', 'emperor penguin', 'komodo dragon', 'king cobra',
];

const PROPER_NOUN_COMMON_PREFIXES = new Set([
  'california', 'barclay', 'barclay\'s', 'african', 'atlantic', 'pacific', 'american',
  'european', 'asian', 'indian', 'arctic', 'antarctic', 'australian', 'canadian', 'mexican',
  'nile', 'amazon', 'bengal', 'siberian', 'sumatran', 'galapagos', 'hawaiian', 'virginia',
  'carolina', 'texas', 'florida', 'alaskan', 'norway', 'norwegian', 'german', 'french',
  'japanese', 'chinese', 'korean', 'scottish', 'irish', 'welsh', 'english', 'british',
  'darwin\'s', 'stellers', 'steller\'s', 'roosevelt', 'baird\'s',
]);

// Known Latin binomial genera commonly appearing in BIOS200 biology papers
const KNOWN_LATIN_GENERA = new Set([
  'Escherichia', 'Lactobacillus', 'Bifidobacterium', 'Akkermansia', 'Clostridium',
  'Roseburia', 'Bacteroides', 'Faecalibacterium', 'Prevotella', 'Ruminococcus',
  'Streptococcus', 'Staphylococcus', 'Pseudomonas', 'Salmonella', 'Helicobacter',
  'Bacillus', 'Mycobacterium', 'Vibrio', 'Enterococcus', 'Klebsiella',
  'Mus', 'Rattus', 'Homo', 'Drosophila', 'Caenorhabditis', 'Danio', 'Xenopus',
  'Saccharomyces', 'Arabidopsis', 'Zea', 'Oryza', 'Alnus', 'Salix', 'Pinus',
  'Quercus', 'Mirounga', 'Carcharodon', 'Megaptera', 'Ursus', 'Canis', 'Felis',
  'Panthera', 'Apis', 'Danaus', 'Plasmodium', 'Candida', 'Aspergillus', 'Chlamydia',
  'Proteus', 'Listeria', 'Campylobacter', 'Shigella', 'Yersinia', 'Treponema',
  'Enterobacter', 'Clostridioides', 'Borrelia', 'Rickettsia', 'Neisseria',
  'Haemophilus', 'Serratia', 'Acinetobacter', 'Fusobacterium', 'Trypanosoma',
  'Leishmania', 'Cryptococcus', 'Trichoderma', 'Phytophthora', 'Plasmodium',
]);

const NON_EPITHET_CAPS = new Set([
  'The', 'And', 'For', 'With', 'From', 'Are', 'Was', 'Were', 'Can', 'May', 'Has', 'Had',
  'Have', 'Its', 'Into', 'Over', 'Under', 'Upon', 'Within', 'Without', 'Across', 'Through',
  'Between', 'During', 'After', 'Before', 'Than', 'That', 'This', 'These', 'Those', 'Which',
  'Using', 'Used', 'Model', 'Models', 'Mice', 'Mouse', 'Rat', 'Rats', 'Cell', 'Cells',
  'Strain', 'Strains', 'Species', 'Infection', 'Infections', 'Bacteria', 'Bacterial',
  'Fungi', 'Fungal', 'Genus', 'Family', 'Order', 'Class', 'Phylum', 'Group', 'Groups',
  'Type', 'Types', 'Complex', 'System', 'Systems', 'Pathway', 'Pathways', 'Induced',
  'Associated', 'Mediated', 'Driven', 'Derived', 'Dependent', 'Related', 'Like', 'Rich',
  'Free', 'Based', 'Level', 'Levels', 'Growth', 'Biofilm', 'Biofilms', 'Colonization',
  'Gut', 'Brain', 'Host', 'Human', 'Humans', 'In', 'On', 'At', 'By', 'Of', 'Or', 'To', 'As', 'Is', 'Be',
]);

const KNOWN_ABBREV_EPITHETS = new Set([
  'Coli', 'Harveyi', 'Musculus', 'Sapiens', 'Melanogaster', 'Elegans', 'Cerevisiae',
  'Rubra', 'Reticulata', 'Leonina', 'Rhamnosus', 'Longum', 'Muciniphila', 'Butyricum',
  'Hominis', 'Aeruginosa', 'Aureus', 'Pylori', 'Subtilis', 'Thaliana', 'Cholerae',
  'Fischeri', 'Enterica', 'Typhimurium', 'Pneumoniae', 'Difficile', 'Albicans',
]);

/**
 * Finds Latin binomials where the species epithet is improperly capitalized
 * (e.g., "Vibrio Harveyi", "Escherichia Coli", "E. Coli").
 */
export function findCapitalizedSpeciesEpithets(text) {
  if (!text) return [];
  const found = [];
  const seen = new Set();
  const re = /\b([A-Z][a-z]{2,18}|[A-Z]\.)\s+([A-Z][a-z]{2,20})\b/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const genus = m[1];
    const epithet = m[2];
    if (NON_EPITHET_CAPS.has(epithet)) continue;
    const isFullGenus = KNOWN_LATIN_GENERA.has(genus);
    const isAbbrevGenus = /^[A-Z]\.$/.test(genus) && KNOWN_ABBREV_EPITHETS.has(epithet);
    if (!isFullGenus && !isAbbrevGenus) continue;
    const term = `${genus} ${epithet}`;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({
      term,
      correction: `${genus} ${epithet.toLowerCase()}`,
    });
  }
  return found;
}

const SCRIPTURE_CITATION_REGEX = /^(?:Genesis|Gen\.?|Exodus|Exod\.?|Leviticus|Numbers|Deut(?:eronomy)?\.?|Joshua|Judges|Ruth|[12]\s*Sam(?:uel)?\.?|[12]\s*Kings|[12]\s*Chron(?:icles)?\.?|Ezra|Nehemiah|Esther|Job|Psalms?|Ps\.?|Prov(?:erbs)?\.?|Eccl(?:esiastes)?\.?|Isaiah|Isa\.?|Jeremiah|Jer\.?|Ezekiel|Daniel|Matthew|Matt\.?|Mark|Luke|John|Acts|Romans|Rom\.?|[12]\s*Cor(?:inthians)?\.?|Galatians|Gal\.?|Ephesians|Eph\.?|Philippians|Phil\.?|Colossians|Col\.?|[12]\s*Thess\.?|[12]\s*Tim(?:othy)?\.?|Titus|Philemon|Hebrews|Heb\.?|James|[12]\s*Peter|[123]\s*John|Jude|Revelation|Rev\.?)\s+\d+/i;

// Capitalized words that sit before a year in parentheses but are not author names, e.g. "Deaths (2000)"
const NOT_AN_AUTHOR_REGEX =
  /^(?:Deaths|Study|Studies|Review|Enquiry|Report|Trial|Survey|Data|Table|Figure|Fig|Section|Chapter|Since|From|In|During|After|Before|Between|Around|About|Approximately|Through|Until|By|For|Of|The|And|Or|With|As|At|On|To|Per|National|World|United|Confidential|Maternal|Postpartum|Depression|Exercise|Pregnancy|Control|Group|Year|Years|Period|Time|Date|November|December|January|February|March|April|May|June|July|August|September|October)$/i;

function normalizeAuthorLast(name) {
  return (name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z\-']/g, '')
    .trim();
}

/**
 * Extracts and strictly lints all parenthetical in-text citations in the manuscript.
 */
export function lintInTextCitations(manuscriptParagraphs, paragraphSections, knownAuthorNorms = new Set()) {
  const citations = [];
  const errors = [];
  const clumpedParagraphs = [];

  // Match any parenthetical containing a 4-digit year (19xx or 20xx)
  const parenRegex = /\(([^()]{4,220}?(?:19|20)\d{2}[a-z]?[^()]{0,40})\)/g;

  for (const para of manuscriptParagraphs) {
    const section = paragraphSections[para.index] || 'body';
    if (section === 'header') continue;

    const paraMatches = [];
    let m;
    parenRegex.lastIndex = 0;

    while ((m = parenRegex.exec(para.text)) !== null) {
      const inner = m[1].trim();
      if (SCRIPTURE_CITATION_REGEX.test(inner)) continue;
      // Ignore purely numeric/statistical parens like "(n = 2000)" or "(1990–2020)"
      if (/^(?:n\s*=|p\s*[<=>]|fig|table|\d{4}\s*[-–]\s*\d{4})/i.test(inner)) continue;
      // Must contain at least one capitalized author-like word
      if (!/[A-Z][a-z'’-]{1,}/.test(inner)) continue;

      paraMatches.push({
        fullMatch: m[0],
        inner,
        startOffset: m.index,
        endOffset: m.index + m[0].length,
      });
    }

    // A citation placed after the sentence's period, with or without a space:
    // e.g. "…by 12%. (Smith et al., 2024)", "systems.(Gandhi et al. 2021)", or "…emotions. (Singh et al., 2023)."
    const sitsAfterSentenceEnd = (start) => {
      const before = para.text.slice(Math.max(0, start - 14), start);
      if (!/[A-Za-z0-9%)]["”’]?[.!?]["”’]?\s*$/.test(before)) return false;
      if (/\b(?:e\.g|i\.e|al|etc|vs|approx|Figs?|cf|ca)\.\s*$/i.test(before)) return false;
      if (/\b[A-Z]\.\s*$/.test(before)) return false; // author initial like "A. (2025)"
      return true;
    };
    const pushPlacementError = (citationText) => {
      errors.push({
        type: 'intext',
        rule: 'citation_after_period',
        severity: 'moderate',
        paragraphIndex: para.index,
        section,
        citationText,
        message: 'Citation sits after the sentence\'s period; put it inside the sentence, before the period.',
        suggestedCorrection: '…specific claim (Author, Year).',
      });
    };

    // Also detect narrative citations like "Dhar et al. (2026)", "Bassett and Zueli (2000)", "Wykoff (2002)",
    // including possessives ("Morozova et al.’s (2024) study") and malformed "et. Al" / "at. al"
    const narrativeRegex = /(?<!\p{L})(\p{Lu}[\p{L}'’-]+(?:\s+(?:and|&)\s+\p{Lu}[\p{L}'’-]+|\s*,?\s*[ae]t\.?\s+al\.?)?)(['’]s)?\s*\(((?:19|20)\d{2}[a-z]?)\)/gui;
    let nMatch;
    while ((nMatch = narrativeRegex.exec(para.text)) !== null) {
      let authPart = nMatch[1].trim();
      let isPossessive = Boolean(nMatch[2]);
      if (/['’]s$/.test(authPart)) {
        authPart = authPart.slice(0, -2);
        isPossessive = true;
      }
      const yearToken = nMatch[3];
      // Skip common non-author words immediately preceding a year like "Deaths (2000)" or "Study (2021)" or "Since (2020)"
      if (NOT_AN_AUTHOR_REGEX.test(authPart)) {
        continue;
      }
      // Require either "et al", "and", "&", or a plausible surname followed by a verb/clause (avoid parenthetical years mid-title)
      const isMultiNarrative = /\b[ae]t\.?\s+al\.?|\b(?:and|&)\b/i.test(authPart);
      if (!isMultiNarrative && !isPossessive) {
        const afterParen = para.text.slice(nMatch.index + nMatch[0].length, nMatch.index + nMatch[0].length + 40);
        if (!/^\s*(?:found|reported|showed|demonstrated|examined|investigated|explored|analyzed|observed|concluded|noted|suggested|identified|tested|evaluated|compared|measured|assessed|conducted|described|argued|stated|revealed|indicated|proposed|highlighted|reviewed|discovered|confirmed|look|looks|analyze|analyzes|demonstrate|demonstrates|investigate|investigates|explore|explores|examine|examines|report|reports|show|shows)/i.test(afterParen)) {
          continue;
        }
      }

      const segErrors = [];
      if (/&/.test(authPart)) {
        segErrors.push('Use "and" instead of "&" in narrative two-author citations (e.g., "Bassett and Zueli (2000)").');
      }
      if (/\bat\.?\s+al\.?/i.test(authPart)) {
        segErrors.push('Misspelled "et al." as "at al." in narrative citation — format as "et al.".');
      } else if (/\b(?:Et\.?\s+al\.?|et\.?\s+Al\.?|ET\.?\s+AL\.?)/.test(authPart)) {
        segErrors.push('Incorrect capitalization in "et al." in narrative citation — always use lowercase "et al.".');
      } else if (/\bet\.\s+al\.?/i.test(authPart)) {
        segErrors.push('Do not place a period after "et" — format as "et al.".');
      } else if (/\bet\s+al\b(?!\.)/i.test(authPart)) {
        segErrors.push('Missing period after "et al." in narrative citation.');
      }
      if (/,\s*[ae]t\.?\s+al\.?/i.test(authPart)) {
        segErrors.push('Do not place a comma before "et al." in narrative citation.');
      }

      const isEtAl = /\b[ae]t\.?\s+al\.?/i.test(authPart);
      let firstAuthor = '';
      let secondAuthor = null;
      if (isEtAl) {
        firstAuthor = authPart.replace(/\s*,?\s*[ae]t\.?\s+al\.?$/i, '').trim();
      } else {
        const twoM = authPart.match(/^(\p{Lu}[\p{L}'’-]+)\s+(?:and|&)\s+(\p{Lu}[\p{L}'’-]+)$/u);
        if (twoM) {
          firstAuthor = twoM[1];
          secondAuthor = twoM[2];
        } else {
          firstAuthor = authPart;
        }
      }

      const citObj = {
        id: `cit-nar-${para.index}-${nMatch.index}-${citations.length}`,
        paragraphIndex: para.index,
        section,
        style: 'narrative',
        raw: nMatch[0],
        fullParen: nMatch[0],
        startOffset: nMatch.index,
        endOffset: nMatch.index + nMatch[0].length,
        firstAuthor,
        firstAuthorNorm: normalizeAuthorLast(firstAuthor),
        secondAuthor,
        secondAuthorNorm: secondAuthor ? normalizeAuthorLast(secondAuthor) : null,
        isEtAl,
        year: parseInt(yearToken.slice(0, 4), 10),
        yearRaw: yearToken,
        errors: segErrors,
        matchedRefId: null,
      };
      citations.push(citObj);

      for (const msg of segErrors) {
        errors.push({
          type: 'intext',
          rule: 'pechenik_intext',
          severity: 'moderate',
          paragraphIndex: para.index,
          section,
          citationText: nMatch[0],
          segment: nMatch[0],
          message: msg,
        });
      }
    }

    const skipWord = (w) => NOT_AN_AUTHOR_REGEX.test(w);

    // Narrative citations written with the author's initials, e.g. "Straw E A. (2025)" or "Jütte T. (2023)"
    const initialsRegex =
      /(?<!\p{L})(\p{Lu}[\p{L}'’-]*\p{Ll}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*\p{Ll}[\p{L}'’-]*)?)\s+((?:\p{Lu}\.?\s*){0,3}\p{Lu}\.)\s*\(((?:19|20)\d{2}[a-z]?)\)/gu;
    let iMatch;
    while ((iMatch = initialsRegex.exec(para.text)) !== null) {
      const surname = iMatch[1].trim();
      if (skipWord(surname)) continue;
      const yearToken = iMatch[3];
      const err = {
        type: 'intext',
        rule: 'pechenik_intext',
        severity: 'moderate',
        paragraphIndex: para.index,
        section,
        citationText: iMatch[0],
        segment: iMatch[0],
        message: `Drop the initials in "${iMatch[0]}"; in-text citations use surnames only, e.g., "${surname} (${yearToken})", "${surname} and [co-author] (${yearToken})", or "${surname} et al. (${yearToken})".`,
        suggestedCorrection: `${surname} et al. (${yearToken})`,
      };
      citations.push({
        id: `cit-ini-${para.index}-${iMatch.index}-${citations.length}`,
        paragraphIndex: para.index,
        section,
        style: 'narrative',
        raw: iMatch[0],
        fullParen: iMatch[0],
        startOffset: iMatch.index,
        endOffset: iMatch.index + iMatch[0].length,
        firstAuthor: surname,
        firstAuthorNorm: normalizeAuthorLast(surname),
        secondAuthor: null,
        secondAuthorNorm: null,
        isEtAl: false,
        year: parseInt(yearToken.slice(0, 4), 10),
        yearRaw: yearToken,
        errors: [err.message],
        matchedRefId: null,
        fix: { kind: 'initials', error: err, original: iMatch[0] },
      });
      errors.push(err);
    }

    // Parenthetical citations with no year, e.g. "(Atieh et al)"; a bare surname counts only if it is in the bibliography
    const noYearRegex =
      /\(\s*(\p{Lu}[\p{L}'’-]*\p{Ll}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*\p{Ll}[\p{L}'’-]*)?)(\s*,?\s*[ae]t\.?\s+al\.?|\s+(?:and|&)\s+\p{Lu}[\p{L}'’-]+)?\s*\)/gui;
    let yMatch;
    while ((yMatch = noYearRegex.exec(para.text)) !== null) {
      const surname = yMatch[1].trim();
      const isEtAl = /[ae]t\.?\s+al/i.test(yMatch[2] || '');
      if (skipWord(surname) || SCRIPTURE_CITATION_REGEX.test(`${surname} 1`)) continue;
      if (!isEtAl && !knownAuthorNorms.has(normalizeAuthorLast(surname))) continue;
      const secondAuthor = !isEtAl && yMatch[2] ? yMatch[2].replace(/^\s+(?:and|&)\s+/, '').trim() : null;
      const err = {
        type: 'intext',
        rule: 'pechenik_intext',
        severity: 'moderate',
        paragraphIndex: para.index,
        section,
        citationText: yMatch[0],
        segment: yMatch[0],
        message: `Missing publication year in "${yMatch[0]}"; Pechenik in-text format is (Author, Year).`,
        suggestedCorrection: isEtAl ? `(${surname} et al., Year)` : `(${yMatch[0].slice(1, -1).trim()}, Year)`,
      };
      citations.push({
        id: `cit-noyr-${para.index}-${yMatch.index}-${citations.length}`,
        paragraphIndex: para.index,
        section,
        style: 'parenthetical',
        raw: yMatch[0],
        fullParen: yMatch[0],
        startOffset: yMatch.index,
        endOffset: yMatch.index + yMatch[0].length,
        firstAuthor: surname,
        firstAuthorNorm: normalizeAuthorLast(surname),
        secondAuthor,
        secondAuthorNorm: secondAuthor ? normalizeAuthorLast(secondAuthor) : null,
        isEtAl,
        year: null,
        yearRaw: null,
        errors: [err.message],
        matchedRefId: null,
        fix: { kind: 'noYear', error: err, original: yMatch[0] },
      });
      errors.push(err);
      if (sitsAfterSentenceEnd(yMatch.index, yMatch.index + yMatch[0].length)) pushPlacementError(yMatch[0]);
    }

    // Author named in running text with a malformed "et al." ("Walker et. al tested…"), outside any parentheses and
    // not followed by "(Year)" (those are checked with the citation itself)
    const narrativeEtAlRegex = /\b(\p{Lu}[\p{L}'’-]+)\s+(et\.\s+al\.?|et\s+al\b(?!\.))(?!\s*\(\s*(?:19|20)\d{2})/gu;
    let etAlMatch;
    while ((etAlMatch = narrativeEtAlRegex.exec(para.text)) !== null) {
      const before = para.text.slice(0, etAlMatch.index);
      const insideParens = (before.match(/\(/g) || []).length > (before.match(/\)/g) || []).length;
      if (insideParens || skipWord(etAlMatch[1])) continue;
      errors.push({
        type: 'intext',
        rule: 'pechenik_intext',
        severity: 'moderate',
        paragraphIndex: para.index,
        section,
        citationText: etAlMatch[0],
        segment: etAlMatch[0],
        message: /^et\./.test(etAlMatch[2])
          ? `Do not place a period after "et" — "${etAlMatch[0]}" should be "${etAlMatch[1]} et al.".`
          : `Missing period after "et al." — "${etAlMatch[0]}" should be "${etAlMatch[1]} et al.".`,
      });
    }

    // Check trailing / clumped end-of-paragraph citations in body/intro paragraphs
    const wordCount = (para.text.match(/[A-Za-z0-9]+/g) || []).length;
    if ((section === 'body' || section === 'introduction') && wordCount >= 75 && paraMatches.length > 0) {
      const lastPeriodPos = para.text.lastIndexOf('.', para.text.length - 4);
      const allAtEnd = paraMatches.every((pm) => pm.startOffset >= Math.max(0, lastPeriodPos - 10));
      const lastGroupCount = paraMatches[paraMatches.length - 1].inner.split(';').length;

      if (allAtEnd && (lastGroupCount >= 2 || paraMatches.length === 1)) {
        const msg = lastGroupCount >= 2
          ? `Clumped end-of-paragraph citation (${lastGroupCount} sources grouped at end of a ${wordCount}-word paragraph); tip: cite immediately after each specific claim.`
          : `Single trailing end-of-paragraph citation in a ${wordCount}-word paragraph; tip: place citations immediately after specific results and claims.`;
        clumpedParagraphs.push({
          paragraphIndex: para.index,
          section,
          citationText: paraMatches[paraMatches.length - 1].fullMatch,
          message: msg,
        });
      }
    }

    // Lint each individual citation inside parenthetical groups
    for (const pm of paraMatches) {
      if (sitsAfterSentenceEnd(pm.startOffset)) pushPlacementError(pm.fullMatch);
      const segments = pm.inner.split(/\s*;\s*/).filter(Boolean);

      for (const seg of segments) {
        const segErrors = [];

        // Check if multiple citations were mistakenly comma-separated instead of semicolon-separated
        const yearMatches = seg.match(/\b(?:19|20)\d{2}[a-z]?\b/g) || [];
        if (yearMatches.length > 1) {
          segErrors.push('Multiple citations inside one parenthetical must be separated by semicolons (;), not commas.');
        }

        // Check for ampersand '&' instead of 'and'
        if (/&/.test(seg)) {
          segErrors.push('Use "and" instead of "&" in Pechenik two-author in-text citations (e.g., "(Bassett and Zueli, 2000)").');
        }

        // Check et al. punctuation, spelling, and capitalization slips ("et al", "et. al", "et. Al", "at. al")
        if (/\bat\.?\s+al\.?/i.test(seg)) {
          segErrors.push('Misspelled "et al." as "at al." — must be formatted as "(Last et al., Year)".');
        } else if (/\b(?:Et\.?\s+al\.?|et\.?\s+Al\.?|ET\.?\s+AL\.?)/.test(seg)) {
          segErrors.push('Incorrect capitalization in "et al." — always use lowercase "(Last et al., Year)".');
        } else {
          if (/\bet\.?\s+al\b(?!\.)/i.test(seg)) {
            segErrors.push('Missing period after "et al." — must be formatted as "(Last et al., Year)".');
          }
          if (/\bet\.\s+al\.?/i.test(seg)) {
            segErrors.push('Do not place a period after "et" — format as "et al.".');
          }
        }
        if (/,\s*[ae]t\.?\s+al\.?/i.test(seg)) {
          segErrors.push('Do not place a comma before "et al." — format as "(Last et al., Year)".');
        }

        // Check missing comma before year
        const yearToken = yearMatches[0] || null;
        if (yearToken && !new RegExp(`,\\s*${yearToken}\\b`).test(seg)) {
          segErrors.push(`Missing comma before publication year "${yearToken}" — Pechenik requires "(Author, Year)".`);
        }

        // Check APA page numbers or "p." inside scientific citations
        if (/\bp{1,2}\.\s*\d+/.test(seg)) {
          segErrors.push('Page numbers ("p."/"pp.") are not used in Pechenik scientific review in-text citations.');
        }

        // Parse author(s) and year for bidirectional cross-check
        const cleanedForParse = seg
          .replace(/^(?:e\.g\.|see|cf\.)\s*,?\s*/i, '')
          .trim();

        const isEtAl = /\b[ae]t\.?\s+al\.?/i.test(cleanedForParse);
        let firstAuthor = '';
        let secondAuthor = null;

        if (isEtAl) {
          const mEt = cleanedForParse.match(/^([A-Z][A-Za-z'’-]+(?:\s+[A-Z][A-Za-z'’-]+)?)\s*,?\s*[ae]t\.?\s+al/i);
          firstAuthor = mEt ? mEt[1].trim() : cleanedForParse.split(/[\s,]+/)[0];
        } else {
          const twoAuth = cleanedForParse.match(/^([A-Z][A-Za-z'’-]+)\s+(?:and|&)\s+([A-Z][A-Za-z'’-]+)/);
          if (twoAuth) {
            firstAuthor = twoAuth[1].trim();
            secondAuthor = twoAuth[2].trim();
          } else {
            // Check if 3 authors listed out instead of et al.
            const threeAuth = cleanedForParse.match(/^([A-Z][A-Za-z'’-]+),\s+([A-Z][A-Za-z'’-]+),?\s+(?:and|&)\s+([A-Z][A-Za-z'’-]+)/);
            if (threeAuth) {
              firstAuthor = threeAuth[1].trim();
              segErrors.push('Citations with 3 or more authors must use "(FirstAuthor et al., Year)" in Pechenik style.');
            } else {
              const singleAuth = cleanedForParse.match(/^([A-Z][A-Za-z'’-]+(?:\s+[A-Z][A-Za-z'’-]+)?)/);
              firstAuthor = singleAuth ? singleAuth[1].trim() : '';
            }
          }
        }

        const citationObj = {
          id: `cit-${para.index}-${pm.startOffset}-${citations.length}`,
          paragraphIndex: para.index,
          section,
          style: 'parenthetical',
          raw: seg,
          fullParen: pm.fullMatch,
          startOffset: pm.startOffset,
          endOffset: pm.endOffset,
          firstAuthor,
          firstAuthorNorm: normalizeAuthorLast(firstAuthor),
          secondAuthor,
          secondAuthorNorm: secondAuthor ? normalizeAuthorLast(secondAuthor) : null,
          isEtAl,
          year: yearToken ? parseInt(yearToken.slice(0, 4), 10) : null,
          yearRaw: yearToken,
          errors: segErrors,
          matchedRefId: null,
        };

        citations.push(citationObj);

        for (const msg of segErrors) {
          errors.push({
            type: 'intext',
            rule: 'pechenik_intext',
            severity: 'moderate',
            paragraphIndex: para.index,
            section,
            citationText: pm.fullMatch,
            segment: seg,
            message: msg,
          });
        }
      }
    }
  }

  return { citations, errors, clumpedParagraphs };
}

function isTitleCaseViolation(title) {
  if (!title) return false;
  // Split after colons/question marks because first word after subtitle colon may be capitalized
  const words = title
    .replace(/[:?!]\s+[A-Z]/g, ' : lower')
    .split(/\s+/)
    .map((w) => w.replace(/^[^A-Za-z0-9α-ωΑ-Ωβ]+|[^A-Za-z0-9α-ωΑ-Ωβ']+$/g, ''))
    .filter(Boolean);

  if (words.length < 4) return false;

  let suspiciousCaps = 0;
  let eligibleWords = 0;

  for (let i = 1; i < words.length; i += 1) {
    const w = words[i];
    if (w.length <= 2) continue;
    // Allow all-caps acronyms (SCFAs, CNS, AD, TNF, DNA) or mixed chemical/gene tokens (ApoE, Aβ, NF-κB, eLife, α-synuclein)
    if (/^[A-Z0-9\-]+s?$/.test(w)) continue;
    if (/[0-9α-ωβκ]/.test(w)) continue;
    if (SCIENTIFIC_PROPER_TOKENS.has(w.toLowerCase())) continue;
    if (MINOR_TITLE_WORDS.has(w.toLowerCase())) continue;

    eligibleWords += 1;
    if (/^[A-Z][a-z]+/.test(w)) {
      suspiciousCaps += 1;
    }
  }

  return eligibleWords >= 3 && suspiciousCaps >= 3 && suspiciousCaps / eligibleWords >= 0.45;
}

function checkJournalAbbreviation(journal) {
  if (!journal) return { status: 'unknown', message: null };
  const cleaned = journal.replace(/[.,;:\s]+$/g, '').trim();
  if (!cleaned) return { status: 'unknown', message: null };

  const words = cleaned.split(/\s+/).filter(Boolean);
  // Single-word titles (Science, Nature, Oecologia, Cell, eLife, etc.) must NOT be abbreviated
  if (words.length === 1) {
    const lower = cleaned.toLowerCase();
    if (SINGLE_WORD_JOURNALS.has(lower)) return { status: 'single_word', message: null };
    if (cleaned.endsWith('.')) {
      return {
        status: 'single_word_abbrev_error',
        message: `Single-word journal title "${cleaned}" should not be abbreviated in Pechenik style.`,
      };
    }
    return { status: 'single_word', message: null };
  }

  // Multi-word journal: classify as unabbreviated (full) vs abbreviated so consistent style can be waived
  const unabbreviatedFound = [];
  let hasAbbrevDot = false;
  for (const w of words) {
    if (w.endsWith('.') && w.length >= 2) hasAbbrevDot = true;
    const bare = w.replace(/\.$/, '');
    if (UNABBREVIATED_JOURNAL_WORDS.includes(bare) && !w.endsWith('.')) {
      unabbreviatedFound.push(w);
    }
  }

  if (unabbreviatedFound.length > 0) {
    return {
      status: 'unabbreviated',
      message: `Multi-word journal title "${cleaned}" contains unabbreviated word(s): ${unabbreviatedFound.join(', ')} (inconsistent with abbreviated journals elsewhere in bibliography).`,
    };
  }

  return { status: hasAbbrevDot ? 'abbreviated' : 'neutral_multi', message: null };
}

function editDistanceLinter(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

// Resilient leading surname extraction: never skip to a later coauthor when author #1 has
// a stray period ("Gandhi. K., Khan. S., Patrikar, K.") or missing comma ("Davio C., Pereira A.")
function extractLeadAuthorSurname(authorBlock) {
  const trimmed = (authorBlock || '').trim();
  if (!trimmed) return '';
  // 1. Standard or stray-period 1–2 word surname before comma/period + initial ("Santaliz Casiano, A." or "Gandhi. K.")
  const strict = trimmed.match(REF_LEAD_SURNAME_REGEX);
  if (strict) return strict[1].trim();
  // 2. Missing comma before initial ("Davio C., Pereira A." or "Santaliz Casiano A.")
  const noComma = trimmed.match(/^((?:(?:de|van|von|der|den|del|la|le|da|di|dos|du)\s+)*\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)?)\s+\p{Lu}\./u);
  if (noComma) return noComma[1].trim();
  // 3. Fallback: first capitalized surname token at the start of authorBlock
  const fallback = trimmed.match(/^((?:(?:de|van|von|der|den|del|la|le|da|di|dos|du)\s+)*\p{Lu}[\p{L}'’-]+)/u);
  return fallback ? fallback[1].trim() : '';
}

function extractAllAuthorSurnames(authorBlock) {
  const trimmed = (authorBlock || '').trim();
  if (!trimmed) return [];
  const surnames = [];
  const lead = extractLeadAuthorSurname(trimmed);
  if (lead) surnames.push(lead);

  // Match subsequent coauthors separated by comma or "and"/"&" even if missing a comma or using a stray period
  const coauthorRe = /(?:,\s*(?:and\s+|&\s*)?|\band\s+|&\s*)((?:(?:de|van|von|der|den|del|la|le|da|di|dos|du)\s+)*\p{Lu}[\p{L}'’-]{1,})(?:[,.]\s*|\s+)(?=\p{Lu}\.|\p{Lu}[\p{L}'’-]*\b)/gu;
  let m;
  while ((m = coauthorRe.exec(trimmed)) !== null) {
    const candidate = m[1].trim();
    if (!candidate) continue;
    // Skip single-letter initials accidentally captured
    if (candidate.length <= 2 && /^[A-Z]\.?$/.test(candidate)) continue;
    if (surnames.length === 0 || surnames[surnames.length - 1].toLowerCase() !== candidate.toLowerCase()) {
      if (surnames.length === 1 && m.index === 0) continue;
      surnames.push(candidate);
    }
  }
  return surnames;
}

/**
 * DOI damage from reading page pictures (OCR): commas for periods ("10,1016/j,abc…"), a space inside the
 * suffix ("…/fungi 12345678"), and "s" read as "5" in Springer/BMC suffixes ("10.1186/540404-…").
 */
export function repairOcrDoiText(text) {
  return String(text || '')
    .replace(/\b10,(\d{4,9})\/([a-z]{1,3}),(?=[a-z])/gi, '10.$1/$2.')
    .replace(/\b10,(\d{4,9})\//g, '10.$1/')
    .replace(/(\b10\.\d{4,9}\/[A-Za-z][A-Za-z.\-]*[A-Za-z.])\s+(\d{4,}[\w.\-]*)/g, '$1$2')
    .replace(/\b10\.(1186|1007)\/5(\d{4,5}-)/g, '10.$1/s$2');
}

// A times-cited tag some classes add after each entry ("(1x)", "(3×)", "(cited 2 times)") is not part of the reference
const TIMES_CITED_TAG_RE = /\s*\((?:cited\s*)?\d{1,3}\s*[x×]\)\.?\s*$|\s*\(cited\s+\d{1,3}\s+times?\)\.?\s*$/i;

/** Drops a trailing times-cited tag and repairs DOI links that page reading (OCR) split or misread. */
export function cleanReferenceText(text) {
  let t = repairOcrDoiText(String(text || '').trim()).replace(TIMES_CITED_TAG_RE, '').trim();
  // OCR reads the "j." that starts Elsevier DOI suffixes as ";." ("10.1016/;.abc…")
  t = t.replace(/(doi\.org\/10\.\d{4,9}\/);\./gi, '$1j.');
  // A DOI broken across lines after a period ("…/abcd. 12345") at the end of the entry is one DOI
  t = t.replace(/((?:https?:\/\/(?:dx\.)?doi\.org\/)?\b10\.\d{4,9}\/\S*\.)\s+([A-Za-z0-9][\w.\-]*)$/i, '$1$2');
  return t;
}

function parseSingleReferenceEntry(para, idx, declaredType, std = resolveGradingStandard()) {
  const raw = cleanReferenceText(para.text);
  const errors = [];

  // Extract DOI if present — including bare DOIs jammed directly after a period/pages ("13:105.10.3390/..." or "Science.10.1016/...")
  const doiMatch =
    raw.match(/(?:https?:\/\/(?:dx\.)?doi\.org\/|doi\s*:\s*)(10\.\d{4,9}\/[^\s,;<>]+)/i) ||
    raw.match(/(?:^|[\s.,;:()\]])(10\.\d{4,9}\/[^\s,;<>]+)/);
  const doi = doiMatch ? doiMatch[1].replace(/[.)]+$/, '') : null;
  const hasActiveDoiLink = Boolean(raw.match(/https?:\/\/(?:dx\.)?doi\.org\/10\.\d{4,9}\//i));
  const hasJammedDoi = Boolean(
    doi &&
      !hasActiveDoiLink &&
      /(?:[^\s/:])10\.\d{4,9}\//.test(raw) &&
      !/doi\s*:\s*10\.\d{4,9}\//i.test(raw),
  );

  // Extract any non-DOI URL
  const urlMatches = raw.match(/https?:\/\/[^\s<>]+/gi) || [];
  const nonDoiUrls = urlMatches.filter((u) => !/doi\.org/i.test(u));

  // Check for HTML library database format or non-peer-reviewed websites
  const isHtmlDatabase = HTML_DB_PATTERNS.some((re) => re.test(raw));
  const nonPeerDomain = nonDoiUrls.find((u) => NON_PEER_REVIEWED_DOMAINS.some((re) => re.test(u)));
  if (isHtmlDatabase) {
    errors.push('Contains HTML library database URL/format (e.g., EBSCOhost/ProQuest/Accessed date); use standard peer-reviewed journal citation with active DOI.');
  }
  if (nonPeerDomain) {
    errors.push(`Non-peer-reviewed website URL detected (${nonPeerDomain}); BIOS200 requires peer-reviewed journal articles only.`);
  }

  // Detect publication year (both Pechenik `2022.` and APA error `(2022).`)
  const apaYearMatch = raw.match(/\(\s*((?:19|20)\d{2}[a-z]?)\s*\)\.?/);
  const pechenikYearMatch = raw.match(/(?:^|\.\s+|\s+)((?:19|20)\d{2}[a-z]?)\.\s+/);

  let year = null;
  let yearIndex = -1;
  let afterYearText = '';

  if (apaYearMatch) {
    year = parseInt(apaYearMatch[1].slice(0, 4), 10);
    yearIndex = apaYearMatch.index;
    afterYearText = raw.slice(apaYearMatch.index + apaYearMatch[0].length).trim();
    errors.push(`APA-style parentheses around year "${apaYearMatch[0].trim()}" — Pechenik places the year without parentheses (e.g., "Last, F.M. ${year}.").`);
  } else if (pechenikYearMatch) {
    year = parseInt(pechenikYearMatch[1].slice(0, 4), 10);
    yearIndex = pechenikYearMatch.index;
    afterYearText = raw.slice(pechenikYearMatch.index + pechenikYearMatch[0].length).trim();
  } else {
    const anyYear = raw.match(/\b((?:19|20)\d{2})\b/);
    if (anyYear) {
      year = parseInt(anyYear[1], 10);
      yearIndex = anyYear.index;
      afterYearText = raw.slice(anyYear.index + anyYear[0].length).replace(/^[.,)\s]+/, '').trim();
      errors.push('Publication year is not formatted cleanly as "Year." immediately following the author list.');
    } else {
      errors.push('Missing publication year.');
    }
  }

  // Author block before year
  const authorBlock = yearIndex > 0 ? raw.slice(0, yearIndex).trim().replace(/[.,\s]+$/, '') : raw.split(/\.\s+/)[0];

  if (/&/.test(authorBlock)) {
    errors.push('Uses "&" in author list — Pechenik separates authors with commas only, never "&".');
  }

  if (/\bet\.?\s+al\.?/i.test(authorBlock)) {
    errors.push('Uses "et al." in the bibliography author list — Pechenik Literature Cited requires listing all authors rather than "et al.".');
  }

  // Coauthors written initials-first ("Adams, R., T. Baker, L. Ng"): Pechenik puts every surname first
  const reversedNames = authorBlock.match(/(?:^|,\s*|\band\s+)(?:[A-Z]\.\s*){1,3}[A-Z][a-z][A-Za-z'’-]+(?=\s*(?:,|$|\band\b))/g) || [];
  if (reversedNames.length >= 2) {
    const shown = reversedNames.slice(0, 2).map((n) => n.replace(/^,\s*|^and\s+/, '').trim()).join('", "');
    errors.push(`Coauthor names written initials-first ("${shown}") — Pechenik lists every author as "Last, F.M.".`);
  }

  // Check for spelled-out first names (e.g. "Erny, Daniel" or "Moser, Susanne C.")
  const spelledOutMatch = authorBlock.match(/\b([A-Z][A-Za-z'’-]{2,}),\s+([A-Z][a-z]{2,})(?:\s+[A-Z]\.?)?(?=,|$|\s+(?:and|&)\b)/);
  if (spelledOutMatch && !/^(?:Jr|Sr|II|III|IV|De|Van|Von|Del|La|Le)$/i.test(spelledOutMatch[2])) {
    errors.push(`First name spelled out ("${spelledOutMatch[2]}") — Pechenik requires initials after surname (e.g., "Last, F.M.").`);
  }

  // Resiliently extract first and coauthor surnames (never skips to a later coauthor on punctuation slips)
  const firstAuthorLast = extractLeadAuthorSurname(authorBlock);
  const allSurnames = extractAllAuthorSurnames(authorBlock);
  const secondAuthorLast = allSurnames.length >= 2 ? allSurnames[1] : null;
  const authorCount = Math.max(allSurnames.length, authorBlock ? 1 : 0);

  // Require "and" before the final author when 2+ authors are listed (and not already flagged for "&" or "et al.")
  if (
    std.pechenik.requireAndBeforeFinalAuthor !== false &&
    authorCount >= 2 &&
    !/&/.test(authorBlock) &&
    !/\bet\.?\s+al\.?/i.test(authorBlock) &&
    !/\band\b/i.test(authorBlock)
  ) {
    errors.push('Missing "and" before the final author in the bibliography (use "Last, F.M., and Last, F.M.").');
  }

  // Strip DOI/URL from afterYearText (including jammed DOIs like "13:105.10.3390/..." or "Science.10.1016/...")
  const withoutLinks = afterYearText
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/doi\s*:\s*\S+/gi, ' ')
    .replace(/(?:^|[\s.,;:()\]])10\.\d{4,9}\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.\s]+$/, '');

  // Split title from journal + vol(issue):pages
  let title = '';
  let journalBlock = '';
  const volIssuePagesRegex = /(?:\s+|(?<=[A-Za-z]\.))(\d{1,4})\s*(?:\(([^)]+)\))?\s*:\s*([A-Za-z0-9\-–]+(?:\.e\d+)?)\.?$/;
  // A link the page reading split with spaces leaves pieces after it; the volume and pages come before the link
  const beforeFirstLink = afterYearText.replace(/\s*https?:\/\/[\s\S]*$/i, '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
  // Page reading can turn the colon in "21(4): 310-322" into a period; "Vol(Issue). Pages" is still volume and pages
  const ocrColonRegex = /\s+(\d{1,4})\s*\(([^)]+)\)\s*\.\s*([A-Za-z]?\d[\d\-–]*)\.?$/;
  let volSource = withoutLinks;
  let volMatch = null;
  for (const [text, re] of [
    [withoutLinks, volIssuePagesRegex],
    [beforeFirstLink, volIssuePagesRegex],
    [withoutLinks, ocrColonRegex],
    [beforeFirstLink, ocrColonRegex],
  ]) {
    volMatch = text.match(re);
    if (volMatch) {
      volSource = text;
      break;
    }
  }

  let volume = null;
  let issue = null;
  let pages = null;
  let journal = '';

  if (volMatch) {
    volume = volMatch[1];
    issue = volMatch[2] || null;
    pages = volMatch[3];
    const beforeVol = volSource.slice(0, volMatch.index).trim();
    const titleJournalSplit = beforeVol.match(/^([\s\S]+?[.?!])\s+([^.?!]+(?:\.[^.?!]+)*\.?)$/);
    if (titleJournalSplit) {
      title = titleJournalSplit[1].replace(/\.$/, '').trim();
      journal = titleJournalSplit[2].trim();
    } else {
      const parts = beforeVol.split(/\.\s+/);
      title = parts[0] || beforeVol;
      journal = parts.slice(1).join('. ').trim();
    }
    journalBlock = `${journal} ${volMatch[0].trim()}`.trim();
  } else {
    const parts = withoutLinks.split(/\.\s+/);
    title = (parts[0] || '').trim();
    journal = parts.slice(1).join('. ').trim();
    journalBlock = journal;
  }

  // Check sentence case on article title
  if (title && isTitleCaseViolation(title)) {
    errors.push(`Article title appears in Title Case ("${title.slice(0, 65)}${title.length > 65 ? '…' : ''}") — Pechenik requires Sentence case.`);
  }

  // Check improperly capitalized species epithets in bibliography title (e.g. "Vibrio Harveyi")
  for (const ep of findCapitalizedSpeciesEpithets(title)) {
    errors.push(`Species epithet capitalized in "${ep.term}" — binomial nomenclature requires lowercase epithet ("${ep.correction}").`);
  }

  // Evaluate journal abbreviation (consistent full names are waived at the list level in lintReferenceList)
  const journalCheck = checkJournalAbbreviation(journal);
  if (journalCheck.status === 'single_word_abbrev_error' && journalCheck.message) {
    errors.push(journalCheck.message);
  }

  // Check volume / issue / pages (colon spacing after volume/issue is waived; article-number & volume-only journals exempt from missing-issue check)
  const apaVolume = !volume ? withoutLinks.match(/,\s*(\d{1,4})\s*(\(\s*[\w–-]+\s*\))?\s*,\s*([A-Za-z]?\d[\w–-]*)\s*$/) : null;
  const isArticleNumber = /^[A-Za-z]{0,4}\d+(?:\.e\d+)?$/.test(String(pages || '').trim());
  if (apaVolume) {
    const fixed = `${apaVolume[1]}${apaVolume[2] ? apaVolume[2].replace(/\s+/g, '') : ''}: ${apaVolume[3]}`;
    errors.push(`Volume and pages written APA-style ("${apaVolume[0].replace(/^,\s*/, '').trim()}"); Pechenik format is "${fixed}."`);
  } else if (!volume || !pages) {
    errors.push('Missing volume and/or page numbers (expected "Vol(Issue): Pages." or "Vol: Pages.").');
  } else if (
    !issue &&
    !(std.pechenik.allowMissingIssueForArticleNumberOrVolumeOnly !== false && isArticleNumber) &&
    !/\b(?:Science|Nature|Oecologia|eLife|Cell|Midwifery|Biology|BJOG)\b/i.test(journal) &&
    !/\bNeuropsychiatr(?:ic)?\.?\s+Dis(?:ease)?\.?\s+(?:and\s+)?Treat/i.test(journal) &&
    // Elsevier and Frontiers journals publish volumes without issue numbers
    !/^10\.(?:1016|3389)\//.test(doi || '')
  ) {
    errors.push(`Missing issue number in "${volume}: ${pages}" — include Vol(Issue): Pages when paginated by issue.`);
  }

  // Check active DOI link (distinguish jammed bare DOI vs missing DOI)
  // Any working link is fine: a DOI, or another link that opens the article. Only a missing link is charged here;
  // a link that doesn't open the article is found by Verify All.
  if (!doi && nonDoiUrls.length === 0) {
    errors.push('Missing link — end the entry with the article\'s DOI (https://doi.org/...) or another link that opens it.');
  } else if (!doi) {
    // a non-DOI link: accepted
  } else if (hasJammedDoi) {
    errors.push('Missing space before bare DOI — separate with a space and format as an active URL ("https://doi.org/...").');
  } else if (!hasActiveDoiLink) {
    errors.push('DOI is not formatted as an active URL (use "https://doi.org/..." instead of bare "doi:...").');
  }

  return {
    id: `ref-${idx + 1}`,
    index: idx,
    paragraphIndex: para.index,
    raw,
    authorBlock,
    firstAuthorLast,
    firstAuthorNorm: normalizeAuthorLast(firstAuthorLast),
    secondAuthorLast,
    secondAuthorNorm: secondAuthorLast ? normalizeAuthorLast(secondAuthorLast) : null,
    allAuthorSurnames: allSurnames,
    authorCount,
    year,
    title,
    journal: journal.replace(/\.$/, '').trim(),
    journalBlock,
    journalAbbrevStatus: journalCheck.status,
    journalUnabbreviatedMsg: journalCheck.status === 'unabbreviated' ? journalCheck.message : null,
    volume,
    issue,
    pages,
    doi,
    hasActiveDoiLink,
    hasJammedDoi,
    nonDoiUrls,
    isNonPeerReviewedUrl: Boolean(nonPeerDomain || isHtmlDatabase),
    // A non-DOI link the instructor may want to open to confirm it leads to the article
    otherLink: !doi && nonDoiUrls.length > 0 ? nonDoiUrls[0].replace(/[.,;)]+$/, '') : null,
    declaredType, // 'primary' | 'review' | 'unspecified'
    hasHangingIndent: para.hasHangingIndent,
    highlightColor: para.highlightColor,
    errors,
  };
}

// A reference entry starts with a surname (one or two words, any alphabet) followed by comma/period/space + initial(s):
// handles "Santaliz Casiano, A.", "Du, LJ.", "Gandhi. K.", and "Davio C."
const REF_SURNAME_PATTERN = String.raw`(?:(?:de|van|von|der|den|del|la|le|da|di|dos|du)\s+)*\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)?`;
const REF_ENTRY_START_REGEX = new RegExp(String.raw`^${REF_SURNAME_PATTERN}(?:[,.]\s*|\s+)\p{Lu}{1,3}\.`, 'u');
const REF_LEAD_SURNAME_REGEX = new RegExp(String.raw`^(${REF_SURNAME_PATTERN})[,.]\s*\p{Lu}`, 'u');

const BIB_TOP_HEADING_RE = /^(?:\d+\.?\s*)?(?:bibliography|literature\s+cited|references|works\s+cited|cited\s+literature|reference\s+list)\s*:?$/i;
const BIB_PRIMARY_SUBHEADING_RE = /^(?:primary(?:\s+research)?(?:\s+(?:articles?|papers?|sources?|studies|literature))?|research\s+(?:articles?|papers?|sources?|studies))\s*:?$/i;
const BIB_REVIEW_SUBHEADING_RE = /^(?:review\s+(?:articles?|papers?|sources?|studies|literature)|reviews?)\s*:?$/i;

// Fused subheading prefix (e.g., "Research Papers Smith, J. 2022...", "Research PapersDavio, C.", "Primary Research: Davio, C.", or "Review Papers: Jones, K. 2021...")
const BIB_FUSED_PRIMARY_PREFIX_RE = /^(?:(?:bibliography|literature\s+cited|references|works\s+cited)\s*[:.—-]?\s+)?(?:primary\s+research(?:\s+(?:articles?|papers?|sources?|studies|literature))?|primary\s+(?:articles?|papers?|sources?|studies|literature)|research\s+(?:articles?|papers?|sources?|studies))\s*[:.—-]?\s*(?=(?:\[\d{1,3}\]|\(\d{1,3}\)|\d{1,3}[.)]\s*)?\p{Lu}[\p{L}'’-]+(?:[,.]\s*|\s+)\p{Lu})/iu;
const BIB_FUSED_REVIEW_PREFIX_RE = /^(?:(?:bibliography|literature\s+cited|references|works\s+cited)\s*[:.—-]?\s+)?(?:review\s+(?:articles?|papers?|sources?|studies|literature)|reviews)\s*[:.—-]?\s*(?=(?:\[\d{1,3}\]|\(\d{1,3}\)|\d{1,3}[.)]\s*)?\p{Lu}[\p{L}'’-]+(?:[,.]\s*|\s+)\p{Lu})/iu;

// A list of how often each source is cited, placed after the references: "Times cited:" then
// "Smith (2023): 1" or "Lee et al. (2026): 2". These are notes, not references.
const CITATION_COUNT_HEADER_REGEX =
  /^(?:(?:number\s+of\s+)?times\s+(?:each\s+)?(?:article|source|reference|paper|study)s?\s+(?:was\s+|were\s+|is\s+)?cited|(?:number\s+of\s+)?citations?\s+(?:per|for\s+each|of\s+each)\s+(?:article|source|reference|paper))\b[^.]{0,40}:?$/i;
const CITATION_COUNT_LINE_REGEX = new RegExp(
  // "et al" may lose its spaces ("Smith etal.", or "Duet al." when read from a page picture)
  String.raw`^${REF_SURNAME_PATTERN}(?:\s+(?:and|&)\s+\p{Lu}[\p{L}'’-]+|\s*et\s*al\.?)?,?\s*\(?(?:19|20)\d{2}[a-z]?\)?\s*[:=–-]\s*\d{1,3}(?:\s*(?:times?|citations?))?\.?$`,
  'u',
);

// Approximate hue of the color names students use in a highlight legend ("primary in yellow, reviews in blue")
const LEGEND_COLOR_HUES = {
  red: 0, orange: 30, brown: 25, gold: 48, yellow: 55, lime: 90, green: 120, teal: 175, turquoise: 175, cyan: 185,
  aqua: 185, blue: 220, navy: 230, indigo: 255, lavender: 270, violet: 275, purple: 280, magenta: 300, pink: 330,
};
// Word's named highlight colors, as hex
const WORD_HIGHLIGHT_HEX = {
  yellow: 'ffff00', green: '00ff00', cyan: '00ffff', magenta: 'ff00ff', blue: '0000ff', red: 'ff0000',
  darkblue: '000080', darkcyan: '008080', darkgreen: '008000', darkmagenta: '800080', darkred: '800000', darkyellow: '808000',
};

// Hue (0–360) of a highlight color given as a Word color name or hex; null for grey, white, or black
function highlightHue(color) {
  const key = String(color || '').toLowerCase();
  const hex = WORD_HIGHLIGHT_HEX[key] || (/^[0-9a-f]{6}$/.test(key) ? key : null);
  if (!hex) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min < 0.1) return null;
  const d = max - min;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

const hueDistance = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/**
 * Reads a highlight legend such as "(Primary research highlighted yellow; reviews in blue)" or
 * "Primary articles are highlighted yellow and review articles blue". Returns { primary: hue, review: hue } or null.
 */
export function parseHighlightLegend(text) {
  const t = String(text || '').trim();
  if (t.length > 200 || !/highlight|colou?r|=|:/i.test(t) || /\b(?:19|20)\d{2}\b|doi/i.test(t)) return null;
  const colorPattern = new RegExp(`\\b(${Object.keys(LEGEND_COLOR_HUES).join('|')})\\b`, 'i');
  const legend = {};
  for (const clause of t.split(/[,;]|\band\b/i)) {
    const isPrimary = /\b(?:primary|research|original|empirical|experimental)\b/i.test(clause);
    const isReview = /\breviews?\b/i.test(clause);
    const color = clause.match(colorPattern);
    if (!color || isPrimary === isReview) continue;
    legend[isPrimary ? 'primary' : 'review'] = LEGEND_COLOR_HUES[color[1].toLowerCase()];
  }
  return legend.primary !== undefined && legend.review !== undefined && legend.primary !== legend.review ? legend : null;
}

// Titles and journals that mark a review article, used to tell which highlight color means "review"
const REVIEW_TITLE_REGEX = /\b(?:review|meta-analys[ie]s|overview|introduction\s+to)\b/i;
const REVIEW_JOURNAL_REGEX = /\b(?:Annu(?:al)?\.?\s+Rev|Rev(?:iews?)?\.?\s|Trends\b)/i;

/**
 * Parses and strictly lints the entire bibliography section.
 */
export function lintReferenceList(bibliographyParagraphs, config = null) {
  const std = resolveGradingStandard(config);
  const references = [];
  const listErrors = [];

  let currentDeclaredType = 'unspecified';
  let sawPrimaryHeading = false;
  let sawReviewHeading = false;
  const highlightColorsSeen = new Set();
  let highlightLegend = null;

  // Pre-merge any accidentally split bibliography continuation lines (e.g. from double-spaced PDFs)
  // while stripping standalone page numbers, per-entry notes, and fused subheadings.
  const normalizedBibParas = [];
  let numberedEntries = 0;
  for (const para of bibliographyParagraphs) {
    let trimmed = repairOcrDoiText(para.text.trim());
    if (!trimmed) continue;
    if (/^\d{1,3}$/.test(trimmed)) continue;
    // Per-entry notes such as "Citations: 7" are not part of the reference
    if (/^(?:citations?|times\s+cited|cited(?:\s+by)?)\s*[:=–-]?\s*\d{1,4}\.?$/i.test(trimmed)) continue;
    // Nor is a citation-count list after the references ("Times cited:" / "Smith (2023): 1")
    if (CITATION_COUNT_HEADER_REGEX.test(trimmed) || CITATION_COUNT_LINE_REGEX.test(trimmed)) continue;
    // A highlight legend is read for its colors; a whole-line note in parentheses is skipped
    const legend = parseHighlightLegend(trimmed);
    if (legend) {
      highlightLegend = legend;
      continue;
    }
    if (/^\(.*\)$/.test(trimmed) && !/\b(?:19|20)\d{2}\b|doi/i.test(trimmed)) continue;

    // Strip subheadings fused onto the start of an entry BEFORE parsing so they never glue onto author #1
    const fusedPrimary = trimmed.match(BIB_FUSED_PRIMARY_PREFIX_RE);
    if (fusedPrimary) {
      normalizedBibParas.push({ ...para, text: 'Primary Research Articles' });
      trimmed = trimmed.slice(fusedPrimary[0].length).trim();
    } else {
      const fusedReview = trimmed.match(BIB_FUSED_REVIEW_PREFIX_RE);
      if (fusedReview) {
        normalizedBibParas.push({ ...para, text: 'Review Articles' });
        trimmed = trimmed.slice(fusedReview[0].length).trim();
      }
    }

    const isBibHeading = BIB_TOP_HEADING_RE.test(trimmed);
    const isSubHeading =
      trimmed.length <= 70 &&
      (BIB_PRIMARY_SUBHEADING_RE.test(trimmed) || BIB_REVIEW_SUBHEADING_RE.test(trimmed));

    if (isBibHeading || isSubHeading) {
      normalizedBibParas.push({ ...para, text: trimmed });
      continue;
    }

    // Numbered entries ("1. Ashton, L., …"): read the entry without its number, and flag the numbering once
    const enumMatch = trimmed.match(/^(?:\[\d{1,3}\]|\(\d{1,3}\)|\d{1,3}[.)])\s*(?=\p{Lu})/u);
    const isNumberedEntry = Boolean(enumMatch && REF_ENTRY_START_REGEX.test(trimmed.slice(enumMatch[0].length)));
    if (isNumberedEntry) {
      trimmed = trimmed.slice(enumMatch[0].length);
      numberedEntries += 1;
    }

    const looksLikeNewEntry =
      REF_ENTRY_START_REGEX.test(trimmed) ||
      /^\p{Lu}[\p{L}'’-]+,\s+\p{Lu}\p{Ll}+/u.test(trimmed) ||
      /^\[[A-Z]{2,10}\]/.test(trimmed) ||
      /^[A-Z][A-Za-z0-9\-]+\.\s+(?:19|20)\d{2}\b/.test(trimmed);

    const prev = normalizedBibParas[normalizedBibParas.length - 1];
    const prevText = prev ? prev.text.trim() : '';
    const prevIsHeading =
      prev &&
      (BIB_TOP_HEADING_RE.test(prevText) ||
        (prevText.length <= 70 && (BIB_PRIMARY_SUBHEADING_RE.test(prevText) || BIB_REVIEW_SUBHEADING_RE.test(prevText))));

    // A line that opens with authors and their year ("Lee, A., Kim, B. 2024. Title…") starts an entry once the
    // previous entry has its own year, even when page reading damaged how that entry ended
    const startsWithAuthorsAndYear = /^\p{Lu}[\p{L}'’-]+,\s+[\s\S]{0,400}?\p{Lu}\.\s*(?:19|20)\d{2}[a-z]?\.(?:\s|$)/u.test(trimmed);
    const prevHasOwnYear = /(?:^|[\s.,])(?:19|20)\d{2}[a-z]?\.\s/.test(`${prevText} `);
    const prevLooksComplete =
      (startsWithAuthorsAndYear && prevHasOwnYear) ||
      !prev ||
      prevIsHeading ||
      (/\b(?:19|20)\d{2}\b/.test(prev.text) &&
        !/,\s*$/.test(prevText) &&
        /(?:https?:\/\/|doi\.org|doi:|10\.\d{4,9}\/\S+$|:\s*[A-Za-z0-9\-–]+\.?$|\.\s*$)/i.test(prevText));

    // A new number ("9. Su, L., …") always starts a new entry
    if (prev && !prevIsHeading && !isNumberedEntry && (!looksLikeNewEntry || !prevLooksComplete)) {
      prev.text = `${prevText} ${trimmed}`;
    } else {
      normalizedBibParas.push({ ...para, text: trimmed });
    }
  }

  for (const para of normalizedBibParas) {
    const trimmed = para.text.trim();
    if (!trimmed) continue;

    // Skip top Bibliography heading
    if (BIB_TOP_HEADING_RE.test(trimmed)) {
      continue;
    }

    // Detect Primary vs. Review subheadings ("Research Papers", "Review Papers", "Primary Research Articles", etc.)
    if (trimmed.length <= 70 && BIB_PRIMARY_SUBHEADING_RE.test(trimmed)) {
      currentDeclaredType = 'primary';
      sawPrimaryHeading = true;
      continue;
    }
    if (trimmed.length <= 70 && BIB_REVIEW_SUBHEADING_RE.test(trimmed)) {
      currentDeclaredType = 'review';
      sawReviewHeading = true;
      continue;
    }

    // Also allow inline tags like "[Primary]" or "[Review]"
    let entryType = currentDeclaredType;
    if (/\[primary(?:\s+research)?\]|\(primary(?:\s+research)?\)/i.test(trimmed)) {
      entryType = 'primary';
    } else if (/\[review(?:\s+article)?\]|\(review(?:\s+article)?\)/i.test(trimmed)) {
      entryType = 'review';
    }

    if (para.highlightColor) {
      highlightColorsSeen.add(para.highlightColor);
    }

    const parsed = parseSingleReferenceEntry(para, references.length, entryType, std);
    references.push(parsed);
  }

  // Journal abbreviation consistency check:
  // Waive unabbreviated multi-word journal titles (0 pts) if consistent (all full names OR all abbreviated)
  // when waivers.unabbreviatedMultiWordJournalsIfConsistent is active.
  const hasAbbrevMulti = references.some((r) => r.journalAbbrevStatus === 'abbreviated');
  const hasFullMulti = references.some((r) => r.journalAbbrevStatus === 'unabbreviated');
  const waiveConsistentFullJournals = std.waivers.unabbreviatedMultiWordJournalsIfConsistent !== false;
  const consistentFullJournalsWaived = waiveConsistentFullJournals && hasFullMulti && !hasAbbrevMulti;
  if (hasFullMulti && (hasAbbrevMulti || !waiveConsistentFullJournals)) {
    for (const ref of references) {
      if (ref.journalUnabbreviatedMsg) {
        ref.errors.push(ref.journalUnabbreviatedMsg);
      }
    }
  }

  // Flag duplicate DOIs across bibliography entries (strong indicator of a duplicate or misattributed entry).
  const doiOwners = new Map();
  const duplicateReferences = [];
  const refTag = (r) => `${r.firstAuthorLast || 'Entry ' + (r.index + 1)} (${r.year || 'n.d.'})`;
  for (const ref of references) {
    ref.isDuplicateDoi = false;
    ref.duplicateDoiNote = null;
  }
  for (const ref of references) {
    if (!ref.doi) continue;
    const normDoi = ref.doi.toLowerCase();
    if (doiOwners.has(normDoi)) {
      const firstRef = doiOwners.get(normDoi);
      ref.isDuplicateDoi = true;
      ref.duplicateOfRefId = firstRef.id;
      ref.duplicateOfLabel = refTag(firstRef);
      duplicateReferences.push(ref);
      const note = (other) =>
        `Same DOI (${ref.doi}) as "${refTag(other)}" — only one of these two entries can match it. Open the DOI and fix or remove the entry whose authors, year, or volume don't match.`;
      firstRef.duplicateDoiNote = note(ref);
      ref.duplicateDoiNote = note(firstRef);
      listErrors.push({
        type: 'reference_list',
        rule: 'duplicate_doi',
        severity: 'high',
        refId: ref.id,
        paragraphIndex: ref.paragraphIndex,
        refLabel: `${refTag(firstRef)} / ${refTag(ref)}`,
        message: `"${refTag(firstRef)}" and "${refTag(ref)}" share the same DOI (${ref.doi}) — one of them is duplicated or misattributed.`,
        suggestedCorrection:
          'Open the DOI, keep the entry whose authors, year, and volume match it, and fix or remove the other.',
      });
    } else {
      doiOwners.set(normDoi, ref);
    }
  }

  if (numberedEntries >= 2) {
    listErrors.push({
      type: 'reference_list',
      rule: 'numbered_entries',
      severity: 'moderate',
      message: 'Bibliography entries are numbered; Pechenik Literature Cited is an unnumbered list in alphabetical order.',
      suggestedCorrection: 'Remove the numbers and keep the entries in alphabetical order by first author.',
    });
  }

  // A legend ("primary in yellow, reviews in blue") says which color is which: each color takes the closer hue
  let highlightTypesUnresolved = false;
  const colorHues = [...highlightColorsSeen].map((c) => [c, highlightHue(c)]).filter(([, h]) => h !== null);
  if (highlightLegend && colorHues.length > 0 && references.every((r) => r.declaredType === 'unspecified')) {
    const typeOfColor = Object.fromEntries(
      colorHues.map(([c, h]) => [
        c,
        hueDistance(h, highlightLegend.primary) <= hueDistance(h, highlightLegend.review) ? 'primary' : 'review',
      ]),
    );
    for (const r of references) {
      if (!typeOfColor[r.highlightColor]) continue;
      r.declaredType = typeOfColor[r.highlightColor];
      r.typeFromHighlight = true;
    }
  // Two highlight colors and no headings or labels: the color whose entries look like reviews means "review"
  } else if (highlightColorsSeen.size === 2 && references.every((r) => r.declaredType === 'unspecified')) {
    const reviewShare = {};
    for (const color of highlightColorsSeen) {
      const group = references.filter((r) => r.highlightColor === color);
      const reviews = group.filter((r) => REVIEW_TITLE_REGEX.test(r.title || '') || REVIEW_JOURNAL_REGEX.test(`${r.journal || ''} `));
      reviewShare[color] = group.length > 0 ? reviews.length / group.length : 0;
    }
    const [a, b] = [...highlightColorsSeen];
    if (reviewShare[a] !== reviewShare[b]) {
      const reviewColor = reviewShare[a] > reviewShare[b] ? a : b;
      for (const r of references) {
        if (!r.highlightColor) continue;
        r.declaredType = r.highlightColor === reviewColor ? 'review' : 'primary';
        r.typeFromHighlight = true;
      }
    } else {
      highlightTypesUnresolved = true;
    }
  } else if (highlightColorsSeen.size > 2) {
    highlightTypesUnresolved = references.every((r) => r.declaredType === 'unspecified');
  }

  // Check Primary vs. Review article distinction (waived to 0 pts comment-only tip under locked BIOS 200 standard)
  const hasExplicitTypeDistinction =
    (sawPrimaryHeading && sawReviewHeading) ||
    (references.some((r) => r.declaredType === 'primary') && references.some((r) => r.declaredType === 'review')) ||
    highlightColorsSeen.size >= 2;

  const waivePrimaryReviewTagging = std.waivers.primaryVsReviewTagging !== false;
  if (references.length > 0 && !hasExplicitTypeDistinction) {
    listErrors.push({
      type: 'reference_list',
      rule: 'article_type_distinction',
      severity: waivePrimaryReviewTagging ? 'tip' : 'moderate',
      waived: waivePrimaryReviewTagging,
      message: waivePrimaryReviewTagging
        ? 'Tip (0 pts): Consider distinguishing Primary Research Articles from Review Articles using headings, labels, or highlight colors.'
        : 'Primary Research Articles and Review Articles are not distinguished in the bibliography.',
    });
  }

  // Bibliography 6c: Hanging indents (tracked separately from 6b formatting so it maps cleanly to 6c)
  const missingHangingRefs = references.filter((r) => r.hasHangingIndent === false);
  for (const ref of missingHangingRefs) {
    listErrors.push({
      type: 'reference_list',
      rule: 'hanging_indent',
      severity: 'moderate',
      refId: ref.id,
      paragraphIndex: ref.paragraphIndex,
      refLabel: refTag(ref),
      message: 'Missing hanging indent on reference entry (wrapped lines should be indented under the first line).',
      suggestedCorrection: 'Apply a 0.5-inch hanging indent to every bibliography entry.',
    });
  }

  // Bibliography 6c: Alphabetization (within each declared group if grouped by headings, otherwise globally)
  const checkAlphabeticalGroup = (groupRefs, groupLabel) => {
    for (let i = 1; i < groupRefs.length; i += 1) {
      const prev = groupRefs[i - 1];
      const curr = groupRefs[i];
      if (prev.firstAuthorNorm && curr.firstAuthorNorm && curr.firstAuthorNorm.localeCompare(prev.firstAuthorNorm) < 0) {
        const msg = `Not alphabetized${groupLabel ? ` (${groupLabel})` : ''}: "${curr.firstAuthorLast}" appears after "${prev.firstAuthorLast}".`;
        listErrors.push({
          type: 'reference_list',
          rule: 'alphabetization',
          severity: 'moderate',
          refId: curr.id,
          paragraphIndex: curr.paragraphIndex,
          refLabel: refTag(curr),
          message: msg,
        });
      }
    }
  };

  if (sawPrimaryHeading || sawReviewHeading) {
    checkAlphabeticalGroup(references.filter((r) => r.declaredType === 'primary'), 'Primary Research');
    checkAlphabeticalGroup(references.filter((r) => r.declaredType === 'review'), 'Review Articles');
  } else {
    checkAlphabeticalGroup(references, '');
  }

  // Aggregate per-reference 6b formatting errors
  const allRefErrors = [];
  for (const ref of references) {
    for (const msg of ref.errors) {
      allRefErrors.push({
        type: 'reference',
        rule: 'pechenik_reference',
        severity: /non-peer-reviewed|database|duplicate doi/i.test(msg) ? 'high' : 'moderate',
        refId: ref.id,
        paragraphIndex: ref.paragraphIndex,
        refLabel: `${ref.firstAuthorLast || 'Entry ' + (ref.index + 1)} (${ref.year || 'n.d.'})`,
        message: msg,
      });
    }
  }

  return {
    references,
    duplicateReferences,
    hasExplicitTypeDistinction,
    usedSeparateHeadings: sawPrimaryHeading || sawReviewHeading,
    usedHighlightDistinction: highlightColorsSeen.size >= 2,
    highlightTypesUnresolved,
    consistentFullJournalsWaived,
    hasMissingHangingIndents: missingHangingRefs.length > 0,
    hasAlphabetizationErrors: listErrors.some((e) => e.rule === 'alphabetization'),
    listErrors,
    allRefErrors: [...listErrors, ...allRefErrors],
  };
}

/**
 * Biological Naming Checker (Biola Pechenik QuickGuide p. 3):
 * 1. Flag capitalized species epithets ("Vibrio Harveyi", "Escherichia Coli") -> binomial nomenclature error (-0.5).
 * 2. Flag unnecessarily capitalized common names mid-sentence (excluding proper nouns like "California sea lion").
 * 3. When .docx XML italic run data is present, flag un-italicized Latin binomials (Genus species / G. species).
 */
export function checkBiologicalNaming(manuscriptParagraphs, paragraphSections) {
  const errors = [];

  for (const para of manuscriptParagraphs) {
    const section = paragraphSections[para.index] || 'body';
    if (section === 'header') continue;

    // 1. Capitalized species epithets (e.g., "Vibrio Harveyi", "Escherichia Coli")
    for (const ep of findCapitalizedSpeciesEpithets(para.text)) {
      errors.push({
        type: 'bio_naming',
        rule: 'capitalized_species_epithet',
        severity: 'moderate',
        paragraphIndex: para.index,
        section,
        term: ep.term,
        correction: ep.correction,
        message: `Species epithet in "${ep.term}" should be lowercase ("${ep.correction}").`,
      });
    }

    // 2. Mid-sentence capitalized common names
    for (const species of COMMON_SPECIES_NAMES) {
      const words = species.split(' ');
      const capPattern = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('\\s+');
      const re = new RegExp(`(?<=[^.!?\\n]\\s)(?:([A-Z][a-z'’]+)\\s+)?(${capPattern})\\b`, 'g');
      let match;
      while ((match = re.exec(para.text)) !== null) {
        const prefix = match[1] ? match[1].toLowerCase() : '';
        if (prefix && PROPER_NOUN_COMMON_PREFIXES.has(prefix)) continue;
        if (para.text.length < 75 && !para.text.endsWith('.')) continue;

        errors.push({
          type: 'bio_naming',
          rule: 'capitalized_common_name',
          severity: 'low',
          paragraphIndex: para.index,
          section,
          term: match[2],
          message: `Common species name "${match[2]}" is capitalized mid-sentence; Pechenik requires lowercase common names unless starting a sentence or containing a proper noun (e.g., "California sea lion").`,
        });
      }
    }

    // 3. Un-italicized Latin binomials (when italicSpans from .docx XML or sample metadata is available)
    if (Array.isArray(para.italicSpans)) {
      const italicizedText = para.italicSpans.map((s) => s.text.toLowerCase()).join(' | ');
      const binomialRegex = /\b([A-Z][a-z]{2,18}|[A-Z]\.)\s+([a-z]{3,20})\b/g;
      let bMatch;
      const seenInPara = new Set();

      while ((bMatch = binomialRegex.exec(para.text)) !== null) {
        const genus = bMatch[1];
        const epithet = bMatch[2];
        const fullBinomial = `${genus} ${epithet}`;

        const isKnownFullGenus = KNOWN_LATIN_GENERA.has(genus);
        const isAbbrevBinomial = /^[A-Z]\.$/.test(genus) && /^(?:coli|harveyi|musculus|sapiens|melanogaster|elegans|cerevisiae|rubra|reticulata|leonina|rhamnosus|longum|muciniphila|butyricum|hominis|aeruginosa|aureus|pylori|subtilis|thaliana)$/i.test(epithet);

        if (!isKnownFullGenus && !isAbbrevBinomial) continue;
        if (seenInPara.has(fullBinomial.toLowerCase())) continue;
        seenInPara.add(fullBinomial.toLowerCase());

        const isItalicized = italicizedText.includes(fullBinomial.toLowerCase());
        if (!isItalicized) {
          errors.push({
            type: 'bio_naming',
            rule: 'unitalicized_binomial',
            severity: 'moderate',
            paragraphIndex: para.index,
            section,
            term: fullBinomial,
            message: `Latin binomial "${fullBinomial}" is not italicized — Pechenik requires genus and species names to be written in italics (*${fullBinomial}*).`,
          });
        }
      }
    }
  }

  return errors;
}

/**
 * Bidirectional Citation Cross-Check with anti-double-penalty pair tracking:
 * - Exact matches increment refUsageCounts
 * - Same-author year mismatches -> yearMismatchPairs (NEVER double-counted as unused ref, orphan, or missing source!)
 * - Fuzzy surname typos (edit distance <= 2) -> authorTypoPairs (charged once under misspelled author surname!)
 * - Remaining unmatched references -> trulyUnusedReferences
 * - Remaining unmatched citations -> trulyOrphanCitations
 */
export function crossCheckCitations(citations, references) {
  const refUsageCounts = {};
  for (const ref of references) {
    refUsageCounts[ref.id] = 0;
  }

  const orphanCitations = [];
  const matchedPairs = [];

  for (const cit of citations) {
    const candidates = references.filter((ref) => {
      if (!ref.firstAuthorNorm || !cit.firstAuthorNorm) return false;
      const authorMatch =
        ref.firstAuthorNorm === cit.firstAuthorNorm ||
        ref.firstAuthorNorm.startsWith(cit.firstAuthorNorm) ||
        cit.firstAuthorNorm.startsWith(ref.firstAuthorNorm);
      if (!authorMatch) return false;

      if (cit.year && ref.year && cit.year !== ref.year) return false;

      if (cit.secondAuthorNorm && ref.secondAuthorNorm) {
        if (
          ref.secondAuthorNorm !== cit.secondAuthorNorm &&
          !ref.authorBlock.toLowerCase().includes(cit.secondAuthorNorm)
        ) {
          return false;
        }
      }

      return true;
    });

    if (candidates.length > 0) {
      const matched = candidates[0];
      cit.matchedRefId = matched.id;
      refUsageCounts[matched.id] = (refUsageCounts[matched.id] || 0) + 1;
      matchedPairs.push({ citationId: cit.id, refId: matched.id });
    } else {
      orphanCitations.push(cit);
    }
  }

  const unusedReferences = references.filter((ref) => (refUsageCounts[ref.id] || 0) === 0);

  // Identify year-mismatch pairs and fuzzy surname-typo pairs so downstream scoring never double-penalizes
  const yearMismatchPairs = [];
  const authorTypoPairs = [];
  const pairedCiteIds = new Set();
  const pairedRefIds = new Set();

  for (const cit of orphanCitations) {
    if (!cit.firstAuthorNorm) continue;
    // 1. Same author surname, different year (check against any reference, preferring unused ones)
    const yearMatchRef =
      unusedReferences.find((r) => r.firstAuthorNorm === cit.firstAuthorNorm && cit.year && r.year && cit.year !== r.year) ||
      references.find((r) => r.firstAuthorNorm === cit.firstAuthorNorm && cit.year && r.year && cit.year !== r.year);
    if (yearMatchRef) {
      yearMismatchPairs.push({ citation: cit, reference: yearMatchRef });
      pairedCiteIds.add(cit.id);
      pairedRefIds.add(yearMatchRef.id);
      continue;
    }

    // 2. Same lead author + same year with a misspelled/corrupted second author
    if (cit.secondAuthorNorm) {
      const coauthorMatchRef =
        unusedReferences.find(
          (r) =>
            r.firstAuthorNorm === cit.firstAuthorNorm &&
            (!cit.year || !r.year || cit.year === r.year) &&
            r.secondAuthorNorm &&
            editDistanceLinter(cit.secondAuthorNorm, r.secondAuthorNorm) <= 2,
        ) ||
        references.find(
          (r) =>
            r.firstAuthorNorm === cit.firstAuthorNorm &&
            (!cit.year || !r.year || cit.year === r.year) &&
            r.secondAuthorNorm &&
            editDistanceLinter(cit.secondAuthorNorm, r.secondAuthorNorm) <= 2,
        );
      if (coauthorMatchRef) {
        authorTypoPairs.push({ citation: cit, reference: coauthorMatchRef });
        pairedCiteIds.add(cit.id);
        pairedRefIds.add(coauthorMatchRef.id);
        continue;
      }
    }

    // 3. Fuzzy lead surname match (1–2 edits away, same year or missing year)
    if (cit.firstAuthorNorm.length >= 4) {
      const typoRef =
        unusedReferences.find(
          (r) =>
            r.firstAuthorNorm &&
            r.firstAuthorNorm.length >= 4 &&
            r.firstAuthorNorm !== cit.firstAuthorNorm &&
            (!cit.year || !r.year || cit.year === r.year) &&
            editDistanceLinter(cit.firstAuthorNorm, r.firstAuthorNorm) <= 2,
        ) ||
        references.find(
          (r) =>
            r.firstAuthorNorm &&
            r.firstAuthorNorm.length >= 4 &&
            r.firstAuthorNorm !== cit.firstAuthorNorm &&
            (!cit.year || !r.year || cit.year === r.year) &&
            editDistanceLinter(cit.firstAuthorNorm, r.firstAuthorNorm) <= 2,
        );
      if (typoRef) {
        authorTypoPairs.push({ citation: cit, reference: typoRef });
        pairedCiteIds.add(cit.id);
        pairedRefIds.add(typoRef.id);
        continue;
      }
    }

    // 4. Both slips at once: surname one letter off AND year one off ("Davies 2020" for "Davis … 2021"), matched only
    // to an otherwise uncited entry with no other candidate: one source with two errors, not a missing + an unused one
    if (cit.firstAuthorNorm.length >= 4 && cit.year) {
      const both = unusedReferences.filter(
        (r) =>
          !pairedRefIds.has(r.id) &&
          r.firstAuthorNorm &&
          r.firstAuthorNorm.length >= 4 &&
          r.firstAuthorNorm !== cit.firstAuthorNorm &&
          r.year &&
          Math.abs(r.year - cit.year) === 1 &&
          editDistanceLinter(cit.firstAuthorNorm, r.firstAuthorNorm) === 1,
      );
      if (both.length === 1) {
        authorTypoPairs.push({ citation: cit, reference: both[0] });
        yearMismatchPairs.push({ citation: cit, reference: both[0] });
        pairedCiteIds.add(cit.id);
        pairedRefIds.add(both[0].id);
      }
    }
  }

  const trulyUnusedReferences = unusedReferences.filter((r) => !pairedRefIds.has(r.id));
  const trulyOrphanCitations = orphanCitations.filter((c) => !pairedCiteIds.has(c.id));

  return {
    matchedPairs,
    refUsageCounts,
    unusedReferences,
    orphanCitations,
    yearMismatchPairs,
    authorTypoPairs,
    pairedRefIds: [...pairedRefIds],
    trulyUnusedReferences,
    trulyOrphanCitations,
  };
}

// How a matched reference should be cited: "Straw and Stanley (2025)" or "(Atieh et al., 2024)"
function pechenikCitationFor(ref, style) {
  const names =
    ref.authorCount >= 3
      ? `${ref.firstAuthorLast} et al.`
      : ref.authorCount === 2 && ref.secondAuthorLast
        ? `${ref.firstAuthorLast} and ${ref.secondAuthorLast}`
        : ref.firstAuthorLast;
  return style === 'narrative' ? `${names} (${ref.year})` : `(${names}, ${ref.year})`;
}

export function runLayer2Analysis(layer1Result, config = null) {
  const { split, sectionCheck } = layer1Result;
  const refList = lintReferenceList(split.bibliographyParagraphs, config);
  const knownAuthorNorms = new Set(refList.references.map((r) => r.firstAuthorNorm).filter(Boolean));
  const inText = lintInTextCitations(split.manuscriptParagraphs, sectionCheck.paragraphSections, knownAuthorNorms);
  const bioNamingErrors = checkBiologicalNaming(split.manuscriptParagraphs, sectionCheck.paragraphSections);
  const crossCheck = crossCheckCitations(inText.citations, refList.references);

  // Once a citation is matched, spell out the exact fix ("Straw and Stanley (2025)", "(Atieh et al., 2024)")
  const refsById = new Map(refList.references.map((r) => [r.id, r]));
  for (const cit of inText.citations) {
    const ref = cit.fix && refsById.get(cit.matchedRefId);
    if (!ref || !ref.firstAuthorLast || !ref.year) continue;
    const correct = pechenikCitationFor(ref, cit.style);
    cit.fix.error.suggestedCorrection = correct;
    cit.fix.error.message =
      cit.fix.kind === 'initials'
        ? `Drop the initials in "${cit.fix.original}"; write "${correct}".`
        : `Missing publication year in "${cit.fix.original}"; write "${correct}".`;
    cit.errors = [cit.fix.error.message];
  }

  return {
    citations: inText.citations,
    inTextErrors: inText.errors,
    clumpedParagraphs: inText.clumpedParagraphs,
    references: refList.references,
    duplicateReferences: refList.duplicateReferences || [],
    referenceListErrors: refList.allRefErrors,
    hasExplicitTypeDistinction: refList.hasExplicitTypeDistinction,
    highlightTypesUnresolved: refList.highlightTypesUnresolved,
    consistentFullJournalsWaived: refList.consistentFullJournalsWaived,
    hasMissingHangingIndents: refList.hasMissingHangingIndents,
    hasAlphabetizationErrors: refList.hasAlphabetizationErrors,
    bioNamingErrors,
    crossCheck,
    totalPechenikErrors:
      inText.errors.length +
      refList.allRefErrors.filter((e) => !e.waived).length +
      bioNamingErrors.filter((e) => e.rule !== 'capitalized_common_name').length,
  };
}
