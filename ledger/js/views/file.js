// 자료 파일: 폴더 허용 → 파일 지정 → 저장 상태 · 백업 · 되돌리기 · 내보내기
App.route('/file', {
    title: '자료 파일',
    render(el) {
        const { escapeHtml, formatDay, today } = App.util;
        const { toast, choose, confirm } = App.ui;
        const file = App.dataFile;
        const store = App.store;
        let showAll = false;

        el.innerHTML = `
            <section class="card" id="place"></section>
            <section class="card" id="files" hidden></section>
            <section class="card" id="backups" hidden></section>
            <section class="card">
                <h2>내보내기</h2>
                <p class="hint">${file.isNative() ? '"내 파일 → 다운로드"' : '다운로드 폴더'}에 저장해요. 엑셀 파일은 보기용이고, 자료 파일은 다른 기기에서 다시 열 수 있어요.</p>
                <div class="row">
                    <button class="btn btn-outline" data-do="xlsx">엑셀로 받기</button>
                    <button class="btn btn-outline" data-do="export">자료 파일 받기</button>
                    ${file.supported() ? '' : '<label class="btn btn-outline">자료 파일 불러오기<input id="import" type="file" accept=".json,application/json" hidden></label>'}
                </div>
            </section>`;
        const $ = s => el.querySelector(s);
        const alive = () => document.body.contains(el);

        function drawPlace() {
            const s = file.state();
            if (!file.supported()) {
                $('#place').innerHTML = `<h2>이 브라우저에서는 폴더를 쓸 수 없어요</h2>
                    <p>지금은 자료가 이 브라우저 안에만 저장돼요. 폴더의 파일에 저장하려면 <b>안드로이드 앱</b>으로 설치하거나 <b>크롬</b>에서 열어 주세요.</p>
                    <p class="hint">그때까지는 아래 "자료 파일 받기"로 가끔 보관해 주세요.</p>`;
                return;
            }
            const steps = !s.folder;
            const last = s.lastOk ? new Date(s.lastOk).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
            $('#place').innerHTML = steps ? `
                <h2>자료를 저장할 폴더 고르기</h2>
                <ol class="steps"><li>아래 버튼을 누르고 폴더를 고르세요. <b>문서(Documents)</b> 안에 <b>가계부</b> 폴더를 새로 만들면 찾기 쉬워요.</li>
                    <li><b>이 폴더 사용 → 허용</b>을 누르세요. 앱은 이 폴더만 볼 수 있어요.</li>
                    <li>그 폴더에서 쓸 파일을 고르거나 새로 만드세요.</li></ol>
                <button class="btn" data-do="folder">폴더 고르기</button>` : `
                <h2>저장 위치</h2>
                <dl class="place"><div><dt>폴더</dt><dd>${escapeHtml(s.folder)}</dd></div>
                    <div><dt>파일</dt><dd>${s.file ? escapeHtml(s.file) : '아직 지정하지 않았어요'}</dd></div>
                    ${s.file ? `<div><dt>마지막 저장</dt><dd>${last || '아직 없음'}${s.pending ? ' · 저장할 내용 있음' : ''}</dd></div>` : ''}</dl>
                ${s.error ? `<p class="error">${escapeHtml(s.error)}</p>` : ''}
                ${s.problem === 'missing' || s.problem === 'broken' ? `<p class="hint">이 기기에는 내역 ${store.entries().length}건이 그대로 있어요. 파일을 다른 곳으로 옮겼다면 그 폴더를 다시 고르고, 아니면 이 기기 기록으로 파일을 다시 만들 수 있어요.</p>` : ''}
                <div class="row">
                    ${s.problem === 'permission' ? '<button class="btn" data-do="allow">폴더 다시 허용하기</button>'
                    : s.problem === 'missing' || s.problem === 'broken' ? '<button class="btn" data-do="rewrite">이 기기 기록으로 다시 만들기</button>'
                    : s.file ? '<button class="btn" data-do="save">지금 저장</button>' : ''}
                    ${s.file ? '<button class="btn btn-outline" data-do="files">다른 파일 지정</button>' : ''}
                    <button class="btn btn-outline" data-do="folder">폴더 바꾸기</button>
                </div>`;
        }

        async function drawFiles() {
            const box = $('#files');
            let names;
            try { names = await file.listFiles(); } catch (err) {
                box.hidden = false;
                box.innerHTML = `<h2>파일 지정</h2><p class="error">폴더를 열지 못했어요. 폴더를 다시 허용해 주세요.</p><button class="btn" data-do="allow">폴더 다시 허용하기</button>`;
                return;
            }
            if (!alive()) return;
            const now = file.state().file;
            box.hidden = false;
            box.innerHTML = `<h2>파일 지정</h2>
                ${names.length ? `<p class="hint">쓸 파일을 누르세요.</p><ul class="files">${names.map(n =>
                    `<li><button type="button" data-open="${escapeHtml(n)}" ${n === now ? 'disabled' : ''}>${escapeHtml(n)}${n === now ? '<small>쓰는 중</small>' : ''}</button></li>`).join('')}</ul>`
                : '<p class="hint">이 폴더에는 아직 가계부 파일이 없어요. 새로 만들어 주세요.</p>'}
                <form id="create" class="inline"><label class="field"><span>새 파일 이름</span><input name="name" maxlength="60" autocomplete="off" value="${names.length ? '' : '가계부'}" placeholder="예: 가계부 2027"></label>
                <button class="btn" type="submit">만들기</button></form>`;
        }

        async function drawBackups() {
            const box = $('#backups');
            if (!file.connected()) { box.hidden = true; return; }
            let list;
            try { list = await file.listBackups(); } catch (err) { box.hidden = true; return; }
            if (!alive()) return;
            const shown = showAll ? list : list.slice(0, 7);
            box.hidden = false;
            box.innerHTML = `<div class="head"><h2>백업</h2><button class="btn btn-small" data-do="backup">지금 백업</button></div>
                <p class="hint">저장할 때마다 같은 폴더에 그날의 백업도 남겨요(90일 보관). "지금 백업"으로 만든 것은 직접 지울 때까지 남아요.</p>
                ${shown.length ? `<ul class="files">${shown.map(b => `<li><button type="button" data-restore="${escapeHtml(b.name)}">
                    <span>${formatDay(b.date)} ${b.time}</span><small>${b.time ? '직접 백업' : '자동 백업'} · 되돌리기</small></button></li>`).join('')}</ul>` : '<p class="hint">아직 백업이 없어요.</p>'}
                ${list.length > shown.length ? `<button class="btn btn-outline" data-do="all">${list.length}개 모두 보기</button>` : ''}`;
        }

        function drawAll() {
            drawPlace();
            const s = file.state();
            if (s.folder && !s.file && !s.problem) drawFiles();
            else $('#files').hidden = true;
            drawBackups();
        }

        const hasRecords = () => store.entries().length > 0;

        async function open(name) {
            const incoming = await file.peek(name);
            let mode = 'open';
            // 이 기기에만 있는 기록이 있을 때만 묻는다
            if (hasRecords() && file.state().pending) {
                mode = await choose({
                    title: name,
                    bodyHtml: `<p>파일에 내역 ${incoming.entries.length}건, 이 기기에는 아직 파일에 저장하지 않은 기록(${store.entries().length}건)이 있어요.</p>`,
                    choices: [{ value: 'merge', label: '둘을 합치기' }, { value: 'open', label: '파일 내용만 열기', style: 'btn-outline' }]
                });
                if (!mode) return;
            }
            await file.openFile(name, mode);
            toast(`${name}을(를) 열었어요. 내역 ${store.entries().length}건`);
        }

        async function create(name) {
            let keep = true;
            if (hasRecords()) {
                keep = await choose({
                    title: '새 파일 만들기',
                    bodyHtml: `<p>지금 보이는 내역 ${store.entries().length}건을 새 파일에 넣을까요?</p>`,
                    choices: [{ value: 'keep', label: '넣어서 만들기' }, { value: 'empty', label: '빈 가계부로 시작', style: 'btn-outline' }]
                });
                if (!keep) return;
                keep = keep === 'keep';
            }
            await file.createFile(name, { keep });
            toast('파일을 만들었어요. 이제 적을 때마다 이 파일에 저장해요.');
        }

        async function restore(name) {
            const parsed = await file.peek(name);
            const ok = await confirm({
                title: '백업으로 되돌리기', confirmText: '되돌리기',
                bodyHtml: `<p>백업의 내역 ${parsed.entries.length}건으로 바꿔요. 지금 내역 ${store.entries().length}건은 새 백업으로 남겨 둘게요.</p>`
            });
            if (!ok) return;
            await file.restoreBackup(name);
            toast(`되돌렸어요. 내역 ${store.entries().length}건`);
        }

        function xlsx() {
            const rows = store.entries().reverse().map(e => [e.date, e.type === 'income' ? '수입' : '지출', e.category, e.memo, e.method, e.amount]);
            const bytes = App.xlsx.build({
                sheetName: '가계부',
                columns: [{ header: '날짜', width: 12 }, { header: '종류', width: 8 }, { header: '분류', width: 14 }, { header: '메모', width: 30 },
                    { header: '결제 수단', width: 12 }, { header: '금액', width: 14, number: true }],
                rows
            });
            file.download(`가계부-${today()}.xlsx`, bytes, App.xlsx.MIME);
        }

        const actions = {
            async folder() {
                const same = await file.chooseFolder();
                toast(same ? '쓰던 파일을 찾아 이어서 저장해요.' : '폴더를 허용했어요. 쓸 파일을 지정해 주세요.');
            },
            async allow() { await file.allowAgain(); toast('폴더를 다시 허용했어요.'); },
            async save() { await file.saveNow(); toast('파일에 저장했어요.'); },
            async rewrite() { await file.saveNow({ rewrite: true }); toast('이 기기 기록으로 파일을 다시 만들었어요.'); },
            async files() { await drawFiles(); $('#files').scrollIntoView({ block: 'nearest' }); return 'stay'; },
            async backup() { toast(`백업했어요: ${await file.backupNow()}`); },
            async all() { showAll = true; },
            async xlsx() { xlsx(); toast('엑셀 파일을 다운로드에 저장했어요.'); },
            async export() { file.download(`ledger-${file.stamp()}.json`, store.fileText(), 'application/json'); toast('자료 파일을 다운로드에 저장했어요.'); }
        };

        async function run(job, button) {
            if (button) button.disabled = true;
            try {
                if (await job() === 'stay') return;
            } catch (err) {
                if (err.name === 'AbortError') return;    // 고르기를 취소함
                toast(err.message || String(err));
            } finally {
                if (button) button.disabled = false;
            }
            if (alive()) drawAll();
        }

        el.addEventListener('click', event => {
            const button = event.target.closest('[data-do], [data-open], [data-restore]');
            if (!button) return;
            const { do: name, open: openName, restore: restoreName } = button.dataset;
            run(name ? actions[name] : openName ? () => open(openName) : () => restore(restoreName), button);
        });
        el.addEventListener('submit', event => {
            event.preventDefault();
            const input = event.target.elements.name;
            // 오류가 나도 적은 이름이 남도록 성공했을 때만 다시 그린다
            run(async () => {
                try { await create(input.value); } catch (err) { toast(err.message); return 'stay'; }
                return undefined;
            });
        });
        const importInput = $('#import');
        if (importInput) importInput.addEventListener('change', () => run(async () => {
            const picked = importInput.files[0];
            if (!picked) return;
            const parsed = store.parse(await App.util.readFileText(picked));
            importInput.value = '';
            if (!parsed) throw new Error('가계부 자료 파일이 아니에요.');
            const ok = await confirm({
                title: '자료 파일 불러오기', confirmText: '바꾸기', danger: hasRecords(),
                bodyHtml: `<p>이 기기의 내역 ${store.entries().length}건을 지우고 파일의 내역 ${parsed.entries.length}건으로 바꿔요.</p>`
            });
            if (!ok) return;
            store.restore(parsed);
            toast(`불러왔어요. 내역 ${store.entries().length}건`);
        }));

        const stop = file.onChange(() => (alive() ? drawPlace() : stop()));
        drawAll();
    }
});
