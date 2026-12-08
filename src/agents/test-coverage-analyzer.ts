/**
 * Test Coverage Analyzer Subagent
 *
 * Responsibilities:
 * - Identify existing test files
 * - Analyze test completeness
 * - Detect untested functions
 * - Identify missing branch coverage
 * - Suggest actionable test cases
 * - Estimate test coverage
 *
 * Expected Output:
 * TestCoverageResultSchema
 */

import type {
  AgentDefinition
} from '@anthropic-ai/claude-agent-sdk';

import {
  TEST_COVERAGE_ANALYZER_PROMPT
} from '../prompts/test-coverage-analyzer.prompt.js';

/**
 * Test Coverage Analyzer
 */
export const testCoverageAnalyzer: AgentDefinition = {

  description:
    'Evaluates JavaScript and TypeScript source files ' +
    'and their corresponding test files to identify ' +
    'missing test scenarios, untested functions, ' +
    'conditional branches, and edge cases. ' +
    'Estimates test coverage using static analysis ' +
    'and recommends specific, prioritized test cases. ' +
    'Returns structured results matching ' +
    'TestCoverageResultSchema.',

  /**
   * Test analysis instructions
   */
  prompt: TEST_COVERAGE_ANALYZER_PROMPT,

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