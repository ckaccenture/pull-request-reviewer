/**
 * Claude Multi-Agent Code Review System
 *
 * Production CLI Application
 *
 * Features:
 * 1. Command-line argument validation
 * 2. Anthropic API / AWS Bedrock authentication
 * 3. Claude model configuration
 * 4. Multi-agent PR review
 * 5. Error handling
 * 6. Markdown, HTML, and JSON report generation
 *
 * Usage:
 * npm run dev -- <owner> <repo> <pr-number>
 */

import * as dotenv from 'dotenv';

import * as fs from 'node:fs/promises';

import * as path from 'node:path';

import { Orchestrator } from './orchestrator.js';

import {
  ReportGenerator,
  formatError
} from './utils/index.js';

// Load environment variables
dotenv.config();

/**
 * Validate command-line arguments
 */
function validateArguments(): {
  owner: string;
  repo: string;
  prNumber: number;
} {

  const args = process.argv.slice(2);

  if (args.length !== 3) {
    throw new Error(
      'Invalid arguments.\n\n' +
      'Usage:\n' +
      'npm run dev -- <owner> <repo> <pr-number>\n\n' +
      'Example:\n' +
      'npm run dev -- octocat Hello-World 1'
    );
  }

  const [owner, repo, prStr] = args;

  if (!owner || !repo || !prStr) {
    throw new Error(
      'Repository owner, repository name, and PR number are required.'
    );
  }

  const prNumber = Number(prStr);

  if (
    !/^[1-9]\d*$/.test(prStr) ||
    !Number.isSafeInteger(prNumber)
  ) {
    throw new Error(
      'Pull request number must be a positive integer.'
    );
  }

  return {
    owner,
    repo,
    prNumber
  };
}

/**
 * Validate authentication configuration
 */
function validateAuthentication(): 'anthropic' | 'bedrock' {

  const anthropicApiKey =
    process.env.ANTHROPIC_API_KEY;

  const awsAccessKey =
    process.env.AWS_ACCESS_KEY_ID;

  const awsSecretKey =
    process.env.AWS_SECRET_ACCESS_KEY;

  const awsRegion =
    process.env.AWS_REGION;

  const useBedrock =
    process.env.CLAUDE_CODE_USE_BEDROCK === '1';

  /**
   * AWS Bedrock authentication
   */
  if (useBedrock) {

    if (!awsAccessKey || !awsSecretKey) {
      throw new Error(
        'AWS Bedrock authentication requires:\n' +
        'AWS_ACCESS_KEY_ID\n' +
        'AWS_SECRET_ACCESS_KEY'
      );
    }

    if (!awsRegion) {
      throw new Error(
        'AWS_REGION is required for AWS Bedrock.'
      );
    }

    console.log('🔐 Using AWS Bedrock authentication');

    return 'bedrock';
  }

  /**
   * Anthropic API authentication
   */
  if (anthropicApiKey) {

    console.log('🔐 Using Anthropic API authentication');

    return 'anthropic';
  }

  /**
   * AWS credentials without explicit Bedrock selection
   */
  if (awsAccessKey && awsSecretKey && awsRegion) {

    process.env.CLAUDE_CODE_USE_BEDROCK = '1';

    console.log('🔐 Using AWS Bedrock authentication');

    return 'bedrock';
  }

  throw new Error(
    'Authentication configuration missing.\n\n' +
    'Option 1: Anthropic API\n' +
    'Set ANTHROPIC_API_KEY in your .env file.\n\n' +
    'Option 2: AWS Bedrock\n' +
    'Set AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, ' +
    'AWS_REGION, and CLAUDE_CODE_USE_BEDROCK=1.'
  );
}

/**
 * Validate Claude model configuration
 */
function validateModel(
  authenticationMethod: 'anthropic' | 'bedrock'
): string {

  const model =
    process.env.ANTHROPIC_MODEL ??
    process.env.CLAUDE_MODEL;

  if (!model || !model.trim()) {

    const example =
      authenticationMethod === 'bedrock'
        ? 'us.anthropic.claude-sonnet-4-5-20250929-v1:0'
        : 'claude-sonnet-4-5-20250929';

    throw new Error(
      'Claude model is not configured.\n\n' +
      'Set ANTHROPIC_MODEL in your .env file.\n' +
      `Example: ANTHROPIC_MODEL=${example}\n\n` +
      'For Anthropic API, you may also use the ' +
      'supported model alias: haiku'
    );
  }

  console.log(`🤖 Claude model: ${model}`);

  return model;
}

