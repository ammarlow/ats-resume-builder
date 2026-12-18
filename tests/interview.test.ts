import { beforeEach, describe, expect, it } from 'vitest';
import type { AiConfig } from '../src/ai/providers';
import {
  answerFeedbackPrompt,
  draftTalkingPoints,
  interviewQuestionsPrompt,
  parseAnswerFeedback,
  parseInterviewQuestions,
  reviewPracticeAnswer,
  suggestInterviewQuestions,
  talkingPointsPrompt,
} from '../src/ai/tasks';
import { answerStats, emptyInterview, formatDuration, newQuestion, normalizeInterview } from '../src/model/interview';
import { mobileTabFor, normalizeSaved, useResumeStore } from '../src/state/store';
import { sampleResume } from './fixtures/sampleResume';

const cfg: AiConfig = { provider: 'anthropic', apiKey: 'test-key', model: 'claude-sonnet-5-5' };
const JOB = 'Senior Product Manager, Payments at Acme. You will own the payouts roadmap, work with risk and engineering, and use SQL to measure results.';

function fakeFetch(reply: unknown) {
  const prompts: string[] = [];
  const fn = (async (_url: string, init: RequestInit = {}) => {
    prompts.push(JSON.parse(init.body as string).messages?.[0]?.content ?? '');
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { fn, prompts };
}

describe('interview prep data', () => {
  it('fills in what is missing and drops what it cannot use', () => {
    expect(normalizeInterview(undefined)).toEqual(emptyInterview());
    const prep = normalizeInterview({
      job: 'PM at Acme',
      questions: [
        { id: 'a', group: 'about', question: ' Tell me about yourself. ', notes: 'Now: PM' },
        { id: 'a', group: 'nonsense', question: 'Why payments?' },
        { group: 'role', question: '   ' },
        'not a question',
        { group: 'experience', question: 'Tell me about a launch', practice: { answer: 'I led it', feedback: { answered: 'maybe', summary: 'Good' } } },
      ],
    });
    expect(prep.job).toBe('PM at Acme');
    expect(prep.questions.map((q) => [q.group, q.question])).toEqual([
      ['about', 'Tell me about yourself.'],
      ['role', 'Why payments?'],
      ['experience', 'Tell me about a launch'],
    ]);
    expect(new Set(prep.questions.map((q) => q.id)).size).toBe(3);
    expect(prep.questions[2].practice).toEqual({
      answer: 'I led it',
      feedback: { answered: 'partly', summary: 'Good', strengths: [], improve: [] },
      feedbackFor: '',
    });
  });

  it('is saved with each resume, and a copy for another job starts fresh', () => {
    expect(normalizeSaved({ name: 'Old save' })?.interview).toEqual(emptyInterview());
    useResumeStore.getState().clearAll();
    const s = () => useResumeStore.getState();
    s().updateInterview((d) => void d.questions.push(newQuestion({ group: 'about', question: 'Tell me about yourself.' })));
    expect(s().docs[0].interview.questions).toHaveLength(1);
    s().create('Next job', 'copy');
    expect(s().interview.questions).toHaveLength(0);
    s().switchTo(s().docs[0].id);
    expect(s().interview.questions[0].question).toBe('Tell me about yourself.');
  });

  it('keeps each part to its own phone tabs', () => {
    expect(mobileTabFor('interview', 'check')).toBe('edit');
    expect(mobileTabFor('interview', 'practice')).toBe('practice');
    expect(mobileTabFor('resume', 'practice')).toBe('edit');
    expect(mobileTabFor('resume', 'review')).toBe('review');
    expect(mobileTabFor('letter', 'preview')).toBe('preview');
  });
});

describe('quick checks on a practice answer', () => {
  it('estimates speaking time and counts numbers, "I" and "we"', () => {
    const answer = 'We had a churn problem. I talked to 20 merchants, and I wrote the plan. We shipped it and our churn fell.';
    const st = answerStats(answer);
    expect(st.words).toBe(22);
    expect(st.seconds).toBe(9);
    expect(st.hasNumber).toBe(true);
    expect(st.iCount).toBe(2);
    expect(st.weCount).toBe(3);
    expect(answerStats('').words).toBe(0);
    expect(formatDuration(45)).toBe('45 sec');
    expect(formatDuration(80)).toBe('1 min 20 sec');
    expect(formatDuration(120)).toBe('2 min');
  });
});

describe('interview AI tasks', () => {
  beforeEach(() => useResumeStore.getState().clearAll());

  it('asks for questions from the resume and posting, without contact details', () => {
    const r = sampleResume();
    const p = interviewQuestionsPrompt(r, JOB);
    expect(p.startsWith('Prepare likely interview questions for this person, for the job posting below.')).toBe(true);
    expect(p).toContain(JOB);
    expect(p).toContain('3 "about", 4 "experience"');
    for (const secret of [r.contact.email, r.contact.phone, r.contact.fullName]) expect(p).not.toContain(secret);
    // Without a posting, it aims at the role the resume points to.
    expect(interviewQuestionsPrompt(r, '')).toContain('for the kind of role their resume points to');
  });

  it('asks for more without repeating, and drops repeats it sends anyway', () => {
    const p = interviewQuestionsPrompt(sampleResume(), JOB, ['Tell me about yourself.']);
    expect(p.startsWith('Suggest more interview questions')).toBe(true);
    expect(p).toContain('- Tell me about yourself.');
    const out = parseInterviewQuestions(
      JSON.stringify({ questions: [{ group: 'about', question: 'Tell me about yourself!' }, { group: 'weird', question: '**Why Acme?**', why: 'Fit.' }] }),
      ['Tell me about yourself.'],
    );
    expect(out).toEqual([{ group: 'role', question: 'Why Acme?', why: 'Fit.' }]);
    expect(() => parseInterviewQuestions('{"questions": [{"group": "about", "question": "Hi?"}]}')).toThrow();
  });

  it('makes a question list through the provider', async () => {
    const { fn, prompts } = fakeFetch({
      questions: [
        { group: 'about', question: 'Tell me about yourself.', why: 'A quick story.' },
        { group: 'experience', question: 'Tell me about the billing rebuild.', why: 'Your part in it.' },
        { group: 'ask', question: 'What does success look like in 6 months?', why: 'Shows focus on results.' },
      ],
    });
    const out = await suggestInterviewQuestions(cfg, sampleResume(), JOB, { fetchImpl: fn });
    expect(out.map((q) => q.group)).toEqual(['about', 'experience', 'ask']);
    expect(prompts[0]).toContain('Prepare likely interview questions');
  });

  it('drafts talking points in the right shape for the question', async () => {
    const story = { group: 'experience' as const, question: 'Tell me about the billing rebuild.', why: 'Your part in it.' };
    expect(talkingPointsPrompt(sampleResume(), JOB, story)).toContain('"Situation: ...", "What I did: ...", "Result: ..."');
    expect(talkingPointsPrompt(sampleResume(), JOB, { ...story, group: 'about', question: 'Tell me about yourself.' })).toContain('where they are now');
    expect(talkingPointsPrompt(sampleResume(), JOB, story, 'Situation: old notes')).toContain('Improve these talking points');
    const { fn } = fakeFetch({ points: ['- Situation: invoices were wrong', '**What I did**: led 5 engineers', 'Result: errors fell 40%'] });
    expect(await draftTalkingPoints(cfg, sampleResume(), JOB, story, { fetchImpl: fn })).toEqual([
      'Situation: invoices were wrong',
      'What I did: led 5 engineers',
      'Result: errors fell 40%',
    ]);
  });

  it('gives feedback on a practice answer', async () => {
    const q = { group: 'experience' as const, question: 'Tell me about the billing rebuild.', why: '' };
    const answer = 'We rebuilt billing because invoices were wrong. I led five engineers and we cut errors by 40 percent in a year.';
    expect(answerFeedbackPrompt(sampleResume(), JOB, q, answer)).toContain(answer);
    await expect(reviewPracticeAnswer(cfg, sampleResume(), JOB, q, 'Too short.', {})).rejects.toThrow(/a little more/);
    const { fn } = fakeFetch({ answered: 'YES', summary: 'Clear and concrete.', strengths: ['Has a number'], improve: ['Say what you did'] });
    expect(await reviewPracticeAnswer(cfg, sampleResume(), JOB, q, answer, { fetchImpl: fn })).toEqual({
      answered: 'yes',
      summary: 'Clear and concrete.',
      strengths: ['Has a number'],
      improve: ['Say what you did'],
    });
    expect(parseAnswerFeedback('{"answered": "sort of", "improve": ["Shorter"]}').answered).toBe('partly');
    expect(() => parseAnswerFeedback('{"answered": "yes"}')).toThrow();
  });
});
