/**
 * Exporters: Per-student Markdown Grading Report (Sections A–E per BIOS 200 Instructions)
 * and Batch CSV Gradebook.
 */

import { TOTAL_RUBRIC_POINTS, getLetterGrade, sanitizeParagraphTerms } from '../data/rubric.js';
import { VERIFICATION_STATUS } from './sourceVerifier.js';
import { subCriterionLabel } from './subCriteria.js';
import {
  ERROR_CATEGORIES,
  formatSectionCanvasFeedback,
  buildAllSectionsCanvasFeedback,
} from './geminiGrader.js';

export function computeEffectiveScores(grading, pointOverrides = {}) {
  if (!grading) {
    return {
      sections: [],
      totalScore: 0,
      totalDeductions: TOTAL_RUBRIC_POINTS,
      percentage: 0,
      letterGrade: 'Incomplete',
      gradeLabel: '',
    };
  }
  const sections = grading.rubricScores.map((s) => {
    const override = pointOverrides[s.sectionId];
    const hasOverride = override !== undefined && override !== null && override !== '';
    const effective = hasOverride
      ? Math.max(0, Math.min(s.maxPoints, Number(override)))
      : s.earnedPoints;
    const effectivePoints = Math.round(effective * 2) / 2;
    const missingPoints = Math.round(Math.max(0, s.maxPoints - effectivePoints) * 2) / 2;
    const isOverridden = hasOverride && effectivePoints !== s.earnedPoints;
    const canvasFeedback = isOverridden
      ? formatSectionCanvasFeedback({
          sectionTitle: s.sectionTitle,
          earnedPoints: effectivePoints,
          maxPoints: s.maxPoints,
          strengths: s.strengths,
          deductionReasons: s.deductionReasons,
          coachingTips: s.coachingTips,
          rationale: s.rationale,
        })
      : s.canvasFeedback ||
        formatSectionCanvasFeedback({
          sectionTitle: s.sectionTitle,
          earnedPoints: effectivePoints,
          maxPoints: s.maxPoints,
          strengths: s.strengths,
          deductionReasons: s.deductionReasons,
          coachingTips: s.coachingTips,
          rationale: s.rationale,
        });
    return {
      ...s,
      effectivePoints,
      missingPoints,
      isOverridden,
      originalEarnedPoints: s.earnedPoints,
      canvasFeedback,
    };
  });
  const totalScore = Math.round(sections.reduce((acc, s) => acc + s.effectivePoints, 0) * 2) / 2;
  const totalDeductions = Math.round((TOTAL_RUBRIC_POINTS - totalScore) * 2) / 2;
  const grade = getLetterGrade(totalScore, TOTAL_RUBRIC_POINTS);
  return {
    sections,
    totalScore,
    totalDeductions,
    percentage: grade.pct,
    letterGrade: grade.letter,
    gradeLabel: grade.label,
    canvasAllSections: buildAllSectionsCanvasFeedback(sections, totalScore, grade.pct, grade.letter),
  };
}

