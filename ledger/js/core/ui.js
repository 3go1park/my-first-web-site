// 여러 화면이 함께 쓰는 조각: 상단 막대, 알림, 금액 표시, 내역 줄, 달 넘기기, 확인 창
App.ui = (() => {
    const { escapeHtml } = App.util;
    let pendingToast = '';
    let toastTimer = null;

    const won = n => `${Math.round(n).toLocaleString('ko-KR')}원`;

    function setTopBar(title, back) {
        document.getElementById('topbar-title').textContent = title || '가계부';
        const button = document.getElementById('topbar-back');
        button.hidden = !back;
        button.href = '#' + (back || '/');
        const path = (location.hash.replace(/^#/, '') || '/').split('?')[0];
        document.querySelectorAll('#tabs [data-tab]').forEach(a => {
            if (a.dataset.tab === path) a.setAttribute('aria-current', 'page');
            else a.removeAttribute('aria-current');
        });
    }

    // 어느 화면에서나 보이는 자료 파일 상태
    function renderFileChip() {
        const { kind, text } = App.dataFile.summary();
        const chip = document.getElementById('file-chip');
        const short = { ok: App.dataFile.state().file, busy: '저장 중…', bad: '파일 확인 필요', none: '파일 지정하기', device: '이 기기에만 저장' }[kind];
        chip.className = `file-chip is-${kind}`;
        chip.textContent = short;
        chip.title = text;
        chip.setAttribute('aria-label', `자료 파일: ${text}`);
    }

    // 다음 화면에서 보여줄 알림은 toast(text, { next: true })
    function toast(text, { next = false } = {}) {
        if (next) { pendingToast = text; return; }
        const box = document.getElementById('toast');
        box.textContent = text;
        box.hidden = false;
        box.classList.add('is-visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            box.classList.remove('is-visible');
            toastTimer = setTimeout(() => { box.hidden = true; }, 300);
        }, 3500);
    }
    function showPendingToast() {
        if (pendingToast) toast(pendingToast);
        pendingToast = '';
    }

    const emptyState = (text, actions = '') =>
        `<section class="card empty"><p class="hint">${text}</p>${actions ? `<div class="row">${actions}</div>` : ''}</section>`;

    const sum = (list, type) => list.reduce((n, e) => n + (e.type === type ? e.amount : 0), 0);
    const signed = e => `<b class="amount ${e.type}">${e.type === 'income' ? '+' : '−'}${won(e.amount)}</b>`;

    function entryRow(e, from, showDate = false) {
        const sub = [showDate ? App.util.formatShort(e.date) : '', e.memo ? e.category : '', e.method].filter(Boolean).map(escapeHtml).join(' · ');
        return `<li><a class="entry" href="#/entry/${encodeURIComponent(e.id)}?from=${from}">
            <span class="entry-main"><strong>${escapeHtml(e.memo || e.category)}</strong><small>${sub}</small></span>${signed(e)}</a></li>`;
    }

    // ---- 달 ----------------------------------------------------------------
    const thisMonth = () => App.util.today().slice(0, 7);
    const isMonth = text => /^\d{4}-(0[1-9]|1[0-2])$/.test(text || '');
    const moveMonth = (month, n) => App.util.addMonths(`${month}-01`, n).slice(0, 7);
    const monthText = month => `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`;
    function monthNav(month, href) {
        return `<div class="month-nav">
            <a class="round" href="#${href(moveMonth(month, -1))}" aria-label="이전 달">‹</a>
            <h2>${monthText(month)}</h2>
            <a class="round" href="#${href(moveMonth(month, 1))}" aria-label="다음 달">›</a>
        </div>`;
    }

    // ---- 창 ----------------------------------------------------------------
    // 버튼 여러 개 중 하나를 고르는 창. choices: [{ value, label, style }]. 닫으면 null
    // bodyHtml 안의 사용자 글자는 부르는 쪽에서 escapeHtml 로 감싼다.
    function choose({ title, bodyHtml = '', choices }) {
        return new Promise(resolve => {
            const dialog = document.createElement('dialog');
            dialog.className = 'dialog';
            dialog.innerHTML = `<h3>${escapeHtml(title)}</h3><div class="dialog-body">${bodyHtml}</div>
                <div class="dialog-actions">${choices.map((c, i) => `<button type="button" class="btn ${c.style || ''}" data-i="${i}">${escapeHtml(c.label)}</button>`).join('')}
                <button type="button" class="btn btn-outline" data-i="-1">취소</button></div>`;
            document.body.appendChild(dialog);
            const finish = value => { dialog.close(); dialog.remove(); resolve(value); };
            dialog.addEventListener('click', event => {
                const button = event.target.closest('[data-i]');
                if (button) finish(button.dataset.i === '-1' ? null : choices[button.dataset.i].value);
                else if (event.target === dialog) finish(null);
            });
            dialog.addEventListener('cancel', event => { event.preventDefault(); finish(null); });
            dialog.showModal();
        });
    }
    const confirm = ({ title, bodyHtml, confirmText, danger }) =>
        choose({ title, bodyHtml, choices: [{ value: true, label: confirmText, style: danger ? 'btn-danger' : '' }] });

    return {
        won, sum, signed, setTopBar, renderFileChip, toast, showPendingToast, consumeHighlight: () => false, emptyState, entryRow,
        thisMonth, isMonth, moveMonth, monthText, monthNav, choose, confirm
    };
})();
