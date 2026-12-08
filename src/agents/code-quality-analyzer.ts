/**
 * Code Quality Analyzer Subagent
 *
 * Responsibilities:
 * - Security vulnerability detection
 * - Performance analysis
 * - Maintainability evaluation
 * - Bug risk identification
 * - JavaScript/TypeScript best practices
 *
 * Expected Output:
 * CodeQualityResultSchema
 */

import type {
  AgentDefinition
} from '@anthropic-ai/claude-agent-sdk';

import {
  CODE_QUALITY_ANALYZER_PROMPT
} from '../prompts/code-quality-analyzer.prompt.js';

/**
 * Code Quality Analyzer
 */
export const codeQualityAnalyzer: AgentDefinition = {

  description:
    'Analyzes JavaScript and TypeScript source code for ' +
    'security vulnerabilities, performance problems, ' +
    'maintainability issues, potential bugs, and ' +
    'coding best-practice violations. ' +
    'Returns structured findings with severity levels, ' +
    'line numbers, actionable suggestions, and an ' +
    'overall code quality score.',

  /**
   * Detailed analysis instructions
   */
  prompt: CODE_QUALITY_ANALYZER_PROMPT,

  /**
   * Tools available to this agent
   */
  tools: [
    'Read',
    'Grep',
    'Glob',
    'Skill'
  ],

  /**
   * Inherit the orchestrator's model
   */
  model: 'inherit'
};