import {
  LOCKED_GRADING_STANDARD,
  CALIBRATION_BENCHMARKS,
  resolveGradingStandard,
  sanitizeParagraphTerms,
} from './gradingStandard.js';

export {
  LOCKED_GRADING_STANDARD,
  CALIBRATION_BENCHMARKS,
  resolveGradingStandard,
  sanitizeParagraphTerms,
};

export const DEFAULT_CONFIG = {
  minWords: LOCKED_GRADING_STANDARD.defaults.minWords,
  minSources: LOCKED_GRADING_STANDARD.defaults.minSources,
  recencyYears: LOCKED_GRADING_STANDARD.defaults.recencyYears,
  minPrimary: LOCKED_GRADING_STANDARD.defaults.minPrimary, // Toggleable: 5 (default) or 4
  minReviews: LOCKED_GRADING_STANDARD.defaults.minReviews,
  // Verify every bibliography against CrossRef/OpenAlex as soon as a paper is uploaded
  autoVerifySources: true,
  geminiApiKey: '',
  geminiModel: 'gemini-helium',
};

export const GEMINI_MODELS = [
  {
    id: 'gemini-helium',
    label: 'gemini-helium',
    tag: 'Default',
    description: 'Balanced speed and analytical accuracy for rubric grading',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'gemini-3.5-flash-lite',
    tag: 'Fast / Low-Cost',
    description: 'High-throughput batch grading at minimal token cost',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'gemini-3.8-flash',
    tag: 'Enhanced',
    description: 'Stronger scientific cross-checking against source abstracts',
  },
  {
    id: 'gemini-4-neon',
    label: 'gemini-4-neon',
    tag: 'Deep Reasoning',
    description: 'Maximum depth for complex synthesis and integrity audits',
  },
];

