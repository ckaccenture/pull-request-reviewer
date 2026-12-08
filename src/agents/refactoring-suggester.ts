/**
 * Refactoring Suggester Subagent
 *
 * Responsibilities:
 * - Identify long or complex functions
 * - Suggest function extraction
 * - Recommend naming improvements
 * - Modernize JavaScript/TypeScript code
 * - Simplify complex logic
 * - Improve design patterns
 *
 * Expected Output:
 * RefactoringSuggestionSchema
 */

import type {
  AgentDefinition
} from '@anthropic-ai/claude-agent-sdk';

import {
  REFACTORING_SUGGESTER_PROMPT
} from '../prompts/refactoring-suggester.prompt.js';

/**
 * Refactoring Suggester
 */
export const refactoringSuggester: AgentDefinition = {

  description:
    'Analyzes JavaScript and TypeScript source code ' +
    'to identify opportunities for improving code ' +
    'structure, readability, maintainability, and ' +
    'modern coding practices. ' +
    'Suggests function extraction, naming improvements, ' +
    'code simplification, modernization, and design ' +
    'pattern improvements. ' +
    'Provides before-and-after code examples while ' +
    'preserving existing functionality.',

  /**
   * Refactoring instructions
   */
  prompt: REFACTORING_SUGGESTER_PROMPT,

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