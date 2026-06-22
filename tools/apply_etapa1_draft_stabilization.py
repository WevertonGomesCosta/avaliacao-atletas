#!/usr/bin/env python3
from pathlib import Path
import re

path = Path('index.html')
text = path.read_text(encoding='utf-8')


def replace_once(old: str, new: str, label: str) -> None:
    global text
    count = text.count(old)
    if count != 1:
        raise SystemExit(f'{label}: esperado 1 trecho, encontrado {count}')
    text = text.replace(old, new, 1)


replace_once(
    """  let draftSaveTimer = null;
  let draftSaveInFlight = null;
  let lastDraftSavedAt = null;
  let finalSubmissionInProgress = false;
""",
    """  let draftSaveTimer = null;
  let draftSaveInFlight = null;
  let draftRetryTimer = null;
  let draftConsecutiveFailures = 0;
  let draftAutoSavePaused = false;
  let lastDraftSaveError = '';
  const DRAFT_RETRY_DELAYS_MS = [5000, 15000, 45000, 120000];
  let lastDraftSavedAt = null;
  let finalSubmissionInProgress = false;
""",
    'variáveis de controle do rascunho'
)

replace_once(
    """  function draftStateHash(state) { return stableStringify(state || {}); }
  function generateRequestId() {
""",
    """  function draftStateHash(state) { return stableStringify(state || {}); }
  function isSessionExpiredError(message) {
    return /sess[aã]o expirada|token.*inv[aá]lido|token.*expirado/i.test(String(message || ''));
  }
  function clearDraftRetryTimer() {
    if (draftRetryTimer) clearTimeout(draftRetryTimer);
    draftRetryTimer = null;
  }
  function resetDraftRetryState() {
    clearDraftRetryTimer();
    draftConsecutiveFailures = 0;
    draftAutoSavePaused = false;
    lastDraftSaveError = '';
  }
  function pauseDraftAutoSave(message) {
    clearDraftRetryTimer();
    draftAutoSavePaused = true;
    hasUnsavedChanges = true;
    const status = document.getElementById('draftStatus');
    if (status) status.innerText = message || '💾 Salvamento automático pausado';
  }
  function scheduleDraftRetry() {
    if (!currentEvaluator || !sessionToken || finalSubmissionInProgress || draftAutoSavePaused) return;
    if (!hasUnsavedChanges || draftStateHash(collectState()) === lastDraftHash) return;

    const retryIndex = draftConsecutiveFailures - 1;
    if (retryIndex >= DRAFT_RETRY_DELAYS_MS.length) {
      pauseDraftAutoSave('💾 Salvamento automático pausado — use “Salvar rascunho”');
      showToast('O salvamento automático foi pausado após falhas consecutivas. Use “Salvar rascunho” para tentar novamente.', 'warning', 7000);
      return;
    }

    const delayMs = DRAFT_RETRY_DELAYS_MS[Math.max(0, retryIndex)];
    clearDraftRetryTimer();
    const status = document.getElementById('draftStatus');
    if (status) status.innerText = `💾 Nova tentativa automática em ${Math.ceil(delayMs / 1000)} s`;
    draftRetryTimer = setTimeout(() => {
      draftRetryTimer = null;
      saveDraft({ automatic:true });
    }, delayMs);
  }
  function generateRequestId() {
""",
    'helpers de retry do rascunho'
)

replace_once(
    """  function beginSession(name, initialState = null, source = 'blank', savedAt = null) {
    clearTimeout(draftSaveTimer);
    draftSaveTimer = null;
    finalSubmissionInProgress = false;
""",
    """  function beginSession(name, initialState = null, source = 'blank', savedAt = null) {
    clearTimeout(draftSaveTimer);
    draftSaveTimer = null;
    resetDraftRetryState();
    finalSubmissionInProgress = false;
""",
    'reinício do estado por sessão'
)

