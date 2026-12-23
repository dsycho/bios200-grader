/**
 * Content checks a reader can confirm at a glance, run without AI:
 *  - Introduction Paragraph 3 asks a review question (rubric: "Clear review question")
 *  - Discussion Paragraph 3 proposes a concrete future study, not only "more research is needed"
 *  - the Body describes primary studies with their details (sample, dose or duration, model, numbers)
 * Each returns null when the paper meets it, or a finding with the sub-criterion row it costs.
 */

// Splits into sentences without breaking at "et al.", "e.g.", "i.e.", "vs." or initials; each piece keeps its
// length, so a citation's offset still finds its sentence
const ABBREV_RE = /\b(?:et al|e\.g|i\.e|vs|approx|ca|cf|spp|sp|Fig|Dr|[A-Z])\./g;
const sentencesOf = (text) =>
  (String(text || '').replace(ABBREV_RE, (m) => `${m.slice(0, -1)}\u2024`).match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) || []).map((x) =>
    x.replace(/\u2024/g, '.'),
  );

const sectionParagraphs = (layer1, sectionId) => {
  const sections = layer1?.sectionCheck?.paragraphSections || {};
  return (layer1?.split?.manuscriptParagraphs || []).filter((p) => !p.isHeading && sections[p.index] === sectionId);
};

const QUESTION_WORDS_RE = /\b(?:review|research|central|guiding|key|main)\s+question\b|\b(?:asks?|asking|address(?:es)?|explores?)\s+(?:whether|how|what|why|which|to what extent)\b[^.]*\?/i;

export function checkReviewQuestion(layer1) {
  const intro = sectionParagraphs(layer1, 'introduction');
  if (intro.length === 0) return null;
  const text = intro.map((p) => p.text).join(' ');
  if (/\?/.test(text) || QUESTION_WORDS_RE.test(text)) return null;
  const last = intro[intro.length - 1];
  const focus = sentencesOf(last.text).find((s) => /\b(?:this|the|our)\s+(?:review|paper)\b/i.test(s));
  return {
    sectionId: 'introduction',
    criterionId: 'intro_p3',
    category: 'Paragraph 3: no review question',
    points: 1,
    explanation: `No review question in the Introduction${focus ? `: Paragraph ${last.index + 1} states the focus ("${focus.trim().slice(0, 90)}${focus.trim().length > 90 ? '…' : ''}") but never asks the question the review answers` : ''}. Add one, e.g. "How does … affect …?"`,
  };
}

const FUTURE_RE =
  /\b(?:future\s+(?:research|researchers|investigators|scientists|studies|study|work|experiments?|investigations?|trials?)|further\s+(?:research|studies|study|investigation|work)|more\s+(?:research|studies)|additional\s+(?:research|studies)|(?:researchers|scientists|studies)\s+should|should\s+(?:be\s+)?(?:investigat|examin|stud|explor|test|focus|compar|look|conduct|design|run|perform)|next\s+step)/i;
// The parts of a concrete study design a future-research proposal can name
const DESIGN_PARTS = {
  model:
    /\b(?:mice|mouse|rats?|zebrafish|fish|larvae|embryos|pigs?|cattle|cows?|bees?|plants?|seedlings|bacteria\w*|strains?|species|cells?|tissues?|organoids|oocytes|participants|patients|volunteers|women|men|mothers|infants|children|adolescents|adults|cohorts?|populations?|humans?|in\s+vivo|in\s+vitro|field\s+(?:sites|plots|trials))\b/i,
  exposure:
    /\b(?:expos\w*|doses?|dosage|dose[- ]response|concentrations?|treat\w*|administer\w*|supplement\w*|fed|diets?|interventions?|under\s+[\w-]+(?:\s+[\w-]+)?\s+conditions)\b/i,
  measure:
    /\b(?:measur\w*|track\w*|quantif\w*|assess\w*|levels?\s+of|expression|proliferation|immune\s+responses?|biomarkers?|markers|survival|mortality|hormone\s+levels|scores?|outcomes?|rates?\s+of|sequenc\w*)\b/i,
  comparison:
    /\b(?:compar\w*|control\s+groups?|controls|placebo|versus|vs\.?|randomi[sz]ed|trials?|longitudinal|follow[- ]?ups?|over\s+(?:\d+|several|multiple|many|longer)\s+(?:days|weeks|months|years|generations|time\s+periods)|with\s+and\s+without|\d+[- ](?:day|week|month|year))\b/i,
};
const designPartsIn = (text) => Object.keys(DESIGN_PARTS).filter((k) => DESIGN_PARTS[k].test(text));
const isConcreteDesign = (text) => {
  const parts = designPartsIn(text);
  return parts.length >= 3 || (parts.length >= 2 && parts.includes('comparison'));
};