/**
 * Generate and save review reports
 */
async function saveReports(
  report: Awaited<ReturnType<Orchestrator['reviewPullRequest']>>,
  owner: string,
  repo: string,
  prNumber: number
): Promise<void> {

  const reportsDirectory =
    path.resolve(process.cwd(), 'reports');

  /**
   * Create reports directory if missing
   */
  await fs.mkdir(
    reportsDirectory,
    { recursive: true }
  );

  const baseFilename = `pr-${prNumber}-report`;

  /**
   * Generate formatted reports
   */
  /**
 * Initialize ReportGenerator
 */
const reportGenerator = new ReportGenerator();

/**
 * Generate Markdown report
 */
const markdownReport =
  reportGenerator.generateMarkdownReport(report);

/**
 * Generate HTML report
 */
const htmlReport =
  reportGenerator.generateHTMLReport(report);

/**
 * Generate JSON report
 */
const jsonReport =
  reportGenerator.generateJSONReport(report);

  /**
   * Report paths
   */
  const markdownPath =
    path.join(
      reportsDirectory,
      `${baseFilename}.md`
    );

  const htmlPath =
    path.join(
      reportsDirectory,
      `${baseFilename}.html`
    );

  const jsonPath =
    path.join(
      reportsDirectory,
      `${baseFilename}.json`
    );

  /**
   * Save all reports
   */
  await Promise.all([
    fs.writeFile(
      markdownPath,
      markdownReport,
      'utf8'
    ),

    fs.writeFile(
      htmlPath,
      htmlReport,
      'utf8'
    ),

    fs.writeFile(
      jsonPath,
      typeof jsonReport === 'string'
        ? jsonReport
        : JSON.stringify(jsonReport, null, 2),
      'utf8'
    )
  ]);

  console.log('\n✅ Reports generated successfully!');

  console.log(`📄 Markdown: ${markdownPath}`);

  console.log(`🌐 HTML: ${htmlPath}`);

  console.log(`📋 JSON: ${jsonPath}`);
}

/**
 * Main CLI entry point
 */
async function main(): Promise<void> {

  try {

    console.log(
      '\n🚀 Claude Multi-Agent Code Review System\n'
    );

    /**
     * Step 1: Validate arguments
     */
    const {
      owner,
      repo,
      prNumber
    } = validateArguments();

    console.log(
      `📦 Repository: ${owner}/${repo}`
    );

    console.log(
      `🔍 Pull Request: #${prNumber}`
    );

    /**
     * Step 2: Validate authentication
     */
    const authenticationMethod =
      validateAuthentication();

    /**
     * Step 3: Validate model
     */
    const model =
      validateModel(authenticationMethod);

    /**
     * Step 4: Initialize orchestrator
     */
    const orchestrator = new Orchestrator({
  model,
  maxTurns: 100,
  permissionMode: 'dontAsk',
  debug: true
});

    console.log(
      '\n⏳ Starting pull request analysis...\n'
    );

    /**
     * Step 5: Execute PR review
     */
    const report =
      await orchestrator.reviewPullRequest(
        owner,
        repo,
        prNumber
      );

    console.log(
      '✅ Pull request analysis completed.'
    );

    /**
     * Step 6: Display summary
     */
    console.log('\n📊 Review Summary');

    console.log(
      `Files reviewed: ${report.summary.totalFiles}`
    );

    console.log(
      `Overall score: ${report.summary.overallScore}/100`
    );

    console.log(
      `Critical issues: ${report.summary.criticalIssues}`
    );

    console.log(
      `High-priority tests: ${report.summary.highPriorityTests}`
    );

    console.log(
      `Refactoring opportunities: ${report.summary.refactoringOpportunities}`
    );

    /**
     * Step 7: Generate reports
     */
    await saveReports(
      report,
      owner,
      repo,
      prNumber
    );

    console.log(
      '\n🎉 Code review completed successfully!\n'
    );

  } catch (error) {

    console.error(
      '\n❌ Code review failed:'
    );

    console.error(
      formatError(error)
    );

    process.exitCode = 1;
  }
}

/**
 * Start CLI application
 */
void main();