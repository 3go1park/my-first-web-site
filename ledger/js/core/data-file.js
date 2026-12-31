// 자료 파일: 사용자가 허용한 폴더 안의 "지정한 파일"을 읽고, 저장하고, 백업한다.
//
//   우리집.json                              가계부 자료 (원본). 이름은 사용자가 정한다
//   우리집-backup-YYYY-MM-DD.json            날짜별 자동 백업 (그날의 마지막 상태, 90일 지나면 지움)
//   우리집-backup-YYYY-MM-DD-HHMMSS.json     "지금 백업" 또는 되돌리기 직전에 만든 백업 (저절로 지우지 않음)
//   우리집-broken-….json                     읽을 수 없게 된 자료 파일을 새로 쓰기 전에 남긴 사본
//   device-copy-….json                       파일로 바꿔 열기 전에, 아직 파일에 없던 이 기기 기록을 남긴 사본
//
// 저장할 때는 언제나 파일을 먼저 읽어 합친 뒤 쓴다. 다른 기기가 같은 파일을 고쳤어도 덮어 지우지 않는다.
// 파일이 없어졌거나 깨졌으면 멋대로 새로 쓰지 않고 멈춘 뒤 사용자에게 묻는다.
//
// 폴더에 닿는 길은 두 가지이고, 아래 webDir / nativeDir 가 같은 모양으로 감싼다.
//   안드로이드 앱(APK): window.AndroidBridge (한 번 고르면 계속 허락됨)
//   크롬: showDirectoryPicker (다시 열면 허용을 한 번 더 물을 수 있음)
App.dataFile = (() => {
    const STATE_KEY = 'ledger.file';
    const DB_NAME = 'ledger-file';
    const KEEP_DAYS = 90;
    const bridge = window.AndroidBridge || null;
    const supported = () => Boolean(bridge) || (typeof window.showDirectoryPicker === 'function' && 'indexedDB' in window);

    let handle = null;              // 크롬에서 고른 폴더
    let timer = null;
    let queue = Promise.resolve();  // 파일 작업은 한 번에 하나씩
    const listeners = new Set();

    // ---- 상태 --------------------------------------------------------------
    // { folder, file, lastOk, pending(파일에 아직 없는 변경), problem('' | permission | missing | broken | error), error }
    function state() {
        try { return JSON.parse(localStorage.getItem(STATE_KEY)) || {}; } catch (err) { return {}; }
    }
    function setState(patch) {
        try { localStorage.setItem(STATE_KEY, JSON.stringify({ ...state(), ...patch })); } catch (err) { /* 공간 부족 */ }
        listeners.forEach(fn => fn());
    }
    function onChange(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
    }
    const connected = () => Boolean(state().folder && state().file);

    function problem(kind, message) {
        const err = new Error(message);
        err.problem = kind;
        return err;
    }
    const isPermission = err => Boolean(err) && (err.problem === 'permission' || ['NotAllowedError', 'SecurityError'].includes(err.name));

    // ---- 폴더: { name, list(), read(이름) → 글자 | null(없음), write(이름, 글자), remove(이름) } ------------
    function webDir(dir) {
        return {
            name: dir.name,
            async list() {
                const names = [];
                for await (const item of dir.values()) if (item.kind === 'file') names.push(item.name);
                return names;
            },
            async read(name) {
                try {
                    return await (await (await dir.getFileHandle(name)).getFile()).text();
                } catch (err) {
                    if (err.name === 'NotFoundError') return null;
                    throw err;
                }
            },
            async write(name, text) {
                const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
                await out.write(text);
                await out.close();
            },
            remove: name => dir.removeEntry(name)
        };
    }

    function nativeDir() {
        const name = bridge.folderName();
        if (!name) return null;
        return {
            name,
            async list() { return JSON.parse(bridge.listFiles()); },
            async read(file) { return bridge.hasFile(file) ? bridge.readFile(file) : null; },
            async write(file, text) {
                const result = bridge.writeFile(file, text);
                if (result === 'ok') return;
                throw problem(result.startsWith('denied') ? 'permission' : 'error', result.replace(/^\w+:/, ''));
            },
            async remove(file) { bridge.deleteFile(file); }
        };
    }

    function kv(mode, run) {
        return new Promise((resolve, reject) => {
            const open = indexedDB.open(DB_NAME, 1);
            open.onupgradeneeded = () => open.result.createObjectStore('kv');
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
                const req = run(open.result.transaction('kv', mode).objectStore('kv'));
                req.onsuccess = () => { resolve(req.result); open.result.close(); };
                req.onerror = () => { reject(req.error); open.result.close(); };
            };
        });
    }

    async function loadHandle() {
        if (!handle) handle = await kv('readonly', s => s.get('folder')).catch(() => null) || null;
        return handle;
    }

    async function openDir() {
        const dir = bridge ? nativeDir() : await loadHandle();
        if (!dir) throw problem('permission', '고른 폴더를 쓸 허락이 없어요. 폴더를 다시 골라 주세요.');
        return bridge ? dir : webDir(dir);
    }

    // ---- 이름 --------------------------------------------------------------
    const pad = n => String(n).padStart(2, '0');
    const day = (d = new Date()) => App.util.toDateText(d);
    const stamp = (d = new Date()) => `${day(d)}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    const base = file => file.replace(/\.json$/i, '');
    const BACKUP = /-backup-(\d{4}-\d{2}-\d{2})(?:-(\d{2})(\d{2})(\d{2}))?\.json$/;

    // 사용자가 적은 이름 → 파일 이름. 쓸 수 없으면 오류
    function fileNameFrom(text) {
        const name = String(text || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().replace(/\.json$/i, '').trim();
        if (!name || name.startsWith('.')) throw new Error('파일 이름을 적어 주세요.');
        if (name.length > 60) throw new Error('파일 이름이 너무 길어요. 60자 안으로 적어 주세요.');
        if (/-(backup|broken)-/.test(name)) throw new Error('이름에 "-backup-"이나 "-broken-"은 쓸 수 없어요.');
        return `${name}.json`;
    }

    // ---- 파일 작업 (한 번에 하나씩) ----------------------------------------------
    function enqueue(job) {
        const result = queue.then(job);
        queue = result.catch(() => {});
        return result;
    }

    function noteFailure(err) {
        const kind = isPermission(err) ? 'permission' : err.problem || 'error';
        const text = kind === 'permission' ? '폴더 사용을 다시 허용해 주세요.' : err.message || String(err);
        setState({ problem: kind, error: text });
        return new Error(text);
    }

    function refreshScreen() {
        // 입력하던 화면이나 열린 창은 건드리지 않는다
        if (document.querySelector('#view form[data-keep], dialog[open]')) return;
        if (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
        App.router.render();
    }

    async function prune(dir, file) {
        const limit = day(new Date(Date.now() - KEEP_DAYS * 86400000));
        for (const name of await dir.list()) {
            const m = name.startsWith(`${base(file)}-backup-`) && name.match(BACKUP);
            if (m && !m[2] && m[1] < limit) await dir.remove(name);
        }
    }

    // 파일을 읽어 합치고, 다른 점이 있으면 쓴다.
    // rewrite: 파일이 없거나 깨졌을 때 이 기기 기록으로 새로 쓰기 (사용자가 고른 경우만)
    async function syncFile({ rewrite = false } = {}) {
        clearTimeout(timer);
        timer = null;
        const { file } = state();
        const dir = await openDir();
        const text = await dir.read(file);
        const saved = text === null ? null : App.store.parse(text);
        let changed = false;
        if (saved) {
            if (saved.epoch > App.store.epoch() && state().pending && App.store.entries().length) {
                await dir.write(`device-copy-${stamp()}.json`, App.store.fileText());
            }
            changed = App.store.mergeFile(saved);
        } else if (!rewrite) {
            throw text === null ? problem('missing', `폴더에서 "${file}" 파일을 찾지 못했어요.`)
                : problem('broken', `"${file}" 파일의 내용을 읽을 수 없어요.`);
        } else if (text) {
            await dir.write(`${base(file)}-broken-${stamp()}.json`, text);
        }

        const snapshot = App.store.dataText();
        let backupError = '';
        if (!saved || JSON.stringify(saved) !== snapshot) {
            const out = App.store.fileText();
            await dir.write(file, out);
            // 백업을 못 써도 자료 저장은 된 것이므로 따로 알린다
            try {
                await dir.write(`${base(file)}-backup-${day()}.json`, out);
                if (state().prunedOn !== day()) {
                    await prune(dir, file);
                    setState({ prunedOn: day() });
                }
            } catch (err) { backupError = '자동 백업 파일을 쓰지 못했어요.'; }
        }
        const more = App.store.dataText() !== snapshot;   // 쓰는 동안 또 바뀜
        setState({ lastOk: Date.now(), pending: more, problem: '', error: backupError });
        if (more) schedule();
        if (changed) refreshScreen();
    }

    // 지금 저장. 실패하면 상태에 남기고 오류를 던진다
    function saveNow(options) {
        return enqueue(async () => {
            if (!connected()) return;
            try { await syncFile(options); } catch (err) { throw noteFailure(err); }
        });
    }

    // 기록이 바뀔 때마다 (store.save). 잇달아 바뀌면 마지막에 한 번만 쓴다
    function schedule() {
        if (!state().pending) setState({ pending: true });
        if (!connected()) return;
        clearTimeout(timer);
        timer = setTimeout(() => saveNow().catch(() => {}), 800);
    }

    // ---- 폴더 · 파일 지정 ------------------------------------------------------
    function nativePick() {
        return new Promise((resolve, reject) => {
            window.__onNativeFolder = name => {
                window.__onNativeFolder = null;
                if (name) return resolve();
                const err = new Error('취소');
                err.name = 'AbortError';
                return reject(err);
            };
            bridge.pickFolder();
        });
    }

    // 폴더 고르기 (버튼을 누른 순간에만 부를 수 있음).
    // 고른 폴더에 쓰던 파일이 있으면 그대로 이어 쓰고 true, 파일을 새로 지정해야 하면 false
    async function chooseFolder() {
        let picked = null;
        if (!bridge) picked = await window.showDirectoryPicker({ id: 'ledger-file', mode: 'readwrite', startIn: 'documents' });
        // 폴더를 옮기기 전에, 쓰던 파일에 남은 변경을 마저 쓴다 (안드로이드는 고르는 순간 옮겨지므로 고르기 전에)
        if (state().pending) await saveNow().catch(() => {});
        if (bridge) await nativePick();
        return enqueue(async () => {
            if (picked) {
                await kv('readwrite', s => s.put(picked, 'folder'));
                handle = picked;
            }
            const dir = await openDir();
            const old = state();
            const same = old.file && old.folder === dir.name && await dir.read(old.file) !== null;
            if (!same) {
                setState({ folder: dir.name, file: '', problem: '', error: '' });
                return false;
            }
            setState({ problem: '', error: '' });
            try { await syncFile(); } catch (err) { throw noteFailure(err); }
            return true;
        });
    }

    // 크롬이 폴더 허용을 다시 물어야 할 때 (버튼을 누른 순간에만 부를 수 있음)
    async function allowAgain() {
        const dir = bridge ? null : await loadHandle();
        if (!dir || !dir.requestPermission) return chooseFolder();
        if (await dir.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('허용하지 않아서 파일을 열지 못했어요.');
        if (connected()) await saveNow();
        return connected();
    }

    // 폴더 안에서 고를 수 있는 파일 (백업·깨진 사본은 뺀다)
    async function listFiles() {
        const names = await (await openDir()).list();
        return names.filter(n => /\.json$/i.test(n) && !BACKUP.test(n) && !/-broken-/.test(n)).sort((a, b) => a.localeCompare(b, 'ko'));
    }

    // 아직 어느 파일에도 없는 이 기기 기록을 폴더에 따로 남긴다
    async function keepDeviceCopy(dir) {
        if (state().pending && App.store.entries().length) await dir.write(`device-copy-${stamp()}.json`, App.store.fileText());
    }

    // 폴더의 파일을 살펴본다 (열기 전에 물어볼 때)
    async function peek(file) {
        const text = await (await openDir()).read(file);
        const parsed = text ? App.store.parse(text) : null;
        if (!parsed) throw new Error(`"${file}"은(는) 가계부 파일이 아니에요. 다른 파일을 고르거나 새 파일을 만들어 주세요.`);
        return parsed;
    }

    // 있는 파일 지정. mode: 'open' = 파일 내용으로 열기, 'merge' = 이 기기 기록과 합치기
    function openFile(file, mode) {
        return enqueue(async () => {
            const parsed = await peek(file);
            if (mode === 'merge') App.store.mergeFile(parsed, { always: true });
            else {
                await keepDeviceCopy(await openDir());
                App.store.openData(parsed);
            }
            setState({ file, problem: '', error: '', pending: mode === 'merge', lastOk: 0 });
            try { await syncFile(); } catch (err) { throw noteFailure(err); }
        });
    }

    // 새 파일 만들기. keep = 이 기기 기록을 새 파일에 넣기, 아니면 빈 가계부로 시작
    function createFile(nameText, { keep }) {
        return enqueue(async () => {
            const file = fileNameFrom(nameText);
            const dir = await openDir();
            const taken = (await dir.list()).some(n => n.normalize('NFC').toLowerCase() === file.toLowerCase());
            if (taken) throw new Error(`"${file}" 파일이 이미 있어요. 목록에서 고르거나 다른 이름을 적어 주세요.`);
            if (!keep) {
                await keepDeviceCopy(dir);
                App.store.clear();
            }
            await dir.write(file, App.store.fileText());
            setState({ file, problem: '', error: '', pending: false, lastOk: Date.now() });
        });
    }

    // ---- 백업 --------------------------------------------------------------
    function backupNow() {
        return enqueue(async () => {
            try {
                await syncFile();
                const name = `${base(state().file)}-backup-${stamp()}.json`;
                await (await openDir()).write(name, App.store.fileText());
                return name;
            } catch (err) { throw noteFailure(err); }
        });
    }

    // 최신 것부터 [{ name, date, time('' = 자동 백업) }]
    async function listBackups() {
        const { file } = state();
        if (!file) return [];
        return (await (await openDir()).list())
            .filter(n => n.startsWith(`${base(file)}-backup-`))
            .map(name => ({ name, m: name.slice(base(file).length).match(BACKUP) }))
            .filter(b => b.m && base(file).length === b.name.length - b.m[0].length)
            .map(({ name, m }) => ({ name, date: m[1], time: m[2] ? `${m[2]}:${m[3]}:${m[4]}` : '' }))
            .sort((a, b) => (b.date + (b.time || '99')).localeCompare(a.date + (a.time || '99')));
    }

    // 백업으로 되돌리기. 되돌리기 전 상태도 백업으로 남긴다
    function restoreBackup(name) {
        return enqueue(async () => {
            const parsed = await peek(name);
            await (await openDir()).write(`${base(state().file)}-backup-${stamp()}.json`, App.store.fileText());
            App.store.restore(parsed);
            try { await syncFile({ rewrite: true }); } catch (err) { throw noteFailure(err); }
        });
    }

    // ---- 내보내기 ("내 파일 → 다운로드") ------------------------------------------
    function download(name, bytes, mime) {
        if (bridge) {
            const check = result => { if (result !== 'ok') throw new Error(result.replace(/^\w+:/, '')); };
            if (typeof bytes === 'string') return check(bridge.saveDownload(name, bytes));
            let binary = '';
            for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
            return check(bridge.saveDownloadBase64(name, mime, btoa(binary)));
        }
        const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        return undefined;
    }

    // ---- 화면에 보여 줄 상태 한 줄 ------------------------------------------------
    function summary() {
        const s = state();
        if (!supported()) return { kind: 'device', text: '이 브라우저 안에만 저장돼요' };
        if (s.problem) return { kind: 'bad', text: s.error };
        if (!s.folder) return { kind: 'none', text: '자료를 저장할 폴더와 파일을 지정해 주세요' };
        if (!s.file) return { kind: 'none', text: `"${s.folder}" 폴더에서 쓸 파일을 지정해 주세요` };
        if (s.pending) return { kind: 'busy', text: `${s.file}에 저장하는 중…` };
        return { kind: 'ok', text: `${s.file}에 저장됨${s.error ? ` · ${s.error}` : ''}` };
    }

    function init() {
        App.store.onSaved(schedule);
        document.addEventListener('visibilitychange', () => {
            if (!connected()) return;
            // 나갈 때는 기다리던 저장을 바로 하고, 돌아오면 다른 기기가 바꾼 내용을 읽는다
            if (document.visibilityState === 'visible' || timer) saveNow().catch(() => {});
        });
        if (connected()) saveNow().catch(() => {});
    }

    return {
        init, supported, connected, state, onChange, summary, isNative: () => Boolean(bridge),
        chooseFolder, allowAgain, listFiles, peek, openFile, createFile, saveNow,
        backupNow, listBackups, restoreBackup, download, stamp
    };
})();
