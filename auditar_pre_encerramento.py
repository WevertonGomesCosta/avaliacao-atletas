#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gate estático do auditor pré-encerramento 2026.2."""
from __future__ import annotations
import re, shutil, subprocess, sys, tempfile
from pathlib import Path

root=Path(__file__).resolve().parent
js_path=root/'PRE_ENCERRAMENTO_2026_2.gs'
md_path=root/'PROTOCOLO_PRE_ENCERRAMENTO_2026_2.md'
fails=[]
def ok(x): print('[OK]',x)
def fail(x): print('[FALHA]',x); fails.append(x)
def need(text,token,label): ok(label) if token in text else fail(label)

print('\nAuditoria estática pré-encerramento — 2026.2')
if not js_path.is_file(): fail('PRE_ENCERRAMENTO_2026_2.gs ausente.')
if not md_path.is_file(): fail('PROTOCOLO_PRE_ENCERRAMENTO_2026_2.md ausente.')
if fails: raise SystemExit(1)
ok('Arquivos obrigatórios encontrados.')
js=js_path.read_text(encoding='utf-8',errors='replace')
md=md_path.read_text(encoding='utf-8',errors='replace')

mutations=(r'\.setValues?\s*\(',r'\.appendRow\s*\(',r'\.insertSheet\s*\(',r'\.deleteRow\s*\(',
 r'\.clear(?:Contents)?\s*\(',r'\.setSharing\s*\(',r'\.setTrashed\s*\(',r'\.createFile\s*\(',
 r'\.setProperty\s*\(',r'\.deleteProperty\s*\(',r'LockService\.getScriptLock\s*\(')
if any(re.search(p,js) for p in mutations): fail('Auditor contém escrita ou trava.')
else: ok('Auditor não contém operações mutantes nem trava.')

for token,label in (
 ('function auditoriaPreEncerramento2026_2()','Função principal presente.'),
 ('readOnly:true','Relatório declara somente leitura.'),
 ('autorizadoExecutarEncerramento:false','Autorização automática permanece falsa.'),
 ('prontoParaSolicitarAutorizacao','Prontidão é separada da autorização.'),
 ('getCollectionState2026_2_()','Estado administrativo é conferido.'),
 ('getOperationalSpreadsheet_()','Planilha operacional é lida.'),
 ('readCurrentAthletes_()','Fonte de atletas é lida.'),
 ('ABA_RESPOSTAS','Respostas são conferidas.'),('ABA_CONTROLE','Controle é conferido.'),
 ('ABA_SUBMISSOES','Submissoes são conferidas.'),('ABA_RASCUNHO','Rascunhos são conferidos.'),
 ("z==='processando'",'Submissões em processamento são bloqueadas.'),
 ('autoavaliação','Autoavaliação é detectada.'),('submission_id','IDs são cruzados.'),
 ('respostasEsperadas','Total esperado é calculado.'),('snapshotEstavel','Snapshot estável é exigido.'),
 ('computeDigest','Fingerprint SHA-256 é calculado.'),('anomalias','Anomalias são retornadas.'),
 ('warnings','Avisos são retornados.')): need(js,token,label)

for token,label in (
 ('Não executar `encerrarVotacao2026_2()`','Protocolo proíbe o encerramento.'),
 ('auditoriaPreEncerramento2026_2()','Protocolo identifica a função autorizada.'),
 ('validar_implantacao_publica_2026_2.py --expected-state aberta','Protocolo revalida coleta aberta.'),
 ('autorizadoExecutarEncerramento = false','Protocolo exige autorização falsa.')): need(md,token,label)

node=shutil.which('node')
if node:
    with tempfile.NamedTemporaryFile('w',suffix='.js',encoding='utf-8',delete=False) as f: f.write(js); p=Path(f.name)
    try:
        r=subprocess.run([node,'--check',str(p)],capture_output=True,text=True,check=False)
        ok('Sintaxe JavaScript aprovada.') if r.returncode==0 else fail('Sintaxe inválida: '+(r.stderr or r.stdout).strip())
    finally: p.unlink(missing_ok=True)
else: ok('Node.js indisponível; checks contratuais ativos.')

print('\nResultado\n---------')
if fails:
    print(f'Auditoria reprovada: {len(fails)} falha(s).'); [print('-',x) for x in fails]; raise SystemExit(1)
print('Auditoria pré-encerramento aprovada. Nenhuma falha encontrada.')