export function checkFutureStudy(layer1) {
  const disc = sectionParagraphs(layer1, 'discussion');
  if (disc.length === 0) return null;
  const sentences = disc.flatMap((p) => sentencesOf(p.text).map((s) => ({ s: s.trim(), para: p.index })));
  const future = sentences.map((x, i) => ({ ...x, i })).filter((x) => FUTURE_RE.test(x.s));
  // A future study counts as concrete when it (with the sentence after it) names 3 design parts, or 2 with a comparison
  if (future.some((f) => isConcreteDesign(`${f.s} ${sentences[f.i + 1]?.s || ''}`))) return null;
  const example = future[0];
  return {
    sectionId: 'discussion',
    criterionId: 'disc_p3',
    category: 'Paragraph 3: future study not concrete',
    points: 1,
    explanation: example
      ? `Future work stays general (Paragraph ${example.para + 1}: "${example.s.slice(0, 100)}${example.s.length > 100 ? '…' : ''}"). Name a concrete study: model or participants, exposure or dose and duration, what is measured, and the comparison or control group.`
      : 'No concrete future study proposed. Name one: model or participants, exposure or dose and duration, what is measured, and the comparison or control group.',
  };
}

// A number with a unit or count noun, a sample size, or a statistic
const STUDY_DETAIL_RE =
  /\b\d[\d.,]*\s*(?:%|percent|participants?|patients?|people|individuals|women|men|mothers|infants|adults|children|adolescents|subjects|students|volunteers|mice|rats|fish|zebrafish|pigs?|cows?|cattle|hens|chickens|animals|plants|trees|cells?|samples?|strains?|species|sites?|plots|days?|weeks?|months?|years?|hours?|h|min|minutes?|mg|g|kg|ml|mL|l|L|µg|μg|ug|ng|nM|µM|μM|mM|M|ppm|ppb|°C|°|times|fold|doses?|groups?|generations)(?![A-Za-z])|\bn\s*=\s*\d|\bp\s*[<=>≤]\s*0?\.\d/i;
// Or: names the study model AND what the researchers did to it
const STUDY_MODEL_RE =
  /\b(?:mice|mouse|rats?|zebrafish|larvae|embryos|fish|carp|pigs?|piglets|cows?|cattle|bovine|porcine|murine|hens|chickens|primates|monkeys|participants|patients|volunteers|women|men|infants|children|adolescents|adults|cohort|cell lines?|cultured|cultures|organoids|oocytes|germ-free|transgenic|knock-?out|in vitro|in vivo)\b/i;
const STUDY_METHOD_RE =
  /\b(?:fed|feeding|treated|treating|exposed|exposing|administer\w*|inject\w*|supplement\w*|randomi[sz]ed|assigned|measured|sequenc\w*|depleted|re-derived|knocked|incubated|dosed|gavaged|surveyed|recruited|followed|tracked|sampled|assayed|stained|genotyped|cultured)\b/i;
const hasStudyDetail = (text) => STUDY_DETAIL_RE.test(text) || (STUDY_MODEL_RE.test(text) && STUDY_METHOD_RE.test(text));

