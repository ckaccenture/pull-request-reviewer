import type { ReviewReport } from '../types/report-types';

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, character => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };

    return entities[character] ?? character;
  });

const showScore = (score: number | null): string =>
  score === null ? 'N/A' : `${score}/100`;

const statusSummary = (
  status: ReviewReport['fileReviews'][number]['analysisStatus']
): string =>
  `Code quality: ${status.codeQuality}; test coverage: ${status.testCoverage}; refactoring: ${status.refactoring}`;

export class ReportGenerator {
  generateMarkdownReport(report: ReviewReport): string {
    const { repository, pullRequest, scores, summary } = report;
    const lines = [
      `# Pull Request Review: ${repository.owner}/${repository.name} #${pullRequest.number}`,
      '',
      `**${pullRequest.title}**`,
      '',
      `- Author: ${pullRequest.author}`,
      `- State: ${pullRequest.state}`,
      `- URL: ${pullRequest.url}`,
      `- Generated: ${report.metadata.analyzedAt}`,
      `- Duration: ${report.metadata.duration.toFixed(2)} seconds`,
      '',
      '## Summary',
      '',
      report.summaryText,
      '',
      `Review status: ${scores.partial ? 'Partial' : 'Complete'}`,
      '',
      '| Score | Value |',
      '|---|---:|',
      `| Overall | ${showScore(scores.overall)} |`,
      `| Code quality | ${showScore(scores.codeQuality)} |`,
      `| Test coverage | ${showScore(scores.testCoverage)} |`,
      `| Maintainability | ${showScore(scores.maintainability)} |`,
      '',
      `Files reviewed: ${summary.totalFiles}`,
      `Critical issues: ${summary.criticalIssues}`,
      `High-priority test gaps: ${summary.highPriorityTests}`,
      `Refactoring opportunities: ${summary.refactoringOpportunities}`,
      '',
      '## Recommendations',
      ''
    ];

    if (report.recommendations.length === 0) {
      lines.push('No recommendations were reported.', '');
    } else {
      for (const recommendation of report.recommendations) {
        lines.push(
          `- **${recommendation.priority.toUpperCase()} — ${recommendation.category}:** ${recommendation.description}`,
          `  - Files: ${recommendation.files.join(', ') || 'Not specified'}`
        );
      }
      lines.push('');
    }

    lines.push('## File analyses', '');

    if (report.fileReviews.length === 0) {
      lines.push('No eligible source files were analyzed.', '');
    }

    for (const review of report.fileReviews) {
      lines.push(
        `### \`${review.file}\``,
        '',
        statusSummary(review.analysisStatus),
        ''
      );

      if (review.codeQuality) {
        lines.push(
          `#### Code quality — ${review.codeQuality.overallScore}/100`,
          '',
          review.codeQuality.summary,
          ''
        );

        if (review.codeQuality.issues.length === 0) {
          lines.push('No code quality issues reported.', '');
        }

        for (const issue of review.codeQuality.issues) {
          const endLine =
            issue.endLine && issue.endLine !== issue.line
              ? `-${issue.endLine}`
              : '';
          lines.push(
            `- **${issue.severity.toUpperCase()} / ${issue.category}** at line ${issue.line}${endLine}: ${issue.description}`,
            `  - Recommendation: ${issue.suggestion}`,
            ...(issue.evidence ? [`  - Evidence: \`${issue.evidence}\``] : [])
          );
        }
        lines.push('');
      } else {
        lines.push(
          '#### Code quality',
          '',
          'Analysis unavailable.',
          ''
        );
      }

      if (review.testCoverage) {
        lines.push(
          `#### Test coverage — ${review.testCoverage.coverageEstimate}% estimated`,
          '',
          review.testCoverage.summary,
          `Related tests: ${review.testCoverage.testFiles.join(', ') || 'None identified'}`,
          ''
        );

        if (review.testCoverage.untestedPaths.length === 0) {
          lines.push('No untested paths reported.', '');
        }

        for (const path of review.testCoverage.untestedPaths) {
          lines.push(
            `- **${path.priority.toUpperCase()} / ${path.type}** — ${path.location}`,
            `  - Reason: ${path.reasoning}`,
            `  - Suggested test: ${path.suggestedTest}`,
            ...path.suggestedAssertions.map(
              assertion => `  - Assertion: ${assertion}`
            )
          );
        }
        lines.push('');
      } else {
        lines.push(
          '#### Test coverage',
          '',
          'Analysis unavailable.',
          ''
        );
      }

      if (review.refactorings) {
        lines.push(
          '#### Refactoring suggestions',
          '',
          review.refactorings.summary,
          ''
        );

        if (review.refactorings.suggestions.length === 0) {
          lines.push('No refactoring suggestions reported.', '');
        }

        for (const suggestion of review.refactorings.suggestions) {
          lines.push(
            `- **${suggestion.type} / ${suggestion.impact} impact / ${suggestion.effort} effort** — ${suggestion.location}`,
            `  - ${suggestion.description}`,
            `  - Benefit: ${suggestion.benefits}`,
            '  - Before:',
            `    \`${suggestion.before}\``,
            '  - After:',
            `    \`${suggestion.after}\``
          );
        }
        lines.push('');
      } else {
        lines.push(
          '#### Refactoring suggestions',
          '',
          'Analysis unavailable.',
          ''
        );
      }
    }

    lines.push('## Limitations', '');
    if (report.limitations.length === 0) {
      lines.push('No limitations reported.', '');
    } else {
      lines.push(...report.limitations.map(item => `- ${item}`), '');
    }

    return lines.join('\n');
  }

