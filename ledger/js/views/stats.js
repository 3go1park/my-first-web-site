// 통계: 분류별·결제 수단별 지출(그 달), 최근 6개월 수입·지출
App.route('/stats', {
    title: '통계',
    render(el, ctx) {
        const { escapeHtml } = App.util;
        const { won, sum, monthNav, thisMonth, isMonth, moveMonth, monthText } = App.ui;
        const month = isMonth(ctx.query.get('m')) ? ctx.query.get('m') : thisMonth();
        const list = App.store.entriesIn(month);
        const spent = sum(list, 'expense');
        const before = sum(App.store.entriesIn(moveMonth(month, -1)), 'expense');

        // 그 달 지출을 key(category | method)로 묶어 큰 것부터 막대로. 누르면 param 으로 거른 내역을 연다
        function bars(key, param) {
            const totals = new Map();
            list.filter(e => e.type === 'expense').forEach(e => totals.set(e[key], (totals.get(e[key]) || 0) + e.amount));
            const rows = [...totals].sort((a, b) => b[1] - a[1]);
            if (!rows.length) return '<p class="hint">이 달에는 지출이 없어요.</p>';
            return `<ul class="bars">${rows.map(([name, n]) => `
                <li><a href="#/list?m=${month}&${param}=${encodeURIComponent(name)}">
                    <span class="bar-name">${escapeHtml(name || '지정 안 함')}</span><span class="bar-value">${won(n)} <small>${Math.round(n / spent * 100)}%</small></span>
                    <span class="bar-track"><i style="width:${Math.max(1, n / rows[0][1] * 100)}%"></i></span></a></li>`).join('')}</ul>`;
        }

        const months = Array.from({ length: 6 }, (_, i) => {
            const m = moveMonth(month, i - 5);
            const items = App.store.entriesIn(m);
            return { m, income: sum(items, 'income'), expense: sum(items, 'expense') };
        });
        const diff = spent - before;

        el.innerHTML = `
            ${monthNav(month, m => `/stats?m=${m}`)}
            <section class="card">
                <div class="head"><h2>분류별 지출</h2><b>${won(spent)}</b></div>
                ${before ? `<p class="hint">지난달보다 ${diff === 0 ? '같아요' : `${won(Math.abs(diff))} ${diff > 0 ? '더 썼어요' : '덜 썼어요'}`}</p>` : ''}
                ${bars('category', 'c')}
            </section>
            <section class="card">
                <div class="head"><h2>결제 수단별 지출</h2><b>${won(spent)}</b></div>
                ${bars('method', 'p')}
            </section>
            <section class="card">
                <div class="head"><h2>최근 6개월 수입·지출</h2>
                    <div class="legend"><span><i class="k-income"></i>수입</span><span><i class="k-expense"></i>지출</span></div></div>
                ${months.some(x => x.income || x.expense) ? `<div class="chart">${chart(months)}<div class="tip" hidden></div></div>
                <details><summary>표로 보기</summary><table><thead><tr><th>달</th><th>수입</th><th>지출</th></tr></thead><tbody>
                    ${months.map(x => `<tr><td>${monthText(x.m)}</td><td>${won(x.income)}</td><td>${won(x.expense)}</td></tr>`).join('')}</tbody></table></details>`
                : '<p class="hint">내역을 적으면 달마다 비교해 드려요.</p>'}
            </section>`;

        // 눌러서(또는 포커스로) 그 달의 금액 보기
        const box = el.querySelector('.chart');
        if (box) {
            const tip = box.querySelector('.tip');
            const show = event => {
                const hit = event.target.closest('[data-i]');
                box.querySelectorAll('.is-on').forEach(x => x.classList.remove('is-on'));
                if (!hit) { tip.hidden = true; return; }
                const x = months[hit.dataset.i];
                hit.classList.add('is-on');
                tip.innerHTML = `<b>${monthText(x.m)}</b><br>수입 ${won(x.income)}<br>지출 ${won(x.expense)}`;
                tip.hidden = false;
                const area = box.getBoundingClientRect();
                const at = hit.getBoundingClientRect();
                const half = tip.offsetWidth / 2;
                tip.style.left = `${Math.min(area.width - half, Math.max(half, at.left + at.width / 2 - area.left))}px`;
            };
            ['pointerover', 'click', 'focusin'].forEach(name => box.addEventListener(name, show));
            box.addEventListener('pointerleave', () => { tip.hidden = true; });
        }

        function niceMax(n) {
            const unit = 10 ** Math.floor(Math.log10(n));
            return [1, 2, 4, 6, 8, 10].map(k => k * unit).find(v => v >= n);
        }
        // 축 숫자: 만 원 단위로 짧게
        function short(n) {
            if (n >= 1e8) return `${+(n / 1e8).toFixed(1)}억`;
            if (n >= 1e4) return `${+(n / 1e4).toFixed(1)}만`;
            return n.toLocaleString('ko-KR');
        }
        function chart(data) {
            const W = 360, H = 220, L = 46, R = 4, T = 12, B = 28, bw = 16;
            const max = niceMax(Math.max(...data.map(x => Math.max(x.income, x.expense))));
            const y = n => T + (H - T - B) * (1 - n / max);
            const band = (W - L - R) / data.length;
            const bar = (x, n, cls) => {
                if (!n) return '';
                const top = Math.min(y(n), H - B - 1), r = Math.min(4, H - B - top);
                return `<path class="${cls}" d="M${x} ${H - B}V${top + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${H - B}z"/>`;
            };
            return `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="최근 6개월 수입과 지출 막대그래프">
                ${[0, 0.5, 1].map(k => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(max * k)}" y2="${y(max * k)}"/><text x="${L - 8}" y="${y(max * k) + 5}" text-anchor="end">${short(max * k)}</text>`).join('')}
                ${data.map((x, i) => {
                    const mid = L + band * (i + 0.5);
                    return `<g data-i="${i}" tabindex="0" role="img" aria-label="${monthText(x.m)} 수입 ${won(x.income)}, 지출 ${won(x.expense)}">
                        <rect class="hit" x="${L + band * i}" y="0" width="${band}" height="${H}"/>
                        ${bar(mid - bw - 1, x.income, 'k-income')}${bar(mid + 1, x.expense, 'k-expense')}
                        <text x="${mid}" y="${H - 9}" text-anchor="middle">${Number(x.m.slice(5))}월</text></g>`;
                }).join('')}</svg>`;
        }
    }
});