export function checkPrimaryStudyDetail(layer1, layer2) {
  const refs = new Map((layer2?.references || []).map((r) => [r.id, r]));
  const cross = layer2?.crossCheck || {};
  const refOf = new Map((cross.matchedPairs || []).map((p) => [p.citationId, p.refId]));
  for (const p of [...(cross.yearMismatchPairs || []), ...(cross.authorTypoPairs || [])]) {
    if (p?.citation?.id && p?.reference?.id) refOf.set(p.citation.id, p.reference.id);
  }
  const sections = layer1?.sectionCheck?.paragraphSections || {};
  const paraByIndex = new Map((layer1?.split?.manuscriptParagraphs || []).map((p) => [p.index, p]));

  const cited = new Set();
  const detailed = new Set();
  for (const c of layer2?.citations || []) {
    if (sections[c.paragraphIndex] !== 'body') continue;
    const ref = refs.get(refOf.get(c.id));
    if (!ref || ref.declaredType === 'review') continue;
    cited.add(ref.id);
    const sents = sentencesOf(paraByIndex.get(c.paragraphIndex)?.text);
    let pos = 0;
    let at = sents.length - 1;
    for (let i = 0; i < sents.length; i += 1) {
      if (pos + sents[i].length > (c.startOffset ?? 0)) {
        at = i;
        break;
      }
      pos += sents[i].length;
    }
    // The citing sentence, the two before it, and the one after
    if (hasStudyDetail(sents.slice(Math.max(0, at - 2), at + 2).join(' '))) detailed.add(ref.id);
  }
  const needed = 2;
  if (cited.size < needed || detailed.size >= needed) return null;
  return {
    sectionId: 'body',
    criterionId: 'body_evidence',
    category: 'Paragraphs B: primary-study detail',
    points: 1,
    explanation: `${detailed.size === 0 ? 'None' : `Only ${detailed.size}`} of the ${cited.size} primary studies cited in the Body ${detailed.size === 1 ? 'is' : 'are'} described with study details. For at least 2 primary articles per theme, say what was done to which model (organism or participants, sample size), the dose or duration, and the key result with its numbers (Study → Result → Meaning).`,
  };
}

