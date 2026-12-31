// 홈: 이번 달 요약과 예산, 최근 내역
App.route('/', {
    title: '가계부',
    render(el) {
        const { won, sum, entryRow, thisMonth, monthText } = App.ui;
        const month = thisMonth();
        const list = App.store.entriesIn(month);
        const spent = sum(list, 'expense');
        const earned = sum(list, 'income');
        const { budget } = App.store.settings();
        const percent = budget ? Math.round(spent / budget * 100) : 0;
        const recent = App.store.entries().slice(0, 6);

        el.innerHTML = `
            <div id="setup"></div>
            <section class="card hero">
                <p class="hint">${monthText(month)} 지출</p>
                <p class="hero-figure">${won(spent)}</p>
                <dl class="pair">
                    <div><dt>수입</dt><dd>${won(earned)}</dd></div>
                    <div><dt>수입 − 지출</dt><dd>${earned < spent ? '−' : ''}${won(Math.abs(earned - spent))}</dd></div>
                </dl>
                ${budget ? `
                <div class="meter ${spent > budget ? 'is-over' : ''}" role="img" aria-label="예산의 ${percent}% 사용"><i style="width:${Math.min(100, percent)}%"></i></div>
                <p class="hint">예산 ${won(budget)} 중 ${percent}% 사용 · ${spent > budget ? `<b class="over">⚠ ${won(spent - budget)} 넘음</b>` : `${won(budget - spent)} 남음`}</p>`
                : '<p class="hint"><a class="link" href="#/settings">한 달 예산 정하기</a></p>'}
            </section>
            <div class="row quick">
                <a class="btn" href="#/entry/new?type=expense">지출 적기</a>
                <a class="btn btn-outline" href="#/entry/new?type=income">수입 적기</a>
            </div>
            <section class="card">
                <div class="head"><h2>최근 내역</h2>${recent.length ? '<a class="link" href="#/list">모두 보기</a>' : ''}</div>
                ${recent.length ? `<ul class="entries">${recent.map(e => entryRow(e, 'home', true)).join('')}</ul>`
                : '<p class="hint">아직 적은 내역이 없어요. 오늘 쓴 돈부터 적어 보세요.</p>'}
            </section>`;

        const setup = el.querySelector('#setup');
        function drawSetup() {
            const { kind, text } = App.dataFile.summary();
            setup.innerHTML = kind !== 'none' && kind !== 'bad' ? '' : `<section class="card notice ${kind === 'bad' ? 'is-bad' : ''}">
                <p><strong>${App.util.escapeHtml(text)}</strong></p>
                <p class="hint">${kind === 'bad' ? '적은 내역은 이 기기에 안전하게 남아 있어요. 해결하면 파일에 이어서 저장해요.'
                : '휴대폰의 폴더를 한 번 허용하고 파일을 정하면, 적을 때마다 그 파일에 저장돼요.'}</p>
                <a class="btn" href="#/file">${kind === 'bad' ? '확인하기' : '폴더와 파일 지정하기'}</a></section>`;
        }
        // 파일을 못 쓰게 되거나 해결되면 바로 바꿔 보여 준다
        const stop = App.dataFile.onChange(() => (document.body.contains(setup) ? drawSetup() : stop()));
        drawSetup();
    }
});
