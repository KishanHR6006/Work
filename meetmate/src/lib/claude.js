import Anthropic from '@anthropic-ai/sdk';

export const MODELS = {
  'claude-opus-5-5': 'Claude Opus 5.5 (best answers)',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5 (faster)',
  'claude-haiku-5-5': 'Claude Haiku 5.5 (fastest, cheapest)',
};

const STYLE = {
  bullets: 'Reply with at most 3 short bullet points ("- "), each under 22 words.',
  line: 'Reply with one sentence under 30 words.',
  detailed: 'Reply with up to 6 bullet points ("- ") with specifics (numbers, steps, names).',
};

export function buildPrompt({ question, recent, snippets, meeting, style }) {
  const system = [
    'You are MeetMate, a live meeting assistant for an implementation/customer-success manager at MoveInSync',
    '(employee transport and commute automation software). During a live call you suggest what they can say next.',
    'Use the numbered knowledge snippets for any facts about MoveInSync, its product, pricing, clients or processes,',
    'and cite them with [n] right after the claim. Never invent numbers, prices, dates or commitments that are not in',
    'the snippets; if the snippets do not cover it, give a safe, honest reply (offer to confirm and follow up) and',
    'start with "(Not in your knowledge) ".',
    'Write in the first person, as words they can say out loud. No preamble, no headings.',
    STYLE[style] || STYLE.bullets,
    'If the latest line is not really a question or request for them to answer (small talk, rhetorical,',
    'or already answered), reply with exactly NO_ANSWER.',
  ].join(' ');

  const kb = snippets.length
    ? snippets.map((s, i) => `[${i + 1}] (${s.topic || 'General'}; source: ${s.source?.title || '?'}) ${s.text}`).join('\n')
    : '(no matching snippets)';
  const brief = meeting
    ? `\n<meeting_brief>\n${meeting.title}\n${meeting.brief || ''}\n</meeting_brief>\n`
    : '';
  const user = `<knowledge>\n${kb}\n</knowledge>\n${brief}\n<recent_transcript>\n${recent}\n</recent_transcript>\n\n` +
    `Question to answer now: "${question}"`;
  return { system, user };
}

export function makeClient(apiKey) {
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
}

// Streams an answer. onText receives the full text so far. Returns final text.
export async function streamAnswer(client, { model, prompt, signal, onText }) {
  const params = {
    model,
    max_tokens: 2000,
    system: prompt.system,
    messages: [{ role: 'user', content: prompt.user }],
  };
  // Haiku 5.5 has no effort default issue but keep answers quick everywhere.
  params.output_config = { effort: 'low' };
  let stream;
  if (model === 'claude-haiku-5-5') {
    stream = client.messages.stream(params, { signal });
  } else {
    stream = client.beta.messages.stream(
      { ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' },
      { signal },
    );
  }
  let text = '';
  for await (const ev of stream) {
    if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
      text += ev.delta.text;
      onText?.(text);
    }
  }
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error('Claude declined to answer this one.');
  return text.trim();
}

export function friendlyError(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'Claude key is not valid. Check Settings.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'This Claude key cannot use that model.';
  if (e instanceof Anthropic.RateLimitError) return 'Claude rate limit hit. Wait a few seconds.';
  if (e instanceof Anthropic.APIConnectionError) return 'Cannot reach Claude. Check your internet.';
  if (e instanceof Anthropic.APIError) return `Claude error ${e.status ?? ''}: ${e.message}`;
  return e?.message || String(e);
}