// Text outside quotation marks (a quoted source or Scripture is not the student's own claim)
const withoutQuotes = (text) => String(text || '').replace(/[“"][^”"]*[”"]/g, ' ');
const VOICE_ROW = { abstract: 'abs_voice', introduction: 'intro_voice', body: 'body_voice', discussion: 'disc_voice' };
const SCIENCE_SECTIONS = ['abstract', 'introduction', 'body', 'discussion'];
const snippetAround = (text, index, length) => {
  const from = Math.max(0, index - 30);
  const to = Math.min(text.length, index + length + 30);
  return `${from > 0 ? '…' : ''}${text.slice(from, to).trim()}${to < text.length ? '…' : ''}`;
};

// Certainty that science doesn't claim ("prove" itself has its own paper-wide rule)
const CERTAINTY_RE =
  /\b(?:it\s+is\s+certain|certainly|undeniabl[ey]|undisputed(?:ly)?|indisputabl[ey]|irrefutabl[ey]|unquestionabl[ey]|conclusively|without\s+(?:a|any)\s+doubt|beyond\s+(?:a|any)\s+doubt|there\s+is\s+no\s+doubt|guarantee[sd]?)\b/i;

/** Overstated certainty in a science section: -0.5 in each section where it appears. */
export function checkOverstatedCertainty(layer1) {
  const findings = [];
  for (const sectionId of SCIENCE_SECTIONS) {
    const hits = [];
    for (const p of sectionParagraphs(layer1, sectionId)) {
      const text = withoutQuotes(p.text);
      const re = new RegExp(CERTAINTY_RE.source, 'gi');
      let m;
      while ((m = re.exec(text)) !== null) hits.push({ word: m[0], para: p.index, snippet: snippetAround(text, m.index, m[0].length) });
    }
    if (hits.length === 0) continue;
    const words = [...new Set(hits.map((h) => `"${h.word.toLowerCase()}"`))];
    findings.push({
      sectionId,
      criterionId: VOICE_ROW[sectionId],
      category: 'Overstated certainty (voice)',
      points: 0.5,
      explanation: `Overstated certainty: ${words.join(', ')} (Paragraph ${hits[0].para + 1}: "${hits[0].snippet}"). Evidence supports or suggests; say how strong it is instead.`,
    });
  }
  return findings;
}

/** "you"/"your" addressed to the reader in a science section: -0.5 once, where it first appears. */
export function checkSecondPerson(layer1) {
  for (const sectionId of SCIENCE_SECTIONS) {
    for (const p of sectionParagraphs(layer1, sectionId)) {
      const text = withoutQuotes(p.text);
      const m = /\b(?:you|your|yours|yourself|yourselves)\b/i.exec(text);
      if (!m) continue;
      return {
        sectionId,
        criterionId: VOICE_ROW[sectionId],
        category: 'Informal voice: speaks to the reader as "you"',
        points: 0.5,
        explanation: `Speaks to the reader as "${m[0]}" (Paragraph ${p.index + 1}: "${snippetAround(text, m.index, m[0].length)}"). A scientific review uses third person.`,
      };
    }
  }
  return null;
}

/**
 * The Discussion's three jobs (synthesis, limitations, future work) are meant for three paragraphs. A note, not a
 * deduction: paragraphs read from a PDF can merge, and the jobs themselves are charged by the content checks.
 */
export function checkDiscussionParagraphs(layer1) {
  const disc = sectionParagraphs(layer1, 'discussion');
  if (disc.length === 0 || disc.length >= 3) return null;
  return {
    sectionId: 'discussion',
    criterionId: 'disc_flow',
    category: 'Structure: fewer than 3 Discussion paragraphs',
    points: 0,
    note: true,
    explanation: `The Discussion reads as ${disc.length} paragraph${disc.length === 1 ? '' : 's'}; give it 3, one per job: (1) what the two themes show together, (2) specific limitations, (3) a concrete future study and take-home (0 pts).`,
  };
}

// Sentences that tell the reader (parents, people, kids…) what to do. Sentences about research, studies or
// treatment are left out: "future studies should…" is ordinary science writing
const ADVOCACY_RE =
  /\b(?:should|must|ought\s+to|needs?\s+to|have\s+to|has\s+to)\b|\bit\s+is\s+(?:imperative|essential|vital|critical|crucial|necessary)\s+(?:that|for)\b/i;
const RESEARCH_CONTEXT_RE =
  /\b(?:research\w*|stud(?:y|ies)|investigat\w*|scientists?|experiments?|trials?|data|evidence|future|clinicians?|physicians?|doctors|providers|health\s*care|treatment|therap\w*|interventions?|it\s+should\s+be\s+noted)\b/i;
const ADVOCACY_PER_SECTION = 3;

/** Persuasive essay tone: -0.5 in each science section with 3+ sentences telling the reader what to do. */
export function checkAdvocacyTone(layer1) {
  const findings = [];
  for (const sectionId of SCIENCE_SECTIONS) {
    const hits = [];
    for (const p of sectionParagraphs(layer1, sectionId)) {
      for (const sentence of sentencesOf(withoutQuotes(p.text))) {
        const t = sentence.trim();
        // A sentence already charged for overstated certainty isn't charged again here
        if (ADVOCACY_RE.test(t) && !RESEARCH_CONTEXT_RE.test(t) && !CERTAINTY_RE.test(t)) hits.push({ para: p.index, text: t });
      }
    }
    if (hits.length < ADVOCACY_PER_SECTION) continue;
    const quoted = hits
      .slice(0, 3)
      .map((h) => `"${h.text.length > 70 ? `${h.text.slice(0, 70)}…` : h.text}" (Paragraph ${h.para + 1})`)
      .join('; ');
    findings.push({
      sectionId,
      criterionId: VOICE_ROW[sectionId],
      category: 'Persuasive tone (voice)',
      points: 0.5,
      explanation: `${hits.length} sentences tell the reader what to do instead of reporting what the evidence shows: ${quoted}${hits.length > 3 ? '; …' : ''}. A review reports and weighs findings; save recommendations for a single, hedged sentence.`,
    });
  }
  return findings;
}

export function runContentChecks(layer1, layer2) {
  return [
    checkReviewQuestion(layer1),
    checkFutureStudy(layer1),
    checkPrimaryStudyDetail(layer1, layer2),
    ...checkOverstatedCertainty(layer1),
    checkSecondPerson(layer1),
    ...checkAdvocacyTone(layer1),
    checkDiscussionParagraphs(layer1),
  ].filter(Boolean);
}
