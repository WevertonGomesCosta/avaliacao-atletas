from pathlib import Path
import re

p = Path('index.html')
s = p.read_text(encoding='utf-8')

s = s.replace(
    '<p class="font-black text-lg">Salvando avaliação...</p>',
    '<p id="sendingStatus" class="font-black text-lg">Salvando avaliação...</p>',
    1,
)

start = s.index('  async function apiPost(payload) {')
end = s.index('\n  async function authenticateEvaluator', start)
replacement = r'''  async function waitForFinalSubmissionConfirmation(avaliador) {
    const delays = [900, 1200, 1600, 2200, 3000, 4200, 5600, 7200];
    const status = document.getElementById('sendingStatus');
    let lastError = '';

    for (let attempt = 0; attempt < delays.length; attempt++) {
      if (status) status.innerText = attempt === 0
        ? 'Confirmando gravação...'
        : `Confirmando gravação... (${attempt + 1}/${delays.length})`;

      await wait(delays[attempt]);
      try {
        const check = await apiGet(`check=${encodeURIComponent(avaliador)}&${tokenParam()}`);
        if (check.exists) return { status:'sucesso', confirmed:true };
      } catch (e) {
        lastError = e.message || '';
        if (/sessão expirada|token/i.test(lastError)) throw e;
      }
    }

    throw new Error(lastError || 'O envio foi disparado, mas a confirmação ainda não ficou disponível. Verifique a aba Controle antes de tentar novamente.');
  }

  async function apiPost(payload) {
    if (!isConfigured()) throw new Error('Sistema indisponível no momento.');

    await postViaHiddenForm(payload);

    if (payload.action === 'auth' || payload.action === 'saveDraft' || payload.action === 'clearDraft') {
      return { status:'sucesso', formPost:true };
    }

    if (payload.avaliador && Array.isArray(payload.votos)) {
      return waitForFinalSubmissionConfirmation(payload.avaliador);
    }

    return { status:'sucesso', formPost:true };
  }

  function postViaHiddenForm(payload) {
    return new Promise((resolve, reject) => {
      const frameName = 'appsScriptPostFrame_' + Date.now() + '_' + Math.random().toString(36).slice(2);
      const iframe = document.createElement('iframe');
      const form = document.createElement('form');
      const input = document.createElement('input');

      const cleanup = () => {
        if (form.parentNode) form.parentNode.removeChild(form);
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      };

      iframe.name = frameName;
      iframe.style.display = 'none';
      iframe.setAttribute('aria-hidden', 'true');

      form.method = 'POST';
      form.action = APPS_SCRIPT_URL;
      form.target = frameName;
      form.style.display = 'none';
      form.enctype = 'application/x-www-form-urlencoded';

      input.type = 'hidden';
      input.name = 'payload';
      input.value = JSON.stringify(payload);
      form.appendChild(input);
      document.body.appendChild(iframe);
      document.body.appendChild(form);

      try {
        form.submit();
        setTimeout(cleanup, 60000);
        resolve({ status:'sucesso', dispatched:true });
      } catch (e) {
        cleanup();
        reject(new Error('Falha ao enviar formulário ao Apps Script.'));
      }
    });
  }
'''
s = s[:start] + replacement + s[end:]

s = s.replace(
    "    const overlay = document.getElementById('sendingOverlay');\n    overlay.classList.remove('hidden');",
    "    const overlay = document.getElementById('sendingOverlay');\n    const sendingStatus = document.getElementById('sendingStatus');\n    if (sendingStatus) sendingStatus.innerText = 'Salvando avaliação...';\n    overlay.classList.remove('hidden');",
    1,
)

s = s.replace(
    "      await apiPost({ avaliador:currentEvaluator, sessionToken, votos });\n\n      hasUnsavedChanges = false;",
    "      await apiPost({ avaliador:currentEvaluator, sessionToken, votos });\n\n      if (sendingStatus) sendingStatus.innerText = 'Avaliação confirmada!';\n      hasUnsavedChanges = false;",
    1,
)

p.write_text(s, encoding='utf-8')
