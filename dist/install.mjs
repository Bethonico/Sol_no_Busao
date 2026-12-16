const installButton = document.getElementById('install-app');
const help = document.getElementById('install-help');
const standalone = matchMedia('(display-mode: standalone)');
let installEvent;

function update() {
  installButton.hidden = standalone.matches || navigator.standalone === true;
  if (installButton.hidden) help.hidden = true;
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installEvent = event;
  update();
});
window.addEventListener('appinstalled', () => {
  installEvent = undefined;
  installButton.hidden = true;
  help.hidden = true;
});
standalone.addEventListener('change', update);
installButton.addEventListener('click', async () => {
  if (installEvent) {
    const event = installEvent;
    installEvent = undefined;
    try {
      const {outcome} = await event.prompt();
      if (outcome === 'accepted') installButton.hidden = true;
      return;
    } catch {
      // Use the browser instructions when the prompt can't be opened.
    }
  }
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  help.textContent = appleMobile
    ? 'No Safari, toque em Compartilhar, Adicionar à Tela de Início e Abrir como app da web.'
    : 'No menu do navegador, procure Instalar app ou Adicionar à tela inicial.';
  help.hidden = !help.hidden;
});
update();

if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js').catch(error => {
    console.warn('Não foi possível preparar o modo offline.', error);
  });
}
