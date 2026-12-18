/**
 * Bullet checks: simple rules, no AI. A strong bullet starts with an action
 * verb, says what came of the work (with a number where possible), and skips
 * filler. Where a fix is safe to make mechanically ("Responsible for managing
 * …" → "Managed …"), the check offers the rewritten bullet.
 */

export const MAX_BULLET = 220;

export type BulletIssueId =
  | 'weak-start'
  | 'pronoun'
  | 'no-verb'
  | 'filler'
  | 'too-long'
  | 'too-short'
  | 'repeated-verb'
  | 'no-number';

export interface BulletIssue {
  id: BulletIssueId;
  message: string;
  /** The whole bullet, rewritten, when the fix is safe to make automatically. */
  fix?: string;
}

export interface BulletReport {
  /** Position in the original list (blank lines included). */
  index: number;
  text: string;
  issues: BulletIssue[];
  /** No issues apart from a missing number. */
  strong: boolean;
  hasNumber: boolean;
}

export interface BulletOptions {
  /** A current job: fixes use the present tense ("Manage"), otherwise the past ("Managed"). */
  current?: boolean;
  /** Check that bullets start with a verb (jobs). Project bullets often describe the project instead. */
  requireVerb?: boolean;
}

/* ------------------------------------------------------------------ */
/* Verbs                                                               */
/* ------------------------------------------------------------------ */

const VERBS = `
accelerate accomplish achieve acquire adapt address administer advance advise advocate align allocate analyze analyse
anticipate apply appoint approve architect arrange assemble assess assign assist attain attract audit author automate
balance benchmark bill boost brainstorm brand bridge budget build calculate campaign capture catalog champion chair
challenge clarify classify clean close coach code collaborate collect combine command communicate compile complete
compose compute conceive conceptualize conduct configure consolidate construct consult contract contribute control
convert convince cook coordinate correct counsel craft create cultivate curate customize cut debug decrease define
delegate deliver demonstrate deploy design detect determine develop devise diagnose digitize direct discover dispatch
document double draft drive earn edit educate eliminate enable encourage engage engineer enhance enlarge ensure
establish estimate evaluate examine exceed execute expand expedite experiment explain explore facilitate file finalize
forecast forge form formulate foster found fundraise gain gather generate govern greet grow guide halve handle head
help hire identify illustrate implement improve increase influence inform initiate innovate inspect inspire install
institute instruct integrate interpret interview introduce invent investigate launch lead lecture leverage lift
liaise load lower maintain manage map market master maximize measure mediate mentor merge migrate minimize mobilize
model moderate modernize monitor motivate navigate negotiate nurse onboard open operate optimize orchestrate organize
outperform overhaul oversee own pack paint partner perform pilot pioneer plan prepare present preserve prevent
prioritize process produce program promote propose prototype provide publish purchase qualify quantify raise rank
rebuild recommend reconcile record recruit redesign reduce refactor refine regulate reinforce relaunch remodel
renegotiate reorganize repair replace report represent research resolve restore restructure retain revamp review
revise revitalize rewrite run safeguard save scale schedule scope secure select sell serve set shape ship shrink
simplify solve source spearhead specify speak sponsor standardize steer stimulate stock streamline strengthen
structure summarize supervise supply support surpass survey sustain synthesize systematize tailor target teach test
track trade train transform translate treat triage triple troubleshoot tutor uncover unify update upgrade upsell use
utilize validate verify visualize volunteer weld win work write answer bring
`.trim().split(/\s+/);

const IRREGULAR_PAST: Record<string, string> = {
  bring: 'brought', build: 'built', cut: 'cut', drive: 'drove', grow: 'grew', lead: 'led', make: 'made', oversee: 'oversaw',
  rebuild: 'rebuilt', rewrite: 'rewrote', run: 'ran', sell: 'sold', set: 'set', shrink: 'shrank', speak: 'spoke',
  teach: 'taught', upsell: 'upsold', win: 'won', write: 'wrote', found: 'founded', forecast: 'forecast',
};

/** Short verbs that double their last letter: plan → planned, planning. */
const DOUBLES = new Set(['plan', 'ship', 'map', 'scrap', 'stop', 'drop', 'cap', 'control', 'program', 'refer', 'transfer', 'commit', 'submit', 'admit', 'run', 'win', 'cut', 'set']);