replace_once(
    """  function scheduleDraftSave() {
    if (!currentEvaluator || !sessionToken || finalSubmissionInProgress) return;

    const currentHash = draftStateHash(collectState());
    clearTimeout(draftSaveTimer);
    draftSaveTimer = null;

    if (currentHash === lastDraftHash) {
      hasUnsavedChanges = false;
      showDraftBar(lastDraftSavedAt);
      return;
    }

    hasUnsavedChanges = true;
    document.getElementById('draftStatus').innerText = '💾 Alterações pendentes...';
    draftSaveTimer = setTimeout(() => {
      draftSaveTimer = null;
      saveDraft();
    }, 2200);
  }
""",
    """  function scheduleDraftSave() {
    if (!currentEvaluator || !sessionToken || finalSubmissionInProgress) return;

    const currentHash = draftStateHash(collectState());
    clearTimeout(draftSaveTimer);
    draftSaveTimer = null;

    if (currentHash === lastDraftHash) {
      hasUnsavedChanges = false;
      resetDraftRetryState();
      showDraftBar(lastDraftSavedAt);
      return;
    }

    hasUnsavedChanges = true;
    if (draftAutoSavePaused) {
      document.getElementById('draftStatus').innerText = '💾 Salvamento automático pausado — use “Salvar rascunho”';
      return;
    }

    clearDraftRetryTimer();
    document.getElementById('draftStatus').innerText = '💾 Alterações pendentes...';
    draftSaveTimer = setTimeout(() => {
      draftSaveTimer = null;
      saveDraft({ automatic:true });
    }, 2200);
  }
""",
    'agendamento normal do rascunho'
)

