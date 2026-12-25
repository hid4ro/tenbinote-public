const model = '@cf/google/gemma-4-26b-a4b-it';
const timeoutMs = 25_000;

export function getWorkersAiConfig() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_AI_TOKEN;
  if (!/^[0-9a-f]{32}$/.test(accountId ?? '') || !token?.trim()) return null;
  return { accountId, token };
}

export async function runWorkersAi({ accountId, token }, messages) {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        messages,
        max_tokens: 2000,
        chat_template_kwargs: { enable_thinking: false },
        options: { rejectIfBusy: true },
      }),
      redirect: 'error',
      signal,
    });
    let data;
    try {
      data = await response.json();
    } catch (error) {
      if (signal.aborted) return { status: 504, reason: 'timeout' };
      if (!(error instanceof SyntaxError)) throw error;
    }
    if (response.status === 429) {
      const quota = Array.isArray(data?.errors) && data.errors.some(error => error?.code === 3036);
      return { status: 429, reason: quota ? 'quota' : 'limit' };
    }
    if (!response.ok || data?.success === false) return { status: 502, reason: 'error' };

    const result = data?.result;
    const content = result?.choices?.[0]?.message?.content;
    let reply = result?.response;
    if (typeof content === 'string') {
      reply = content;
    } else if (Array.isArray(content)) {
      reply = content.filter(part => part?.type === 'text' && typeof part.text === 'string')
        .map(part => part.text).join('');
    }
    if (data?.success !== true || typeof reply !== 'string') return { status: 502, reason: 'invalid' };
    const json = reply.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
    try {
      const value = JSON.parse(json, (_key, field) => typeof field === 'string'
        ? field.replaceAll(token, '[redacted]').replaceAll(accountId, '[redacted]')
        : field);
      return { value };
    } catch {
      return { status: 502, reason: 'invalid' };
    }
  } catch {
    return signal.aborted ? { status: 504, reason: 'timeout' } : { status: 502, reason: 'error' };
  }
}