function pastOf(v: string): string {
  if (IRREGULAR_PAST[v]) return IRREGULAR_PAST[v];
  if (DOUBLES.has(v)) return `${v}${v.slice(-1)}ed`;
  if (v.endsWith('e')) return `${v}d`;
  if (/[^aeiou]y$/.test(v)) return `${v.slice(0, -1)}ied`;
  return `${v}ed`;
}

function gerundOf(v: string): string {
  if (v.endsWith('ie')) return `${v.slice(0, -2)}ying`;
  if (DOUBLES.has(v)) return `${v}${v.slice(-1)}ing`;
  if (v.endsWith('e') && !/(ee|ye|oe)$/.test(v)) return `${v.slice(0, -1)}ing`;
  return `${v}ing`;
}

function thirdOf(v: string): string {
  if (/(s|sh|ch|x|z|o)$/.test(v)) return `${v}es`;
  if (/[^aeiou]y$/.test(v)) return `${v.slice(0, -1)}ies`;
  return `${v}s`;
}

/** Every known form of every verb → its base form. */
const FORMS = new Map<string, string>();
for (const v of VERBS) {
  for (const f of [v, pastOf(v), thirdOf(v)]) if (!FORMS.has(f)) FORMS.set(f, v);
}
const GERUNDS = new Map(VERBS.map((v) => [gerundOf(v), v]));

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s: string) => s.toLowerCase().replace(/[^a-z'-]/g, '');

/** The verb a bullet starts with, as a base form ("Managed" → "manage"), or null. */
export function leadingVerb(text: string): string | null {
  const first = lower(clean(text).split(/\s+/)[0] ?? '');
  if (!first) return null;
  if (FORMS.has(first)) return FORMS.get(first)!;
  // Most other past-tense words are verbs too ("Spearheaded", "Shipped").
  if (/^[a-z]{3,}ed$/.test(first)) return first;
  return null;
}

/** The verb in the right tense for the job: "Manage" for a current role, "Managed" otherwise. */
export function verbFor(base: string, current: boolean): string {
  return cap(current ? base : pastOf(base));
}

/* ------------------------------------------------------------------ */
/* The checks                                                          */
/* ------------------------------------------------------------------ */

/** Strip list markers and stray quotes from the start. */
function clean(text: string): string {
  return (text ?? '').trim().replace(/^[•\-–—*·▪◦●]\s*/, '').trim();
}

const NUMBER_WORDS =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundreds?|thousands?|millions?|billions?|dozens?|doubled?|tripled?|halved|half)\b/i;

export const hasNumber = (text: string) => /\d/.test(text) || NUMBER_WORDS.test(text);

const FILLER =
  /\b(various|etc\.?|successfully|effectively|hard-?working|team player|detail[- ]oriented|results[- ]driven|go-getter|synergy|self-starter|passionate|think outside the box)\b/i;

const ENGLISH = /\b(the|and|to|of|for|with|a|an|in|on|by|from|into|across|over|per|team|new|our|their|users?|customers?|clients?)\b/i;

/** Rules about English verbs only make sense for English text. */
function looksEnglish(text: string): boolean {
  return leadingVerb(text) !== null || ENGLISH.test(text);
}

/** After "Managing": words that show it is used as a verb ("Managing a team", "Managing 12 stores"). */
const GERUND_AS_VERB = /^(a|an|the|our|their|its|all|new|multiple|several|over|more|both|each|every|and|daily|weekly|monthly|\d|\$|€|£)/i;

/** "Responsible for managing the team" → the verb ("manage") and what follows ("the team"). */
function gerundAfter(rest: string): { base: string; tail: string } | null {
  const m = rest.match(/^(\w+)\b\s*(.*)$/);
  if (!m) return null;
  const base = GERUNDS.get(m[1].toLowerCase());
  return base ? { base, tail: m[2] } : null;
}

/** duty: names a responsibility, not an action. vague: says nothing about what was done. hidden: hides the person's own part. */
type WeakKind = 'duty' | 'vague' | 'hidden';

const WEAK_STARTS: { re: RegExp; label: string; kind: WeakKind; gerund?: boolean }[] = [
  { re: /^(?:was |were )?responsible for\s+/i, label: 'Responsible for', kind: 'duty', gerund: true },
  { re: /^in charge of\s+/i, label: 'In charge of', kind: 'duty', gerund: true },
  { re: /^tasked with\s+/i, label: 'Tasked with', kind: 'duty', gerund: true },
  { re: /^(?:duties|responsibilities)\s+(?:included?|involved?)\s*:?\s*/i, label: 'Duties included', kind: 'duty', gerund: true },
  { re: /^my (?:role|job|duties|responsibilit(?:y|ies))\b[^a-z]*(?:was|were|included?)?\s*/i, label: 'My role was', kind: 'duty', gerund: true },
  { re: /^(?:worked|working)\s+(?:on|with|in|at)\s+/i, label: 'Worked on', kind: 'vague' },
  { re: /^helped(?:\s+to)?\s+/i, label: 'Helped', kind: 'hidden' },
  { re: /^assisted\s+(?:with|in)\s+/i, label: 'Assisted with', kind: 'hidden' },
  { re: /^(?:participated|involved)\s+in\s+/i, label: 'Participated in', kind: 'hidden' },
];

function weakMessage(label: string, kind: WeakKind, current: boolean): string {
  const verbs = current ? 'Lead, Build or Improve' : 'Led, Built or Improved';
  if (kind === 'duty') return `“${label}” lists a duty. Start with what you did instead, such as ${verbs}.`;
  if (kind === 'vague') return `“${label}” doesn’t say what you did. Start with an action verb, such as ${verbs}.`;
  return `“${label}” hides your part. Say what you did yourself, such as ${verbs}.`;
}

/**
 * A rewrite is safe only when the rest has no second "-ing" verb in a list:
 * "answering phones and filing" would become "Answered phones and filing".
 */
function safeTail(tail: string): boolean {
  return ![...tail.matchAll(/(?:,|\band|\bor)\s+(\w+ing)\b/gi)].some((m) => GERUNDS.has(m[1].toLowerCase()));
}

/** Check one bullet on its own (repeated verbs are checked across a list). */
export function checkBullet(raw: string, opts: BulletOptions = {}): BulletIssue[] {
  const text = clean(raw);
  const issues: BulletIssue[] = [];
  if (!text) return issues;
  const current = !!opts.current;
  const english = looksEnglish(text);

  let startHandled = false;
  if (english) {
    for (const w of WEAK_STARTS) {
      const m = text.match(w.re);
      if (!m) continue;
      const g = w.gerund ? gerundAfter(text.slice(m[0].length)) : null;
      issues.push({
        id: 'weak-start',
        message: weakMessage(w.label, w.kind, current),
        fix: g && safeTail(g.tail) ? [verbFor(g.base, current), g.tail].filter(Boolean).join(' ') : undefined,
      });
      startHandled = true;
      break;
    }

    if (!startHandled) {
      const pron = text.match(/^(I|We)\s+(\S+)\s*(.*)$/);
      if (pron) {
        issues.push({
          id: 'pronoun',
          message: 'Leave out “I” and “we”: resumes start bullets with the verb.',
          // Only when a verb follows: "I led…" → "Led…", but not "I am…".
          fix: leadingVerb(pron[2]) ? [cap(pron[2]), pron[3]].filter(Boolean).join(' ') : undefined,
        });
        startHandled = true;
      } else if (/\b(I|[Mm]e|[Mm]y|[Mm]yself)\b/.test(text)) {
        issues.push({ id: 'pronoun', message: 'Leave out “I”, “me” and “my”: write “Led a team of 5”, not “I led my team of 5”.' });
      }
    }

    if (!startHandled) {
      const adverb = text.match(/^(successfully|effectively|actively|efficiently|proactively|consistently)\s+(\S+)\s*(.*)$/i);
      const [firstWord, ...rest] = text.split(/\s+/);
      const gerund = GERUNDS.get(lower(firstWord));
      if (adverb && leadingVerb(adverb[2])) {
        issues.push({
          id: 'filler',
          message: `Drop “${cap(adverb[1].toLowerCase())}”: start with the verb, and let the result show it went well.`,
          fix: [cap(adverb[2]), adverb[3]].filter(Boolean).join(' '),
        });
        startHandled = true;
      } else if (gerund && opts.requireVerb && GERUND_AS_VERB.test(rest[0] ?? '') && safeTail(rest.join(' '))) {
        // "Managing a team of 5" → "Managed a team of 5". Not "Training program for…", where it's a noun.
        const verb = verbFor(gerund, current);
        issues.push({
          id: 'no-verb',
          message: `Start with “${verb}” rather than “${cap(lower(firstWord))}”: it reads as something you did.`,
          fix: [verb, ...rest].join(' '),
        });
        startHandled = true;
      } else if (opts.requireVerb && !leadingVerb(text)) {
        issues.push({
          id: 'no-verb',
          message: `Start with an action verb, such as ${current ? 'Lead, Build, Cut or Launch' : 'Led, Built, Cut or Launched'}, then say what came of it.`,
        });
      }
    }

    const filler = text.match(FILLER);
    if (filler && !issues.some((i) => i.id === 'filler')) {
      issues.push({ id: 'filler', message: `Cut filler such as “${filler[1]}”: say exactly what you did.` });
    }
  }

  if (text.length > MAX_BULLET) {
    issues.push({ id: 'too-long', message: `Long (${text.length} characters): keep it to one or two lines, under ${MAX_BULLET} characters.` });
  } else if (text.split(/\s+/).length < 4) {
    issues.push({ id: 'too-short', message: 'Short: say what you did and what came of it.' });
  }

  if (!hasNumber(text)) {
    issues.push({ id: 'no-number', message: 'No number yet. If you can, add how many, how much or how fast.' });
  }
  return issues;
}

/** Other verbs to try when one is used again. */
const ALTERNATIVES: Record<string, string[]> = {
  manage: ['lead', 'direct', 'oversee', 'run'],
  lead: ['direct', 'guide', 'drive', 'head'],
  develop: ['build', 'design', 'engineer', 'create'],
  create: ['build', 'design', 'launch', 'produce'],
  build: ['develop', 'engineer', 'launch', 'design'],
  improve: ['strengthen', 'streamline', 'boost', 'refine'],
  increase: ['grow', 'raise', 'boost', 'expand'],
  reduce: ['cut', 'lower', 'shrink', 'streamline'],
  implement: ['launch', 'deploy', 'introduce', 'roll out'],
  design: ['architect', 'shape', 'plan', 'craft'],
  support: ['enable', 'serve', 'assist', 'equip'],
  coordinate: ['organize', 'orchestrate', 'schedule', 'arrange'],
  analyze: ['assess', 'evaluate', 'examine', 'measure'],
  work: ['partner', 'deliver', 'build', 'collaborate'],
  help: ['enable', 'support', 'guide', 'partner'],
  handle: ['manage', 'resolve', 'process', 'run'],
};

function alternativesFor(base: string, current: boolean): string {
  const list = (ALTERNATIVES[base] ?? []).slice(0, 3);
  if (!list.length) return 'a different verb';
  return list.map((v) => (v.includes(' ') ? cap(current ? v : v.replace(/^(\w+)/, (w) => pastOf(w))) : verbFor(v, current))).join(', ');
}

/** Check every bullet of one job or project. Blank lines are skipped but keep their place. */
export function checkBullets(bullets: string[], opts: BulletOptions = {}): BulletReport[] {
  /** Verb → the word that first started a bullet with it. */
  const seen = new Map<string, string>();
  const reports: BulletReport[] = [];
  bullets.forEach((raw, index) => {
    const text = clean(raw);
    if (!text) return;
    const issues = checkBullet(text, opts);
    const verb = leadingVerb(text);
    // A weak start ("Helped…") already has its own tip.
    if (verb && looksEnglish(text) && !issues.some((i) => i.id === 'weak-start')) {
      const word = lower(text.split(/\s+/)[0]);
      const earlier = seen.get(verb);
      if (earlier === undefined) seen.set(verb, word);
      else {
        // Suggest verbs in this bullet's own tense: "Managed" → "Led", "Manage" → "Lead".
        const present = word === verb || word === thirdOf(verb);
        issues.push({ id: 'repeated-verb', message: `Another bullet already starts with “${cap(earlier)}”. Try ${alternativesFor(verb, present)}.` });
      }
    }
    // Most important first; the missing number always last.
    const order: BulletIssueId[] = ['weak-start', 'pronoun', 'no-verb', 'filler', 'repeated-verb', 'too-long', 'too-short', 'no-number'];
    issues.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    reports.push({
      index,
      text,
      issues,
      strong: issues.every((i) => i.id === 'no-number'),
      hasNumber: hasNumber(text),
    });
  });
  return reports;
}

/** Issues that mean a bullet doesn't start strong (used by the ATS checklist). */
export const START_ISSUES: BulletIssueId[] = ['weak-start', 'pronoun', 'no-verb'];
