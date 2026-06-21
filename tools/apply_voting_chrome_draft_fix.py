from pathlib import Path
import re

PATH = Path("index.html")
text = PATH.read_text(encoding="utf-8")
original = text


def replace_once(old: str, new: str, label: str) -> None:
    global text
    if old not in text:
        raise RuntimeError(f"Trecho não localizado: {label}")
    text = text.replace(old, new, 1)


# 1. O chrome fixo continua preso à lista, mas desaparece durante overlays.
css_marker = "  </style>\n</head>"
css_block = """

    /* Chrome fixo da votação: não cobre modais, envio nem encerramento. */
    #evaluatorHeader,
    #draftBar,
    #filterWrapper {
      transition:opacity .15s ease, visibility .15s ease;
    }

    #step2.voting-chrome-suspended #evaluatorHeader,
    #step2.voting-chrome-suspended #draftBar,
    #step2.voting-chrome-suspended #filterWrapper {
      opacity:0;
      visibility:hidden;
      pointer-events:none;
    }
"""
replace_once(css_marker, css_block + "\n" + css_marker, "fim do CSS principal")

# 2. Overlays precisam ficar acima dos elementos fixos.
for modal_id in ("identityModal", "draftChoiceModal", "zeroWarningModal", "summaryModal", "photoModal"):
    text = re.sub(
        rf'(<div id="{modal_id}" class="[^"]*?)\bz-50\b',
        r'\1z-[90]',
        text,
        count=1,
    )
text = re.sub(
    r'(<div id="sendingOverlay" class="[^"]*?)\bz-\[60\]\b',
    r'\1z-[100]',
    text,
    count=1,
)

replace_once(
    '<button onclick="startWithoutDraft()" class=',
    '<button id="startWithoutDraftBtn" onclick="startWithoutDraft()" class=',
    "botão iniciar nova avaliação",
)

# 3. Estado concorrente do rascunho.
replace_once(
    "  let draftSaveTimer = null;",
    """  let draftSaveTimer = null;
  let draftSaveInFlight = null;
  let lastDraftSavedAt = null;
  let finalSubmissionInProgress = false;""",
    "variáveis do rascunho",
)

replace_once(
    "    setTimeout(() => toast.remove(), duration);\n  }",
    """    setTimeout(() => toast.remove(), duration);
  }

  function setVotingChromeSuspended(suspended) {
    const step2 = document.getElementById('step2');
    if (!step2) return;
    step2.classList.toggle('voting-chrome-suspended', !!suspended);
  }""",
    "helper de suspensão do chrome",
)

# 4. Iniciar nova avaliação apaga e confirma a remoção do rascunho remoto.
start = text.index("  window.startWithoutDraft = async () => {")
end = text.index("\n  };", start) + len("\n  };")
new_start_without = """  window.startWithoutDraft = async () => {
    if (!pendingDraftEvaluator) {
      closeDraftChoiceModal();
      showToast('Avaliador não identificado. Faça login novamente.', 'warning');
      sessionToken = '';
      return;
    }

    const name = pendingDraftEvaluator;
    const btn = document.getElementById('startWithoutDraftBtn');
    const oldText = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="loader"></span> Preparando nova avaliação...';
    }

    try {
      const cleared = await clearRemoteDraftWithVerification(name, 6);
      if (!cleared) throw new Error('Não foi possível confirmar a remoção do rascunho anterior. Tente novamente.');

      closeDraftChoiceModal();
      beginSession(name, null, 'blank', null);
      showToast('Nova avaliação iniciada. O rascunho anterior foi removido.', 'info', 4500);
      pendingDraftState = null;
      pendingDraftSavedAt = null;
      pendingDraftEvaluator = '';
    } catch (e) {
      showToast(e.message || 'Erro ao iniciar nova avaliação.', 'error', 6500);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = oldText || 'Iniciar nova avaliação';
      }
    }
  };"""
text = text[:start] + new_start_without + text[end:]

