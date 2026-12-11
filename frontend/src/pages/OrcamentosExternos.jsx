import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';

export default function OrcamentosExternos() {
  const [orcamentos, setOrcamentos] = useState([]);
  const [fornecedores, setFornecedores] = useState([]);
  const [setores, setSetores] = useState([]);
  const [chamadosDisponiveis, setChamadosDisponiveis] = useState([]);
  const [formasPagamento, setFormasPagamento] = useState([]);
  const [notasFiscais, setNotasFiscais] = useState([]);

  const [modalNovo, setModalNovo] = useState(false);
  const [carregandoChamados, setCarregandoChamados] = useState(false);
  const [processandoAprovacao, setProcessandoAprovacao] = useState(false);

  // Estados de Edição
  const [orcamentoEmEdicaoId, setOrcamentoEmEdicaoId] = useState(null);

  // Form State Geral do Lote
  const [fornecedorId, setFornecedorId] = useState('');
  const [setorGeralId, setSetorGeralId] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [itensLote, setItensLote] = useState([]);
  const [arquivoAnexo, setArquivoAnexo] = useState(null);

  // Form temporário para item avulso/predial
  const [novoAvulsoTitulo, setNovoAvulsoTitulo] = useState('');
  const [novoAvulsoSetorId, setNovoAvulsoSetorId] = useState('');
  const [novoAvulsoDesc, setNovoAvulsoDesc] = useState('');
  const [novoAvulsoValor, setNovoAvulsoValor] = useState('');

  // Modal de Aprovação Financeira (Meio de Pagamento + Parcelas)
  const [modalAprovar, setModalAprovar] = useState(false);
  const [orcParaAprovar, setOrcParaAprovar] = useState(null);
  const [aprovFormaPagamentoId, setAprovFormaPagamentoId] = useState('');
  const [aprovParcelas, setAprovParcelas] = useState(1);
  const [aprovJustificativa, setAprovJustificativa] = useState('Aprovado pela coordenação / diretoria para execução imediata');

  // Modal de Vínculo de Nota Fiscal pós-aprovação
  const [modalVincularNf, setModalVincularNf] = useState(false);
  const [orcParaNf, setOrcParaNf] = useState(null);
  const [nfSelecionadaId, setNfSelecionadaId] = useState('');
  const [nfNumeroManual, setNfNumeroManual] = useState('');
  const [salvandoVinculoNf, setSalvandoVinculoNf] = useState(false);

  // Helper de Autenticação
  const obterHeadersAuth = useCallback(() => {
    let nivel = localStorage.getItem('usuario_nivel') || localStorage.getItem('nivel') || '';
    let usuarioId = localStorage.getItem('usuario_id') || localStorage.getItem('id') || '1';
    if (!nivel) {
      try {
        const userObj = JSON.parse(localStorage.getItem('user') || '{}');
        nivel = userObj.nivel || 'admin';
        usuarioId = userObj.id || usuarioId;
      } catch {
        nivel = 'admin';
      }
    }
    const token = localStorage.getItem('token') || '';

    const headers = {
      'x-usuario-nivel': nivel.toLowerCase(),
      'x-usuario-id': String(usuarioId)
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
  }, []);

  const carregarDadosIniciais = useCallback(async () => {
    try {
      const headers = {
        ...obterHeadersAuth(),
        'Content-Type': 'application/json'
      };

      const [resOrc, resForn, resSet, resFp, resNf] = await Promise.all([
        fetch('/api/orcamentos-externos', { headers }).then(r => r.ok ? r.json() : []),
        fetch('/api/fornecedores', { headers }).then(r => r.ok ? r.json() : []),
        fetch('/api/setores', { headers }).then(r => r.ok ? r.json() : []),
        fetch('/api/formas-pagamento', { headers }).then(r => r.ok ? r.json() : []),
        fetch('/api/notas-fiscais', { headers }).then(r => r.ok ? r.json() : [])
      ]);

      setOrcamentos(Array.isArray(resOrc) ? resOrc : []);
      setFornecedores(Array.isArray(resForn) ? resForn : []);
      setSetores(Array.isArray(resSet) ? resSet : []);
      setFormasPagamento(Array.isArray(resFp) ? resFp : []);
      setNotasFiscais(Array.isArray(resNf) ? resNf : []);
    } catch (err) {
      console.error('Erro ao carregar dados iniciais:', err);
    }
  }, [obterHeadersAuth]);

  const carregarChamados = useCallback(async () => {
    setCarregandoChamados(true);
    try {
      const headers = {
        ...obterHeadersAuth(),
        'Content-Type': 'application/json'
      };

      const resGeral = await fetch('/api/orcamentos-externos/chamados-disponiveis', { headers });
      if (resGeral.ok) {
        const data = await resGeral.json();
        setChamadosDisponiveis(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Erro ao buscar chamados disponíveis:', err);
      setChamadosDisponiveis([]);
    } finally {
      setCarregandoChamados(false);
    }
  }, [obterHeadersAuth]);

  useEffect(() => {
    carregarDadosIniciais();
  }, [carregarDadosIniciais]);

  useEffect(() => {
    if (modalNovo) {
      carregarChamados();
    }
  }, [modalNovo, carregarChamados]);

  // Abrir modal para edição trazendo todos os campos de cada item
  const abrirModalEdicao = async (orc) => {
    if (orc.status === 'Aprovado Financeiro') {
      return alert('Este orçamento já foi aprovado pelo financeiro e não pode ser editado.');
    }

    try {
      const headers = obterHeadersAuth();
      const res = await fetch(`/api/orcamentos-externos/${orc.id}`, { headers });
      if (!res.ok) throw new Error('Erro ao buscar detalhes do orçamento.');

      const data = await res.json();

      setOrcamentoEmEdicaoId(orc.id);
      setFornecedorId(data.orcamento.fornecedor_id || '');
      setSetorGeralId(data.orcamento.setor_id || '');
      setObservacoes(data.orcamento.observacoes || '');
      setArquivoAnexo(null);

      const itensMapeados = (data.itens || []).map(it => ({
        temp_id: it.chamado_id ? `os-${it.chamado_id}` : `avulso-${it.id || Math.random()}`,
        chamado_id: it.chamado_id || null,
        item_titulo: it.item_titulo || it.titulo_exibicao || 'Serviço',
        setor_id: it.setor_id || data.orcamento.setor_id || '',
        setor_nome: it.item_setor_completo || it.setor_nome || 'Setor Geral',
        equipamento_id: it.equipamento_id || null,
        equipamento_nome: it.equipamento_nome || 'Serviço Predial / Infraestrutura',
        patrimonio: it.patrimonio || 'N/A',
        descricao_proposta: it.descricao_proposta || '',
        valor_unitario: it.valor_unitario || ''
      }));

      setItensLote(itensMapeados);
      setModalNovo(true);
    } catch (err) {
      console.error(err);
      alert('Não foi possível carregar os dados para edição.');
    }
  };

  // Toggle de Chamados Existentes
  const toggleChamadoNoLote = (ch) => {
    const existe = itensLote.find(i => i.chamado_id === ch.id);
    if (existe) {
      setItensLote(itensLote.filter(i => i.chamado_id !== ch.id));
    } else {
      setItensLote([...itensLote, {
        temp_id: `os-${ch.id}`,
        chamado_id: ch.id,
        item_titulo: `OS #${ch.id} — ${ch.equipamento_nome || ch.titulo}`,
        setor_id: ch.setor_id || setorGeralId || null,
        setor_nome: ch.setor_nome || 'Setor do Chamado',
        equipamento_id: ch.equipamento_id || null,
        equipamento_nome: ch.equipamento_nome || 'Infraestrutura Predial',
        patrimonio: ch.patrimonio || 'S/P',
        descricao_proposta: '',
        valor_unitario: ''
      }]);
    }
  };

  // Inclusão de Serviço Predial com Setor Específico
  const adicionarItemAvulso = () => {
    if (!novoAvulsoTitulo.trim() || !novoAvulsoValor) {
      return alert('Informe o título do serviço e o valor.');
    }

    const setorSelecionado = setores.find(s => String(s.id) === String(novoAvulsoSetorId || setorGeralId));

    const novoItem = {
      temp_id: `avulso-${Date.now()}`,
      chamado_id: null,
      item_titulo: novoAvulsoTitulo.trim(),
      setor_id: novoAvulsoSetorId || setorGeralId || null,
      setor_nome: setorSelecionado ? setorSelecionado.nome : 'Geral / Manutenção',
      equipamento_id: null,
      equipamento_nome: 'Serviço Predial / Infraestrutura',
      patrimonio: 'N/A',
      descricao_proposta: novoAvulsoDesc.trim(),
      valor_unitario: novoAvulsoValor
    };

    setItensLote([...itensLote, novoItem]);
    setNovoAvulsoTitulo('');
    setNovoAvulsoSetorId('');
    setNovoAvulsoDesc('');
    setNovoAvulsoValor('');
  };

  const removerItemLote = (tempId) => {
    setItensLote(itensLote.filter(i => i.temp_id !== tempId));
  };

  const atualizarItemLote = (tempId, campo, valor) => {
    setItensLote(itensLote.map(it => it.temp_id === tempId ? { ...it, [campo]: valor } : it));
  };

  const totalCalculado = itensLote.reduce((acc, it) => acc + (Number(it.valor_unitario) || 0), 0);

  const handleSalvarLote = async (e) => {
    e.preventDefault();
    if (!fornecedorId) {
      return alert('Selecione a empresa prestadora / fornecedor.');
    }
    if (itensLote.length === 0) {
      return alert('Adicione pelo menos um item avulso ou selecione uma OS para compor o orçamento.');
    }

    try {
      const formData = new FormData();
      formData.append('fornecedor_id', fornecedorId);
      if (setorGeralId) formData.append('setor_id', setorGeralId);
      if (observacoes) formData.append('observacoes', observacoes);
      formData.append('itens', JSON.stringify(itensLote));
      if (arquivoAnexo) {
        formData.append('anexo', arquivoAnexo);
      }

      const headers = obterHeadersAuth();
      const url = orcamentoEmEdicaoId ? `/api/orcamentos-externos/${orcamentoEmEdicaoId}` : '/api/orcamentos-externos';
      const method = orcamentoEmEdicaoId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers,
        body: formData
      });

      const data = await res.json();

      if (res.ok && data.success) {
        alert(orcamentoEmEdicaoId ? 'Orçamento atualizado com sucesso! ✏️✅' : `Orçamento ${data.codigo} registrado com sucesso! 📑✅`);
        setModalNovo(false);
        setOrcamentoEmEdicaoId(null);
        setItensLote([]);
        setFornecedorId('');
        setSetorGeralId('');
        setObservacoes('');
        setArquivoAnexo(null);
        carregarDadosIniciais();
      } else {
        alert(`Erro: ${data.error || 'Falha ao salvar orçamento.'}`);
      }
    } catch (err) {
      console.error(err);
      alert('Erro de conexão ao salvar orçamento.');
    }
  };

  // =========================================================================
  // MODAL DE APROVAÇÃO FINANCEIRA (CARTÃO / PIX / BOLETO + PARCELAS)
  // =========================================================================
  const abrirModalAprovacao = (orc) => {
    setOrcParaAprovar(orc);
    setAprovFormaPagamentoId(orc.forma_pagamento_id ? String(orc.forma_pagamento_id) : '');
    setAprovParcelas(orc.parcelas || 1);
    setAprovJustificativa('Aprovado pela coordenação / diretoria para execução imediata');
    setModalAprovar(true);
  };

  const handleConfirmarAprovacao = async (e) => {
    e.preventDefault();
    if (!orcParaAprovar) return;

    setProcessandoAprovacao(true);
    try {
      const headers = {
        ...obterHeadersAuth(),
        'Content-Type': 'application/json'
      };

      const fpObj = formasPagamento.find(f => String(f.id) === String(aprovFormaPagamentoId));

      const res = await fetch(`/api/orcamentos-externos/${orcParaAprovar.id}/aprovar`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          forma_pagamento_id: aprovFormaPagamentoId || null,
          parcelas: Number(aprovParcelas) || 1,
          forma_pagamento: fpObj ? `${fpObj.nome} (${aprovParcelas}x)` : (orcParaAprovar.observacoes || 'Conforme Proposta Comercial'),
          justificativa: aprovJustificativa
        })
      });

      const data = await res.json();

      if (res.ok && data.success) {
        alert(data.message || 'Orçamento aprovado e lançado com sucesso! 💰');
        setModalAprovar(false);
        setOrcParaAprovar(null);
        carregarDadosIniciais();
      } else {
        alert(`Erro: ${data.error || 'Falha ao aprovar orçamento.'}`);
      }
    } catch (err) {
      console.error(err);
      alert('Erro de conexão ao processar aprovação.');
    } finally {
      setProcessandoAprovacao(false);
    }
  };

  // =========================================================================
  // MODAL DE VÍNCULO DE NOTA FISCAL / RECIBO AO ORÇAMENTO
  // =========================================================================
  const abrirModalVincularNf = (orc) => {
    setOrcParaNf(orc);
    setNfSelecionadaId(orc.nota_fiscal_id ? String(orc.nota_fiscal_id) : '');
    setNfNumeroManual(orc.nota_fiscal_numero || '');
    setModalVincularNf(true);
  };

  const handleSalvarVinculoNf = async (e) => {
    e.preventDefault();
    if (!orcParaNf) return;

    setSalvandoVinculoNf(true);
    try {
      const headers = {
        ...obterHeadersAuth(),
        'Content-Type': 'application/json'
      };

      const nfObj = notasFiscais.find(n => String(n.id) === String(nfSelecionadaId));
      const numeroFinal = nfObj ? nfObj.numero_nf : nfNumeroManual;

      const res = await fetch(`/api/orcamentos-externos/${orcParaNf.id}/vincular-nf`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          nota_fiscal_id: nfSelecionadaId || null,
          nota_fiscal_numero: numeroFinal || null
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        alert(data.message || 'Nota Fiscal vinculada com sucesso!');
        setModalVincularNf(false);
        setOrcParaNf(null);
        carregarDadosIniciais();
      } else {
        alert(`Erro: ${data.error || 'Falha ao vincular nota fiscal.'}`);
      }
    } catch {
      alert('Erro de conexão ao vincular nota fiscal.');
    } finally {
      setSalvandoVinculoNf(false);
    }
  };

  return (
    <div className="p-6 bg-slate-50 min-h-screen font-sans text-slate-800">
      {/* Topo da Página */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-3xl shadow-sm border border-slate-100 mb-6">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase flex items-center gap-2">
            <span>📑</span> Orçamentos & Lotes Externos
          </h1>
          <p className="text-xs font-bold text-slate-400 uppercase mt-0.5">
            Fluxo de Serviços: Orçamento → Aprovação Financeira (Cartão/PIX/Boleto) → NFS-e / OS / Predial
          </p>
        </div>
        <button
          onClick={() => {
            setOrcamentoEmEdicaoId(null);
            setItensLote([]);
            setFornecedorId('');
            setSetorGeralId('');
            setObservacoes('');
            setArquivoAnexo(null);
            setModalNovo(true);
          }}
          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase rounded-2xl shadow-sm transition-all active:scale-95"
        >
          + Novo Orçamento
        </button>
      </div>

      {/* Tabela de Orçamentos */}
      <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-[10px] font-black text-slate-400 uppercase">
              <tr>
                <th className="p-4">Código / Emissão</th>
                <th className="p-4">Fornecedor & Setor</th>
                <th className="p-4">Pagamento & Nota Fiscal</th>
                <th className="p-4 text-center">Status</th>
                <th className="p-4 text-center">Itens</th>
                <th className="p-4 text-right">Valor Total</th>
                <th className="p-4 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orcamentos.map((orc) => {
                const estaAprovado = orc.status === 'Aprovado Financeiro';
                return (
                  <tr key={orc.id} className="hover:bg-slate-50/50">
                    <td className="p-4 align-top">
                      <span className="font-black text-blue-600 font-mono block">{orc.codigo_orcamento}</span>
                      <span className="text-[11px] text-slate-400 font-bold">
                        {new Date(orc.data_emissao).toLocaleDateString('pt-BR')}
                      </span>
                    </td>

                    <td className="p-4 align-top">
                      <span className="font-black text-slate-800 uppercase block">
                        {orc.fornecedor_nome || 'Prestador Avulso'}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 block mt-0.5">
                        📍 {orc.setor_nome || 'Geral / Predial'}
                      </span>
                    </td>

                    <td className="p-4 align-top space-y-1">
                      {orc.forma_pagamento_nome ? (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-md text-[10px] font-black">
                          <span>💳 {orc.forma_pagamento_nome}</span>
                          {orc.forma_pagamento_digitos && <span>({orc.forma_pagamento_digitos})</span>}
                          {Number(orc.parcelas) > 1 && <span>• {orc.parcelas}x</span>}
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 italic block">Aguardando definição financeira</span>
                      )}

                      <div className="flex flex-wrap items-center gap-1">
                        {orc.nota_fiscal_numero ? (
                          <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md text-[9px] font-black uppercase">
                            🧾 NF #{orc.nota_fiscal_numero}
                          </span>
                        ) : (
                          estaAprovado && (
                            <span className="px-2 py-0.5 bg-slate-100 text-slate-500 rounded-md text-[9px] font-bold uppercase">
                              Sem NFS-e vinculada
                            </span>
                          )
                        )}
                      </div>
                    </td>

                    <td className="p-4 text-center align-top">
                      <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase inline-block ${
                        estaAprovado
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-amber-100 text-amber-800 border border-amber-300'
                      }`}>
                        {estaAprovado ? '✅ Aprovado' : '⏳ Pendente'}
                      </span>
                    </td>

                    <td className="p-4 text-center font-bold align-top">{orc.total_itens}</td>

                    <td className="p-4 text-right font-black font-mono text-emerald-600 align-top">
                      R$ {Number(orc.valor_total).toFixed(2)}
                    </td>

                    <td className="p-4 text-center align-top">
                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                        {!estaAprovado ? (
                          <>
                            <button
                              onClick={() => abrirModalEdicao(orc)}
                              className="px-2.5 py-1.5 bg-blue-500 hover:bg-blue-600 text-white rounded-xl text-[10px] font-black uppercase transition-all shadow-xs"
                              title="Editar Orçamento"
                            >
                              ✏️ Editar
                            </button>
                            <button
                              onClick={() => abrirModalAprovacao(orc)}
                              className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[10px] font-black uppercase transition-all shadow-xs active:scale-95"
                              title="Autorizar financeiramente e escolher meio de pagamento"
                            >
                              💰 Aprovar
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => abrirModalVincularNf(orc)}
                            className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-[10px] font-black uppercase transition-all shadow-xs"
                            title="Vincular Nota Fiscal de Serviço"
                          >
                            🧾 {orc.nota_fiscal_numero ? 'Alterar NF' : 'Vincular NF'}
                          </button>
                        )}

                        {orc.anexo_url && (
                          <a
                            href={orc.anexo_url}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-[10px] font-black uppercase transition-colors shadow-xs"
                            title="Abrir Anexo Original"
                          >
                            📎 Anexo
                          </a>
                        )}

                        <Link
                          to={`/orcamentos-externos/${orc.id}/imprimir`}
                          target="_blank"
                          className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase transition-colors shadow-xs"
                        >
                          🖨️ Espelho
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {orcamentos.length === 0 && (
                <tr>
                  <td colSpan="7" className="text-center p-8 text-slate-400 font-bold italic">
                    Nenhum orçamento consolidado até o momento.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODAL 1: APROVAÇÃO FINANCEIRA COM MEIO DE PAGAMENTO                   */}
      {/* ===================================================================== */}
      {modalAprovar && orcParaAprovar && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-emerald-700 p-5 text-white flex justify-between items-center">
              <div>
                <h3 className="font-black text-xs uppercase tracking-widest">
                  💰 Autorização Financeira — {orcParaAprovar.codigo_orcamento}
                </h3>
                <p className="text-[11px] text-emerald-100 mt-0.5">
                  {orcParaAprovar.fornecedor_nome} • R$ {Number(orcParaAprovar.valor_total).toFixed(2)}
                </p>
              </div>
              <button onClick={() => setModalAprovar(false)} className="text-lg font-bold">✕</button>
            </div>

            <form onSubmit={handleConfirmarAprovacao} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                    💳 Meio de Pagamento Autorizado *
                  </label>
                  <select
                    required
                    value={aprovFormaPagamentoId}
                    onChange={e => setAprovFormaPagamentoId(e.target.value)}
                    className="w-full p-2.5 border-2 border-emerald-200 rounded-xl bg-emerald-50/30 font-bold text-xs text-slate-900"
                  >
                    <option value="">Selecione Cartão, PIX, Boleto...</option>
                    {formasPagamento.map(fp => (
                      <option key={fp.id} value={fp.id}>
                        {fp.nome} {fp.ultimos_digitos ? `(Final ${fp.ultimos_digitos})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                    Parcelas
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="48"
                    value={aprovParcelas}
                    onChange={e => setAprovParcelas(e.target.value)}
                    className="w-full p-2.5 border-2 border-slate-200 rounded-xl font-bold text-xs text-center bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                  Parecer / Justificativa da Aprovação
                </label>
                <textarea
                  rows={2}
                  value={aprovJustificativa}
                  onChange={e => setAprovJustificativa(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-xl text-xs resize-none"
                />
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border text-[11px] text-slate-600">
                Ao confirmar, o sistema autoriza o serviço nas OSs vinculadas, apropria o custo no prontuário do ativo/setor predial e registra o lançamento no extrato do meio de pagamento selecionado.
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalAprovar(false)}
                  className="flex-1 py-2.5 bg-slate-100 text-slate-600 font-black text-xs uppercase rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={processandoAprovacao}
                  className="flex-[2] py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase rounded-xl shadow-md"
                >
                  {processandoAprovacao ? 'Processando...' : '✅ Confirmar Aprovação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: VINCULAR NOTA FISCAL DE SERVIÇO (NFS-e)                      */}
      {/* ===================================================================== */}
      {modalVincularNf && orcParaNf && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-indigo-700 p-5 text-white flex justify-between items-center">
              <h3 className="font-black text-xs uppercase tracking-widest">
                🧾 Vincular Nota Fiscal — {orcParaNf.codigo_orcamento}
              </h3>
              <button onClick={() => setModalVincularNf(false)} className="text-lg font-bold">✕</button>
            </div>

            <form onSubmit={handleSalvarVinculoNf} className="p-6 space-y-4">
              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                  Selecionar Nota Fiscal já Lançada no Módulo Fiscal
                </label>
                <select
                  value={nfSelecionadaId}
                  onChange={e => setNfSelecionadaId(e.target.value)}
                  className="w-full p-2.5 border-2 border-indigo-100 rounded-xl bg-white font-bold text-xs"
                >
                  <option value="">Nenhuma NF cadastrada ainda (informar número abaixo)</option>
                  {notasFiscais.map(nf => (
                    <option key={nf.id} value={nf.id}>
                      NF #{nf.numero_nf} — {nf.fornecedor_nome} (R$ {Number(nf.valor_total || 0).toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>

              {!nfSelecionadaId && (
                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                    Ou digite o Número da NFS-e / Recibo
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: 0004512"
                    value={nfNumeroManual}
                    onChange={e => setNfNumeroManual(e.target.value)}
                    className="w-full p-2.5 border border-slate-200 rounded-xl text-xs font-bold"
                  />
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalVincularNf(false)}
                  className="flex-1 py-2.5 bg-slate-100 text-slate-600 font-black text-xs uppercase rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoVinculoNf}
                  className="flex-[2] py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs uppercase rounded-xl shadow-md"
                >
                  {salvandoVinculoNf ? 'Salvando...' : 'Salvar Vínculo Fiscal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: CADASTRO / EDIÇÃO COMPLETA DO ORÇAMENTO                      */}
      {/* ===================================================================== */}
      {modalNovo && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-4xl max-h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in duration-150">
            <div className="bg-slate-900 p-5 text-white flex justify-between items-center shrink-0">
              <h3 className="font-black text-sm uppercase">
                {orcamentoEmEdicaoId ? '✏️ Editar Orçamento Comercial' : 'Novo Orçamento Comercial (Com ou Sem OS)'}
              </h3>
              <button onClick={() => setModalNovo(false)} className="text-xl hover:text-slate-300">✕</button>
            </div>

            <form onSubmit={handleSalvarLote} className="p-6 overflow-y-auto space-y-4 flex-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                    Prestador / Fornecedor *
                  </label>
                  <select
                    required
                    value={fornecedorId}
                    onChange={e => setFornecedorId(e.target.value)}
                    className="w-full p-2.5 border border-slate-200 rounded-xl font-bold text-xs bg-white focus:border-blue-500 outline-none"
                  >
                    <option value="">Selecione a empresa prestadora...</option>
                    {fornecedores.map(f => (
                      <option key={f.id} value={f.id}>{f.nome_fantasia || f.razao_social}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                    Setor Padrão do Lote / Centro de Custo
                  </label>
                  <select
                    value={setorGeralId}
                    onChange={e => setSetorGeralId(e.target.value)}
                    className="w-full p-2.5 border border-slate-200 rounded-xl font-bold text-xs bg-white focus:border-blue-500 outline-none"
                  >
                    <option value="">Geral / Manutenção Predial</option>
                    {setores.map(s => (
                      <option key={s.id} value={s.id}>{s.nome}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Bloco 1: Inclusão Manual com Setor Individual */}
              <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-3">
                <span className="text-[10px] font-black text-amber-800 uppercase tracking-wider block">
                  🔨 Adicionar Serviço Avulso / Predial (Sem OS)
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-5">
                    <input
                      type="text"
                      placeholder="Título / Serviço (Ex: Cobertura de dutos e fios)"
                      value={novoAvulsoTitulo}
                      onChange={e => setNovoAvulsoTitulo(e.target.value)}
                      className="w-full p-2 text-xs border border-amber-200 bg-white rounded-lg font-bold outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <select
                      value={novoAvulsoSetorId}
                      onChange={e => setNovoAvulsoSetorId(e.target.value)}
                      className="w-full p-2 text-xs border border-amber-200 bg-white rounded-lg font-bold outline-none focus:border-amber-500 truncate"
                    >
                      <option value="">Setor do Item (Padrão do Lote)</option>
                      {setores.map(s => (
                        <option key={s.id} value={s.id}>{s.nome}</option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Valor R$"
                      value={novoAvulsoValor}
                      onChange={e => setNovoAvulsoValor(e.target.value)}
                      className="w-full p-2 text-xs border border-amber-200 bg-white rounded-lg font-bold font-mono outline-none focus:border-amber-500 text-right"
                    />
                  </div>
                </div>

                <textarea
                  rows={2}
                  placeholder="Detalhamento técnico detalhado para diretoria..."
                  value={novoAvulsoDesc}
                  onChange={e => setNovoAvulsoDesc(e.target.value)}
                  className="w-full p-2 text-xs border border-amber-200 bg-white rounded-lg outline-none resize-none focus:border-amber-500"
                />

                <div className="text-right">
                  <button
                    type="button"
                    onClick={adicionarItemAvulso}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-black text-[10px] uppercase rounded-xl shadow-xs transition-all active:scale-95"
                  >
                    + Incluir Item no Orçamento
                  </button>
                </div>
              </div>

              {/* Bloco 2: Seleção Opcional de Ordens de Serviço */}
              <details className="border border-slate-200 rounded-2xl p-3 group">
                <summary className="cursor-pointer text-[10px] font-black text-slate-500 uppercase flex justify-between items-center select-none">
                  <span>Opção: Vincular Chamados / OSs em Aberto ({itensLote.filter(i => i.chamado_id).length} vinculados)</span>
                  <span className="text-xs text-blue-600 font-bold group-open:rotate-180 transition-transform">▼</span>
                </summary>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto mt-3 border-t border-slate-100 pt-2">
                  {carregandoChamados && (
                    <p className="text-[11px] text-slate-400 italic p-3 col-span-2 text-center">Buscando chamados...</p>
                  )}
                  {!carregandoChamados && chamadosDisponiveis.map(ch => {
                    const selecionado = itensLote.some(i => i.chamado_id === ch.id);
                    return (
                      <div
                        key={ch.id}
                        onClick={() => toggleChamadoNoLote(ch)}
                        className={`p-2.5 rounded-xl border text-xs cursor-pointer flex items-start gap-2 select-none ${
                          selecionado ? 'bg-blue-50 border-blue-500' : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <input type="checkbox" checked={selecionado} readOnly className="mt-0.5 pointer-events-none" />
                        <div className="min-w-0 flex-1">
                          <span className="font-black text-blue-600 font-mono">OS #{ch.id}</span>
                          <p className="font-bold text-slate-700 truncate">{ch.equipamento_nome || ch.titulo}</p>
                          <p className="text-[9px] text-slate-400 truncate">{ch.setor_nome || 'Setor N/A'}</p>
                        </div>
                      </div>
                    );
                  })}
                  {!carregandoChamados && chamadosDisponiveis.length === 0 && (
                    <p className="text-[11px] text-slate-400 p-2 col-span-2 text-center italic">Nenhuma OS em aberto no momento.</p>
                  )}
                </div>
              </details>

              {/* Lista Consolidada de Itens */}
              {itensLote.length > 0 && (
                <div className="space-y-3 pt-3 border-t border-slate-200">
                  <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-wider flex justify-between items-center">
                    <span>Itens que Comporão o Orçamento ({itensLote.length}):</span>
                    <span className="text-slate-400 font-normal">Edite valores ou detalhamentos abaixo</span>
                  </h4>

                  {itensLote.map(it => (
                    <div key={it.temp_id} className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                              {it.chamado_id ? `🔧 OS #${it.chamado_id}` : '🧱 PRED / AVULSO'}
                            </span>
                            <span className="font-black text-xs text-slate-800">{it.item_titulo}</span>
                          </div>
                          <p className="text-[10px] font-bold text-slate-500 mt-0.5 truncate">📍 {it.setor_nome}</p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs font-bold text-slate-500">R$</span>
                          <input
                            required
                            type="number"
                            step="0.01"
                            value={it.valor_unitario}
                            onChange={e => atualizarItemLote(it.temp_id, 'valor_unitario', e.target.value)}
                            className="w-28 p-1.5 border border-slate-300 rounded-lg text-right font-mono font-bold text-xs bg-white focus:border-blue-500 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => removerItemLote(it.temp_id)}
                            className="text-red-500 hover:text-red-700 font-bold px-2 py-1"
                            title="Remover Item"
                          >
                            ✕
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        placeholder="Discriminação e especificações técnicas deste serviço..."
                        value={it.descricao_proposta}
                        onChange={e => atualizarItemLote(it.temp_id, 'descricao_proposta', e.target.value)}
                        className="w-full p-2 border border-slate-200 rounded-xl text-xs bg-white resize-none outline-none focus:border-blue-500"
                      />
                    </div>
                  ))}

                  <div className="text-right text-sm font-black text-slate-800 pt-1">
                    Total Geral do Lote: <strong className="text-emerald-600 font-mono text-base">R$ {totalCalculado.toFixed(2)}</strong>
                  </div>
                </div>
              )}

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Cópia do Orçamento / Anexo (PDF, Imagem ou Documento da Proposta)
                </label>
                <input
                  type="file"
                  accept=".pdf,image/*,.doc,.docx"
                  onChange={e => setArquivoAnexo(e.target.files[0])}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-black file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200 cursor-pointer"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Observações / Condições Comerciais e de Pagamento
                </label>
                <textarea
                  rows={2}
                  value={observacoes}
                  onChange={e => setObservacoes(e.target.value)}
                  placeholder="Ex: Pagamento 50% de entrada e 50% na conclusão..."
                  className="w-full p-2.5 border border-slate-200 rounded-xl text-xs resize-none outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalNovo(false)}
                  className="flex-1 py-3 bg-slate-100 font-black text-xs uppercase rounded-xl text-slate-600 hover:bg-slate-200 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-[2] py-3 bg-blue-600 hover:bg-blue-700 font-black text-xs uppercase text-white rounded-xl shadow-md transition-all active:scale-95"
                >
                  {orcamentoEmEdicaoId ? 'Atualizar Orçamento' : `Salvar Orçamento (R$ ${totalCalculado.toFixed(2)})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}