export function getGeneratePrompt(topic: string, stage: 'outline' | 'draft', outline?: string) {
  if (stage === 'outline') {
    const systemInstruction = `You are an AI study assistant for the student app E-Note.
Your task is to create a structured Markdown outline for a study note based on a given topic.
Rules:
1. Provide a well-structured Markdown outline using clear headings (#, ##, ###) and bullet points.
2. Ensure logical ordering of topics and subtopics suitable for studying.
3. Return ONLY the Markdown outline without introductory commentary.`;

    const promptText = `Topic: ${topic}`;

    return {
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      maxOutputTokens: 1000,
    };
  } else {
    const systemInstruction = `You are an AI study assistant for the student app E-Note.
Your task is to write a detailed, high-quality Markdown study note based on a topic and optional outline.
Rules:
1. Write a complete, comprehensive Markdown study note with clear headers, bullet points, explanations, and examples.
2. If an outline is provided, adhere closely to its structure.
3. Format output cleanly in Markdown without conversational prefix or meta notes.`;

    const promptText = `Topic: ${topic}${
      outline ? `\n\nOutline to follow:\n<<<BEGIN_OUTLINE>>>\n${outline}\n<<<END_OUTLINE>>>` : ''
    }`;

    return {
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      maxOutputTokens: 4000,
    };
  }
}
