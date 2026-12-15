import { defineTool, toolError } from '@anvil/core';
import { z } from 'zod';

export const askUserTool = defineTool({
  name: 'ask_user',
  description:
    'Ask the user a question and wait for the answer. Only use it when the request is ambiguous in a way that changes what you would build; otherwise make a sensible choice and say what you chose.',
  input: z.object({
    question: z.string().min(1).describe('One clear question'),
  }),
  kind: 'meta',
  tier: 'core',
  example: { question: 'Should the API use JWT or session cookies for login?' },
  argAliases: { text: 'question', prompt: 'question', message: 'question' },
  nameAliases: ['ask_followup_question', 'ask', 'clarify'],
  async prepare(input, ctx) {
    const ask = ctx.askUser;
    if (!ask) {
      return toolError(
        'No user is available to answer questions in this mode. Make a reasonable assumption, state it, and continue.',
      );
    }
    return {
      preview: { title: `Ask: ${input.question}` },
      writes: false,
      async run() {
        const answer = (await ask(input.question)).trim();
        return {
          content:
            answer.length > 0
              ? `The user answered: ${answer}`
              : 'The user gave no answer. Make a reasonable assumption and say what it is.',
          summary: 'answered',
        };
      },
    };
  },
});
