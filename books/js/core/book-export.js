// 책 목록 내려받기: 엑셀(.xlsx) 또는 CSV. 전체 책이나 지금 보이는 책(검색·필터 결과)만.
// 칸은 업로드 양식과 같은 순서이고, 뒤에 상태·한줄감상·독서 일지 수를 더한다.
// CSV 는 그대로 다시 업로드할 수 있다 (업로드는 모르는 칸을 무시한다).
App.bookExport = (() => {
    const COLUMNS = [
        { header: '번호', width: 7, number: true, get: b => b.no },
        { header: '제목', width: 36, get: b => b.title },
        { header: '원제', width: 22, get: b => b.originalTitle },
        { header: '저자', width: 20, get: b => b.author },
        { header: '출판사', width: 16, get: b => b.publisher },
        { header: '출간연도', width: 10, number: true, get: b => b.year },
        { header: '장르', width: 12, get: b => b.genre },
        { header: '국가', width: 10, get: b => b.country },
        { header: '쪽수', width: 8, number: true, get: b => b.pages },
        { header: '한줄소개', width: 44, get: b => b.summary },
        { header: '시작일', width: 12, get: (b, r) => r.start },
        { header: '완료예정일', width: 12, get: (b, r) => r.due },
        { header: '완료일', width: 12, get: (b, r) => r.done },
        { header: '별점', width: 7, number: true, get: (b, r) => r.rating || '' },
        { header: '상태', width: 10, get: (b, r, s) => s },
        { header: '한줄감상', width: 40, get: (b, r) => r.review },
        { header: '독서 일지 수', width: 12, number: true, get: (b, r, s, n) => n || '' }
    ];

    function rowsFor(ids) {
        const store = App.store;
        const journalCount = new Map();
        store.journal().forEach(e => { if (e.bookId) journalCount.set(e.bookId, (journalCount.get(e.bookId) || 0) + 1); });
        return ids.map(id => store.book(id)).filter(Boolean).map(b => {
            const record = store.record(b.id) || {};
            const status = store.STATUS[store.statusOf(b.id)];
            return COLUMNS.map(c => {
                const value = c.get(b, record, status, journalCount.get(b.id));
                return value === undefined || value === null ? '' : String(value);
            });
        });
    }

    function csv(rows) {
        const quote = v => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
        return '﻿' + [COLUMNS.map(c => c.header), ...rows].map(r => r.map(quote).join(',')).join('\r\n') + '\r\n';
    }

    const stamp = () => App.util.today().replace(/-/g, '');

    function save(ids, format) {
        const rows = rowsFor(ids);
        let name;
        let bytes;
        let mime;
        if (format === 'csv') {
            name = `reading-life-books-${stamp()}.csv`;   // 한글 파일 이름은 브라우저가 "download"로 바꿔 버린다
            bytes = new TextEncoder().encode(csv(rows));
            mime = 'text/csv';
        } else {
            name = `reading-life-books-${stamp()}.xlsx`;
            bytes = App.xlsx.build({ sheetName: '책 목록', columns: COLUMNS, rows });
            mime = App.xlsx.MIME;
        }
        App.folderBackup.saveBinary(name, bytes, mime);
        return { name, count: rows.length };
    }

    // 고르는 창: 범위(전체 / 지금 보이는 책) + 형식(엑셀 / CSV)
    function open(allIds, shownIds) {
        const filtered = shownIds.length !== allIds.length;
        const dialog = document.createElement('dialog');
        dialog.className = 'app-dialog export-dialog';
        dialog.innerHTML = `
            <h3>책 목록 내려받기</h3>
            <div class="dialog-body">
                <fieldset class="choice-group">
                    <legend>어떤 책을</legend>
                    <label class="check-row"><input type="radio" name="scope" value="all" ${filtered ? '' : 'checked'}> 전체 책 <b>${allIds.length}권</b></label>
                    <label class="check-row"><input type="radio" name="scope" value="shown" ${filtered ? 'checked' : 'disabled'}>
                        지금 보이는 책 <b>${shownIds.length}권</b> <small class="hint">${filtered ? '(검색·필터 결과)' : '(검색·필터를 쓰면 고를 수 있어요)'}</small></label>
                </fieldset>
                <p class="hint small">파일은 탭의 "내 파일 → 다운로드"에 저장돼요. 엑셀은 Excel·Google 시트·한셀에서 열리고,
                    CSV는 고친 뒤 <b>책 목록 업로드</b>로 다시 올릴 수 있어요.</p>
                <p class="message error" data-error hidden></p>
            </div>
            <div class="dialog-actions">
                <button type="button" class="btn btn-outline" data-close>취소</button>
                <button type="button" class="btn btn-outline" data-format="csv">CSV로 받기</button>
                <button type="button" class="btn btn-primary" data-format="xlsx">엑셀로 받기</button>
            </div>`;
        document.body.appendChild(dialog);
        const close = () => { dialog.close(); dialog.remove(); };
        dialog.addEventListener('click', event => {
            if (event.target.closest('[data-close]') || event.target === dialog) return close();
            const button = event.target.closest('[data-format]');
            if (!button) return;
            const scope = dialog.querySelector('input[name=scope]:checked').value;
            try {
                const { name, count } = save(scope === 'shown' ? shownIds : allIds, button.dataset.format);
                close();
                App.ui.toast(`책 ${count}권을 저장했어요. "내 파일 → 다운로드"의 ${name}`);
            } catch (err) {
                const box = dialog.querySelector('[data-error]');
                box.textContent = `파일을 저장하지 못했어요. ${err.message || ''}`;
                box.hidden = false;
            }
        });
        dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
        dialog.showModal();
    }

    return { open, rowsFor, csv, COLUMNS };
})();
