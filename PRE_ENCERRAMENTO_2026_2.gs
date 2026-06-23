/** Auditoria pré-encerramento 2026.2. Somente leitura. */
function auditoriaPreEncerramento2026_2() {
  var o={rodada:CONFIG_2026_2.RODADA,versao:CONFIG_2026_2.VERSAO_OPERACIONAL,
    timestamp:toIsoString_(new Date()),readOnly:true,ok:true,snapshotEstavel:true,
    prontoParaSolicitarAutorizacao:false,autorizadoExecutarEncerramento:false,
    aviso:'Este relatório não autoriza executar encerrarVotacao2026_2().',
    resumo:{},checks:[],warnings:[],anomalias:{}};
  function ck(n,v,d){o.checks.push({name:n,ok:!!v,detail:d||''});if(!v)o.ok=false;}
  function wn(n,d){o.warnings.push({name:n,detail:d||''});}
  try{
    var st=getCollectionState2026_2_();
    ck('Coleta aberta',st.estado==='aberta'&&st.aberta===true,'estado='+st.estado+' | aberta='+st.aberta);
    ck('Sem erro ou encerramento anterior',!String(st.erro||'').trim()&&!String(st.encerradoEm||'').trim()&&st.ultimoRelatorio===null,
      'erro='+String(st.erro||'')+' | encerradoEm='+String(st.encerradoEm||''));
    var ss=getOperationalSpreadsheet_(),H=preEncH_(),N=[CONFIG_2026_2.ABA_RESPOSTAS,CONFIG_2026_2.ABA_CONTROLE,
      CONFIG_2026_2.ABA_RASCUNHO,CONFIG_2026_2.ABA_RANKING,CONFIG_2026_2.ABA_CREDENCIAIS,CONFIG_2026_2.ABA_SUBMISSOES],S={};
    N.forEach(function(n){S[n]=preEncSnap_(ss,n,H[n]);ck('Aba e cabeçalho '+n,S[n].ok,S[n].detail);});
    if(!o.ok)return preEncEnd_(o);

    var A=readCurrentAthletes_(),AK={},keys=[],dupAth=[];
    A.forEach(function(a){var k=String(a.key||nameKey_(a.nome));if(!k)return;if(AK[k])dupAth.push(a.nome||k);AK[k]=a;keys.push(k);});keys.sort();
    ck('Fonte de atletas válida',keys.length>0&&dupAth.length===0,keys.length+' atleta(s); duplicados='+JSON.stringify(dupAth));

    var R=preEncRows_(S[CONFIG_2026_2.ABA_RESPOSTAS].v,7),C=preEncRows_(S[CONFIG_2026_2.ABA_CONTROLE].v,3),
      D=preEncRows_(S[CONFIG_2026_2.ABA_RASCUNHO].v,3),U=preEncRows_(S[CONFIG_2026_2.ABA_SUBMISSOES].v,5),
      RE={},RS={},pairs={},badR=[],dupPairs=[];
    R.forEach(function(x){var r=x.v,el=String(r[1]||'').trim(),e=nameKey_(el),al=String(r[2]||'').trim(),a=nameKey_(al),
      sid=String(r[8]||'').trim(),why=[];
      if(!r[0]||!e||!a||!sid)why.push('campo obrigatório');if(a&&!AK[a])why.push('atleta fora da fonte');if(e&&a&&e===a)why.push('autoavaliação');
      if(!POSICOES_VALIDAS_2026_2[normalizarPosicao_(r[3])])why.push('posição');
      if(!preEncNum_(r[4],1,10)||!preEncNum_(r[5],1,5)||!preEncNum_(r[6],1,5))why.push('nota');
      if(why.length)badR.push({linha:x.row,avaliador:el,atleta:al,motivos:why});
      if(e){if(!RE[e])RE[e]={label:el,n:0,a:{},s:{}};RE[e].n++;if(a)RE[e].a[a]=1;if(sid)RE[e].s[sid]=1;}
      if(sid){if(!RS[sid])RS[sid]={n:0,e:{}};RS[sid].n++;if(e)RS[sid].e[e]=1;}
      if(e&&a){var p=e+'|'+a;if(pairs[p])dupPairs.push({linhas:[pairs[p],x.row],avaliador:el,atleta:al});else pairs[p]=x.row;}
    });
    ck('Respostas válidas e sem duplicidade',badR.length===0&&dupPairs.length===0,
      'inválidas='+JSON.stringify(preEncCut_(badR,30))+' | duplicadas='+JSON.stringify(preEncCut_(dupPairs,30)));

    var CE={},CS={},badC=[],dupC=[];
    C.forEach(function(x){var r=x.v;if(preEncStatus_(r[2])!=='finalizado')return;var l=String(r[1]||'').trim(),e=nameKey_(l),sid=String(r[4]||'').trim();
      if(!r[0]||!e||!sid)badC.push({linha:x.row,avaliador:l});
      if(e){if(CE[e])dupC.push({avaliador:l,linhas:[CE[e].row,x.row]});else CE[e]={row:x.row,label:l,sid:sid};}
      if(sid){if(CS[sid])dupC.push({submissionId:sid,linhas:[CS[sid].row,x.row]});else CS[sid]={row:x.row,e:e};}
    });
    ck('Controle válido e único',badC.length===0&&dupC.length===0,
      'inválidos='+JSON.stringify(preEncCut_(badC,30))+' | duplicados='+JSON.stringify(preEncCut_(dupC,30)));

    var SI={},SF={},badU=[],dupU=[],proc=[],errs=[];
    U.forEach(function(x){var r=x.v,sid=String(r[1]||'').trim(),l=String(r[2]||'').trim(),e=nameKey_(l),ek=String(r[3]||'').trim(),
      z=preEncStatus_(r[4]),n=Number(r[6]);
      if(sid){if(SI[sid])dupU.push({submissionId:sid,linhas:[SI[sid].row,x.row]});else SI[sid]={row:x.row,z:z};}
      if(z==='processando')proc.push({linha:x.row,submissionId:sid,avaliador:l});
      else if(z==='erro')errs.push({linha:x.row,submissionId:sid,avaliador:l});
      else if(z==='finalizado'){
        if(!r[0]||!sid||!e||!ek||ek!==e||!Number.isFinite(n)||n<1||Math.floor(n)!==n)badU.push({linha:x.row,submissionId:sid,avaliador:l});
        if(e){if(SF[e])dupU.push({avaliador:l,linhas:[SF[e].row,x.row]});else SF[e]={row:x.row,sid:sid,n:n};}
      }else badU.push({linha:x.row,submissionId:sid,status:String(r[4]||'')});
    });
    ck('Submissões válidas, únicas e sem processamento',badU.length===0&&dupU.length===0&&proc.length===0,
      'inválidas='+JSON.stringify(preEncCut_(badU,30))+' | duplicadas='+JSON.stringify(preEncCut_(dupU,30))+' | processando='+JSON.stringify(proc));
    if(errs.length)wn('Submissões antigas com erro',errs.length+' registro(s): '+JSON.stringify(preEncCut_(errs,20)));

    var cross=[],inc=[],expectedTotal=0,CEK=Object.keys(CE).sort();
    CEK.forEach(function(e){var c=CE[e],r=RE[e],u=SF[e],exp=keys.filter(function(k){return k!==e;});expectedTotal+=exp.length;
      if(!r||!u)cross.push({avaliador:c.label,motivo:!r?'sem respostas':'sem submissão finalizada'});
      if(u&&c.sid!==u.sid)cross.push({avaliador:c.label,motivo:'submission_id Controle/Submissoes'});
      if(r){var sids=Object.keys(r.s);if(sids.length!==1||sids[0]!==c.sid)cross.push({avaliador:c.label,motivo:'submission_id Respostas/Controle'});
        if(u&&r.n!==u.n)cross.push({avaliador:c.label,motivo:'respostas/votos_validos'});
        var actual=Object.keys(r.a).sort(),miss=preEncDiff_(exp,actual),extra=preEncDiff_(actual,exp);
        if(miss.length||extra.length||r.n!==exp.length)inc.push({avaliador:c.label,esperado:exp.length,registrado:r.n,
          faltantes:preEncLabels_(miss,AK),inesperados:preEncLabels_(extra,AK)});}
    });
    Object.keys(RE).forEach(function(e){if(!CE[e])cross.push({avaliador:RE[e].label,motivo:'respostas sem Controle'});});
    Object.keys(SF).forEach(function(e){if(!CE[e])cross.push({avaliadorKey:e,motivo:'submissão finalizada sem Controle'});});
    var residual=errs.filter(function(x){return x.submissionId&&(RS[x.submissionId]||CS[x.submissionId]);});
    ck('Consistência entre Respostas, Controle e Submissoes',cross.length===0&&inc.length===0&&R.length===expectedTotal&&residual.length===0,
      'cruzadas='+JSON.stringify(preEncCut_(cross,40))+' | incompletas='+JSON.stringify(preEncCut_(inc,40))+
      ' | respostas='+R.length+'/'+expectedTotal+' | erros residuais='+JSON.stringify(residual));

    var draft=[],draftFinal=[];D.forEach(function(x){var l=String(x.v[1]||'').trim(),e=nameKey_(l);if(!e)return;draft.push(l);if(CE[e])draftFinal.push({linha:x.row,avaliador:l});});
    ck('Finalizados sem rascunho residual',draftFinal.length===0,JSON.stringify(draftFinal));
    if(draft.length)wn('Rascunhos de não finalizados',draft.length+' rascunho(s): '+JSON.stringify(preEncCut_(draft.sort(),50)));

    var changed=[];N.forEach(function(n){var b=S[n],a=preEncSnap_(ss,n,H[n]);if(b.lr!==a.lr||b.lc!==a.lc||b.fp!==a.fp)changed.push(n);});
    var after=readCurrentAthletes_().map(function(a){return String(a.key||nameKey_(a.nome));}).filter(Boolean).sort();
    if(JSON.stringify(keys)!==JSON.stringify(after))changed.push(CONFIG_2026_2.ABA_NOTAS+' (fonte)');
    o.snapshotEstavel=changed.length===0;ck('Snapshot estável',o.snapshotEstavel,changed.length?'Alterado: '+changed.join(', '):'Nenhuma alteração durante a leitura.');
    o.resumo={atletasFonte:keys.length,avaliadoresFinalizados:CEK.length,respostasRegistradas:R.length,respostasEsperadas:expectedTotal,
      submissoesFinalizadas:Object.keys(SF).length,submissoesEmProcessamento:proc.length,submissoesComErro:errs.length,
      rascunhosAtivos:draft.length,estadoColeta:st.estado,snapshotEstavel:o.snapshotEstavel};
    o.anomalias={respostasInvalidas:preEncCut_(badR,50),duplicidades:preEncCut_(dupPairs.concat(dupC,dupU),50),
      inconsistenciasEntreAbas:preEncCut_(cross,50),avaliadoresIncompletos:preEncCut_(inc,50),
      submissoesEmProcessamento:preEncCut_(proc,50),rascunhosDeFinalizados:preEncCut_(draftFinal,50),errosComEscritaResidual:preEncCut_(residual,50)};
  }catch(e){ck('Auditoria sem exceção',false,e&&e.message?e.message:String(e));}
  return preEncEnd_(o);
}
function preEncEnd_(o){o.prontoParaSolicitarAutorizacao=o.ok&&o.snapshotEstavel;o.autorizadoExecutarEncerramento=false;Logger.log(JSON.stringify(o,null,2));return o;}
function preEncH_(){var h={};h[CONFIG_2026_2.ABA_RESPOSTAS]=['timestamp','avaliador','atleta_avaliado','posicao','nota','velocidade','movimentacao','rodada','submission_id'];h[CONFIG_2026_2.ABA_CONTROLE]=['timestamp','avaliador','status','rodada','submission_id'];h[CONFIG_2026_2.ABA_RASCUNHO]=['timestamp','avaliador','draft_json','rodada'];h[CONFIG_2026_2.ABA_RANKING]=['Atleta','Nº Votos','Posição (Moda)','Média Técnica','Média Velocidade','Média Movimentação','Mediana Técnica','Mediana Velocidade','Mediana Movimentação','Moda Técnica','Moda Velocidade','Moda Movimentação','CV Técnica (%)','CV Velocidade (%)','CV Movimentação (%)'];h[CONFIG_2026_2.ABA_CREDENCIAIS]=['timestamp','avaliador','avaliador_key','salt','codigo_hash','status','ultimo_login'];h[CONFIG_2026_2.ABA_SUBMISSOES]=['timestamp','submission_id','avaliador','avaliador_key','status','rodada','votos_validos','message','updated_at'];return h;}
function preEncSnap_(ss,n,h){var s=ss.getSheetByName(n);if(!s)return{ok:false,detail:'Aba ausente.',lr:0,lc:0,v:[],fp:''};var lr=s.getLastRow(),lc=s.getLastColumn(),v=lr&&lc?s.getRange(1,1,lr,lc).getValues():[],a=v.length?v[0].map(function(x){return String(x||'').trim();}):[],ok=a.length===h.length;for(var i=0;i<h.length;i++)if(a[i]!==h[i])ok=false;return{ok:ok,detail:ok?'Cabeçalhos exatos.':'Esperado='+JSON.stringify(h)+' | atual='+JSON.stringify(a),lr:lr,lc:lc,v:v,fp:preEncFp_(v)};}
function preEncFp_(v){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(v||[])).map(function(b){return('0'+((b+256)%256).toString(16)).slice(-2);}).join('');}
function preEncRows_(v,c){var a=[];for(var i=1;i<(v||[]).length;i++)if(String(v[i][c]||'')===CONFIG_2026_2.RODADA)a.push({row:i+1,v:v[i]});return a;}
function preEncNum_(v,a,b){var n=Number(v);return Number.isFinite(n)&&Math.floor(n)===n&&n>=a&&n<=b;}
function preEncStatus_(v){var s=String(v||'').trim().toLowerCase();return s.normalize?s.normalize('NFD').replace(/[\u0300-\u036f]/g,''):s;}
function preEncDiff_(a,b){var s={};b.forEach(function(x){s[x]=1;});return a.filter(function(x){return!s[x];});}
function preEncLabels_(a,m){return a.map(function(k){return m[k]&&m[k].nome?m[k].nome:k;});}
function preEncCut_(a,n){return Array.isArray(a)?a.slice(0,n):[];}
