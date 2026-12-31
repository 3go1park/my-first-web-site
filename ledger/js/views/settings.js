// 설정: 한 달 예산, 분류와 결제 수단, 홈 화면에 설치
App.route('/settings', {
    title: '설정',
    render(el) {
        const { escapeHtml } = App.util;
        const s = App.store.settings();
        const area = (name, label, list) => `<label class="field"><span>${label}</span><textarea name="${name}" rows="${Math.min(8, list.length + 1)}">${escapeHtml(list.join('\n'))}</textarea></label>`;
        el.innerHTML = `
            <form class="card form" data-keep>
                <label class="field"><span>한 달 지출 예산</span><span class="money"><input name="budget" inputmode="numeric" autocomplete="off" placeholder="정하지 않음" value="${s.budget ? s.budget.toLocaleString('ko-KR') : ''}"><i>원</i></span></label>
                <p class="hint">아래 이름은 한 줄에 하나씩 적어요. 이미 적은 내역의 이름은 바뀌지 않아요.</p>
                <div class="three">${area('expense', '지출 분류', s.expense)}${area('income', '수입 분류', s.income)}${area('methods', '결제 수단', s.methods)}</div>
                <button class="btn" type="submit">설정 저장</button>
            </form>
            <section class="card" id="install" hidden></section>`;

        const form = el.querySelector('form');
        const budget = form.elements.budget;
        budget.addEventListener('input', () => {
            const digits = budget.value.replace(/\D/g, '').slice(0, 12);
            budget.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
        });
        form.addEventListener('submit', event => {
            event.preventDefault();
            const lines = name => form.elements[name].value.split('\n').map(x => x.trim().slice(0, 20)).filter(Boolean);
            try {
                App.store.saveSettings({
                    budget: App.store.cleanAmount(budget.value.replace(/\D/g, '')),
                    expense: lines('expense'), income: lines('income'), methods: lines('methods')
                });
            } catch (err) { App.ui.toast(err.message); return; }
            App.ui.toast('설정을 저장했어요.', { next: true });
            App.router.render();
        });

        const box = el.querySelector('#install');
        function drawInstall() {
            box.hidden = App.install.isStandalone();
            box.innerHTML = `<h2>홈 화면에 설치</h2>${App.install.canPrompt() ? '<button class="btn" type="button">설치하기</button>'
                : '<p class="hint">크롬 메뉴(⋮)에서 <b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 누르세요.</p>'}`;
            const button = box.querySelector('button');
            if (button) button.addEventListener('click', () => App.install.prompt());
        }
        const stop = App.install.onChange(() => (document.body.contains(box) ? drawInstall() : stop()));
        drawInstall();
    }
});