export const BIOS200_RUBRIC = [
  {
    id: 'abstract',
    number: 1,
    title: 'Abstract',
    maxPoints: 20,
    biblicalQuotesPermitted: false,
    keyFocus: 'Context, problem, review focus, thematic conclusions, gap, and significance',
    criteria: [
      {
        id: 'abs_context',
        name: 'Context, Problem & Review Focus',
        maxPoints: 5,
        tiers: {
          exceptional: '5 pts — Concisely establishes broad biological importance and the specific problem or gap in 1–2 sentences. Clearly states core purpose without fluff.',
          proficient: '4 pts — Establishes biological importance, problem, and review focus, with minor background fluff or slight ambiguity.',
          developing: '2.5 pts — Overly detailed or vague biological background; does not clearly state the central problem or review focus.',
          unsatisfactory: '0 pts — Context, problem, and review focus are missing or unattempted.',
        },
      },
      {
        id: 'abs_synthesis',
        name: 'Thematic Synthesis & Conclusion',
        maxPoints: 6,
        tiers: {
          exceptional: '6 pts — Succinctly states major synthesized conclusions for Theme 1 and Theme 2 without listing study authors. Connects both themes into an overall synthesis.',
          proficient: '5 pts — Includes conclusions for both themes and overall synthesis, but relies somewhat on summarizing individual studies.',
          developing: '3 pts — Omits one theme, presents findings as isolated study lists, or lacks an overall synthesis.',
          unsatisfactory: '0 pts — Thematic synthesis and conclusions are unattempted.',
        },
      },
      {
        id: 'abs_uncertainty',
        name: 'Uncertainty & Significance',
        maxPoints: 4,
        tiers: {
          exceptional: '4 pts — Identifies the most critical remaining uncertainty/gap and concludes with a strong statement of broader biological, clinical, or ecological significance.',
          proficient: '3.5 pts — Identifies uncertainty and significance, but the gap is generic or the final statement of significance is weak.',
          developing: '2 pts — Omits remaining uncertainty or fails to explain why conclusions matter to the broader field.',
          unsatisfactory: '0 pts — Uncertainty and significance statements are unattempted.',
        },
      },
      {
        id: 'abs_mechanics',
        name: 'Conciseness & 1-Paragraph Mechanics',
        maxPoints: 3,
        tiers: {
          exceptional: '3 pts — One tightly written paragraph accurately reflecting the full paper without introducing new evidence or outside ideas.',
          proficient: '2.5 pts — One paragraph with minor redundancies or slight misalignment with main paper arguments.',
          developing: '1.5 pts — Multiple paragraphs, introduces ideas absent from main paper, or excessively wordy/unfocused.',
          unsatisfactory: '0 pts — Does not follow abstract formatting guidelines or is incomplete.',
        },
      },
      {
        id: 'abs_voice',
        name: 'Scientific Voice & Originality (No Direct Quotes)',
        maxPoints: 2,
        tiers: {
          exceptional: '2 pts — Original prose, zero direct quotes, and <10 consecutive non-technical words overlapping any source.',
          proficient: '1.5 pts — Minor patchwriting (10–14 consecutive non-technical words: -0.5) or isolated scientific quote (-0.5).',
          developing: '1 pt — Multiple quoted sources (-1.0 flat) or clear scientific voice errors.',
          unsatisfactory: '0 pts — Verbatim copied sentence (15+ consecutive non-technical words) or extended block quote.',
        },
      },
    ],
  },
  {
    id: 'introduction',
    number: 2,
    title: 'Introduction',
    maxPoints: 20,
    biblicalQuotesPermitted: false,
    keyFocus: 'Background, normal biology, research problem or gap, thesis, and two-theme roadmap',
    criteria: [
      {
        id: 'intro_p1',
        name: 'Paragraph 1: Background & Normal Biology',
        maxPoints: 5,
        tiers: {
          exceptional: '5 pts — Clearly establishes biological/clinical importance, explains normal pathways/systems, and shows how disruption causes a specific problem without reporting study data.',
          proficient: '4 pts — Establishes importance and normal biology, with minor omissions.',
          developing: '2.5 pts — Lacks normal biology details before disruption, or prematurely reports detailed study results.',
          unsatisfactory: '0 pts — Paragraph 1 is unattempted or fails to establish biological background.',
        },
      },
      {
        id: 'intro_p2',
        name: 'Paragraph 2: Research Problem & Gap',
        maxPoints: 5,
        tiers: {
          exceptional: '5 pts — Narrows smoothly to specific focus, states what current research suggests, explicitly identifies a specific gap/uncertainty, and justifies synthesizing the literature (extrapolating from a source Introduction/Background is permitted, 0 pts).',
          proficient: '4 pts — Narrows to focus and identifies a gap, but justification or gap is somewhat generic.',
          developing: '2.5 pts — Does not clearly identify a specific gap, or overloads with detailed study results.',
          unsatisfactory: '0 pts — Paragraph 2 is unattempted or missing core elements.',
        },
      },
      {
        id: 'intro_p3',
        name: 'Paragraph 3: Question, Thesis & Two-Theme Roadmap',
        maxPoints: 5,
        tiers: {
          exceptional: '5 pts — Clear review question, precise evidence-matched thesis, explicit Theme 1 and Theme 2 preview linked to thesis, and concluding significance.',
          proficient: '4 pts — Includes question, thesis, and roadmap, but one theme preview lacks detail or thesis overreaches evidence.',
          developing: '2.5 pts — Lacks clear thesis, omits two-theme preview, or disconnects roadmap from review question.',
          unsatisfactory: '0 pts — Paragraph 3 is unattempted or incomplete.',
        },
      },
      {
        id: 'intro_flow',
        name: 'Inverted-Pyramid Flow & Mechanics',
        maxPoints: 3,
        tiers: {
          exceptional: '3 pts — Follows three-paragraph flow (Broad → Specific → Roadmap), each paragraph fulfilling one clear job.',
          proficient: '2.5 pts — Follows overall inverted-pyramid flow with minor structural overlap.',
          developing: '1.5 pts — Blends paragraph functions (e.g., thesis in Paragraph 1 or broad background in Paragraph 3).',
          unsatisfactory: '0 pts — Does not follow a structured inverted-pyramid progression.',
        },
      },
      {
        id: 'intro_voice',
        name: 'Scientific Voice & Originality (No Direct Quotes)',
        maxPoints: 2,
        tiers: {
          exceptional: '2 pts — Original wording, accurate scientific voice, zero direct quotes, and <10 consecutive non-technical overlapping words.',
          proficient: '1.5 pts — Patchwriting (10–14 non-technical words: -0.5) or 1 scientific quote (-0.5).',
          developing: '1 pt — Multiple quoted sources (-1.0 flat) or recurring voice/acronym errors.',
          unsatisfactory: '0 pts — Verbatim copied sentence (15+ consecutive non-technical words) or extended block quote.',
        },
      },
    ],
  },
  {
    id: 'body',
    number: 3,
    title: 'Body Paragraphs: Themes 1 & 2',
    maxPoints: 40,
    biblicalQuotesPermitted: false,
    keyFocus: 'Claims, mechanisms, evidence (Study → Result → Meaning for ≥2 primary articles/theme), synthesis, and citations',
    criteria: [
      {
        id: 'body_claims',
        name: 'Section Claims & Context (Paragraphs A)',
        maxPoints: 8,
        tiers: {
          exceptional: '8 pts — Both themes open with clear, thesis-aligned scientific claims (not author names) and establish needed biological mechanisms before evidence.',
          proficient: '6.5 pts — Both themes include claims and biological context, with brief gaps or one opening with an author name.',
          developing: '4 pts — Omits needed biological background before evidence, or both themes open with author names.',
          unsatisfactory: '0 pts — Paragraphs A are unattempted or lack claims and biological context.',
        },
      },
      {
        id: 'body_evidence',
        name: 'Evidence Integration & Study → Result → Meaning (Paragraphs B)',
        maxPoints: 14,
        tiers: {
          exceptional: '14 pts — Applies Study → Result → Meaning depth to at least 2 primary research articles per theme (4 total). Extra primary articles beyond 2 per theme and review papers incur 0 pts depth penalty (factual/biological/methodological accuracy still checked on all claims).',
          proficient: '11 pts — Includes 2 primary articles per theme with superficial interpretations, or 2 in one theme and 1 in the other.',
          developing: '7 pts — Fewer than 2 primary articles per theme, reports findings without meaning, or presents isolated abstracts.',
          unsatisfactory: '0 pts — Paragraphs B are unattempted, lack primary research articles, or omit findings.',
        },
      },
      {
        id: 'body_synthesis',
        name: 'Analysis, Synthesis & Thesis Connection (Paragraphs C)',
        maxPoints: 10,
        tiers: {
          exceptional: '10 pts — Avoids article-by-article summary; compares findings within both themes, explains variation scientifically, synthesizes takeaways, and links to thesis.',
          proficient: '8 pts — Synthesizes studies across both themes, but comparison lacks depth or thesis link is weak.',
          developing: '5 pts — Disconnected article-by-article format, lacks collective takeaways, or omits thesis connection.',
          unsatisfactory: '0 pts — Paragraphs C are unattempted or do not synthesize evidence.',
        },
      },
      {
        id: 'body_citations',
        name: 'Citation Mechanics & Placement',
        maxPoints: 4,
        tiers: {
          exceptional: '4 pts — Pechenik author–year format ((Author, Year), (Author and Author, Year), (Author et al., Year)), placed inside the sentence before the period, with reconciled years (end-of-block citations inside already-attributed blocks are waived, 0 pts).',
          proficient: '3 pts — Isolated in-text formatting, placement, or year-mismatch errors (-0.5 isolated / -1.0 systemic).',
          developing: '2 pts — Multiple systemic Pechenik citation errors or repeated post-period placement.',
          unsatisfactory: '0 pts — Does not cite sources or relies on unreferenced statements throughout.',
        },
      },
      {
        id: 'body_voice',
        name: 'Scientific Voice & Originality (No Direct Quotes)',
        maxPoints: 4,
        tiers: {
          exceptional: '4 pts — Original prose (<10 consecutive non-technical overlapping words), zero direct quotes, no overstated "prove" claims, and consistent terminology.',
          proficient: '3.5 pts — Patchwriting (10–14 words: -0.5), 1 quoted source (-0.5), or 1 "prove" occurrence (-0.5).',
          developing: '2 pts — Verbatim copied sentence (15+ non-technical words: -1.5 to -2.0), extended block quote (-2.0), or multiple scientific voice deductions.',
          unsatisfactory: '0 pts — Extensive verbatim copying or unoriginal text copied directly from sources.',
        },
      },
    ],
  },
  {
    id: 'discussion',
    number: 4,
    title: 'Discussion / Conclusion',
    maxPoints: 20,
    biblicalQuotesPermitted: false,
    keyFocus: 'Thematic integration, thesis answer, specific limitations, and concrete future work',
    criteria: [
      {
        id: 'disc_p1',
        name: 'Paragraph 1: Integration & Thesis Answer',
        maxPoints: 5,
        tiers: {
          exceptional: '5 pts — Distills Theme 1 and Theme 2 into primary take-home messages without repeating study lists; explains how themes answer the review question and thesis.',
          proficient: '4 pts — Summarizes both themes and connects to thesis, but repeats some study details or connects themes superficially.',
          developing: '2.5 pts — Lists Theme 1 and Theme 2 without integrating them, or does not explicitly return to thesis/question.',
          unsatisfactory: '0 pts — Paragraph 1 is unattempted or missing core synthesis elements.',
        },
      },
      {
        id: 'disc_p2',
        name: 'Paragraph 2: Specific Limitations & Gaps',
        maxPoints: 5,
        tiers: {
          exceptional: '5 pts — Identifies specific, concrete limitations/uncertainties (e.g., model differences, untested mechanisms) and explains what cannot yet be claimed.',
          proficient: '4 pts — Identifies a literature limitation and its impact, but somewhat generic or lacking precision.',
          developing: '2.5 pts — Relies on vague claims like "more research is needed" without naming specific methodological gaps.',
          unsatisfactory: '0 pts — Does not identify limitations or uncertainties in current evidence.',
        },
      },
      {
        id: 'disc_p3',
        name: 'Paragraph 3: Concrete Future Work & Take-Home',
        maxPoints: 5,
        tiers: {
          exceptional: '5 pts — Proposes a specific, concrete research direction addressing the identified gap, explains what it clarifies, and ends with a strong significance statement.',
          proficient: '4 pts — Logical research direction and take-home, but connection between gap and proposed study is slightly weak.',
          developing: '2.5 pts — Broad/vague future study disconnected from the limitation, or omits a clear final take-home.',
          unsatisfactory: '0 pts — Omits future research directions or final take-home message.',
        },
      },
      {
        id: 'disc_flow',
        name: 'Synthesis Mechanics & Narrative Flow',
        maxPoints: 3,
        tiers: {
          exceptional: '3 pts — Logical progression from high-level thematic synthesis → specific gaps → concrete future work and broad significance.',
          proficient: '2.5 pts — Follows overall flow with minor paragraph overlap.',
          developing: '1.5 pts — Mixes summary, limitations, and future directions without clear progression.',
          unsatisfactory: '0 pts — Does not follow a structured synthesis progression.',
        },
      },
      {
        id: 'disc_voice',
        name: 'Scientific Voice & Integrity (No Direct Quotes)',
        maxPoints: 2,
        tiers: {
          exceptional: '2 pts — Original wording, focuses on broader conclusions rather than study-by-study reporting, zero direct quotes.',
          proficient: '1.5 pts — Patchwriting (10–14 words: -0.5) or 1 scientific quote (-0.5).',
          developing: '1 pt — Multiple quoted sources (-1.0 flat) or repeated voice/citation issues.',
          unsatisfactory: '0 pts — Verbatim copied text (15+ consecutive non-technical words) or extended block quote.',
        },
      },
    ],
  },
  {
    id: 'faith_science',
    number: 5,
    title: 'Faith & Science Integration',
    maxPoints: 20,
    biblicalQuotesPermitted: true,
    keyFocus: '3 Scripture passages with 5-step framework, vocation synthesis, and reverent tone (Biblical quotes permitted)',
    criteria: [
      {
        id: 'fs_passages',
        name: '3 Passages with 5-Step Framework',
        maxPoints: 9,
        tiers: {
          exceptional: '9 pts — Applies 5-step framework to all 3 passages (biological insight → biblical truth → integration → spiritual significance → personal/professional response), each offering a distinct theological insight. Formal literary-genre or historical-context commentary is waived (0 pts coaching tip).',
          proficient: '7.5 pts — Applies framework to all 3 passages, with surface-level integration, generic responses, or one repeated theological insight.',
          developing: '4.5 pts — Completes only 1–2 passages, skips framework steps, or merges into one unstructured paragraph.',
          unsatisfactory: '0 pts — Scripture-integration paragraphs are unattempted or lack biblical engagement.',
        },
      },
      {
        id: 'fs_vocation',
        name: 'Final Integration Synthesis & Vocation',
        maxPoints: 5,
        tiers: {
          exceptional: '5 pts — Synthesizes all three passages into a cohesive narrative articulating deeper understanding of God, creation, or stewardship and forward-looking Christian student/vocational calling (-1.0 binary check if missing).',
          proficient: '4 pts — Concludes with synthesis but omits forward-looking personal/vocational calling (-1.0) or mostly re-lists themes.',
          developing: '2.5 pts — Brief or generic synthesis, or fails to explain impact on future academic/professional practice.',
          unsatisfactory: '0 pts — Final integration synthesis is unattempted.',
        },
      },
      {
        id: 'fs_flow',
        name: 'Structural Alignment & Flow',
        maxPoints: 4,
        tiers: {
          exceptional: '4 pts — Consistently follows required sequence (biological observations → spiritual reflection → practical application) without abrupt shifts.',
          proficient: '3 pts — Follows general sequence with minor issues (e.g., starting with Scripture instead of biology).',
          developing: '2 pts — Disorganized structure disrupting progression from biology to biblical truth and application.',
          unsatisfactory: '0 pts — Does not follow required structural sequence.',
        },
      },
      {
        id: 'fs_depth',
        name: 'Tone & Originality (Biblical Quotes Permitted)',
        maxPoints: 2,
        tiers: {
          exceptional: '2 pts — Original prose with thoughtful, reverent tone; avoids proof-texting. Biblical quotations are permitted (0 pts).',
          proficient: '1.5 pts — Original wording and appropriate tone with minor patchwriting (-0.5).',
          developing: '1 pt — Superficial claims or extensive uncontextualized verse quotes without reflection.',
          unsatisfactory: '0 pts — Unoriginal/copied commentary (15+ consecutive non-technical words) or lacks reflective effort.',
        },
      },
    ],
  },
  {
    id: 'bibliography',
    number: 6,
    title: 'Bibliography',
    maxPoints: 20,
    biblicalQuotesPermitted: false,
    keyFocus: 'Source count/authenticity (6a), Pechenik Ch. 5 + active DOIs (6b), hanging indents & alphabetization (6c)',
    criteria: [
      {
        id: 'bib_sources',
        name: 'Source Count & Type Composition (6a)',
        maxPoints: 8,
        tiers: {
          exceptional: '8 pts — ≥10 verified, eligible, peer-reviewed cited sources (min 5 primary, toggleable to 4; min 2 review), zero fabricated/duplicate/missing/uncited entries (-2.0 each). Borderline ~10-year-old sources = 0 pts coaching note.',
          proficient: '6.5 pts — Meets 10 sources with minor primary/review shortfall or 1 clearly out-of-date source.',
          developing: '4 pts — Only 8–9 eligible sources, or multiple missing/unused/duplicate/fabricated entries.',
          unsatisfactory: '0 pts — Fewer than 8 eligible sources, multiple fabricated references, or bibliography unattempted.',
        },
      },
      {
        id: 'bib_pechenik',
        name: 'Pechenik Ch. 5 Formatting & Active DOIs (6b)',
        maxPoints: 6,
        tiers: {
          exceptional: '6 pts — Last, F.M., and Last, F.M. Year. Sentence-case title. Journal Vol(Issue):Pages. + active https://doi.org/... link. "and" before final author required; consistent unabbreviated multi-word journals, consistent italics, colon spacing, and missing issues on article-number/volume-only journals are waived (0 pts).',
          proficient: '5 pts — Isolated (-0.5) or single systemic (-1.0) formatting/metadata error (cap -6).',
          developing: '3 pts — Multiple systemic formatting errors (Title Case, bare DOIs, "et al.", numbered list, wrong metadata, capitalized species epithets).',
          unsatisfactory: '0 pts — No recognizable citation format or pasted URLs without complete citation metadata.',
        },
      },
      {
        id: 'bib_mechanics',
        name: 'Reference-List Mechanics (6c)',
        maxPoints: 6,
        tiers: {
          exceptional: '6 pts — Alphabetized by first author last name and consistent hanging indents. Primary vs. review tagging/highlighting is waived (0 pts, optional coaching tip only).',
          proficient: '5 pts — Clean alphabetization and hanging indents with minor layout slip.',
          developing: '3 pts — Missing hanging indents OR alphabetical-order errors drop mechanics to Developing (3.0/6, -3.0).',
          unsatisfactory: '0 pts — Lacks standard reference-list structure.',
        },
      },
    ],
  },
];

