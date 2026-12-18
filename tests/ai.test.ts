import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readImportWithAi, swapReading } from '../src/ai/importWithAi';
import { AiError, complete, listModels, normalizeBaseUrl, type AiConfig } from '../src/ai/providers';
import { aiConfigFrom } from '../src/ai/store';
import {
  askBulletQuestions,
  bulletQuestionsPrompt,
  bulletsFollowUpPrompt,
  continueBullets,
  MAX_QUESTION_ROUNDS,
  cleanDate,
  exampleAnswer,
  parseJsonObject,
  parseSkills,
  skillsPrompt,
  suggestSkills,
  parseReview,
  PLACEHOLDER_RULE,
  readPrompt,
  reviewInput,
  reviewPrompt,
  reviewResume,
  resumeContext,
  resumeFromAi,
  summaryPrompt,
  summaryIntros,
  tailorToJob,
  writeBullets,
  writeBulletsPrompt,
  writeSummary,
  yearsOfExperience,
} from '../src/ai/tasks';
import { importBytes } from '../src/import';
import { sampleResume } from './fixtures/sampleResume';

interface Call {
  url: string;
  init: RequestInit;
  body: Record<string, unknown>;
  headers: Record<string, string>;
}

/** A fake fetch that records the request and answers with `reply`. */
function fakeFetch(reply: unknown, status = 200) {
  const calls: Call[] = [];
  const fn = (async (url: string, init: RequestInit = {}) => {
    calls.push({
      url,
      init,
      body: init.body ? JSON.parse(init.body as string) : {},
      headers: (init.headers ?? {}) as Record<string, string>,
    });
    return new Response(typeof reply === 'string' ? reply : JSON.stringify(reply), { status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const anthropic: AiConfig = { provider: 'anthropic', apiKey: 'test-key', model: 'claude-sonnet-5-5' };
const openai: AiConfig = { provider: 'openai', apiKey: 'test-key', model: 'gpt-test' };
const gemini: AiConfig = { provider: 'gemini', apiKey: 'test-key', model: 'models/gemini-test' };
const openrouter: AiConfig = { provider: 'openrouter', apiKey: 'test-key', model: 'vendor/model' };
const custom: AiConfig = { provider: 'custom', apiKey: '', model: 'local-model', baseUrl: 'http://localhost:11434/v1/' };

const anthropicReply = (text: string) => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn' });
const openAiReply = (text: string) => ({ choices: [{ message: { content: text }, finish_reason: 'stop' }] });
const geminiReply = (text: string) => ({ candidates: [{ content: { parts: [{ text: 'thinking…', thought: true }, { text }] }, finishReason: 'STOP' }] });

describe('provider requests', () => {
  it('Claude: Messages API with browser-access header', async () => {
    const { fn, calls } = fakeFetch(anthropicReply('hello'));
    const out = await complete(anthropic, { system: 'sys', prompt: 'hi', maxTokens: 100, fetchImpl: fn });
    expect(out).toBe('hello');
    expect(calls[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(calls[0].headers['x-api-key']).toBe('test-key');
    expect(calls[0].headers['anthropic-version']).toBe('2023-06-01');
    expect(calls[0].headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(calls[0].body).toMatchObject({ model: 'claude-sonnet-5-5', max_tokens: 100, system: 'sys', messages: [{ role: 'user', content: 'hi' }] });
  });

  it('OpenAI: Chat Completions with JSON mode', async () => {
    const { fn, calls } = fakeFetch(openAiReply('{"a":1}'));
    const out = await complete(openai, { system: 'sys', prompt: 'JSON please', json: true, fetchImpl: fn });
    expect(out).toBe('{"a":1}');
    expect(calls[0].url).toBe('https://api.openai.com/v1/chat/completions');
    expect(calls[0].headers.Authorization).toBe('Bearer test-key');
    expect(calls[0].body).toMatchObject({ model: 'gpt-test', response_format: { type: 'json_object' } });
    expect(calls[0].body.messages).toEqual([{ role: 'system', content: 'sys' }, { role: 'user', content: 'JSON please' }]);
  });

  it('Gemini: generateContent, key in header (not the URL), thoughts skipped', async () => {
    const { fn, calls } = fakeFetch(geminiReply('answer'));
    const out = await complete(gemini, { system: 'sys', prompt: 'hi', json: true, fetchImpl: fn });
    expect(out).toBe('answer');
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent');
    expect(calls[0].url).not.toContain('key=');
    expect(calls[0].headers['x-goog-api-key']).toBe('test-key');
    expect(calls[0].body).toMatchObject({
      systemInstruction: { parts: [{ text: 'sys' }] },
      contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
      generationConfig: { responseMimeType: 'application/json' },
    });
  });

  it('OpenRouter: OpenAI format, no JSON mode (not all models support it)', async () => {
    const { fn, calls } = fakeFetch(openAiReply('ok'));
    await complete(openrouter, { system: 's', prompt: 'p', json: true, fetchImpl: fn });
    expect(calls[0].url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(calls[0].headers.Authorization).toBe('Bearer test-key');
    expect(calls[0].body.response_format).toBeUndefined();
  });

  it('Custom server: base URL normalized, no auth header without a key', async () => {
    const { fn, calls } = fakeFetch(openAiReply('ok'));
    await complete(custom, { system: 's', prompt: 'p', fetchImpl: fn });
    expect(calls[0].url).toBe('http://localhost:11434/v1/chat/completions');
    expect(calls[0].headers.Authorization).toBeUndefined();
    expect(normalizeBaseUrl('http://x/v1/chat/completions/')).toBe('http://x/v1');
  });

  it('refuses to call without a key or model', async () => {
    await expect(complete({ ...anthropic, apiKey: '' }, { system: '', prompt: '' })).rejects.toThrow(/API key/);
    await expect(complete({ ...openai, model: '' }, { system: '', prompt: '' })).rejects.toThrow(/model/);
  });
});

describe('provider errors', () => {
  it('maps a rejected key to a clear message', async () => {
    const { fn } = fakeFetch({ error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401);
    const err = await complete(anthropic, { system: '', prompt: '', fetchImpl: fn }).catch((e) => e);
    expect(err).toBeInstanceOf(AiError);
    expect(err.kind).toBe('auth');
    expect(err.message).toMatch(/didn't accept the API key/);
  });

  it('maps Gemini’s 400 "API key not valid" to an auth error', async () => {
    const { fn } = fakeFetch({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }, 400);
    const err = await complete(gemini, { system: '', prompt: '', fetchImpl: fn }).catch((e) => e);
    expect(err.kind).toBe('auth');
  });

  it('maps unknown models, rate limits, credit and outages', async () => {
    const cases: [number, unknown, string][] = [
      [404, { error: { message: 'model: nope' } }, 'model'],
      [429, { error: { message: 'Rate limit reached' } }, 'rate'],
      [429, { error: { message: 'You exceeded your current quota, please check your plan and billing details.' } }, 'credit'],
      [402, { error: { message: 'Insufficient credits' } }, 'credit'],
      [529, { error: { message: 'Overloaded' } }, 'server'],
    ];
    for (const [status, body, kind] of cases) {
      const { fn } = fakeFetch(body, status);
      const err = await complete(openai, { system: '', prompt: '', fetchImpl: fn }).catch((e) => e);
      expect(err.kind, `${status}`).toBe(kind);
    }
  });

  it('reads an error inside a 200 response (OpenRouter)', async () => {
    const { fn } = fakeFetch({ error: { code: 402, message: 'Insufficient credits' } });
    const err = await complete(openrouter, { system: '', prompt: '', fetchImpl: fn }).catch((e) => e);
    expect(err.kind).toBe('credit');
  });

  it('reports network failures and stops', async () => {
    const offline = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    const err = await complete(openai, { system: '', prompt: '', fetchImpl: offline }).catch((e) => e);
    expect(err.kind).toBe('network');
    const aborted = (async () => { throw new DOMException('aborted', 'AbortError'); }) as unknown as typeof fetch;
    expect((await complete(openai, { system: '', prompt: '', fetchImpl: aborted }).catch((e) => e)).kind).toBe('aborted');
  });

  it('reports refusals and empty answers', async () => {
    const { fn } = fakeFetch({ content: [], stop_reason: 'refusal' });
    expect((await complete(anthropic, { system: '', prompt: '', fetchImpl: fn }).catch((e) => e)).kind).toBe('refused');
    const empty = fakeFetch(openAiReply(''));
    expect((await complete(openai, { system: '', prompt: '', fetchImpl: empty.fn }).catch((e) => e)).kind).toBe('format');
  });
});

describe('model lists', () => {
  it('OpenAI: filters non-chat models, newest first', async () => {
    const { fn } = fakeFetch({ data: [{ id: 'gpt-old', created: 1 }, { id: 'text-embedding-3', created: 9 }, { id: 'gpt-new', created: 5 }, { id: 'whisper-1', created: 3 }] });
    expect(await listModels(openai, fn)).toEqual(['gpt-new', 'gpt-old']);
  });
  it('Gemini: keeps generateContent models and strips "models/"', async () => {
    const { fn } = fakeFetch({ models: [
      { name: 'models/gemini-a', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/text-embedding', supportedGenerationMethods: ['embedContent'] },
    ] });
    expect(await listModels(gemini, fn)).toEqual(['gemini-a']);
  });
  it('OpenRouter: lists text models without needing a key', async () => {
    const { fn, calls } = fakeFetch({ data: [
      { id: 'a/text', architecture: { output_modalities: ['text'] } },
      { id: 'b/image', architecture: { output_modalities: ['image'] } },
    ] });
    expect(await listModels({ ...openrouter, apiKey: '' }, fn)).toEqual(['a/text']);
    expect(calls[0].headers.Authorization).toBeUndefined();
  });
});

describe('settings', () => {
  it('is ready only with key + model (custom needs a server address)', () => {
    expect(aiConfigFrom({ provider: 'anthropic', keys: {}, models: {}, baseUrl: '' })).toBeNull();
    expect(aiConfigFrom({ provider: 'anthropic', keys: { anthropic: 'k' }, models: {}, baseUrl: '' })?.model).toBe('claude-sonnet-5-5');
    expect(aiConfigFrom({ provider: 'openai', keys: { openai: 'k' }, models: {}, baseUrl: '' })).toBeNull();
    expect(aiConfigFrom({ provider: 'custom', keys: {}, models: { custom: 'm' }, baseUrl: '' })).toBeNull();
    expect(aiConfigFrom({ provider: 'custom', keys: {}, models: { custom: 'm' }, baseUrl: 'http://localhost:1234/v1' })).not.toBeNull();
  });
});

describe('answer parsing', () => {
  it('finds the JSON object in fenced or chatty answers', () => {
    expect(parseJsonObject('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(parseJsonObject('<think>hmm {no}</think>Sure! {"a": [1, 2]} Hope that helps.')).toEqual({ a: [1, 2] });
    expect(() => parseJsonObject('no json here')).toThrow(AiError);
    expect(() => parseJsonObject('[1,2]')).toThrow(AiError);
  });
  it('normalizes dates', () => {
    expect(cleanDate('2021-03')).toBe('2021-03');
    expect(cleanDate('2021-3-15')).toBe('2021-03');
    expect(cleanDate('Mar 2021')).toBe('2021-03');
    expect(cleanDate('2019')).toBe('2019');
    expect(cleanDate('Present')).toBe('');
    expect(cleanDate(null)).toBe('');
  });
});

describe('writing features', () => {
  it('never sends contact details', () => {
    const r = sampleResume();
    const target = { kind: 'experience' as const, entry: r.experience[0] };
    const notes = r.experience[0].bullets.join('\n');
    const ctx = [
      resumeContext(r),
      summaryPrompt(r),
      summaryPrompt(r, 'Senior PM, payments', 'Senior Product Manager with 9 years of experience'),
      bulletQuestionsPrompt(target, notes),
      writeBulletsPrompt(target, notes, []),
    ].join('\n');
    for (const secret of [r.contact.fullName, r.contact.email, r.contact.phone, r.contact.linkedin, r.contact.website]) {
      expect(ctx).not.toContain(secret);
    }
    expect(ctx).toContain(r.experience[0].bullets[0]);
  });

  it('asks follow-up questions about rough notes', async () => {
    const r = sampleResume();
    const target = { kind: 'experience' as const, entry: r.experience[0] };
    const answer = {
      questions: [
        { question: 'How many people used the app?', hint: 'e.g. about 2,000 users in 6 months' },
        'Did it save the company money or time?',
        { question: '', hint: 'dropped' },
      ],
    };
    const { fn, calls } = fakeFetch(openAiReply(JSON.stringify(answer)));
    const qs = await askBulletQuestions(openai, target, 'Develop a Finance Tracker Mobile App', 'We need React Native', { fetchImpl: fn });
    expect(qs).toEqual([
      { question: 'How many people used the app?', hint: 'e.g. about 2,000 users in 6 months' },
      { question: 'Did it save the company money or time?', hint: '' },
    ]);
    const prompt = (calls[0].body.messages as { content: string }[])[1].content;
    expect(prompt).toContain('- Develop a Finance Tracker Mobile App');
    expect(prompt).toContain('We need React Native');
    expect(prompt).toContain('3 to 5 follow-up questions');
  });

  it('asks about the role, or the project, when there are no notes yet', () => {
    const r = sampleResume();
    const job = bulletQuestionsPrompt({ kind: 'experience', entry: r.experience[0] }, '  ');
    expect(job).toContain('No notes yet. Ask about their main responsibilities and biggest achievements in this role.');
    const project = bulletQuestionsPrompt({ kind: 'project', entry: r.projects[0] }, '');
    expect(project).toContain('No notes yet. Ask what they built, their part in it, and what it achieved.');
    expect(project).not.toContain('in this role');
  });

  it('writes bullets from notes and only the answered questions', async () => {
    const r = sampleResume();
    const target = { kind: 'experience' as const, entry: r.experience[0] };
    const answer = { bullets: ['- **Developed** a finance tracker app used by 2,000 people', 'Cut expense reporting time by "30%"'] };
    const { fn, calls } = fakeFetch(anthropicReply(JSON.stringify(answer)));
    const out = await writeBullets(
      anthropic,
      target,
      'Develop a Finance Tracker Mobile App',
      [
        { question: 'How many people used it?', answer: '2,000' },
        { question: 'What did it cost?', answer: '   ' },
      ],
      undefined,
      { fetchImpl: fn },
    );
    expect(out.bullets).toEqual(['Developed a finance tracker app used by 2,000 people', 'Cut expense reporting time by "30%"']);
    const prompt = (calls[0].body.messages as { content: string }[])[0].content;
    expect(prompt).toContain('Q: How many people used it?\nA: 2,000');
    expect(prompt).not.toContain('What did it cost?');
    expect(prompt).toContain('present-tense'); // current job
    expect(prompt).toContain('Never pad with generic bullets');
    // Missing numbers come back as quoted guesses, not as silent inventions.
    expect(prompt).toContain(PLACEHOLDER_RULE);
    expect(prompt).not.toContain('tips');
  });

  it('needs notes or an answer before writing bullets', async () => {
    const r = sampleResume();
    await expect(
      writeBullets(anthropic, { kind: 'experience', entry: r.experience[0] }, ' ', [{ question: 'Q?', answer: '' }], undefined),
    ).rejects.toThrow(/notes or answer/);
  });

  it('writes the summary as a pitch, opening with the chosen intro, without questions', async () => {
    const r = sampleResume();
    const w = fakeFetch(openAiReply('{"summary": "Software engineer with 5 years of experience."}'));
    const out = await writeSummary(openai, r, undefined, { fetchImpl: w.fn }, 'Software engineer with 5 years of experience');
    expect(out).toBe('Software engineer with 5 years of experience.');
    expect(w.calls).toHaveLength(1);
    const prompt = (w.calls[0].body.messages as { content: string }[])[1].content;
    expect(prompt).toContain("pitch to the hiring manager");
    expect(prompt).toContain('How the person wants to be introduced: "Software engineer with 5 years of experience". Open the summary with this');
    expect(prompt).not.toMatch(/answered these follow-up questions/);
    expect(summaryPrompt(r)).not.toContain('How the person wants to be introduced');
  });

  it('improves an existing summary and sends it only once', () => {
    const r = sampleResume();
    expect(r.summary.trim()).not.toBe('');
    for (const intro of ['', 'Senior Product Manager']) {
      const prompt = summaryPrompt(r, undefined, intro);
      expect(prompt.startsWith('Improve the current professional summary')).toBe(true);
      expect(prompt.split(r.summary.trim()).length - 1).toBe(1);
    }
    expect(summaryPrompt({ ...r, summary: '' }).startsWith('Write a professional summary')).toBe(true);
  });

  it('suggests intro lines from the resume, without AI', () => {
    const r = sampleResume();
    const today = new Date(2026, 11, 16);
    const years = yearsOfExperience(r, today);
    expect(years).toBeGreaterThan(0);
    const title = r.experience.find((e) => e.current)!.title;
    const intros = summaryIntros(r, today);
    expect(intros[0]).toBe(`${title} with ${years} years of experience`);
    expect(new Set(intros.map((x) => x.toLowerCase())).size).toBe(intros.length);
    if (r.contact.headline) expect(intros).toContain(r.contact.headline);

    const student = { ...r, experience: [], contact: { ...r.contact, headline: '' } };
    expect(yearsOfExperience(student, today)).toBe(0);
    const field = r.education.find((e) => e.field.trim() || e.degree.trim());
    expect(summaryIntros(student, today)).toEqual(field ? [`${field.field.trim() || field.degree.trim()} graduate`] : []);
  });

  it('writes a summary', async () => {
    const { fn } = fakeFetch(openAiReply('{"summary": "Engineer with 8 years of experience."}'));
    expect(await writeSummary(openai, sampleResume(), undefined, { fetchImpl: fn })).toBe('Engineer with 8 years of experience.');
  });

  it('tailors to a job and drops skills already listed', async () => {
    const r = sampleResume();
    const existing = r.skills[0].items[0];
    const answer = {
      matchedKeywords: ['TypeScript'],
      missingKeywords: [{ keyword: 'Kubernetes', advice: 'Add to Skills if you have used it.' }, 'Terraform'],
      skillsToAdd: [existing, 'Event-driven architecture'],
      summary: 'Tailored.',
      tips: ['Move the billing bullet up.'],
    };
    const { fn } = fakeFetch(geminiReply(JSON.stringify(answer)));
    const out = await tailorToJob(gemini, r, 'We are hiring a senior engineer with TypeScript, Kubernetes and Terraform experience to build billing systems.', { fetchImpl: fn });
    expect(out.missingKeywords.map((m) => m.keyword)).toEqual(['Kubernetes', 'Terraform']);
    expect(out.skillsToAdd).toEqual(['Event-driven architecture']);
    expect(out.summary).toBe('Tailored.');
  });
});

describe('example answers', () => {
  it('takes the answer out of a hint', () => {
    expect(exampleAnswer('e.g. about 2,000 users in the first 6 months')).toBe('about 2,000 users in the first 6 months');
    expect(exampleAnswer('e.g., React Native and Firebase')).toBe('React Native and Firebase');
    expect(exampleAnswer('For example: led a team of 3')).toBe('led a team of 3');
    expect(exampleAnswer('Eggs and bacon')).toBe('Eggs and bacon');
    expect(exampleAnswer('  ')).toBe('');
  });

  it('marks an accepted example so its numbers come back in quotes', () => {
    const r = sampleResume();
    const prompt = writeBulletsPrompt({ kind: 'experience', entry: r.experience[0] }, 'Built a payments app', [
      { question: 'How many users?', answer: 'about 2,000 users', suggested: true },
      { question: 'Which tools?', answer: 'React Native' },
    ]);
    expect(prompt).toContain('Q: How many users?\nA (the suggested example, accepted as it was: treat its numbers as estimates and put them in double quotes): about 2,000 users');
    expect(prompt).toContain('Q: Which tools?\nA: React Native');
  });
});

describe('follow-up questions', () => {
  const r = sampleResume();
  const target = { kind: 'experience' as const, entry: r.experience[0] };
  const qa = [
    { question: 'How many merchants used it?', answer: 'a lot' },
    { question: 'Did it save money?', answer: '' },
  ];
  const userPrompt = (calls: { body: Record<string, unknown> }[], i = 0) =>
    (calls[i].body.messages as { role?: string; content: string }[]).find((m) => m.role !== 'system')!.content;

  it('shows every question asked, skipped ones too, so none is asked twice', () => {
    const prompt = bulletsFollowUpPrompt(target, 'Launched instant payouts', qa);
    expect(prompt).toMatch(/^Someone is writing resume bullet points for this job and has answered your questions/);
    expect(prompt).toContain('Q: How many merchants used it?\nA: a lot');
    expect(prompt).toContain('Q: Did it save money?\nA: (skipped)');
    expect(prompt).toContain('Never ask again about anything already asked, including skipped questions');
    expect(prompt).toContain('JSON shape when you ask');
    expect(prompt).toContain('JSON shape when you write');
    expect(MAX_QUESTION_ROUNDS).toBe(3);
  });

  it('asks more when the AI asks, dropping repeats and keeping at most 3', async () => {
    const reply = {
      questions: [
        { question: 'How many merchants used it?', hint: 'e.g. 500' },
        { question: 'You said “a lot”: roughly how many?', hint: 'e.g. about 40,000' },
        { question: 'Over what period?', hint: 'e.g. the first year' },
        { question: 'Which team did you lead?', hint: 'e.g. 5 engineers' },
        { question: 'What changed for merchants?', hint: 'e.g. paid in minutes' },
      ],
    };
    const { fn } = fakeFetch(openAiReply(JSON.stringify(reply)));
    const out = await continueBullets(openai, target, 'Launched instant payouts', qa, undefined, { fetchImpl: fn });
    expect(out.kind).toBe('ask');
    expect(out.kind === 'ask' && out.questions.map((q) => q.question)).toEqual([
      'You said “a lot”: roughly how many?',
      'Over what period?',
      'Which team did you lead?',
    ]);
  });

  it('writes when the AI has enough, and always writes on the last round', async () => {
    const done = fakeFetch(openAiReply('{"bullets": ["Launched instant payouts for \\"40,000\\" merchants"]}'));
    const out = await continueBullets(openai, target, 'Launched instant payouts', qa, undefined, { fetchImpl: done.fn });
    expect(out).toEqual({ kind: 'write', result: { bullets: ['Launched instant payouts for "40,000" merchants'] } });

    const last = fakeFetch(openAiReply('{"bullets": ["Launched instant payouts"]}'));
    await continueBullets(openai, target, 'Launched instant payouts', qa, undefined, { fetchImpl: last.fn, final: true });
    expect(userPrompt(last.calls)).toMatch(/^Write resume bullet points/);
  });

  it('writes anyway when the AI only repeats old questions', async () => {
    let n = 0;
    const replies = ['{"questions": [{"question": "How many merchants used it?"}]}', '{"bullets": ["Launched instant payouts"]}'];
    const fn = (async () => new Response(JSON.stringify({ choices: [{ message: { content: replies[n++] }, finish_reason: 'stop' }] }), { status: 200 })) as typeof fetch;
    const out = await continueBullets(openai, target, 'Launched instant payouts', qa, undefined, { fetchImpl: fn });
    expect(out).toEqual({ kind: 'write', result: { bullets: ['Launched instant payouts'] } });
    expect(n).toBe(2);
  });

  it('needs notes or an answer', async () => {
    await expect(continueBullets(openai, target, ' ', [{ question: 'Q?', answer: '' }], undefined)).rejects.toThrow(/Answer at least one question/);
  });
});

describe('AI skills', () => {
  it('asks for posting words backed by the resume, and lists the rest separately', () => {
    const r = sampleResume();
    const job = 'We need a product manager with SQL, Kubernetes and A/B testing experience to lead our payments team.';
    const withJob = skillsPrompt(r, job);
    expect(withJob.startsWith('Write the Skills section of this resume for the job posting below.')).toBe(true);
    expect(withJob).toContain(job);
    expect(withJob).toContain('only when the resume shows evidence of it');
    expect(withJob).toContain('notInResume');
    expect(withJob).toContain(`Skills: ${r.skills[0].items[0]}`);
    const plain = skillsPrompt(r);
    expect(plain).not.toContain('notInResume');
    expect(plain).not.toContain('Job posting:');
  });

  it('dedupes skills, keeps posting-only skills out of the groups, and accepts a flat list', async () => {
    const out = parseSkills(JSON.stringify({
      groups: [
        { category: 'Data', items: ['SQL', '- Python', 'sql', ''] },
        { category: 'Empty', items: [] },
        { category: 'Product', items: ['Roadmapping', 'Python'] },
      ],
      notInResume: ['Kubernetes', 'SQL'],
    }));
    expect(out.groups).toEqual([{ category: 'Data', items: ['SQL', 'Python'] }, { category: 'Product', items: ['Roadmapping'] }]);
    expect(out.notInResume).toEqual(['Kubernetes']);
    expect(parseSkills('{"skills": ["Excel", "SQL"]}').groups).toEqual([{ category: '', items: ['Excel', 'SQL'] }]);
    expect(() => parseSkills('{"groups": []}')).toThrow(AiError);
    const { fn } = fakeFetch(openAiReply('{"groups": [{"category": "", "items": ["Go"]}]}'));
    expect((await suggestSkills(openai, sampleResume(), undefined, { fetchImpl: fn })).groups[0].items).toEqual(['Go']);
  });
});

describe('AI review', () => {
  it('sends the resume without contact details, with labeled entries', () => {
    const r = sampleResume();
    const { text, refs } = reviewInput(r, 2);
    expect(text).not.toContain(r.contact.email);
    expect(text).not.toContain(r.contact.phone);
    expect(text).toMatch(/^Contact details on the resume: name, email/);
    expect(text).toContain(`[E1] ${r.experience[0].title}`);
    expect(text).toContain('Length: 2 pages.');
    expect(refs.get('E1')).toEqual({ section: 'experience', id: r.experience[0].id });
    const prompt = reviewPrompt(text, 'Senior PM role at a fintech company, owning payments.');
    expect(prompt).toContain('hired at top companies');
    expect(prompt).toContain('judge relevance against it');
    expect(reviewPrompt(text)).not.toContain('judge relevance against it');
  });

  it('reads the review, clamps scores and links improvements to entries', () => {
    const r = sampleResume();
    const { refs } = reviewInput(r, 1);
    const out = parseReview(
      JSON.stringify({
        score: '135',
        verdict: 'Close.',
        benchmark: 'Strong resumes lead with results.',
        areas: { impact: { score: 6, note: 'Few numbers.' }, clarity: { score: 12 }, relevance: { score: 'n/a' } },
        strengths: ['Clear structure'],
        improvements: [
          { priority: 'HIGH', title: 'Lead with results', detail: 'Start with the outcome.', section: 'Work Experience', entry: '[E1]', example: 'Grew sales "20%"' },
          { priority: 'urgent', title: 'Name the role', section: 'Professional Summary' },
          { title: 'Mystery', section: 'Hobbies' },
          { priority: 'low' },
        ],
      }),
      refs,
    );
    expect(out.score).toBe(100);
    expect(out.areas.map((a) => [a.id, a.score])).toEqual([['impact', 6], ['clarity', 10]]);
    expect(out.improvements).toHaveLength(3);
    expect(out.improvements[0]).toMatchObject({ priority: 'high', where: { section: 'experience', id: r.experience[0].id }, example: 'Grew sales "20%"' });
    expect(out.improvements[1]).toMatchObject({ priority: 'medium', where: { section: 'summary' } });
    expect(out.improvements[2].where).toBeNull();
  });

  it('works out the score from the areas when it is missing, and rejects empty answers', async () => {
    const { refs } = reviewInput(sampleResume(), 1);
    expect(parseReview('{"verdict": "Ok", "areas": [{"area": "impact", "score": 6}, {"area": "clarity", "score": 8}]}', refs).score).toBe(70);
    expect(() => parseReview('{"strengths": ["x"]}', refs)).toThrow(AiError);
    const { fn, calls } = fakeFetch(openAiReply('{"score": 72, "verdict": "Solid."}'));
    expect((await reviewResume(openai, sampleResume(), 1, undefined, { fetchImpl: fn })).score).toBe(72);
    expect((calls[0].body.messages as { content: string }[])[0].content).toMatch(/senior recruiter/);
  });
});

describe('AI import', () => {
  const aiJson = {
    contact: { fullName: 'Sam Lee', headline: 'Data Analyst', email: 'sam@example.com', phone: '555-0100', location: 'Denver, CO', linkedin: 'linkedin.com/in/sam', website: '' },
    summary: 'Analyst who turns data into decisions.',
    experience: [
      { title: 'Data Analyst', company: 'Acme', location: 'Denver, CO', start: '2022-01', end: 'Present', current: false, bullets: ['• Built dashboards', 'Cut reporting time by 30%'] },
      { title: 'Intern', company: 'Beta', start: 'Jun 2021', end: '2021-08', bullets: [] },
      { title: '', company: '', bullets: [] },
    ],
    education: [{ school: 'State University', degree: 'B.S.', field: 'Statistics', start: '2017', end: '2021' }],
    skills: [{ category: 'Tools', items: ['SQL', 'Python', ''] }],
    certifications: [{ name: 'Tableau Desktop Specialist', issuer: 'Tableau', date: '2022-05' }],
    projects: 'not a list',
    languages: [{ name: 'Spanish', proficiency: 'Professional' }],
    otherSections: [{ title: 'Volunteering', entries: [{ heading: 'Food Bank', subheading: 'Data volunteer', dates: '2020 – 2022', bullets: ['Tracked donations'] }] }],
    unplaced: ['References available on request'],
  };

  it('maps the AI answer onto the resume model, dropping junk', () => {
    const r = resumeFromAi(aiJson);
    expect(r.contact.fullName).toBe('Sam Lee');
    expect(r.experience).toHaveLength(2);
    expect(r.experience[0]).toMatchObject({ start: '2022-01', end: '', current: true, bullets: ['Built dashboards', 'Cut reporting time by 30%'] });
    expect(r.experience[1]).toMatchObject({ start: '2021-06', end: '2021-08', current: false });
    expect(r.education[0]).toMatchObject({ degree: 'B.S.', field: 'Statistics', start: '2017', end: '2021' });
    expect(r.skills[0].items).toEqual(['SQL', 'Python']);
    expect(r.projects).toEqual([]);
    expect(r.custom[0].title).toBe('Volunteering');
    expect(r.settings.sectionOrder).toContain(`custom:${r.custom[0].id}`);
  });

  it('reads an imported file with AI and can switch back to the built-in reading', async () => {
    const bytes = new Uint8Array(readFileSync(new URL('./fixtures/files/jane-doe.docx', import.meta.url)));
    const rules = await importBytes('jane-doe.docx', bytes, 'resume');
    expect(rules.readBy).toBe('rules');
    expect(rules.text).toMatch(/Jane Doe/i);

    const { fn, calls } = fakeFetch(anthropicReply(JSON.stringify(aiJson)));
    const ai = await readImportWithAi(rules, anthropic, { fetchImpl: fn });
    expect(ai.readBy).toBe('ai');
    expect(ai.unmatched).toEqual(['References available on request']);
    expect(ai.resume.contact.fullName).toBe('Sam Lee');
    const prompt = (calls[0].body.messages as { content: string }[])[0].content;
    expect(prompt).toContain(rules.text.slice(0, 40));

    const back = swapReading(ai)!;
    expect(back.readBy).toBe('rules');
    expect(back.resume).toBe(rules.resume);
    expect(swapReading(back)!.readBy).toBe('ai');
  });

  it('gives LinkedIn text sidebar-first and mentions LinkedIn rules', async () => {
    const bytes = new Uint8Array(readFileSync(new URL('./fixtures/files/linkedin-profile-mock.pdf', import.meta.url)));
    const rules = await importBytes('profile.pdf', bytes, 'linkedin');
    expect(rules.source).toBe('linkedin');
    expect(rules.text.indexOf('Contact')).toBeLessThan(rules.text.indexOf('Experience'));
    expect(rules.text).not.toMatch(/Page \d+ of \d+/);
    expect(readPrompt(rules.text, true)).toContain('several roles');
  });
});
