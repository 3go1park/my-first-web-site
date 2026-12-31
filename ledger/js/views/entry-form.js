// 내역 적기 · 고치기
(() => {
    const backOf = ctx => ({ list: '/list', stats: '/stats' }[ctx.query.get('from')] || '/')
        + (App.ui.isMonth(ctx.query.get('m')) ? `?m=${ctx.query.get('m')}` : '');

    function render(el, ctx) {
        const { escapeHtml, today, isDate, formatShort } = App.util;
        const { won, toast, confirm } = App.ui;
        const store = App.store;
        const id = ctx.params.id;
        const old = id ? store.entry(id) : null;
        const back = backOf(ctx);
        if (id && !old) {
            el.innerHTML = App.ui.emptyState('지워졌거나 없는 내역이에요.', '<a class="btn" href="#/list">내역으로</a>');
            return;
        }
        const settings = store.settings();
        const draft = old || { type: ctx.query.get('type') === 'income' ? 'income' : 'expense', date: today(), amount: 0, category: '', method: settings.methods[0], memo: '' };

        const chips = (name, list, value) => [...new Set(value ? [...list, value] : list)].map(x =>
            `<label class="chip"><input type="radio" name="${name}" value="${escapeHtml(x)}" ${x === value ? 'checked' : ''}><span>${escapeHtml(x)}</span></label>`).join('');

        el.innerHTML = `
            <form class="card form" data-keep novalidate>
                <div class="segment" role="radiogroup" aria-label="종류">
                    <label><input type="radio" name="type" value="expense" ${draft.type === 'expense' ? 'checked' : ''}><span>지출</span></label>
                    <label><input type="radio" name="type" value="income" ${draft.type === 'income' ? 'checked' : ''}><span>수입</span></label>
                </div>
                <label class="field"><span>금액</span>
                    <span class="money"><input name="amount" inputmode="numeric" autocomplete="off" placeholder="0" value="${draft.amount ? draft.amount.toLocaleString('ko-KR') : ''}"><i>원</i></span></label>
                <label class="field"><span>날짜</span><input name="date" type="date" value="${draft.date}"></label>
                <fieldset class="field"><legend>분류</legend><div id="categories" class="chips"></div></fieldset>
                <fieldset class="field" id="methods"><legend>결제 수단</legend><div class="chips">${chips('method', settings.methods, draft.method)}</div></fieldset>
                <label class="field"><span>메모</span><input name="memo" maxlength="100" autocomplete="off" placeholder="어디에 썼는지 (안 적어도 돼요)" value="${escapeHtml(draft.memo)}"></label>
                <p id="error" class="error" role="alert" hidden></p>
                <div class="row actions">
                    ${old ? '<button class="btn btn-text-danger" type="button" id="delete">지우기</button>' : ''}
                    <button class="btn grow" type="submit">저장</button>
                </div>
                ${old ? '' : '<button class="btn btn-outline" type="submit" data-more>저장하고 하나 더 적기</button>'}
            </form>`;

        const form = el.querySelector('form');
        const type = () => form.elements.type.value;
        function renderType(selected) {
            el.querySelector('#categories').innerHTML = chips('category', settings[type()], selected);
            el.querySelector('#methods').hidden = type() === 'income';
        }
        renderType(draft.category);
        form.querySelectorAll('[name=type]').forEach(radio => radio.addEventListener('change', () => renderType(type() === draft.type ? draft.category : '')));

        // 숫자만 남기고 세 자리마다 쉼표. 커서는 뒤에서부터 센 자리를 지킨다
        const amount = form.elements.amount;
        amount.addEventListener('input', () => {
            const fromEnd = amount.value.length - amount.selectionEnd;
            const digits = amount.value.replace(/\D/g, '').slice(0, 12);
            amount.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
            const at = Math.max(0, amount.value.length - fromEnd);
            amount.setSelectionRange(at, at);
        });

        form.addEventListener('submit', event => {
            event.preventDefault();
            const error = el.querySelector('#error');
            const fail = text => { error.textContent = text; error.hidden = false; };
            const fields = {
                type: type(),
                amount: store.cleanAmount(amount.value.replace(/\D/g, '')),
                date: form.elements.date.value,
                category: form.elements.category ? (form.querySelector('[name=category]:checked') || {}).value : '',
                method: type() === 'income' ? '' : (form.querySelector('[name=method]:checked') || {}).value || '',
                memo: form.elements.memo.value.trim()
            };
            if (!fields.amount) { fail('금액을 적어 주세요.'); amount.focus(); return; }
            if (!isDate(fields.date)) return fail('날짜를 골라 주세요.');
            if (!fields.category) return fail('분류를 골라 주세요.');
            try {
                store.saveEntry(fields, id);
            } catch (err) {
                return fail(err.message);
            }
            const text = `${formatShort(fields.date)} ${fields.category} ${won(fields.amount)} 저장했어요.`;
            if (event.submitter && event.submitter.hasAttribute('data-more')) {
                toast(text);
                amount.value = '';
                form.elements.memo.value = '';
                error.hidden = true;
                amount.focus();
                return undefined;
            }
            toast(text, { next: true });
            return App.router.go(back);
        });

        const remove = el.querySelector('#delete');
        if (remove) remove.addEventListener('click', async () => {
            const ok = await confirm({
                title: '내역 지우기', danger: true, confirmText: '지우기',
                bodyHtml: `<p>${formatShort(old.date)} ${escapeHtml(old.memo || old.category)} ${won(old.amount)}</p>`
            });
            if (!ok) return;
            store.deleteEntry(id);
            toast('지웠어요.', { next: true });
            App.router.go(back);
        });
        if (!old) amount.focus();
    }

    App.route('/entry/new', { title: '내역 적기', back: backOf, render });
    App.route('/entry/:id', { title: '내역 고치기', back: backOf, render });
})();
