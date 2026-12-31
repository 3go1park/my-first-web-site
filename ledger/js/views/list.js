// 내역: 달별 목록, 종류·분류 거르기, 전체 기간 검색
App.route('/list', {
    title: '내역',
    render(el, ctx) {
        const { escapeHtml, formatShort, formatDay } = App.util;
        const { won, sum, entryRow, monthNav, thisMonth, isMonth } = App.ui;
        const month = isMonth(ctx.query.get('m')) ? ctx.query.get('m') : thisMonth();
        let type = '';
        let category = ctx.query.get('c') || '';
        let word = '';

        el.innerHTML = `
            ${monthNav(month, m => `/list?m=${m}`)}
            <div class="filters">
                <input id="word" type="search" placeholder="모든 달에서 찾기 (메모·분류·금액)" aria-label="찾기">
                <select id="type" aria-label="종류"><option value="">수입·지출</option><option value="expense">지출만</option><option value="income">수입만</option></select>
                <select id="category" aria-label="분류"></select>
            </div>
            <div id="result"></div>
            <a class="fab" href="#/entry/new?from=list&m=${month}" aria-label="내역 적기">＋</a>`;
        const $ = s => el.querySelector(s);

        const names = [...new Set([...App.store.settings().expense, ...App.store.settings().income, ...App.store.entries().map(e => e.category)])];
        $('#category').innerHTML = '<option value="">모든 분류</option>' + names.map(n => `<option ${n === category ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('');

        function draw() {
            const digits = word.replace(/[,원\s]/g, '');
            const hit = e => !word || `${e.memo} ${e.category} ${e.method}`.toLowerCase().includes(word.toLowerCase())
                || (/^\d+$/.test(digits) && String(e.amount) === digits);
            const list = (word ? App.store.entries() : App.store.entriesIn(month))
                .filter(e => (!type || e.type === type) && (!category || e.category === category) && hit(e));
            const shown = list.slice(0, 500);
            const days = [...new Set(shown.map(e => e.date))];
            $('#result').innerHTML = `
                <p class="totals">${word ? '모든 달 · ' : ''}${list.length}건 · 수입 <b>${won(sum(list, 'income'))}</b> · 지출 <b>${won(sum(list, 'expense'))}</b></p>
                ${days.map(d => {
                    const items = shown.filter(e => e.date === d);
                    const out = sum(items, 'expense');
                    return `<section class="card day"><div class="head"><h3>${word ? formatDay(d) : formatShort(d)}</h3>${out ? `<span class="hint">지출 ${won(out)}</span>` : ''}</div>
                        <ul class="entries">${items.map(e => entryRow(e, `list&m=${e.date.slice(0, 7)}`)).join('')}</ul></section>`;
                }).join('') || '<section class="card"><p class="hint">해당하는 내역이 없어요.</p></section>'}
                ${list.length > shown.length ? '<p class="hint">최근 500건만 보여 드려요. 검색어를 더 자세히 적어 주세요.</p>' : ''}`;
        }
        $('#word').addEventListener('input', event => { word = event.target.value.trim(); draw(); });
        $('#type').addEventListener('change', event => { type = event.target.value; draw(); });
        $('#category').addEventListener('change', event => { category = event.target.value; draw(); });
        draw();
    }
});
