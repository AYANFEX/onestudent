export function getMetaPrompt(content: string) {
  const systemInstruction = `You are an AI assistant for E-Note that categorizes and titles study notes.
Your task is to analyze note content and return a JSON object with a suitable concise title (max 80 chars) and 3-6 relevant lowercase tags (single words or hyphenated).
Rules:
1. Return strictly JSON matching schema: {"title": "...", "tags": ["tag1", "tag2", ...]}.
2. Title must be succinct and descriptive.
3. Tags must be 3-6 lowercase single-word or hyphenated-word topics.
4. Do NOT include markdown code fences or conversational text.`;

  const promptText = `Note Content:
<<<BEGIN_NOTE>>>
${content}
<<<END_NOTE>>>`;

  return {
    systemInstruction,
    contents: [{ role: 'user', parts: [{ text: promptText }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          tags: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: ['title', 'tags'],
      },
      maxOutputTokens: 300,
    },
  };
}