export const TOTAL_RUBRIC_POINTS = 140;

export const GRADING_SCALE = [
  { letter: 'A', label: 'Exceptional — Full Mastery', minPct: 90, maxPct: 100, minPts: 126, maxPts: 140 },
  { letter: 'B', label: 'Proficient — Strong Competency', minPct: 80, maxPct: 89.5, minPts: 112, maxPts: 125.5 },
  { letter: 'C', label: 'Developing — Basic Completion', minPct: 70, maxPct: 79.5, minPts: 98, maxPts: 111.5 },
  { letter: 'D', label: 'Below Expectations — Unsatisfactory', minPct: 50, maxPct: 69.5, minPts: 70, maxPts: 97.5 },
  { letter: 'Incomplete', label: 'Incomplete / Substandard', minPct: 0, maxPct: 49.5, minPts: 0, maxPts: 69.5 },
];

export function getLetterGrade(score, maxScore = TOTAL_RUBRIC_POINTS) {
  const safeScore = Math.max(0, Math.min(maxScore, Number(score) || 0));
  const pct = maxScore > 0 ? (safeScore / maxScore) * 100 : 0;
  const roundedPct = Math.round(pct * 10) / 10;

  if (roundedPct >= 90) return { letter: 'A', label: 'Exceptional — Full Mastery', pct: roundedPct };
  if (roundedPct >= 80) return { letter: 'B', label: 'Proficient — Strong Competency', pct: roundedPct };
  if (roundedPct >= 70) return { letter: 'C', label: 'Developing — Basic Completion', pct: roundedPct };
  if (roundedPct >= 50) return { letter: 'D', label: 'Below Expectations — Unsatisfactory', pct: roundedPct };
  return { letter: 'Incomplete', label: 'Incomplete / Substandard', pct: roundedPct };
}
