import { computed, ref } from 'vue';
import { db, notes, prefs, notify } from './store';
import { account } from './repository';
import { uid, type Flashcard, type Rating, type StudySession } from './types';

export const now = ref(Date.now());
export const sources = computed(() => new Map(notes.value.map((n) => [n.id, n])));
export const deck = computed(() =>
    db.cards
        .filter((c) => sources.value.has(c.note_id))
        .sort((a, b) => (a.due || Infinity) - (b.due || Infinity)),
);
export const due = computed(() => deck.value.filter((c) => c.due <= now.value));
export const history = computed(() =>
    db.sessions.filter((s) => s.space === prefs.space).sort((a, b) => b.ended - a.ended),
);

export function interval(card: Flashcard, rating: Rating) {
    const previous = card.interval_days;
    if (rating === 'Again') return 0;
    if (rating === 'Hard') return Math.min(365, Math.max(1, Math.ceil(previous * 1.2)));
    if (rating === 'Easy') return Math.min(365, Math.max(4, previous * 3));
    return Math.min(365, previous === 0 ? 2 : previous === 1 ? 3 : previous * 2);
}

export function newSession(kind: StudySession['kind']): StudySession {
    const started = Date.now();
    return {
        id: uid(),
        space: prefs.space,
        kind,
        started,
        ended: started,
        seconds: 0,
        again: 0,
        hard: 0,
        good: 0,
        easy: 0,
    };
}

export function rate(card: Flashcard, rating: Rating, session: StudySession) {
    const time = Date.now();
    const days = interval(card, rating);
    const next = new Date(time);
    if (days) next.setDate(next.getDate() + days);
    else next.setTime(time + 600000);
    Object.assign(card, {
        rating,
        interval_days: days,
        due: next.getTime(),
        last_review: time,
        reviews: card.reviews + 1,
    });
    const key = { Again: 'again', Hard: 'hard', Good: 'good', Easy: 'easy' } as const;
    session[key[rating]]++;
    session.ended = Math.max(time, session.started);
    session.seconds = Math.round((session.ended - session.started) / 1000);
    if (!db.sessions.includes(session)) db.sessions.push(session);
    now.value = time;
}

export function duration(seconds: number) {
    return [Math.floor(seconds / 60), seconds % 60].map((v) => String(v).padStart(2, '0')).join(':');
}

type Timer = {
    session: StudySession;
    total: number;
    deadline: number;
    pausedMs: number;
    break: boolean;
};
const timerKey = 'nodemd-timer-' + account.account;
export const timer = ref<Timer>();
export const breakReady = ref('');
export const remaining = computed(() => {
    const t = timer.value;
    if (!t) return 0;
    return t.deadline ? Math.max(0, Math.min(t.total, t.deadline - now.value)) : t.pausedMs;
});
export const clockText = computed(() => duration(Math.ceil(remaining.value / 1000)));

function rememberTimer() {
    try {
        if (timer.value) sessionStorage.setItem(timerKey, JSON.stringify(timer.value));
        else sessionStorage.removeItem(timerKey);
    } catch {
        notify('Timer storage unavailable. Keep this tab open.');
    }
}
export function cancelTimer(space?: string) {
    if (!space || space === breakReady.value) breakReady.value = '';
    if (space && space !== timer.value?.session.space) return;
    timer.value = undefined;
    rememberTimer();
}
export function startTimer(minutes: number, rest = false) {
    if (timer.value || !Number.isInteger(minutes) || minutes < 1 || minutes > 120) return;
    const session = newSession('Focus');
    const total = minutes * 60000;
    now.value = session.started;
    breakReady.value = '';
    timer.value = { session, total, deadline: session.started + total, pausedMs: 0, break: rest };
    rememberTimer();
}
export function toggleTimer() {
    tick();
    const t = timer.value;
    if (!t) return;
    if (t.deadline) {
        t.pausedMs = remaining.value;
        t.deadline = 0;
    } else t.deadline = now.value + t.pausedMs;
    rememberTimer();
}
export function finishTimer() {
    const t = timer.value;
    if (!t) return;
    now.value = Date.now();
    const { session, total, deadline } = t;
    const elapsed = Math.round((total - remaining.value) / 1000);
    cancelTimer();
    if (t.break) {
        notify('Break finished');
        return;
    }
    if (elapsed && !db.sessions.some((s) => s.id === session.id)) {
        session.seconds = elapsed;
        session.ended = Math.max(session.started, Math.min(now.value, deadline || now.value));
        db.sessions.push(session);
        breakReady.value = session.space;
        notify('Focus session complete · ' + duration(elapsed));
    }
}
function tick() {
    now.value = Date.now();
    if (timer.value?.deadline && !remaining.value) finishTimer();
}
export function runClock() {
    try {
        const saved = JSON.parse(sessionStorage.getItem(timerKey) || 'null') as Timer | null;
        if (
            saved &&
            db.spaces.some((s) => s.id === saved.session.space) &&
            !db.sessions.some((s) => s.id === saved.session.id)
        )
            timer.value = saved;
    } catch {
        cancelTimer();
    }
    tick();
    const handle = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
        clearInterval(handle);
        document.removeEventListener('visibilitychange', tick);
    };
}
