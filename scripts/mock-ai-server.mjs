// A fake OpenAI-compatible AI server for trying the AI features without a key.
//   node scripts/mock-ai-server.mjs        → http://localhost:5199/v1
// In the app: AI settings → "Other (OpenAI-compatible)" → server address
// http://localhost:5199/v1 → Load list → mock-model. Answers are canned.
import { createServer } from 'node:http';

const PORT = Number(process.env.PORT ?? 5199);
const DELAY_MS = Number(process.env.DELAY_MS ?? 1200);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization, x-title',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function answer(system, prompt) {
  if (/connection test/i.test(system)) return 'OK';

  // The person's notes are the "- " lines right after the first line that mentions notes.
  const lines = prompt.split('\n');
  const at = lines.findIndex((l) => /notes/i.test(l) && l.trim().endsWith(':'));
  const notes = [];
  for (let i = at + 1; at >= 0 && i < lines.length && lines[i].startsWith('- '); i++) notes.push(lines[i].slice(2));
  const asked = [...prompt.matchAll(/^Q: (.+)\nA(?: \([^)]*\))?: (.+)$/gm)].map((m) => ({ q: m[1], a: m[2] }));
  const answers = asked.map((x) => x.a).filter((a) => a !== '(skipped)');

  // Follow-up rounds: ask once more when an answer is vague, otherwise write.
  // Each vague answer gets one follow-up; a vague reply to that gets another.
  const vague = answers.find((a) => /\b(a lot|lots|some|many|a few)\b/i.test(a) && !asked.some((x) => x.q.includes(`“${a}”`)));
  const followUp = vague
    ? JSON.stringify({ questions: [{ question: `You said “${vague}”. Roughly how many, or how much?`, hint: 'e.g. about 500 a month' }] })
    : null;
  const writeBullets = () => {
    const bullets = notes.map((n) => `Developed ${n.replace(/^(develop(ed)?|built|build)\s+/i, '').replace(/\.$/, '')}`);
    if (answers.length) bullets.push(`Delivered measurable results: ${answers.join('; ')}`);
    else bullets.push('Cut monthly reporting time by "30%" for a team of "8" analysts');
    return JSON.stringify({ bullets });
  };
  const intro = prompt.match(/^How the person wants to be introduced: "(.+)"\./m)?.[1];
  const writeSummary = () => JSON.stringify({
    summary: `${intro ?? 'Product manager'} who turns payments problems into products merchants rely on. Launched instant payouts used by 40,000 merchants and grew payment volume 35% year over year. Brings data-driven roadmapping and a record of shipping with engineering teams of "8".`,
  });

  if (/^Someone is writing resume bullet points for this \w+ and has answered your questions/.test(prompt)) return followUp ?? writeBullets();

  if (prompt.startsWith('Someone is writing resume bullet points')) {
    const first = notes[0] ?? 'this work';
    return JSON.stringify({
      questions: [
        { question: `How many people used or benefited from "${first}"?`, hint: 'e.g. about 2,000 users in the first 6 months' },
        { question: 'Did it save the company money or time? About how much?', hint: 'e.g. cut expense reporting from 3 days to 1' },
        { question: 'Which tools or technologies did you use?', hint: 'e.g. React Native and Firebase' },
        { question: 'Did you build it alone or lead a team?', hint: 'e.g. led a team of 3 developers' },
      ],
    });
  }

  if (prompt.startsWith('Write resume bullet points')) return writeBullets();

  if (/^(Write|Improve) (a|the|the current) professional summary/.test(prompt)) return writeSummary();

  if (/^(Write a cover letter|Improve this cover letter)/.test(prompt)) {
    const mention = prompt.match(/^What the person wants to mention: "(.+)"\./m)?.[1];
    const improving = prompt.startsWith('Improve');
    return JSON.stringify({
      company: 'Acme Payments',
      hiringManager: '',
      paragraphs: [
        `${improving ? 'Here is a sharper take: ' : ''}I would love to bring eight years of payments product experience to the Senior Product Manager role at Acme Payments. I build products merchants rely on every day, and your focus on making payouts instant for small businesses is exactly the problem I have spent the last four years solving.`,
        'At Northwind, I launched instant payouts used by 40,000 merchants and grew payment volume 35% year over year. I partner closely with engineering, design and risk teams, and I lead with data: every roadmap decision I make starts with what merchants actually do, not what we assume.',
        `Your posting asks for someone who can turn messy merchant feedback into a clear roadmap. That is the part of the job I enjoy most, and I would bring a record of shipping with engineering teams of "8" and a habit of measuring what matters.${mention ? ` ${mention.replace(/\.?$/, '.')}` : ''}`,
        'I would welcome the chance to talk about how I could help Acme Payments grow with its merchants.',
      ],
    });
  }

  if (/^(Prepare likely|Suggest more) interview questions/.test(prompt)) {
    if (prompt.startsWith('Suggest more')) {
      return JSON.stringify({
        questions: [
          { group: 'experience', question: 'Tell me about a product you decided not to build. How did you decide?', why: 'They want to see how you say no and prioritize.' },
          { group: 'experience', question: 'Describe a launch that went wrong. What did you do next?', why: 'They want to see how you handle pressure and learn.' },
          { group: 'role', question: 'How would you measure the success of a payouts feature?', why: 'They want to see you pick the right metrics.' },
          { group: 'role', question: 'How do you work with risk and compliance teams?', why: 'Payments products need close work with risk.' },
          { group: 'role', question: 'What would you do in your first 90 days here?', why: 'They want a clear, realistic plan.' },
          { group: 'about', question: 'What kind of team do you do your best work in?', why: 'They want to know if you will fit the team.' },
        ],
      });
    }
    return JSON.stringify({
      questions: [
        { group: 'about', question: 'Tell me about yourself.', why: 'They want a 1-minute story of where you are and why this job is next.' },
        { group: 'about', question: 'Why do you want this role at Acme Payments?', why: 'They want to see you know what the job is and why it fits you.' },
        { group: 'about', question: 'What are you looking for in your next role?', why: 'They want to know if this job will keep you motivated.' },
        { group: 'experience', question: 'Tell me about launching instant payouts. What was your part in it?', why: 'They want to hear what you did yourself and what came of it.' },
        { group: 'experience', question: 'How did you grow payment volume 35% year over year?', why: 'They want to see how you find and act on growth levers.' },
        { group: 'experience', question: 'Tell me about a time you disagreed with engineering. What happened?', why: 'They want to see how you handle conflict and still ship.' },
        { group: 'experience', question: 'Describe a decision you made with incomplete data.', why: 'They want to see your judgement under uncertainty.' },
        { group: 'role', question: 'How do you decide what goes on the roadmap?', why: 'They want a clear, repeatable way of prioritizing.' },
        { group: 'role', question: 'The role mentions SQL. How do you use data day to day?', why: 'The posting asks for hands-on data skills.' },
        { group: 'role', question: 'Have you worked on fraud or risk products?', why: 'The posting asks for this and your resume does not show it yet.' },
        { group: 'ask', question: 'What does success look like for this role in the first six months?', why: 'Shows you think about results, and tells you what they expect.' },
        { group: 'ask', question: 'How do product and engineering plan work together here?', why: 'Shows how the team really works.' },
      ],
    });
  }

  if (/^(Write talking points|Improve these talking points) for an interview question/.test(prompt)) {
    const q = prompt.match(/^Question: "(.+)"$/m)?.[1] ?? '';
    if (/yourself/i.test(q)) {
      return JSON.stringify({ points: ['Now: senior product manager for payments at Fabrikam', 'Before: data analyst, so I lead with numbers', 'Biggest win: instant payouts used by 40,000 merchants', 'Next: a bigger payments platform, like this one'] });
    }
    return JSON.stringify({
      points: [
        'Situation: merchants waited days for their money, and churn was rising',
        'What I did: led discovery with "20" merchants and wrote the plan with engineering and risk',
        'Result: launched instant payouts, now used by 40,000 merchants',
        'Why it matters here: your posting asks for faster payouts for small businesses',
      ],
    });
  }

  if (prompt.startsWith('Give feedback on this practice answer')) {
    const answer = prompt.match(/typed the way they would say it:\n"""\n([\s\S]*?)\n"""/)?.[1] ?? '';
    const we = (answer.match(/\b(we|our|us)\b/gi) ?? []).length;
    const i = (answer.match(/\b(I|my|me)\b/g) ?? []).length;
    const hasNum = /\d/.test(answer);
    return JSON.stringify({
      answered: hasNum ? 'yes' : 'partly',
      summary: hasNum ? 'A clear, confident answer with a concrete result.' : 'A good start, but it stops before the result.',
      strengths: ['You set up the situation quickly, in one sentence.', 'You name the merchants you were helping, which keeps it concrete.'],
      improve: [
        ...(we > i ? [`You say “we” ${we} times and “I” ${i} times. Say what you did yourself.`] : []),
        ...(hasNum ? [] : ['End with the result, and a number if you have one: how many merchants use it now?']),
        'Finish with one sentence linking it to this job.',
      ],
    });
  }

  if (prompt.startsWith('Compare this resume')) {
    return JSON.stringify({
      matchedKeywords: ['TypeScript', 'AWS', 'Data pipelines', 'Mentoring'],
      missingKeywords: [
        { keyword: 'Kubernetes', advice: 'Add it to Skills if you have used it, or mention it in a bullet about deployments.' },
        { keyword: 'GraphQL', advice: 'Mention it in your most recent job if you built GraphQL APIs.' },
      ],
      skillsToAdd: ['Event-driven architecture', 'Code review'],
      summary: 'Senior software engineer who builds reliable billing and data platforms in TypeScript and Go on AWS. Led a team of 5 to cut invoice errors by 40% and mentors engineers through code review.',
      tips: ['Move the billing platform bullet to the top of your current job.', 'Use the posting’s phrase “distributed systems” in your summary if it fits.'],
    });
  }

  if (prompt.startsWith('Review this resume')) {
    const firstJob = prompt.match(/\[(E1)\]/)?.[1] ?? '';
    return JSON.stringify({
      score: 72,
      verdict: 'A solid resume that needs sharper, measurable results before it competes at a top company.',
      benchmark: 'Strong resumes at top companies lead almost every bullet with a measurable result and show the scope of each role. This one has clear structure and good keywords, but several bullets describe duties rather than outcomes.',
      areas: {
        impact: { score: 6, note: 'Only a few bullets show numbers; most describe tasks.' },
        clarity: { score: 8, note: 'Bullets are short and start with action verbs.' },
        relevance: { score: 7, note: 'Skills match product roles well; the summary could name the target role.' },
        presentation: { score: 8, note: 'Clean structure and a sensible length.' },
      },
      strengths: ['Clear, consistent structure with standard headings.', 'Recent roles show steady progression.', 'Skills list matches common product manager keywords.'],
      improvements: [
        { priority: 'high', title: 'Lead with results in your current role', detail: 'Rewrite each bullet in your most recent job to start with the outcome, then how you got there.', section: 'experience', entry: firstJob, example: 'Grew payment volume "35%" year over year by launching instant payouts for "40,000" merchants' },
        { priority: 'medium', title: 'Name your target role in the summary', detail: 'Open the summary with the role you want so a recruiter knows where you fit in the first line.', section: 'summary', entry: '', example: '' },
        { priority: 'low', title: 'Group your skills', detail: 'Split skills into groups such as Product, Data and Tools so they are faster to scan.', section: 'skills', entry: '', example: '' },
      ],
    });
  }

  if (prompt.startsWith('Write the Skills section')) {
    const forJob = prompt.includes('for the job posting below');
    return JSON.stringify({
      groups: [
        { category: 'Product', items: ['Product Management', 'Roadmapping', 'A/B Testing', 'User Research'] },
        { category: 'Data', items: ['SQL', 'Python', 'Tableau', 'Excel'] },
        { category: 'Payments', items: ['Payments', 'Fintech', 'Merchant onboarding'] },
      ],
      ...(forJob ? { notInResume: ['Kubernetes', 'GraphQL'] } : {}),
    });
  }

  if (prompt.startsWith('Extract this')) {
    return JSON.stringify({
      contact: { fullName: 'Jane Doe', headline: 'Data Analyst', email: 'jane.doe@example.com', phone: '555-123-4567', location: 'Chicago, IL', linkedin: 'linkedin.com/in/janedoe', website: '' },
      summary: 'Data analyst with 5 years of experience turning messy data into clear decisions for retail teams.',
      experience: [
        { title: 'Senior Data Analyst', company: 'Globex Corporation', location: 'Chicago, IL', start: '2021-03', end: '', current: true, bullets: ['Built a forecasting model that cut stockouts by 18%.', 'Automated weekly reporting, saving 6 hours per week.'] },
        { title: 'Data Analyst', company: 'Initech', location: '', start: '2018-06', end: '2021-02', current: false, bullets: ['Created Tableau dashboards for 12 regional managers.'] },
      ],
      education: [{ school: 'University of Illinois', degree: 'B.S.', field: 'Statistics', location: '', start: '', end: '2018-05', gpa: '', details: [] }],
      skills: [{ category: '', items: ['Python', 'SQL', 'Tableau', 'Excel', 'A/B Testing'] }],
      certifications: [],
      projects: [],
      languages: [],
      otherSections: [{ title: 'Interests', entries: [{ heading: 'Chess, trail running', subheading: '', dates: '', bullets: [] }] }],
      unplaced: [],
    });
  }

  return 'I am a mock server and only know the prompts this app sends.';
}

createServer((req, res) => {
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
  const send = (status, body) => res.writeHead(status, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify(body));

  if (req.method === 'GET' && req.url === '/v1/models') {
    return send(200, { data: [{ id: 'mock-model', object: 'model' }] });
  }
  if (req.method === 'POST' && req.url === '/v1/chat/completions') {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      const system = body.messages?.find((m) => m.role === 'system')?.content ?? '';
      const prompt = body.messages?.find((m) => m.role === 'user')?.content ?? '';
      console.log(`[mock-ai] ${prompt.split('\n')[0].slice(0, 70)}`);
      setTimeout(() => send(200, { choices: [{ message: { role: 'assistant', content: answer(system, prompt) }, finish_reason: 'stop' }] }), DELAY_MS);
    });
    return;
  }
  send(404, { error: { message: `Not found: ${req.method} ${req.url}` } });
}).listen(PORT, () => console.log(`Mock AI server on http://localhost:${PORT}/v1`));