export function buildComplianceRows(student, config) {
  const { layer1, layer2, grading, writingConsistency } = student;
  const sc = grading?.sourceCounts || {};
  const wc = layer1.split.manuscriptWordCount;
  const totalRefs = layer2.references.length;
  const eligiblePeer = sc.eligiblePeerReviewed ?? 0;
  const eligiblePrimary = sc.primary ?? 0;
  const reviewCount = sc.review ?? 0;
  const within10 = sc.withinTenYears ?? 0;
  const trulyUnusedCount = (layer2.crossCheck.trulyUnusedReferences ?? layer2.crossCheck.unusedReferences).length;
  const trulyOrphanCount = (layer2.crossCheck.trulyOrphanCitations ?? layer2.crossCheck.orphanCitations).length;
  const allCited = trulyUnusedCount === 0 && totalRefs > 0;
  const allInBib = trulyOrphanCount === 0;
  const deductedBioCount = layer2.bioNamingErrors.filter((e) => e.rule !== 'capitalized_common_name').length;
  const consistencyIssues = (writingConsistency?.totalIssues || 0) + deductedBioCount;

  return [
    {
      requirement: 'Word count excluding bibliography',
      result: `${wc.toLocaleString()} words`,
      status: wc >= config.minWords ? 'Pass' : 'Below minimum',
    },
    {
      requirement: `Minimum ${config.minWords.toLocaleString()} words`,
      result: wc >= config.minWords ? 'Met' : `Short by ${(config.minWords - wc).toLocaleString()} words`,
      status: wc >= config.minWords ? 'Pass' : 'Fail',
    },
    {
      requirement: 'Total references listed',
      result: `${totalRefs}${sc.duplicates ? ` (${sc.duplicates} duplicate DOI)` : ''}`,
      status: totalRefs >= config.minSources ? 'Pass' : 'Below minimum',
    },
    {
      requirement: `Verified, eligible peer-reviewed sources cited (minimum ${config.minSources})`,
      result: `${eligiblePeer} / ${config.minSources}`,
      status: eligiblePeer >= config.minSources ? 'Pass' : 'Fail',
    },
    {
      requirement: `Eligible primary research articles cited (minimum ${config.minPrimary})`,
      result: `${eligiblePrimary} / ${config.minPrimary}`,
      status: eligiblePrimary >= config.minPrimary ? 'Pass' : 'Review / Fail',
    },
    {
      requirement: `Review articles (minimum ${config.minReviews})`,
      result: `${reviewCount}`,
      status: reviewCount >= config.minReviews ? 'Pass' : 'Review',
    },
    {
      requirement: `Sources within the past ${config.recencyYears} years`,
      result: `${within10} of ${totalRefs}${sc.borderlineOutOfDate ? ` (+${sc.borderlineOutOfDate} borderline, 0 pts)` : ''}`,
      status: sc.outOfDate > 0 ? `${sc.outOfDate} out of date` : 'Pass',
    },
    {
      requirement: 'All references cited in-text',
      result: allCited ? 'Yes' : `${trulyUnusedCount} unused`,
      status: allCited ? 'Pass' : 'Fail',
    },
    {
      requirement: 'All in-text citations listed in bibliography',
      result: allInBib ? 'Yes' : `${trulyOrphanCount} missing`,
      status: allInBib ? 'Pass' : 'Fail',
    },
    {
      requirement: 'Research and review articles distinguished',
      result: layer2.hasExplicitTypeDistinction ? 'Yes' : 'Not distinguished (0 pts tip)',
      status: layer2.hasExplicitTypeDistinction ? 'Pass' : 'Tip (waived)',
    },
    {
      requirement: 'All required sections present',
      result: layer1.sectionCheck.allPresent
        ? 'All 6 present'
        : `Missing: ${layer1.sectionCheck.missingSections.join(', ')}`,
      status: layer1.sectionCheck.allPresent ? 'Pass' : 'Fail',
    },
    {
      requirement: 'Consistent writing and formatting',
      result: consistencyIssues === 0 ? 'Consistent' : `${consistencyIssues} issue(s) flagged`,
      status: consistencyIssues === 0 ? 'Pass' : 'Issues found',
    },
  ];
}

