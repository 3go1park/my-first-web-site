// 데이터 저장소: 수입·지출 내역과 설정을 한곳에서 읽고 쓴다.
// 화면 코드는 localStorage를 직접 만지지 않고 반드시 App.store를 거친다.
//
// 원본은 사용자가 지정한 폴더의 파일이고(js/core/data-file.js), localStorage 는 그 파일의 작업용 사본이다.
// 파일을 잠깐 못 쓰는 때(권한이 풀림 등)에도 입력을 잃지 않으려고 사본을 먼저 저장한 뒤 파일에 쓴다.
//
// 저장 모양 (schema 1)
// {
//   schema: 1,
//   epoch: 0,        백업으로 되돌린 시각. 큰 쪽이 통째로 이긴다 (되돌린 뒤 옛 내용이 다시 합쳐지지 않게)
//   entries: [{ id, date, type: 'expense'|'income', amount(원, 양의 정수), category, method, memo, createdAt, updatedAt }],
//   settings:{ budget(한 달 지출 예산, 0=없음), expense: [분류], income: [분류], methods: [결제 수단], updatedAt },
//   deleted: { id: 지운 시각 }
// }
App.store = (() => {
    const { uid, isDate } = App.util;
    const KEY = 'ledger.data';
    const APP = 'ledger';
    const SCHEMA = 1;
    const MAX_AMOUNT = 999999999999;
    const DEFAULTS = {
        budget: 0,
        expense: ['식비', '카페·간식', '생활용품', '교통', '주거·관리비', '통신', '의료', '문화·여가', '의류·미용', '경조사', '교육', '기타'],
        income: ['월급', '용돈', '부수입', '이자·배당', '기타'],
        methods: ['카드', '현금', '계좌이체'],
        updatedAt: 0
    };

    let data = null;
    let lastRaw = null;     // 마지막으로 읽거나 쓴 내용 (다른 창이 바꿨는지 비교)
    let onSave = () => {};

    const clone = value => JSON.parse(JSON.stringify(value));
    const empty = () => ({ schema: SCHEMA, epoch: 0, entries: [], settings: clone(DEFAULTS), deleted: {} });

    function cleanAmount(value) {
        const n = Math.round(Number(value));
        return Number.isFinite(n) && n > 0 && n <= MAX_AMOUNT ? n : 0;
    }

    function cleanNames(list, fallback) {
        const names = (Array.isArray(list) ? list : []).map(x => String(x).trim()).filter(Boolean);
        return names.length ? [...new Set(names)] : fallback.slice();
    }

    // 빠진 칸을 채우고 이상한 값은 뺀다. 순서도 맞춰서 같은 기록이면 항상 같은 글자가 되게 한다.
    function complete(raw) {
        const settings = raw.settings || {};
        return {
            schema: SCHEMA,
            epoch: Number(raw.epoch) || 0,
            entries: (Array.isArray(raw.entries) ? raw.entries : [])
                .filter(e => e && e.id && isDate(e.date) && cleanAmount(e.amount))
                .map(e => ({
                    id: String(e.id),
                    date: e.date,
                    type: e.type === 'income' ? 'income' : 'expense',
                    amount: cleanAmount(e.amount),
                    category: String(e.category || '기타'),
                    method: String(e.method || ''),
                    memo: String(e.memo || ''),
                    createdAt: Number(e.createdAt) || 0,
                    updatedAt: Number(e.updatedAt) || 0
                }))
                .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)),
            settings: {
                budget: cleanAmount(settings.budget),
                expense: cleanNames(settings.expense, DEFAULTS.expense),
                income: cleanNames(settings.income, DEFAULTS.income),
                methods: cleanNames(settings.methods, DEFAULTS.methods),
                updatedAt: Number(settings.updatedAt) || 0
            },
            deleted: Object.fromEntries(Object.entries(raw.deleted || {}).sort(([a], [b]) => (a < b ? -1 : 1)))
        };
    }

    function load() {
        const raw = localStorage.getItem(KEY);
        let saved = null;
        try { saved = raw ? JSON.parse(raw) : null; } catch (err) { saved = null; }
        if (raw && !saved) {
            try { localStorage.setItem(`${KEY}.broken.${Date.now()}`, raw); } catch (err) { /* 공간 부족 */ }
        }
        data = saved ? complete(saved) : empty();
        lastRaw = raw;
    }

    function keep(next) {
        const cleaned = complete(next);
        const raw = JSON.stringify(cleaned);
        localStorage.setItem(KEY, raw);
        data = cleaned;
        lastRaw = raw;
    }

    // 화면에서 바꾼 것을 저장: 사본에 쓰고, 파일에 쓰도록 알린다.
    // 사본 저장이 실패하면(공간 부족) 바뀌기 전 상태로 되돌리고 오류를 알린다.
    function save() {
        try {
            keep(data);
        } catch (err) {
            load();
            throw new Error('탭에 저장할 공간이 부족해 저장하지 못했어요.');
        }
        onSave();
    }

    // 다른 창이 사본을 바꿨으면 다시 읽는다. 바뀌었으면 true.
    function sync() {
        if (localStorage.getItem(KEY) === lastRaw) return false;
        load();
        return true;
    }

    // ---- 내역 --------------------------------------------------------------
    const newestFirst = (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
    const entries = () => data.entries.slice().sort(newestFirst);
    const entry = id => data.entries.find(e => e.id === id) || null;
    const entriesIn = month => entries().filter(e => e.date.startsWith(month));   // month: "2026-12"

    function saveEntry(fields, id) {
        sync();
        const old = id ? entry(id) : null;
        const now = Date.now();
        const next = {
            ...(old || { id: id || uid(), createdAt: now }),
            ...fields,
            updatedAt: Math.max(now, old ? old.updatedAt + 1 : 0)
        };
        data.entries = data.entries.filter(e => e.id !== next.id).concat(next);
        delete data.deleted[next.id];
        save();
        return next;
    }

    function deleteEntry(id) {
        sync();
        const old = entry(id);
        if (!old) return;
        data.entries = data.entries.filter(e => e.id !== id);
        data.deleted[id] = Math.max(Date.now(), old.updatedAt);
        save();
    }

    // ---- 설정 --------------------------------------------------------------
    const settings = () => data.settings;
    function saveSettings(patch) {
        sync();
        data.settings = { ...data.settings, ...patch, updatedAt: Date.now() };
        save();
    }

    // ---- 파일과 주고받기 ------------------------------------------------------
    const dataText = () => JSON.stringify(data);
    const fileText = () => JSON.stringify({ app: APP, version: 1, exportedAt: new Date().toISOString(), data }, null, 1);
    const epoch = () => data.epoch;

    // 이 앱의 파일이면 자료를, 아니면 null
    function parse(text) {
        let json = null;
        try { json = JSON.parse(text); } catch (err) { return null; }
        if (!json || json.app !== APP || !json.data || !Array.isArray(json.data.entries)) return null;
        return complete(json.data);
    }

    // 두 자료를 합친다: 한쪽에만 있으면 더하고, 둘 다 있으면 나중에 고친 쪽, 지운 뒤 안 고쳤으면 지운다.
    function union(a, b) {
        const deleted = { ...a.deleted };
        Object.entries(b.deleted).forEach(([id, time]) => { deleted[id] = Math.max(deleted[id] || 0, time); });
        const byId = new Map(a.entries.map(e => [e.id, e]));
        b.entries.forEach(e => {
            const mine = byId.get(e.id);
            if (!mine || e.updatedAt > mine.updatedAt) byId.set(e.id, e);
        });
        return complete({
            epoch: Math.max(a.epoch, b.epoch),
            entries: [...byId.values()].filter(e => !(deleted[e.id] >= e.updatedAt)),
            settings: b.settings.updatedAt > a.settings.updatedAt ? b.settings : a.settings,
            deleted
        });
    }

    // 파일에서 읽은 자료를 사본에 반영한다. 화면이 바뀌어야 하면 true. (파일 쓰기는 부르는 쪽이 한다)
    function mergeFile(incoming, { always = false } = {}) {
        sync();
        const before = dataText();
        const next = always || incoming.epoch === data.epoch ? union(data, incoming)
            : incoming.epoch > data.epoch ? incoming : data;
        keep(next);
        return dataText() !== before;
    }

    // 다른 파일을 열 때: 사본을 그 파일 내용으로 바꾼다
    const openData = next => keep(next);
    const clear = () => keep(empty());

    // 백업으로 되돌리기: epoch 를 올려 이 내용이 파일과 다른 기기의 옛 내용을 이기게 한다
    function restore(next) {
        sync();
        data = { ...next, epoch: Math.max(Date.now(), data.epoch + 1, next.epoch + 1) };
        save();
    }

    load();

    return {
        entries, entry, entriesIn, saveEntry, deleteEntry, settings, saveSettings,
        dataText, fileText, epoch, parse, mergeFile, openData, clear, restore, sync,
        cleanAmount, onSaved(fn) { onSave = fn; }
    };
})();
