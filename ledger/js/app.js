// 앱 시작
App.dataFile.init();
App.dataFile.onChange(App.ui.renderFileChip);
App.ui.renderFileChip();
App.router.start();

// 저장 공간이 부족해도 브라우저가 이 앱 자료를 스스로 지우지 않도록 요청한다
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// 같은 기기에서 앱이 두 곳에 열려 있을 때, 한쪽에서 저장하면 다른 쪽에도 반영한다 (입력 중이면 그대로 둔다)
window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== 'ledger.data') return;
    if (App.store.sync() && !document.querySelector('#view form[data-keep], dialog[open]')) App.router.render();
});

// 안드로이드 앱(APK) 안에서는 파일이 앱에 들어 있어 오프라인용 서비스 워커가 필요 없다
if ('serviceWorker' in navigator && !window.AndroidBridge) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
}