function escMd(s) {
  return sanitizeParagraphTerms(String(s ?? '')).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

export function generateStudentMarkdownReport(student, config) {
  const { layer2, verifications, grading, pointOverrides } = student;
  const eff = computeEffectiveScores(grading, pointOverrides);
  const complianceRows = buildComplianceRows(student, config);
  const cutoffYear = new Date().getFullYear() - config.recencyYears;
  const yearMismatchRefIds = new Set((layer2.crossCheck.yearMismatchPairs || []).map((p) => p.reference.id));
  const authorTypoRefIds = new Set((layer2.crossCheck.authorTypoPairs || []).map((p) => p.reference.id));

  const lines = [
    `# BIOS 200 – Final Review Paper Grading Report`,
    '',
    `**Student name:** ${student.studentName}  `,
    `**Paper title:** ${student.paperTitle || 'Untitled Review Paper'}  `,
    `**Final score:** ${eff.totalScore} / ${TOTAL_RUBRIC_POINTS} (${eff.percentage}% — ${eff.letterGrade})`,
    '',
    `## Master Rubric Section Breakdown (140 pts)`,
    '',
    '| Section | Possible | Earned | Deducted | Sub-criteria | Concise Zero-Pushback Rationale |',
    '|---|---:|---:|---:|---|---|',
    ...eff.sections.map((sec, idx) => {
      const deductedLabel = sec.missingPoints > 0 ? `-${sec.missingPoints}` : '0';
      const subText =
        sec.subCriteria?.length && !sec.isOverridden ? sec.subCriteria.map((c) => subCriterionLabel(c)).join('; ') : '—';
      const charged = (sec.subCriteria || []).filter((c) => c.deducted > 0);
      const rationaleText =
        charged.length > 0 && !sec.isOverridden
          ? charged
              .map(
                (c) =>
                  `${c.name}: ${c.reasons.map((r) => `${r.category}${r.points ? ` (-${r.points})` : ''}: ${r.explanation}`).join(' ; ')}`,
              )
              .join(' ; ')
          : sec.deductionReasons?.length > 0
          ? sec.deductionReasons
              .map((r) => `${r.category}${r.points ? ` (-${r.points})` : ''}: ${r.explanation}`)
              .join(' ; ')
          : sec.missingPoints > 0
            ? sec.isOverridden
              ? `Manual instructor adjustment (-${sec.missingPoints} pts)`
              : sec.rationale || `-${sec.missingPoints} pts`
            : sec.strengths?.length
              ? `No points deducted. ${sec.strengths.join(' ')}`
              : 'No points deducted.';
      return `| ${idx + 1}. ${escMd(sec.sectionTitle)} | ${sec.maxPoints} | ${sec.effectivePoints} | ${deductedLabel} | ${escMd(subText)} | ${escMd(rationaleText)} |`;
    }),
    `| **Total** | **${TOTAL_RUBRIC_POINTS}** | **${eff.totalScore}** | **${eff.totalDeductions > 0 ? `-${eff.totalDeductions}` : '0'}** | | **${eff.percentage}% — ${eff.letterGrade}** |`,
    '',
    `## A. Overall Assignment Compliance`,
    '',
    '| Requirement | Student\'s result | Status |',
    '|---|---|---|',
    ...complianceRows.map((r) => `| ${escMd(r.requirement)} | ${escMd(r.result)} | ${escMd(r.status)} |`),
    '',
    `## B. Detailed Reference Verification`,
    '',
    '| Reference | Exists | Peer-reviewed | Article type | Within 10 years | Cited in-text | Errors identified |',
    '|---|---|---|---|---|---|---|',
    ...layer2.references.map((ref) => {
      const v = verifications?.[ref.id];
      const exactCited = (layer2.crossCheck.refUsageCounts[ref.id] || 0) > 0;
      const citedLabel = exactCited
        ? 'Yes'
        : yearMismatchRefIds.has(ref.id)
          ? 'Yes (year mismatch)'
          : authorTypoRefIds.has(ref.id)
            ? 'Yes (author typo)'
            : 'No (Unused)';
      const existsLabel = !v
        ? 'Not yet verified'
        : v.status === VERIFICATION_STATUS.FABRICATED
          ? 'No (Fabricated)'
          : v.status === VERIFICATION_STATUS.UNVERIFIABLE
            ? 'Unverifiable (Instructor review)'
            : v.status === VERIFICATION_STATUS.MISMATCH
              ? 'Mismatched record'
              : 'Yes';
      const peerLabel = !v
        ? ref.isNonPeerReviewedUrl
          ? 'No'
          : 'Pending'
        : v.isPeerReviewed === true
          ? 'Yes'
          : v.isPeerReviewed === false
            ? 'No'
            : 'Manual check';
      const typeLabel =
        ref.declaredType !== 'unspecified'
          ? `${ref.declaredType}${v?.inferredArticleKind && v.inferredArticleKind !== ref.declaredType ? ` (indexed: ${v.inferredArticleKind})` : ''}`
          : v?.inferredArticleKind || 'Unspecified';
      const yr = v?.verifiedRecord?.year || ref.year;
      const recencyLabel = yr
        ? yr >= cutoffYear
          ? `Yes (${yr})`
          : v?.isBorderlineRecency || yr === cutoffYear - 1
            ? `Borderline (${yr}, 0 pts tip)`
            : `No (${yr})`
        : 'Unknown';
      const doiLink = ref.doi ? ` [DOI](https://doi.org/${ref.doi})` : '';
      const errList = [
        ...(v?.discrepancies || []),
        ...(ref.errors || []),
        ...(ref.duplicateDoiNote ? [ref.duplicateDoiNote] : []),
      ];
      return `| ${escMd(`${ref.firstAuthorLast || ref.id} (${ref.year || 'n.d.'})`)}${doiLink} | ${escMd(existsLabel)} | ${escMd(peerLabel)} | ${escMd(typeLabel)} | ${escMd(recencyLabel)} | ${escMd(citedLabel)} | ${escMd(errList.length ? errList.join('; ') : 'None')} |`;
    }),
    '',
    `## C. Detailed Error List`,
    '',
  ];

  for (const cat of ERROR_CATEGORIES) {
    const rows = grading?.errorsByCategory?.[cat.id] || [];
    lines.push(`### ${cat.number}. ${cat.title}`);
    lines.push('');
    if (rows.length === 0) {
      lines.push('No errors identified in this category.');
      lines.push('');
    } else {
      lines.push('| Location | Student\'s original wording or entry | Error and explanation | Suggested correction | Deduction |');
      lines.push('|---|---|---|---|---:|');
      for (const r of rows) {
        const dedLabel = r.deduction ? `-${r.deduction}` : r.isTip ? '0 (Tip)' : '0';
        lines.push(
          `| ${escMd(r.location)} | ${escMd(r.original)} | ${escMd(r.explanation)} | ${escMd(r.correction)} | ${dedLabel} |`,
        );
      }
      lines.push('');
    }
  }

  lines.push(`## D. Final Point Deduction Summary`);
  lines.push('');
  lines.push('| Category | Points deducted | Brief explanation |');
  lines.push('|---|---:|---|');
  for (const row of grading?.deductionSummary || []) {
    lines.push(`| ${escMd(row.category)} | ${row.points > 0 ? `-${row.points}` : '0'} | ${escMd(row.explanation)} |`);
  }
  lines.push(`| **Total deductions** | **-${eff.totalDeductions}** | Based on ${TOTAL_RUBRIC_POINTS}-point BIOS 200 Master Rubric |`);
  lines.push(`| **Final score** | **${eff.totalScore} / ${TOTAL_RUBRIC_POINTS}** | Letter grade: **${eff.letterGrade}** (${eff.gradeLabel}) |`);
  lines.push(`| **Final percentage** | **${eff.percentage}%** | |`);
  lines.push('');
  lines.push(`## E. Student-Facing Feedback (Ready-to-Paste Canvas Feedback by Section)`);
  lines.push('');
  for (const sec of eff.sections) {
    lines.push(`### ${sec.sectionTitle} (${sec.effectivePoints} / ${sec.maxPoints})`);
    lines.push('');
    lines.push(sec.canvasFeedback);
    lines.push('');
  }
  lines.push('### Overall Summary Paragraph');
  lines.push('');
  lines.push(sanitizeParagraphTerms(grading?.studentFeedback?.canvasParagraph || ''));
  lines.push('');

  return lines.join('\n');
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Says where a student's score came from, so a gradebook mixing automated
 * baselines with Gemini grades (and instructor edits) is not read as uniform.
 */
export function describeGradeSource(grading, effectiveSections = []) {
  const base =
    grading?.source === 'gemini_full_grade'
      ? 'Gemini full grade'
      : 'Automated baseline (content not reviewed)';
  const overridden = effectiveSections.some((s) => s.isOverridden);
  return overridden ? `${base} + instructor overrides` : base;
}

export function generateBatchCsv(students, config) {
  const headers = [
    'Student Name',
    'Paper Title',
    'File Name',
    'Word Count (Excl. Bib)',
    'Meets Word Min',
    'Total Sources Listed',
    'Eligible Cited Peer-Reviewed',
    'Eligible Primary Cited',
    'Review Articles',
    'Unused Refs',
    'Orphan Citations',
    'Duplicate DOIs',
    'Pechenik Errors',
    'Scientific Direct Quotes',
    'Spelling/Acronym/Consistency Issues',
    'Fabricated/Mismatched Refs',
    'Review Priority',
    'Abstract (/20)',
    'Introduction (/20)',
    'Body (/40)',
    'Discussion (/20)',
    'Faith & Science (/20)',
    'Bibliography (/20)',
    'Total Deductions',
    'Final Score (/140)',
    'Percentage (%)',
    'Letter Grade',
    'Grade Source',
    'Canvas Feedback',
  ];

  const rows = students.map((st) => {
    const eff = computeEffectiveScores(st.grading, st.pointOverrides);
    const secMap = Object.fromEntries(eff.sections.map((s) => [s.sectionId, s.effectivePoints]));
    const sc = st.grading?.sourceCounts || {};
    const fb = sanitizeParagraphTerms(st.grading?.studentFeedback?.canvasParagraph || '');
    const trulyUnusedCount = (st.layer2.crossCheck.trulyUnusedReferences ?? st.layer2.crossCheck.unusedReferences).length;
    const trulyOrphanCount = (st.layer2.crossCheck.trulyOrphanCitations ?? st.layer2.crossCheck.orphanCitations).length;

    return [
      st.studentName,
      st.paperTitle || '',
      st.fileName,
      st.layer1.split.manuscriptWordCount,
      st.layer1.split.manuscriptWordCount >= config.minWords ? 'Yes' : 'No',
      sc.totalListed ?? st.layer2.references.length,
      sc.eligiblePeerReviewed ?? 0,
      sc.primary ?? 0,
      sc.review ?? 0,
      trulyUnusedCount,
      trulyOrphanCount,
      (st.layer2.duplicateReferences || []).length,
      st.layer2.totalPechenikErrors,
      st.layer1.quotes.scientificQuotes.length,
      st.writingConsistency?.totalIssues ?? 0,
      (sc.fabricated || 0) + (sc.mismatched || 0),
      st.stylometry.reviewPriority,
      secMap.abstract ?? 0,
      secMap.introduction ?? 0,
      secMap.body ?? 0,
      secMap.discussion ?? 0,
      secMap.faith_science ?? 0,
      secMap.bibliography ?? 0,
      eff.totalDeductions,
      eff.totalScore,
      eff.percentage,
      eff.letterGrade,
      describeGradeSource(st.grading, eff.sections),
      fb,
    ].map(escapeCsvCell).join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