replace_once(
    """  async function saveDraftWithVerification(retries = 3) {
    if (!currentEvaluator || !sessionToken) return false;

    const state = collectState();
    const expectedHash = draftStateHash(state);

    if (expectedHash === lastDraftHash) {
      hasUnsavedChanges = false;
      showDraftBar(lastDraftSavedAt);
      return true;
    }

    let lastError = '';
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        await apiPost({ action:'saveDraft', avaliador:currentEvaluator, sessionToken, state });
        const verification = await verifyDraftSaved(expectedHash);

        if (verification.confirmed) {
          lastDraftHash = expectedHash;
          lastDraftSavedAt = verification.savedAt || new Date().toISOString();
          hasUnsavedChanges = draftStateHash(collectState()) !== lastDraftHash;
          if (hasUnsavedChanges) scheduleDraftSave();
          else showDraftBar(lastDraftSavedAt);
          return true;
        }

        lastError = 'O rascunho foi enviado, mas a leitura de confirmação ainda não corresponde ao estado atual.';
      } catch (e) {
        lastError = e.message || 'Falha ao salvar rascunho.';
      }

      if (attempt < retries) await wait(900 * attempt);
    }

    hasUnsavedChanges = true;
    document.getElementById('draftStatus').innerText = '💾 Rascunho com confirmação pendente';
    showToast(`Rascunho não confirmado: ${lastError}`, 'warning', 6000);
    return false;
  }

  async function saveDraft() {
    if (draftSaveInFlight) return draftSaveInFlight;

    draftSaveInFlight = saveDraftWithVerification(3);
    try {
      return await draftSaveInFlight;
    } finally {
      draftSaveInFlight = null;
      if (!finalSubmissionInProgress && currentEvaluator && sessionToken && draftStateHash(collectState()) !== lastDraftHash) {
        hasUnsavedChanges = true;
        clearTimeout(draftSaveTimer);
        draftSaveTimer = setTimeout(() => {
          draftSaveTimer = null;
          saveDraft();
        }, 0);
      }
    }
  }
""",
    """  async function saveDraftWithVerification(retries = 3, options = {}) {
    if (!currentEvaluator || !sessionToken) return false;

    const state = collectState();
    const expectedHash = draftStateHash(state);

    if (expectedHash === lastDraftHash) {
      hasUnsavedChanges = false;
      resetDraftRetryState();
      showDraftBar(lastDraftSavedAt);
      return true;
    }

    let lastError = '';
    let sessionExpired = false;
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        await apiPost({ action:'saveDraft', avaliador:currentEvaluator, sessionToken, state });
        const verification = await verifyDraftSaved(expectedHash);

        if (verification.confirmed) {
          lastDraftHash = expectedHash;
          lastDraftSavedAt = verification.savedAt || new Date().toISOString();
          hasUnsavedChanges = draftStateHash(collectState()) !== lastDraftHash;
          resetDraftRetryState();
          if (hasUnsavedChanges) scheduleDraftSave();
          else showDraftBar(lastDraftSavedAt);
          return true;
        }

        lastError = 'O rascunho foi enviado, mas a leitura de confirmação ainda não corresponde ao estado atual.';
      } catch (e) {
        lastError = e.message || 'Falha ao salvar rascunho.';
        sessionExpired = isSessionExpiredError(lastError);
        if (sessionExpired) break;
      }

      if (attempt < retries) await wait(900 * attempt);
    }

    lastDraftSaveError = lastError;
    draftConsecutiveFailures += 1;
    hasUnsavedChanges = true;

    if (sessionExpired) {
      sessionToken = '';
      pauseDraftAutoSave('💾 Sessão expirada — entre novamente para salvar');
      showToast('Sua sessão expirou. As alterações permanecem nesta tela, mas é necessário entrar novamente para salvá-las.', 'warning', 7500);
      return false;
    }

    document.getElementById('draftStatus').innerText = '💾 Rascunho com confirmação pendente';
    if (!options.silent) showToast(`Rascunho não confirmado: ${lastError}`, 'warning', 6000);
    return false;
  }

  async function saveDraft(options = {}) {
    if (draftSaveInFlight) return draftSaveInFlight;

    draftSaveInFlight = saveDraftWithVerification(3, { silent:options.automatic === true });
    try {
      return await draftSaveInFlight;
    } finally {
      draftSaveInFlight = null;
      const pending = !finalSubmissionInProgress && currentEvaluator && draftStateHash(collectState()) !== lastDraftHash;
      if (pending) {
        hasUnsavedChanges = true;
        clearTimeout(draftSaveTimer);
        draftSaveTimer = null;
        if (sessionToken && !draftAutoSavePaused) scheduleDraftRetry();
      }
    }
  }
""",
    'salvamento com retry limitado'
)

replace_once(
    """  window.saveDraftManual = async () => {
    if (!sessionToken) { showToast('Sessão expirada. Faça login novamente.', 'warning'); return; }

    const btn = document.getElementById('saveDraftBtn');
""",
    """  window.saveDraftManual = async () => {
    if (!sessionToken) { showToast('Sessão expirada. Faça login novamente.', 'warning'); return; }

    resetDraftRetryState();
    const btn = document.getElementById('saveDraftBtn');
""",
    'tentativa manual reinicia o backoff'
)

path.write_text(text, encoding='utf-8', newline='\n')

required = [
    'DRAFT_RETRY_DELAYS_MS = [5000, 15000, 45000, 120000]',
    'function scheduleDraftRetry()',
    'function pauseDraftAutoSave(message)',
    'saveDraft({ automatic:true })',
    'Salvamento automático pausado',
]
for marker in required:
    if marker not in text:
        raise SystemExit(f'Marcador ausente: {marker}')

old_immediate_retry = """setTimeout(() => {
          draftSaveTimer = null;
          saveDraft();
        }, 0);"""
if old_immediate_retry in text:
    raise SystemExit('Reagendamento imediato antigo ainda presente.')

inline = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', text, flags=re.S | re.I)
Path('/tmp/index-inline.js').write_text('\n'.join(inline), encoding='utf-8')