# 5. Reinicialização segura da sessão.
replace_once(
    """  function beginSession(name, initialState = null, source = 'blank', savedAt = null) {
    currentEvaluator = name;
    lastDraftHash = '';
    hasUnsavedChanges = false;
    currentFilter = 'TODOS';""",
    """  function beginSession(name, initialState = null, source = 'blank', savedAt = null) {
    clearTimeout(draftSaveTimer);
    draftSaveTimer = null;
    finalSubmissionInProgress = false;
    currentEvaluator = name;
    lastDraftHash = '';
    lastDraftSavedAt = source === 'draft' ? (savedAt || null) : null;
    hasUnsavedChanges = false;
    currentFilter = 'TODOS';
    setVotingChromeSuspended(false);""",
    "início de beginSession",
)

replace_once(
    """    lastDraftHash = source === 'draft' ? draftStateHash(collectState()) : '';
    hasUnsavedChanges = false;""",
    """    lastDraftHash = source === 'draft' ? draftStateHash(collectState()) : '';
    lastDraftSavedAt = source === 'draft' ? (savedAt || null) : null;
    hasUnsavedChanges = false;""",
    "estado restaurado",
)

# 6. Barra de status preserva o último horário confirmado.
start = text.index("  function showDraftBar(savedAt = null, customText = '') {")
end = text.index("\n  }", start) + len("\n  }")
new_show_bar = """  function showDraftBar(savedAt = null, customText = '') {
    const bar = document.getElementById('draftBar');
    const status = document.getElementById('draftStatus');
    const effectiveSavedAt = savedAt || lastDraftSavedAt;
    bar.classList.remove('hidden');

    if (customText) {
      status.innerText = `💾 ${customText}`;
    } else if (effectiveSavedAt) {
      const hm = formatDraftSavedAt(effectiveSavedAt);
      status.innerText = hm ? `💾 Rascunho salvo às ${hm}` : '💾 Rascunho salvo';
    } else {
      status.innerText = '💾 Rascunho ativo';
    }

    refreshFixedVotingOffsets();
  }"""
text = text[:start] + new_show_bar + text[end:]

# 7. Estado idêntico ao último salvo não permanece marcado como pendente.
start = text.index("  function scheduleDraftSave() {")
end = text.index("\n  }", start) + len("\n  }")
new_schedule = """  function scheduleDraftSave() {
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
  }"""
text = text[:start] + new_schedule + text[end:]

# 8. Confirmação de salvamento e de exclusão.
start = text.index("  async function verifyDraftSaved(")
end = text.index("\n  }", start) + len("\n  }")
new_verify = """  async function verifyDraftSaved(expectedHash, tries = 5) {
    for (let i = 0; i < tries; i++) {
      await wait(700 + i * 350);
      const result = await apiGet(`draft=${encodeURIComponent(currentEvaluator)}&${tokenParam()}`);
      const remoteHash = draftStateHash(result.draft || {});
      if (remoteHash === expectedHash) return { confirmed:true, savedAt: result.savedAt || null };
    }
    return { confirmed:false, savedAt:null };
  }

  async function clearRemoteDraftWithVerification(evaluator, tries = 5) {
    await apiPost({ action:'clearDraft', avaliador:evaluator, sessionToken });
    for (let i = 0; i < tries; i++) {
      await wait(650 + i * 300);
      const result = await apiGet(`draft=${encodeURIComponent(evaluator)}&${tokenParam()}`);
      if (!result.draft) return true;
    }
    return false;
  }"""
text = text[:start] + new_verify + text[end:]

replace_once(
    """    if (expectedHash === lastDraftHash) {
      hasUnsavedChanges = false;
      showDraftBar();
      return true;
    }""",
    """    if (expectedHash === lastDraftHash) {
      hasUnsavedChanges = false;
      showDraftBar(lastDraftSavedAt);
      return true;
    }""",
    "hash já salvo",
)

replace_once(
    """        if (verification.confirmed) {
          lastDraftHash = expectedHash;
          hasUnsavedChanges = false;
          showDraftBar(verification.savedAt);
          return true;
        }""",
    """        if (verification.confirmed) {
          lastDraftHash = expectedHash;
          lastDraftSavedAt = verification.savedAt || new Date().toISOString();
          hasUnsavedChanges = draftStateHash(collectState()) !== lastDraftHash;
          if (hasUnsavedChanges) scheduleDraftSave();
          else showDraftBar(lastDraftSavedAt);
          return true;
        }""",
    "confirmação do salvamento",
)

