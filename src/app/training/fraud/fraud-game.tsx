'use client';

// "Scam or Legit?" — phone-first fraud training. Learn first, then test:
//   Intro → 6 lessons → 6 Golden Rules → 10 cards (swipe left = scam, right = legit) → Results → Record → Certificate
// The server deals the 10 cards (/api/fraud-training/start) and grades them (/submit); the score shown here
// uses the same rules (src/lib/fraud-training/game.ts). Progress is kept in localStorage so a closed tab
// picks up where it left off.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Check, ChevronLeft, ChevronRight, Flame, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { GOLDEN_RULES, ROUNDS, type Answer } from '@/lib/fraud-training/cards';
import { LESSONS, lessonForCard } from '@/lib/fraud-training/lessons';
import {
  LOCATIONS, PASS_CORRECT, TOTAL_CARDS, badgeFor, cardById, gradeRun, locationLabel, quarterLabel, quarterOf,
  type AnswerInput, type SubmitResult,
} from '@/lib/fraud-training/game';
import { CardFront } from './card-views';

type Step = 'intro' | 'lesson' | 'rules' | 'test' | 'results' | 'done';
interface Run { token: string; quarter: string; ids: string[]; startedAt: number }
interface Saved { step: Step; lesson: number; run: Run | null; answers: AnswerInput[]; expired?: boolean }

const STATE_KEY = 'hb-fraud-v2';
const LEARNED_KEY = 'hb-fraud-learned-v2'; // set once someone has reached the Golden Rules
const PLAYER_KEY = 'hb-fraud-player-v1';
const OLD_KEYS = ['hb-fraud-run-v1', 'hb-fraud-sound-v1'];
const RUN_MAX_AGE = 5.5 * 3600 * 1000; // run tokens last 6 hours on the server
const SWIPE_AT = 90; // px, test cards
const UNITS = LESSONS.length + 1 + TOTAL_CARDS; // progress: 6 lessons + rules + 10 questions

// Bold the part of each Golden Rule people should remember.
const RULE_KEY = ['= scam', 'a number you already have', 'never text you asking for gift cards or money', 'Never share login codes or passwords', 'never collect money on the spot', 'stop and get a manager'];