  generateHTMLReport(report: ReviewReport): string {
    const { repository, pullRequest, scores, summary } = report;
    const e = escapeHtml;

    const recommendations = report.recommendations.length
      ? `<ul>${report.recommendations.map(recommendation => `
          <li class="priority-${e(recommendation.priority)}">
            <strong>${e(recommendation.priority.toUpperCase())} — ${e(recommendation.category)}</strong>
            <p>${e(recommendation.description)}</p>
            <small>Files: ${e(recommendation.files.join(', ') || 'Not specified')}</small>
          </li>`).join('')}</ul>`
      : '<p>No recommendations were reported.</p>';

    const fileSections = report.fileReviews.length
      ? report.fileReviews.map(review => {
          const issues = review.codeQuality
            ? review.codeQuality.issues.length
              ? `<ul>${review.codeQuality.issues.map(issue => `
                  <li>
                    <strong>${e(issue.severity.toUpperCase())} / ${e(issue.category)} — line ${issue.line}${issue.endLine && issue.endLine !== issue.line ? `-${issue.endLine}` : ''}</strong>
                    <p>${e(issue.description)}</p>
                    <p><strong>Recommendation:</strong> ${e(issue.suggestion)}</p>
                    ${issue.evidence ? `<pre>${e(issue.evidence)}</pre>` : ''}
                  </li>`).join('')}</ul>`
              : '<p>No code quality issues reported.</p>'
            : '<p>Analysis unavailable.</p>';

          const testPaths = review.testCoverage
            ? review.testCoverage.untestedPaths.length
              ? `<ul>${review.testCoverage.untestedPaths.map(path => `
                  <li>
                    <strong>${e(path.priority.toUpperCase())} / ${e(path.type)} — ${e(path.location)}</strong>
                    <p>${e(path.reasoning)}</p>
                    <p><strong>Suggested test:</strong> ${e(path.suggestedTest)}</p>
                    ${path.suggestedAssertions.length
                      ? `<p><strong>Assertions:</strong></p><ul>${path.suggestedAssertions.map(assertion => `<li>${e(assertion)}</li>`).join('')}</ul>`
                      : ''}
                  </li>`).join('')}</ul>`
              : '<p>No untested paths reported.</p>'
            : '<p>Analysis unavailable.</p>';

          const refactorings = review.refactorings
            ? review.refactorings.suggestions.length
              ? `<ul>${review.refactorings.suggestions.map(suggestion => `
                  <li>
                    <strong>${e(suggestion.type)} — ${e(suggestion.impact)} impact, ${e(suggestion.effort)} effort</strong>
                    <p>${e(suggestion.location)}: ${e(suggestion.description)}</p>
                    <p><strong>Benefit:</strong> ${e(suggestion.benefits)}</p>
                    <p><strong>Before</strong></p><pre>${e(suggestion.before)}</pre>
                    <p><strong>After</strong></p><pre>${e(suggestion.after)}</pre>
                  </li>`).join('')}</ul>`
              : '<p>No refactoring suggestions reported.</p>'
            : '<p>Analysis unavailable.</p>';

          return `
            <section class="file">
              <h2>${e(review.file)}</h2>
              <p class="status">${e(statusSummary(review.analysisStatus))}</p>
              <h3>Code quality ${review.codeQuality ? `— ${review.codeQuality.overallScore}/100` : ''}</h3>
              ${review.codeQuality ? `<p>${e(review.codeQuality.summary)}</p>` : ''}
              ${issues}
              <h3>Test coverage ${review.testCoverage ? `— ${review.testCoverage.coverageEstimate}% estimated` : ''}</h3>
              ${review.testCoverage ? `<p>${e(review.testCoverage.summary)}</p><p>Related tests: ${e(review.testCoverage.testFiles.join(', ') || 'None identified')}</p>` : ''}
              ${testPaths}
              <h3>Refactoring</h3>
              ${review.refactorings ? `<p>${e(review.refactorings.summary)}</p>` : ''}
              ${refactorings}
            </section>`;
        }).join('')
      : '<p>No eligible source files were analyzed.</p>';

    const limitations = report.limitations.length
      ? `<ul>${report.limitations.map(item => `<li>${e(item)}</li>`).join('')}</ul>`
      : '<p>No limitations reported.</p>';

    const metricCard = (label: string, value: string | number): string => `
      <div class="metric">
        <strong>${e(String(value))}</strong>
        <span>${e(label)}</span>
      </div>`;

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>PR #${pullRequest.number} review — ${e(repository.owner)}/${e(repository.name)}</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; color: #1f2937; background: #f3f4f6; }
    body { max-width: 1080px; margin: 0 auto; padding: 2rem; }
    header, .panel, .file { background: white; border-radius: .6rem; padding: 1.25rem; margin: 1rem 0; box-shadow: 0 1px 4px #0001; }
    h1, h2, h3 { overflow-wrap: anywhere; }
    a { color: #075985; }
    .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: .75rem; }
    .metric { background: #eff6ff; border-radius: .4rem; padding: 1rem; display: grid; gap: .4rem; }
    .metric strong { font-size: 1.4rem; }
    .metric span, small, .status { color: #4b5563; }
    li { margin: .7rem 0; }
    pre { white-space: pre-wrap; overflow-wrap: anywhere; background: #f3f4f6; padding: .8rem; border-radius: .3rem; }
    .priority-critical { border-left: 4px solid #b91c1c; }
    .priority-high { border-left: 4px solid #c2410c; }
    .priority-medium { border-left: 4px solid #1d4ed8; }
    .priority-low { border-left: 4px solid #15803d; }
    @media (max-width: 600px) { body { padding: .75rem; } }
  </style>
</head>
<body>
  <header>
    <h1>Pull Request Review</h1>
    <h2><a href="${e(pullRequest.url)}">${e(repository.owner)}/${e(repository.name)} #${pullRequest.number}: ${e(pullRequest.title)}</a></h2>
    <p>Author: ${e(pullRequest.author)} · State: ${e(pullRequest.state)} · ${scores.partial ? 'Partial review' : 'Complete review'}</p>
    <p>Generated ${e(report.metadata.analyzedAt)} · Duration ${report.metadata.duration.toFixed(2)} seconds</p>
  </header>
  <section class="panel">
    <h2>Summary</h2>
    <p>${e(report.summaryText)}</p>
    <div class="metrics">
      ${metricCard('Overall', showScore(scores.overall))}
      ${metricCard('Code quality', showScore(scores.codeQuality))}
      ${metricCard('Test coverage', showScore(scores.testCoverage))}
      ${metricCard('Maintainability', showScore(scores.maintainability))}
      ${metricCard('Files reviewed', summary.totalFiles)}
      ${metricCard('Critical issues', summary.criticalIssues)}
      ${metricCard('High-priority test gaps', summary.highPriorityTests)}
      ${metricCard('Refactoring opportunities', summary.refactoringOpportunities)}
    </div>
  </section>
  <section class="panel"><h2>Recommendations</h2>${recommendations}</section>
  <h2>File analyses</h2>
  ${fileSections}
  <section class="panel"><h2>Limitations</h2>${limitations}</section>
</body>
</html>`;
  }

  generateJSONReport(report: ReviewReport): string {
    return JSON.stringify(report, null, 2);
  }
}