# 9. Apenas um salvamento ativo por vez.
replace_once(
    """  async function saveDraft() {
    return saveDraftWithVerification(3);
  }""",
    """  async function saveDraft() {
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
  }""",
    "serialização do salvamento",
)
replace_once(
    "      const ok = await saveDraftWithVerification(3);",
    "      const ok = await saveDraft();",
    "salvamento manual serializado",
)

# 10. Modais e envio suspendem o chrome fixo.
replace_once(
    "  function openZeroModal(incompleteCount, completedCount) {\n    const modal = document.getElementById('zeroWarningModal');",
    "  function openZeroModal(incompleteCount, completedCount) {\n    setVotingChromeSuspended(true);\n    const modal = document.getElementById('zeroWarningModal');",
    "openZeroModal",
)
replace_once(
    """    modal.classList.add('hidden');
    modal.classList.remove('flex');
  };

  window.sendIncompleteAnyway""",
    """    modal.classList.add('hidden');
    modal.classList.remove('flex');
    setVotingChromeSuspended(false);
  };

  window.sendIncompleteAnyway""",
    "closeZeroModal",
)
replace_once(
    "  function showSummaryModal(incompleteSubmission = false) {\n    const cards = getCompletedCards();",
    "  function showSummaryModal(incompleteSubmission = false) {\n    setVotingChromeSuspended(true);\n    const cards = getCompletedCards();",
    "showSummaryModal",
)
replace_once(
    """    modal.classList.add('hidden');
    modal.classList.remove('flex');
  };

  window.executeSubmit""",
    """    modal.classList.add('hidden');
    modal.classList.remove('flex');
    setVotingChromeSuspended(false);
  };

  window.executeSubmit""",
    "closeSummaryModal",
)
replace_once(
    "  window.openPhotoModal = (nome, src) => {\n    const modal = document.getElementById('photoModal');",
    "  window.openPhotoModal = (nome, src) => {\n    setVotingChromeSuspended(true);\n    const modal = document.getElementById('photoModal');",
    "openPhotoModal",
)
replace_once(
    """    document.body.style.overflow = '';
    if (img) img.src = '';
  };""",
    """    document.body.style.overflow = '';
    if (img) img.src = '';
    setVotingChromeSuspended(false);
  };""",
    "closePhotoModal",
)

# 11. O envio final espera eventual save e bloqueia gravações tardias.
replace_once(
    "    closeSummaryModal();\n    const overlay = document.getElementById('sendingOverlay');",
    "    closeSummaryModal();\n    finalSubmissionInProgress = true;\n    setVotingChromeSuspended(true);\n    const overlay = document.getElementById('sendingOverlay');",
    "início do envio final",
)
replace_once(
    "      clearTimeout(draftSaveTimer);\n      await apiPost({ avaliador:currentEvaluator, sessionToken, votos });",
    "      clearTimeout(draftSaveTimer);\n      draftSaveTimer = null;\n      if (draftSaveInFlight) await draftSaveInFlight;\n      await apiPost({ avaliador:currentEvaluator, sessionToken, votos });",
    "espera do autosave",
)
replace_once(
    """      overlay.classList.add('hidden');
      overlay.classList.remove('flex');
      showToast(e.message || 'Erro ao enviar avaliação.', 'error', 6500);""",
    """      overlay.classList.add('hidden');
      overlay.classList.remove('flex');
      finalSubmissionInProgress = false;
      setVotingChromeSuspended(false);
      scheduleDraftSave();
      showToast(e.message || 'Erro ao enviar avaliação.', 'error', 6500);""",
    "recuperação após erro de envio",
)

# 12. Offset acompanha alterações reais de altura.
replace_once(
    "    const observer = new MutationObserver(() => setTimeout(refreshFixedVotingOffsets, 0));",
    """    if ('ResizeObserver' in window) {
      const resizeObserver = new ResizeObserver(() => requestAnimationFrame(refreshFixedVotingOffsets));
      ['evaluatorHeader', 'draftBar', 'filterWrapper'].forEach(id => {
        const el = document.getElementById(id);
        if (el) resizeObserver.observe(el);
      });
    }

    const observer = new MutationObserver(() => setTimeout(refreshFixedVotingOffsets, 0));""",
    "ResizeObserver",
)

if text == original:
    raise RuntimeError("Nenhuma alteração aplicada.")

PATH.write_text(text, encoding="utf-8")
print("Correções aplicadas em index.html")
