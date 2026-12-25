import { computed, ref } from 'vue';
import { db, notes, prefs } from './store';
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

function tick() {
    now.value = Date.now();
}
export function runClock() {
    tick();
    const handle = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
        clearInterval(handle);
        document.removeEventListener('visibilitychange', tick);
    };
}