const ls = {
  get<T>(k: string): T | null { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : null; } catch { return null; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

const reducedMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

function confetti() {
  if (reducedMotion()) return;
  const box = document.createElement('div'); box.className = 'ft-confetti';
  const cols = ['#f3c15a', '#e39536', '#f6efe4', '#9ad27f', '#ff7a5c'];
  for (let i = 0; i < 60; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`; p.style.background = cols[i % cols.length];
    p.style.animationDuration = `${1.8 + Math.random() * 1.6}s`; p.style.animationDelay = `${Math.random() * 0.6}s`;
    p.style.setProperty('--dx', `${Math.random() * 140 - 70}px`); p.style.setProperty('--rot', `${Math.random() * 900 - 450}deg`);
    box.appendChild(p);
  }
  document.body.appendChild(box); setTimeout(() => box.remove(), 4200);
}

function ruleText(r: string, i: number) {
  const k = RULE_KEY[i], at = k ? r.indexOf(k) : -1;
  if (at < 0) return r;
  return <>{r.slice(0, at)}<b>{k}</b>{r.slice(at + k.length)}</>;
}

export function FraudGame() {
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<Step>('intro');
  const [lesson, setLesson] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [run, setRun] = useState<Run | null>(null);
  const [answers, setAnswers] = useState<AnswerInput[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [learned, setLearned] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [flash, setFlash] = useState<'' | 'good' | 'bad'>('');
  const [cardAnim, setCardAnim] = useState<'enter' | 'shake' | ''>('enter');
  const [result, setResult] = useState<SubmitResult['attempt'] | null>(null);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [loc, setLoc] = useState('');
  const shownAt = useRef(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; dx: number } | null>(null);
  const lessonSwipe = useRef<{ x: number; y: number } | null>(null);
  const celebrated = useRef(false);
  const quarter = run?.quarter ?? quarterOf();

  // Load saved progress once (client only).
  useEffect(() => {
    OLD_KEYS.forEach(ls.del);
    const s = ls.get<Saved>(STATE_KEY);
    const p = ls.get<{ first: string; last: string; loc: string }>(PLAYER_KEY);
    setLearned(ls.get<boolean>(LEARNED_KEY) === true);
    if (p) { setFirst(p.first ?? ''); setLast(p.last ?? ''); setLoc(p.loc ?? ''); }
    if (s && s.step && s.step !== 'intro' && s.step !== 'done') {
      // a test older than the server's token lifetime can't be submitted: keep the learning, drop the test
      if (s.run && Date.now() - s.run.startedAt > RUN_MAX_AGE) setSaved({ step: 'rules', lesson: LESSONS.length - 1, run: null, answers: [], expired: true });
      else setSaved(s);
    }
    setReady(true);
  }, []);

  // Save progress on every change (after the initial load).
  useEffect(() => {
    if (!ready) return;
    if (step === 'intro') return; // don't overwrite a resumable save while the intro is showing
    if (step === 'done') { ls.del(STATE_KEY); return; }
    ls.set(STATE_KEY, { step, lesson, run, answers } satisfies Saved);
  }, [ready, step, lesson, run, answers]);

  const scrollTop = () => bodyRef.current?.scrollTo({ top: 0 });
  const graded = useMemo(() => gradeRun(answers), [answers]);
  const i = answers.length - (revealed ? 1 : 0); // index of the card on screen
  const card = run ? cardById(run.ids[Math.min(i, run.ids.length - 1)]) : undefined;
  const lastGraded = graded.graded[graded.graded.length - 1];
  const streak = lastGraded?.correct ? lastGraded.streak : 0;

  function goLesson(n: number) {
    setDir(n >= lesson ? 1 : -1);
    if (n >= LESSONS.length) { setStep('rules'); setLearned(true); ls.set(LEARNED_KEY, true); }
    else if (n < 0) setStep('intro');
    else { setLesson(n); setStep('lesson'); }
    scrollTop();
  }

  function startLearning() {
    setSaved(null); setRun(null); setAnswers([]); setResult(null); setNotice(''); setError('');
    ls.del(STATE_KEY);
    setDir(1); setLesson(0); setStep('lesson');
  }

  function resume() {
    if (!saved) return;
    setStep(saved.step); setLesson(saved.lesson ?? 0); setRun(saved.run); setAnswers(saved.answers ?? []); setRevealed(false);
    if (saved.expired) setNotice('That test timed out. Start a fresh one when you’re ready.');
    setSaved(null); setCardAnim('enter'); shownAt.current = performance.now();
  }

  async function startTest() {
    setBusy(true); setError(''); setNotice('');
    try {
      const r = await fetch('/api/fraud-training/start', { method: 'POST', cache: 'no-store' });
      const d = await r.json();
      if (!d.ok) throw new Error(r.status === 429 ? 'Too many tries from this phone. Wait a few minutes, then tap Start again.' : 'start');
      setRun({ token: d.token, quarter: d.quarter, ids: d.ids, startedAt: Date.now() });
      setAnswers([]); setRevealed(false); setResult(null); setSaved(null); celebrated.current = false;
      setStep('test'); setCardAnim('enter'); shownAt.current = performance.now();
    } catch (e) {
      setError(e instanceof Error && e.message !== 'start' ? e.message : 'Can’t reach the server. Check your Wi-Fi or signal, then tap Start again.');
    } finally { setBusy(false); }
  }

  function answer(a: Answer) {
    if (!run || !card || revealed || step !== 'test') return;
    const ms = Math.round(performance.now() - shownAt.current);
    const ok = card.answer === a;
    setAnswers([...answers, { id: card.id, answer: a, ms }]); setRevealed(true);
    resetDrag();
    try { navigator.vibrate?.(ok ? 25 : [70, 50, 70]); } catch { /* not supported (iPhone) */ }
    setFlash(ok ? 'good' : 'bad'); setTimeout(() => setFlash(''), 650);
    setCardAnim(ok ? '' : 'shake');
  }

  function nextCard() {
    if (!run) return;
    setRevealed(false); setCardAnim('enter');
    if (answers.length >= run.ids.length) {
      setStep('results'); scrollTop();
      if (gradeRun(answers).correct >= PASS_CORRECT && !celebrated.current) { celebrated.current = true; confetti(); }
      return;
    }
    shownAt.current = performance.now();
  }

  // ─── swipe: test cards ───
  function setDragStyle(dx: number) {
    const el = wrapRef.current; if (!el) return;
    el.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 16}deg)` : '';
    el.style.transition = dx ? 'none' : 'transform .25s ease';
    const s = el.querySelectorAll<HTMLElement>('.ft-stamp');
    if (s.length === 2) {
      s[0].style.opacity = String(Math.min(1, Math.max(0, -dx / SWIPE_AT)));
      s[1].style.opacity = String(Math.min(1, Math.max(0, dx / SWIPE_AT)));
    }
  }
  function resetDrag() { drag.current = null; setDragStyle(0); }
  const onDown = (e: React.PointerEvent) => {
    if (revealed || step !== 'test') return;
    drag.current = { id: e.pointerId, x: e.clientX, dx: 0 };
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    d.dx = e.clientX - d.x; setDragStyle(d.dx);
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    if (Math.abs(d.dx) >= SWIPE_AT) answer(d.dx < 0 ? 'scam' : 'legit'); else resetDrag();
  };

  // ─── swipe: lessons (left = next, right = back); vertical scrolling still works ───
  const lessonDown = (e: React.PointerEvent) => { lessonSwipe.current = { x: e.clientX, y: e.clientY }; };
  const lessonUp = (e: React.PointerEvent) => {
    const s = lessonSwipe.current; lessonSwipe.current = null; if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) goLesson(lesson + (dx < 0 ? 1 : -1));
  };

  async function submit() {
    if (!run) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/fraud-training/submit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ token: run.token, answers, firstName: first, lastName: last, location: loc }),
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.error || 'Couldn’t save. Check your connection and tap Submit again.');
      ls.set(PLAYER_KEY, { first, last, loc });
      setResult(d.attempt); setStep('done'); scrollTop();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t save. Check your connection and tap Submit again.');
    } finally { setBusy(false); }
  }

  if (!ready) return <div className="ft-shell" />;

  // ─── shell pieces ───
  const progressUnits = step === 'lesson' ? lesson + 1 : step === 'rules' ? LESSONS.length + 1 : step === 'test' ? LESSONS.length + 1 + answers.length : UNITS;
  const stepLabel = step === 'lesson' ? `Lesson ${lesson + 1} of ${LESSONS.length}` : step === 'rules' ? 'Golden rules' : step === 'test' ? `Question ${Math.min(i + 1, TOTAL_CARDS)} of ${TOTAL_CARDS}` : 'Results';
  const top = (back?: () => void, right?: React.ReactNode) => (
    <header className="ft-top">
      <div className="ft-toprow">
        {back ? <button type="button" className="ft-iconbtn" aria-label="Back" onClick={back}><ChevronLeft /></button> : <span className="ft-iconbtn-space" />}
        <span className="ft-steplabel" aria-live="polite">{stepLabel}</span>
        {right ?? <span className="ft-iconbtn-space" />}
      </div>
      <div className="ft-progress" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={UNITS} aria-valuenow={progressUnits}>
        <i style={{ width: `${(progressUnits / UNITS) * 100}%` }} />
        <b style={{ left: `${((LESSONS.length + 1) / UNITS) * 100}%` }} aria-hidden="true" />
      </div>
    </header>
  );

  // ─── Intro ───
  if (step === 'intro') {
    const savedLabel = saved ? (saved.step === 'lesson' ? `Lesson ${saved.lesson + 1} of ${LESSONS.length}` : saved.step === 'rules' ? 'the golden rules' : saved.step === 'test' ? `question ${Math.min((saved.answers?.length ?? 0) + 1, TOTAL_CARDS)} of ${TOTAL_CARDS}` : 'your results') : '';
    return (
      <div className="ft-shell ft-glow">
        <main className="ft-body ft-intro">
          <div className="ft-wrap">
            <span className="ft-kick">High Bank · fraud training</span>
            <span className="ft-quarter">{quarterLabel(quarter)} Check-in</span>
            <h1 className="ft-title">Scam <span>or legit?</span></h1>
            <p className="ft-lede">Scammers target restaurants every day. Here’s how to spot them.</p>
            <ul className="ft-plan" aria-label="What's in it">
              <li><b>6</b><span>short lessons</span></li>
              <li><b>10</b><span>quick questions</span></li>
              <li><b>~6</b><span>minutes</span></li>
            </ul>
            <p className="ft-small">Get 8 of 10 right to complete this quarter.</p>
          </div>
        </main>
        <footer className="ft-bar">
          {error && <p className="ft-error" role="alert">{error}</p>}
          {saved ? (
            <>
              <button type="button" className="ft-big" onClick={resume}>Continue from {savedLabel}</button>
              <button type="button" className="ft-ghost" onClick={startLearning}>Start over</button>
            </>
          ) : (
            <>
              <button type="button" className="ft-big" onClick={startLearning}>Start</button>
              {learned && <button type="button" className="ft-ghost" disabled={busy} onClick={startTest}>{busy ? 'Dealing…' : 'Skip to the test'}</button>}
            </>
          )}
        </footer>
      </div>
    );
  }

  // ─── Lessons ───
  if (step === 'lesson') {
    const L = LESSONS[lesson];
    const marks = L.flags.flatMap((f, n) => (f.mark ? [{ text: f.mark, n: n + 1 }] : []));
    return (
      <div className="ft-shell">
        {top(() => goLesson(lesson - 1))}
        <main className="ft-body" ref={bodyRef} onPointerDown={lessonDown} onPointerUp={lessonUp} style={{ touchAction: 'pan-y' }}>
          <article className={`ft-wrap ft-lessoncard ${dir > 0 ? 'from-right' : 'from-left'}`} key={L.id} data-lesson={L.id}>
            <span className="ft-kick">{L.kicker}</span>
            <h2 className="ft-h2">{L.title}</h2>
            <div className="ft-mock" aria-label="Example">
              <CardFront card={L.mock} marks={marks} />
            </div>
            <section aria-label="Red flags">
              <h3 className="ft-label">Red flags</h3>
              <ol className="ft-flags">
                {L.flags.map((f, n) => <li key={n}><span className="ft-pin big" aria-hidden="true">{n + 1}</span><span>{f.text}</span></li>)}
              </ol>
            </section>
            <section className="ft-do" aria-label="What to do">
              <h3 className="ft-label"><ShieldCheck />What to do</h3>
              <p>{L.whatToDo}</p>
            </section>
          </article>
        </main>
        <footer className="ft-bar">
          <button type="button" className="ft-big" onClick={() => goLesson(lesson + 1)}>
            {lesson === LESSONS.length - 1 ? 'The golden rules' : 'Next'}<ChevronRight className="ft-btnicon" />
          </button>
        </footer>
      </div>
    );
  }

  // ─── Golden Rules ───
  if (step === 'rules') {
    return (
      <div className="ft-shell">
        {top(() => goLesson(LESSONS.length - 1))}
        <main className="ft-body" ref={bodyRef}>
          <div className="ft-wrap">
            <span className="ft-kick">Remember these</span>
            <h2 className="ft-h2">The 6 golden rules</h2>
            <ol className="ft-laminate" data-rules>
              {GOLDEN_RULES.map((r, n) => <li key={n}><span className="n">{n + 1}</span><span>{ruleText(r, n)}</span></li>)}
            </ol>
          </div>
        </main>
        <footer className="ft-bar">
          {notice && <p className="ft-note">{notice}</p>}
          {error && <p className="ft-error" role="alert">{error}</p>}
          <p className="ft-ready">Ready? 10 quick ones.</p>
          <button type="button" className="ft-big" disabled={busy} onClick={startTest}>{busy ? 'Dealing…' : 'Start the test'}</button>
        </footer>
      </div>
    );
  }

  // ─── Test ───
  if (step === 'test' && run && card) {
    const g = lastGraded;
    const roundTitle = ROUNDS.find((r) => r.n === card.round)?.title ?? '';
    return (
      <div className="ft-shell">
        <div className={`ft-flash ${flash}`} />
        {top(undefined, <span className="ft-scorebox" aria-label={`Score ${graded.score}`}>{graded.score.toLocaleString('en-US')}</span>)}
        <main className="ft-body ft-testbody">
          <div className="ft-wrap ft-testwrap">
            <div className="ft-testmeta">
              <span className="ft-roundchip">{roundTitle}</span>
              <span className="ft-streak" style={{ visibility: streak >= 3 ? 'visible' : 'hidden' }}><Flame />{streak} in a row</span>
            </div>
            <div className="ft-stage">
              <div
                ref={wrapRef} key={card.id}
                className={`ft-cardwrap ${cardAnim}`}
                style={{ touchAction: revealed ? 'pan-y' : 'none' }}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={resetDrag}
                onAnimationEnd={() => setCardAnim('')}
                data-card={card.id}
              >
                <div className={`ft-flip ${revealed ? 'flipped' : ''}`}>
                  <CardFront card={card} />
                  <div className="ft-face ft-back" aria-live="polite">
                    {revealed && g && (
                      <>
                        <div className={`ft-verdict ${g.correct ? 'good' : 'bad'}`}>
                          <h3>{g.correct ? <><Check />Correct</> : <><X />Not quite</>}</h3>
                          <p>This one is {card.answer === 'scam' ? 'a scam' : 'legit'}.{g.correct && <span className="ft-points"> +{g.points}</span>}</p>
                        </div>
                        <div className="ft-lesson">
                          <div><h4>{card.answer === 'scam' ? 'Red flag' : 'Why it’s fine'}</h4><p>{card.redFlag ?? card.whyLegit}</p></div>
                          <div><h4>What to do</h4><p>{card.whatToDo}</p></div>
                          {card.rule && <span className="ft-rulechip">Golden rule {card.rule}: {GOLDEN_RULES[card.rule - 1]}</span>}
                        </div>
                      </>
                    )}
                  </div>
                </div>
                <span className="ft-stamp scam" aria-hidden="true">Scam</span>
                <span className="ft-stamp legit" aria-hidden="true">Legit</span>
              </div>
            </div>
          </div>
        </main>
        <footer className="ft-bar">
          {revealed ? (
            <button type="button" className="ft-big" onClick={nextCard}>
              {answers.length >= run.ids.length ? 'See my results' : 'Next question'}<ChevronRight className="ft-btnicon" />
            </button>
          ) : (
            <>
              <div className="ft-answer-row">
                <button type="button" className="ft-answer scam" onClick={() => answer('scam')}><X />Scam</button>
                <button type="button" className="ft-answer legit" onClick={() => answer('legit')}>Legit<Check /></button>
              </div>
              <p className="ft-hint">Or swipe: left = scam, right = legit</p>
            </>
          )}
        </footer>
      </div>
    );
  }

  // ─── Results + record ───
  if (step === 'results' && run) {
    const pass = graded.correct >= PASS_CORRECT, badge = badgeFor(graded.percent);
    const missed = graded.graded.filter((x) => !x.correct).map((x) => cardById(x.id)!).filter(Boolean);
    return (
      <div className="ft-shell ft-glow">
        {top()}
        <main className="ft-body" ref={bodyRef}>
          <div className="ft-wrap">
            <div className={`ft-result ${pass ? 'pass' : ''}`} data-result={pass ? 'pass' : 'fail'}>
              <span className="ft-label">{quarterLabel(run.quarter)} Check-in</span>
              <span className="score">{graded.correct}<small> of {graded.total}</small></span>
              <span className={`ft-badge ${pass ? '' : 'rookie'}`}>{pass ? <Award /> : <RotateCcw />}{badge}</span>
              <span className="ft-small">{graded.score.toLocaleString('en-US')} points{graded.bestStreak >= 3 ? ` · best streak ${graded.bestStreak} in a row` : ''}</span>
            </div>
            {pass
              ? <p className="ft-lede">Nice work. Record your completion below to get your certificate.</p>
              : <div className="ft-warn">You need <b>8 of 10</b> to complete this quarter. Record this attempt below, then try again with a fresh set of cards.</div>}

            {missed.length > 0 && (
              <section className="ft-section">
                <h3>What you missed</h3>
                {missed.map((c) => {
                  const L = LESSONS[lessonForCard(c)];
                  return (
                    <div className="ft-miss" key={c.id}>
                      <span className={`tag ${c.answer}`}>{c.answer === 'scam' ? 'Scam' : 'Legit'} · {c.sender}</span>
                      <span className="quote">“{c.content.length > 120 ? c.content.slice(0, 117) + '…' : c.content}”</span>
                      <p>{c.redFlag ?? c.whyLegit}</p>
                      <p><b>Do this:</b> {c.whatToDo}</p>
                      <span className="ft-from">From lesson {LESSONS.indexOf(L) + 1}: {L.title}</span>
                    </div>
                  );
                })}
              </section>
            )}

            <section className="ft-section" aria-labelledby="ft-record">
              <h3 id="ft-record">Record your completion</h3>
              <div className="ft-field"><label htmlFor="ft-first">First name</label>
                <input id="ft-first" className="ft-input" value={first} maxLength={40} autoComplete="given-name" onChange={(e) => setFirst(e.target.value)} /></div>
              <div className="ft-field"><label htmlFor="ft-last">Last name</label>
                <input id="ft-last" className="ft-input" value={last} maxLength={40} autoComplete="family-name" onChange={(e) => setLast(e.target.value)} /></div>
              <div className="ft-field"><span className="ft-fieldlabel" id="ft-loc-label">Location</span>
                <div className="ft-locs" role="radiogroup" aria-labelledby="ft-loc-label">
                  {LOCATIONS.map((l) => (
                    <button key={l.value} type="button" role="radio" aria-checked={loc === l.value} className={`ft-loc ${loc === l.value ? 'on' : ''}`} onClick={() => setLoc(l.value)}>{l.label}</button>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </main>
        <footer className="ft-bar">
          {error && <p className="ft-error" role="alert">{error}</p>}
          <button type="button" className="ft-big gold" disabled={busy || !first.trim() || !last.trim() || !loc} onClick={submit}>
            {busy ? 'Saving…' : !first.trim() || !last.trim() ? 'Enter your name to submit' : !loc ? 'Pick your location' : 'Submit'}
          </button>
        </footer>
      </div>
    );
  }

  if (step === 'done' && result) {
    return <DoneScreen result={result} busy={busy} error={error} onAgain={startTest} onReview={() => { setResult(null); setRun(null); setAnswers([]); goLesson(0); }} />;
  }

  // Anything unexpected (e.g. a saved test whose card list no longer exists): start clean.
  return (
    <div className="ft-shell ft-glow">
      <main className="ft-body"><div className="ft-wrap"><p className="ft-lede">Something went wrong loading your progress.</p></div></main>
      <footer className="ft-bar"><button type="button" className="ft-big" onClick={startLearning}>Start over</button></footer>
    </div>
  );
}

function DoneScreen({ result, onAgain, onReview, busy, error }: { result: SubmitResult['attempt']; onAgain: () => void; onReview: () => void; busy: boolean; error: string }) {
  const when = new Date(result.completedAt).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  if (!result.passed) {
    return (
      <div className="ft-shell ft-glow">
        <main className="ft-body">
          <div className="ft-wrap ft-center">
            <span className="ft-kick">{quarterLabel(result.quarter)} Check-in</span>
            <h2 className="ft-h2">Attempt recorded</h2>
            <div className="ft-warn">
              Thanks, {result.firstName}. You got <b>{result.correct} of {result.total}</b>. You need <b>8 of 10</b> to complete this quarter, so give it another go. You’ll get a fresh set of cards.
            </div>
            <p className="ft-small">Attempt code {result.code} · {when}</p>
          </div>
        </main>
        <footer className="ft-bar">
          {error && <p className="ft-error" role="alert">{error}</p>}
          <button type="button" className="ft-big" disabled={busy} onClick={onAgain}>{busy ? 'Dealing…' : 'Try again'}</button>
          <button type="button" className="ft-ghost" onClick={onReview}>Review the lessons first</button>
        </footer>
      </div>
    );
  }
  return (
    <div className="ft-shell ft-glow">
      <main className="ft-body">
        <div className="ft-wrap ft-center">
          <div className="ft-cert" data-certificate>
            <span className="kick">Certificate of completion</span>
            <span className="name">{result.firstName} {result.lastName}</span>
            <span style={{ fontWeight: 600 }}>completed <b>Scam or legit?</b> fraud training</span>
            <dl>
              <dt>Location</dt><dd>{locationLabel(result.location)}</dd>
              <dt>Quarter</dt><dd>{quarterLabel(result.quarter)}</dd>
              <dt>Completed</dt><dd>{when}</dd>
              <dt>Score</dt><dd>{result.correct} of {result.total} · {result.score.toLocaleString('en-US')} pts</dd>
              <dt>Badge</dt><dd>{result.badge}</dd>
            </dl>
            <span className="kick" style={{ marginTop: 6 }}>Completion code</span>
            <span className="ft-code">{result.code}</span>
            <span className="ft-certnote"><ShieldCheck size={18} />Screenshot this for your records</span>
          </div>
          <p className="ft-small" style={{ textAlign: 'center' }}>See you next quarter.</p>
        </div>
      </main>
    </div>
  );
}
