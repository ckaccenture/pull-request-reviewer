import type {
  McpServerConfig
} from '@anthropic-ai/claude-agent-sdk';

export const mcpServersConfig: Record<
  string,
  McpServerConfig
> = {

  github: {
    type: 'stdio',
    command: 'npx',
    args: [
      '-y',
      '@modelcontextprotocol/server-github'
    ],
    env: {
      ...(process.env.GITHUB_TOKEN
        ? {
            GITHUB_PERSONAL_ACCESS_TOKEN:
              process.env.GITHUB_TOKEN
          }
        : {})
    }
  },

  eslint: {
    type: 'stdio',
    command: 'npx',
    args: [
      '-y',
      '@eslint/mcp@latest'
    ],
    env: {}
  }
};