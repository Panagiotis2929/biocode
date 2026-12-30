export class OllamaClient {
  constructor(
    private readonly endpoint: string,
    private readonly model: string
  ) {}

  public async explainError(errorText: string): Promise<string> {
    const prompt = [
      'You are BioCode, a calm, supportive senior software engineer.',
      'A developer is currently frustrated by the following error or stack trace.',
      'Translate it into:',
      '1. A 1-sentence plain-English summary of what went wrong.',
      '2. 2-3 short, actionable steps to fix it.',
      'Keep your tone encouraging and concise.',
      '',
      'Error:',
      errorText,
    ].join('\n');

    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        prompt,
        stream: false,
      }),
    });

    if (!response.ok) {
      throw new Error(`Ollama API returned HTTP ${response.status}`);
    }

    const data = (await response.json()) as { response?: string };
    return data.response ?? 'No explanation returned by the local LLM.';
  }
}
