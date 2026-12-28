import { useState, useEffect, useMemo } from 'react';

export default function NotasFiscais() {
  const [abaAtiva, setAbaAtiva] = useState('notas'); // 'notas' | 'conciliacao' | 'formas_pagamento'

  const [notas, setNotas] = useState([]);
  const [fornecedores, setFornecedores] = useState([]);
  const [estoqueItens, setEstoqueItens] = useState([]);
  const [locaisEstoque, setLocaisEstoque] = useState([]);
  const [solicitacoesCompra, setSolicitacoesCompra] = useState([]);
  const [orcamentosExternos, setOrcamentosExternos] = useState([]);
  const [chamadosAbertos, setChamadosAbertos] = useState([]);
  const [setores, setSetores] = useState([]);
  const [equipamentos, setEquipamentos] = useState([]);
  const [formasPagamento, setFormasPagamento] = useState([]);
  const [todasFormasPagamento, setTodasFormasPagamento] = useState([]);

  const [loading, setLoading] = useState(true);
  const [exportando, setExportando] = useState(false);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [copiadoId, setCopiadoId] = useState(null);

  // Filtros Aba 1 (Notas Fiscais)
  const [buscaInteligente, setBuscaInteligente] = useState('');
  const [fornecedorFiltro, setFornecedorFiltro] = useState('');
  const [statusFiltro, setStatusFiltro] = useState('todos');
  const [formaPagamentoFiltro, setFormaPagamentoFiltro] = useState('');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');

  // Paginação Aba 1
  const [paginaAtual, setPaginaAtual] = useState(1);
  const itensPorPagina = 12;

  // Modais Aba 1
  const [modalNotaAberto, setModalNotaAberto] = useState(false);
  const [modalEditarAberto, setModalEditarAberto] = useState(false);
  const [modalBoletosAberto, setModalBoletosAberto] = useState(false);
  const [modalItensAberto, setModalItensAberto] = useState(false);
  const [modalAnexosAberto, setModalAnexosAberto] = useState(false);
  const [notaSelecionada, setNotaSelecionada] = useState(null);
  const [boletosNota, setBoletosNota] = useState([]);
  const [itensNota, setItensNota] = useState([]);

  // Seleção Múltipla de Solicitações de Compra / Lote no Lançamento da Nota
  const [solicitacoesSelecionadasIds, setSolicitacoesSelecionadasIds] = useState([]);
  const [loteFiltroModal, setLoteFiltroModal] = useState('');
  const [darEntradaEstoque, setDarEntradaEstoque] = useState(false);
  const [importandoItensOc, setImportandoItensOc] = useState(false);

  // Formulário Nova Nota
  const estadoInicialNovaNota = {
    numero_nf: '',
    serie: '',
    chave_acesso: '',
    fornecedor_id: '',
    solicitacao_compra_id: '',
    lote_compra_codigo: '',
    orcamento_externo_id: '',
    chamado_id: '',
    setor_id: '',
    equipamento_id: '',
    data_emissao: new Date().toISOString().split('T')[0],
    data_recebimento: '',
    valor_total: '',
    forma_pagamento_id: '',
    parcelas: 1,
    descricao: '',
    status: 'Pendente'
  };
  const [novaNota, setNovaNota] = useState(estadoInicialNovaNota);

  // Formulário Edição Nota
  const [notaEdicao, setNotaEdicao] = useState({
    id: '',
    numero_nf: '',
    serie: '',
    chave_acesso: '',
    fornecedor_id: '',
    solicitacao_compra_id: '',
    lote_compra_codigo: '',
    orcamento_externo_id: '',
    chamado_id: '',
    setor_id: '',
    equipamento_id: '',
    data_emissao: '',
    data_recebimento: '',
    valor_total: '',
    forma_pagamento_id: '',
    parcelas: 1,
    descricao: '',
    status: 'Pendente'
  });

  const [arquivosNota, setArquivosNota] = useState({ xml: null, danfe: null });
  const [novosArquivosPos, setNovosArquivosPos] = useState({ xml: null, danfe: null });
  const [enviandoAnexos, setEnviandoAnexos] = useState(false);
  const [lendoOcr, setLendoOcr] = useState(false);

  // Itens e Duplicatas para novo lançamento
  const [itensNovosNota, setItensNovosNota] = useState([]);
  const [boletosNovosNota, setBoletosNovosNota] = useState([]);
  const [isNovoCadastroItem, setIsNovoCadastroItem] = useState(false);
  const [itemTemp, setItemTemp] = useState({
    item_id: '',
    nome: '',
    referencia: '',
    local_estoque_id: '',
    quantidade: '',
    valor_unitario: ''
  });

  // Modal Boletos
  const [novoBoleto, setNovoBoleto] = useState({
    parcela: '1/1',
    codigo_barras: '',
    linha_digitavel: '',
    valor_boleto: '',
    data_vencimento: '',
    forma_pagamento_id: ''
  });
  const [arquivoBoleto, setArquivoBoleto] = useState(null);
  const [dataBaixa, setDataBaixa] = useState(new Date().toISOString().split('T')[0]);
  const [formaBaixaId, setFormaBaixaId] = useState('');
  const [comprovanteBoleto, setComprovanteBoleto] = useState(null);

  // Modal Itens Avulsos
  const [novoItemNota, setNovoItemNota] = useState({ item_id: '', quantidade: '', valor_unitario: '' });
  const [salvandoItem, setSalvandoItem] = useState(false);

  // =========================================================================
  // ESTADOS ABA 2: CONCILIAÇÃO POR MEIO DE PAGAMENTO / CARTÃO
  // =========================================================================
  const primeiroDiaMes = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
  const hojeStr = new Date().toISOString().split('T')[0];
  const daquiUmAnoStr = new Date(new Date().getFullYear() + 1, new Date().getMonth(), 28).toISOString().split('T')[0];

  const [concDataInicio, setConcDataInicio] = useState(primeiroDiaMes);
  const [concDataFim, setConcDataFim] = useState(hojeStr);
  const [concFormaId, setConcFormaId] = useState('todos');
  const [concTipo, setConcTipo] = useState('todos');
  const [extratoConciliacao, setExtratoConciliacao] = useState([]);
  const [loadingConciliacao, setLoadingConciliacao] = useState(false);
  const [modoExtrato, setModoExtrato] = useState('geral'); // 'geral' | 'lotes_cartao'
  const [lotesCartao, setLotesCartao] = useState([]);
  const [loadingLotes, setLoadingLotes] = useState(false);
  const [filtroLoteCodigo, setFiltroLoteCodigo] = useState('todos');
  const [liquidandoAlvo, setLiquidandoAlvo] = useState(null);

  // Modal Conciliação de Cartão (Trava 3: Comprovante, Encargos/IOF e Observação)
  const [modalConciliarCartao, setModalConciliarCartao] = useState(null);
  const [encargosFatura, setEncargosFatura] = useState('');
  const [obsConciliacaoFatura, setObsConciliacaoFatura] = useState('');
  const [comprovanteFaturaPdf, setComprovanteFaturaPdf] = useState(null);

  // =========================================================================
  // ESTADOS ABA 3: CADASTRO DE MEIOS DE PAGAMENTO / CARTÕES
  // =========================================================================
  const [fpEditandoId, setFpEditandoId] = useState(null);
  const [formFp, setFormFp] = useState({
    nome: '',
    tipo: 'Cartão de Crédito',
    ultimos_digitos: '',
    bandeira_banco: '',
    dia_fechamento: '',
    dia_vencimento: '',
    limite_mensal: '',
    ativo: true
  });
  const [salvandoFp, setSalvandoFp] = useState(false);

  const API_URL = '/api';

  const obterNivelUsuario = () => {
    try {
      const savedUser = localStorage.getItem('user');
      return savedUser ? JSON.parse(savedUser).nivel : '';
    } catch {
      return '';
    }
  };

  const notaAtualEhCartao = useMemo(() => {
    if (novaNota.lote_compra_codigo || novaNota.status === 'Cobertura Cartão') return true;
    const fpSel = formasPagamento.find(f => String(f.id) === String(novaNota.forma_pagamento_id));
    if (fpSel?.tipo === 'Cartão de Crédito') return true;
    return solicitacoesCompra.some(
      s => solicitacoesSelecionadasIds.includes(Number(s.id)) && Boolean(s.lote_compra_codigo)
    );
  }, [novaNota.lote_compra_codigo, novaNota.status, novaNota.forma_pagamento_id, formasPagamento, solicitacoesCompra, solicitacoesSelecionadasIds]);

  const carregarDados = async () => {
    setLoading(true);
    try {
      const opcoesFetch = {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': obterNivelUsuario()
        }
      };

      const [
        resNotas,
        resFornecedores,
        resEstoque,
        resLocais,
        resSolicitacoes,
        resOrcamentos,
        resChamados,
        resSetores,
        resEquipamentos,
        resFpAtivas,
        resFpTodas
      ] = await Promise.all([
        fetch(`${API_URL}/notas-fiscais`, opcoesFetch),
        fetch(`${API_URL}/fornecedores`, opcoesFetch),
        fetch(`${API_URL}/estoque`, opcoesFetch),
        fetch(`${API_URL}/locais-estoque`, opcoesFetch),
        fetch(`${API_URL}/solicitacoes-compra`, opcoesFetch),
        fetch(`${API_URL}/orcamentos-externos`, opcoesFetch),
        fetch(`${API_URL}/chamados`, opcoesFetch),
        fetch(`${API_URL}/setores`, opcoesFetch),
        fetch(`${API_URL}/equipamentos`, opcoesFetch),
        fetch(`${API_URL}/formas-pagamento`, opcoesFetch),
        fetch(`${API_URL}/formas-pagamento?todos=1`, opcoesFetch)
      ]);

      const [
        dataNotas,
        dataFornecedores,
        dataEstoque,
        dataLocais,
        dataSolicitacoes,
        dataOrcamentos,
        dataChamados,
        dataSetores,
        dataEquipamentos,
        dataFpAtivas,
        dataFpTodas
      ] = await Promise.all([
        resNotas.json(),
        resFornecedores.json(),
        resEstoque.json(),
        resLocais.json(),
        resSolicitacoes.json(),
        resOrcamentos.json(),
        resChamados.json(),
        resSetores.json(),
        resEquipamentos.json(),
        resFpAtivas.json(),
        resFpTodas.json()
      ]);

      setNotas(Array.isArray(dataNotas) ? dataNotas : []);
      setFornecedores(Array.isArray(dataFornecedores) ? dataFornecedores : []);
      setEstoqueItens(Array.isArray(dataEstoque) ? dataEstoque : []);
      setLocaisEstoque(Array.isArray(dataLocais) ? dataLocais : []);
      setSolicitacoesCompra(Array.isArray(dataSolicitacoes) ? dataSolicitacoes : []);
      setOrcamentosExternos(Array.isArray(dataOrcamentos) ? dataOrcamentos : []);
      setChamadosAbertos(
        Array.isArray(dataChamados)
          ? dataChamados.filter(c => c.status !== 'Concluído' && c.status !== 'Cancelado')
          : []
      );
      setSetores(Array.isArray(dataSetores) ? dataSetores : []);
      setEquipamentos(Array.isArray(dataEquipamentos) ? dataEquipamentos : []);
      setFormasPagamento(Array.isArray(dataFpAtivas) ? dataFpAtivas : []);
      setTodasFormasPagamento(Array.isArray(dataFpTodas) ? dataFpTodas : []);
    } catch (err) {
      console.error('Erro ao carregar dados fiscais:', err);
    } finally {
      setLoading(false);
    }
  };

  const carregarConciliacao = async () => {
    setLoadingConciliacao(true);
    try {
      const params = new URLSearchParams({
        data_inicio: concDataInicio,
        data_fim: concDataFim,
        forma_pagamento_id: concFormaId,
        tipo_pagamento: concTipo
      });
      const res = await fetch(`${API_URL}/fiscal/extrato-pagamento?${params.toString()}`, {
        headers: { 'x-usuario-nivel': obterNivelUsuario() }
      });
      const data = await res.json();
      setExtratoConciliacao(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Erro ao carregar extrato de conciliação:', err);
    } finally {
      setLoadingConciliacao(false);
    }
  };

  const carregarLotesCartao = async () => {
    setLoadingLotes(true);
    try {
      const params = new URLSearchParams({
        forma_pagamento_id: concFormaId,
        data_inicio: concDataInicio,
        data_fim: concDataFim
      });
      const res = await fetch(`${API_URL}/fiscal/lotes-cartao?${params.toString()}`, {
        headers: { 'x-usuario-nivel': obterNivelUsuario() }
      });
      const data = await res.json();
      setLotesCartao(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Erro ao carregar lotes de cartão:', err);
    } finally {
      setLoadingLotes(false);
    }
  };

  const abrirModalConciliarCartao = (tipoAcao, idAlvo, titulo) => {
    setEncargosFatura('');
    setObsConciliacaoFatura('');
    setComprovanteFaturaPdf(null);
    setModalConciliarCartao({ tipoAcao, idAlvo, titulo });
  };

  const handleLiquidarCartao = async (tipoAcao, idAlvo, novoStatus, dadosExtras = null) => {
    setLiquidandoAlvo(`${tipoAcao}-${idAlvo}`);
    try {
      const formData = new FormData();
      formData.append('tipo_acao', tipoAcao);
      formData.append('id_alvo', String(idAlvo));
      formData.append('novo_status', novoStatus);

      if (dadosExtras) {
        if (dadosExtras.encargos !== '') formData.append('encargos_ajuste', dadosExtras.encargos);
        if (dadosExtras.observacao) formData.append('observacao_conciliacao', dadosExtras.observacao);
        if (dadosExtras.arquivo) formData.append('comprovante_fatura', dadosExtras.arquivo);
      }

      const res = await fetch(`${API_URL}/fiscal/lotes-cartao/liquidar`, {
        method: 'PATCH',
        headers: {
          'x-usuario-nivel': obterNivelUsuario()
        },
        body: formData
      });
      if (res.ok) {
        setModalConciliarCartao(null);
        await Promise.all([carregarLotesCartao(), carregarDados()]);
      } else {
        const err = await res.json();
        alert(err.error || 'Erro ao atualizar liquidação.');
      }
    } catch {
      alert('Erro de comunicação ao atualizar liquidação.');
    } finally {
      setLiquidandoAlvo(null);
    }
  };

  useEffect(() => {
    carregarDados();
  }, []);

  useEffect(() => {
    if (abaAtiva === 'conciliacao') {
      if (modoExtrato === 'geral') {
        carregarConciliacao();
      } else {
        carregarLotesCartao();
      }
    }
  }, [abaAtiva, modoExtrato, concDataInicio, concDataFim, concFormaId, concTipo]);

  const copiarTexto = (texto, id) => {
    if (!texto) return;
    navigator.clipboard.writeText(texto);
    setCopiadoId(id);
    setTimeout(() => setCopiadoId(null), 2000);
  };

  // =========================================================================
  // IMPORTAÇÃO AUTOMÁTICA DE ITENS A PARTIR DE MÚLTIPLAS OCs OU LOTE
  // =========================================================================
  const lotesDisponiveisParaNf = useMemo(() => {
    const codigos = solicitacoesCompra
      .map(s => s.lote_compra_codigo)
      .filter(Boolean);
    return Array.from(new Set(codigos));
  }, [solicitacoesCompra]);

  const importarItensDeSolicitacoes = async (idsLista, ocsBaseLista) => {
    if (!idsLista || idsLista.length === 0) {
      setItensNovosNota([]);
      return;
    }

    setImportandoItensOc(true);
    try {
      const res = await fetch(`${API_URL}/solicitacoes-compra/itens-para-nf?ids=${idsLista.join(',')}`, {
        headers: { 'x-usuario-nivel': obterNivelUsuario() }
      });
      const rows = res.ok ? await res.json() : [];

      if (Array.isArray(rows) && rows.length > 0) {
        const mapeados = rows.map(r => ({
          item_id: r.insumo_id || null,
          nome: r.descricao || r.insumo_nome || 'Item da OC',
          referencia: r.insumo_referencia || '',
          local_estoque_id: r.local_estoque_id || null,
          quantidade: Number(r.quantidade || 1),
          valor_unitario: Number(r.valor_estimado || 0),
          solicitacao_compra_id: r.solicitacao_id,
          chamado_id: r.chamado_id || null,
          setor_destino: r.setor_destino || '',
          isNovo: !r.insumo_id
        }));
        setItensNovosNota(mapeados);
      } else {
        const fallbackItens = ocsBaseLista.map(oc => ({
          item_id: null,
          nome: oc.motivo ? `Ref. OC #${oc.id} — ${oc.motivo.slice(0, 90)}` : `Item da OC #${oc.id}`,
          referencia: '',
          local_estoque_id: null,
          quantidade: 1,
          valor_unitario: Number(oc.valor_real || 0) > 0 ? Number(oc.valor_real) : Number(oc.valor_total_calculado || 0),
          solicitacao_compra_id: oc.id,
          chamado_id: oc.chamado_id || null,
          setor_destino: oc.setor_nome || '',
          isNovo: true
        }));
        setItensNovosNota(fallbackItens);
      }

      const somaEstimada = ocsBaseLista.reduce((acc, oc) => {
        const v = Number(oc.valor_real || 0) > 0 ? Number(oc.valor_real) : Number(oc.valor_total_calculado || 0);
        return acc + v;
      }, 0);

      const primeiraOc = ocsBaseLista[0];
      const fornecedoresUnicos = Array.from(new Set(ocsBaseLista.map(o => o.fornecedor_id).filter(Boolean)));
      const ossUnicas = Array.from(new Set(ocsBaseLista.map(o => o.chamado_id).filter(Boolean)));
      const setoresUnicos = Array.from(new Set(ocsBaseLista.map(o => o.setor_id).filter(Boolean)));
      const equipsUnicos = Array.from(new Set(ocsBaseLista.map(o => o.equipamento_id).filter(Boolean)));
      const possuiLoteCartao = ocsBaseLista.some(o => Boolean(o.lote_compra_codigo));

      if (possuiLoteCartao) {
        setBoletosNovosNota([]);
      }

      setNovaNota(prev => ({
        ...prev,
        solicitacao_compra_id: String(primeiraOc.id),
        lote_compra_codigo: primeiraOc.lote_compra_codigo || prev.lote_compra_codigo,
        fornecedor_id: fornecedoresUnicos.length === 1 ? String(fornecedoresUnicos[0]) : prev.fornecedor_id,
        chamado_id: ossUnicas.length === 1 ? String(ossUnicas[0]) : '',
        setor_id: setoresUnicos.length === 1 ? String(setoresUnicos[0]) : '',
        equipamento_id: equipsUnicos.length === 1 ? String(equipsUnicos[0]) : '',
        forma_pagamento_id: primeiraOc.forma_pagamento_id ? String(primeiraOc.forma_pagamento_id) : prev.forma_pagamento_id,
        parcelas: primeiraOc.parcelas || prev.parcelas,
        valor_total: somaEstimada > 0 ? somaEstimada.toFixed(2) : prev.valor_total,
        status: possuiLoteCartao ? 'Cobertura Cartão' : prev.status,
        descricao:
          prev.descricao ||
          `Ref. ${ocsBaseLista.map(o => `OC #${o.id}${o.chamado_id ? ` (OS #${o.chamado_id})` : ''}`).join(', ')}`
      }));
    } catch (e) {
      console.error('Erro ao importar itens das OCs:', e);
    } finally {
      setImportandoItensOc(false);
    }
  };

  const handleToggleSolicitacaoNaNota = async (ocId) => {
    const idNum = Number(ocId);
    const novaLista = solicitacoesSelecionadasIds.includes(idNum)
      ? solicitacoesSelecionadasIds.filter(i => i !== idNum)
      : [...solicitacoesSelecionadasIds, idNum];

    setSolicitacoesSelecionadasIds(novaLista);
    const ocsEscolhidas = solicitacoesCompra.filter(s => novaLista.includes(Number(s.id)));
    await importarItensDeSolicitacoes(novaLista, ocsEscolhidas);
  };

  const handleSelecionarLoteNaNota = async (loteCod) => {
    setLoteFiltroModal(loteCod);
    if (!loteCod) return;

    const ocsDoLote = solicitacoesCompra.filter(s => s.lote_compra_codigo === loteCod);
    const idsDoLote = ocsDoLote.map(s => Number(s.id));
    setSolicitacoesSelecionadasIds(idsDoLote);
    setBoletosNovosNota([]);
    setNovaNota(prev => ({ ...prev, lote_compra_codigo: loteCod, status: 'Cobertura Cartão' }));
    await importarItensDeSolicitacoes(idsDoLote, ocsDoLote);
  };

  const handleSelecionarOrdemCompra = (ocId) => {
    if (!ocId) {
      setNotaEdicao(prev => ({ ...prev, solicitacao_compra_id: '' }));
      return;
    }
    const oc = solicitacoesCompra.find(s => String(s.id) === String(ocId));
    if (!oc) return;

    setNotaEdicao(prev => ({
      ...prev,
      solicitacao_compra_id: String(oc.id),
      lote_compra_codigo: oc.lote_compra_codigo || prev.lote_compra_codigo,
      fornecedor_id: oc.fornecedor_id ? String(oc.fornecedor_id) : prev.fornecedor_id,
      chamado_id: oc.chamado_id ? String(oc.chamado_id) : prev.chamado_id,
      setor_id: oc.setor_id ? String(oc.setor_id) : prev.setor_id,
      equipamento_id: oc.equipamento_id ? String(oc.equipamento_id) : prev.equipamento_id,
      forma_pagamento_id: oc.forma_pagamento_id ? String(oc.forma_pagamento_id) : prev.forma_pagamento_id,
      parcelas: oc.parcelas || prev.parcelas,
      status: oc.lote_compra_codigo ? 'Cobertura Cartão' : prev.status
    }));
  };

  // =========================================================================
  // HANDLER: SELECIONAR ORÇAMENTO EXTERNO
  // =========================================================================
  const handleSelecionarOrcamentoExterno = (orcId, modo = 'novo') => {
    if (!orcId) {
      if (modo === 'novo') setNovaNota(prev => ({ ...prev, orcamento_externo_id: '' }));
      else setNotaEdicao(prev => ({ ...prev, orcamento_externo_id: '' }));
      return;
    }

    const orc = orcamentosExternos.find(o => String(o.id) === String(orcId));
    if (!orc) return;

    const primeiroItemComOs = Array.isArray(orc.itens)
      ? orc.itens.find(i => i.chamado_id || i.equipamento_id)
      : null;

    if (modo === 'novo') {
      setNovaNota(prev => ({
        ...prev,
        orcamento_externo_id: String(orc.id),
        fornecedor_id: orc.fornecedor_id ? String(orc.fornecedor_id) : prev.fornecedor_id,
        setor_id: orc.setor_id ? String(orc.setor_id) : prev.setor_id,
        chamado_id: primeiroItemComOs?.chamado_id ? String(primeiroItemComOs.chamado_id) : prev.chamado_id,
        equipamento_id: primeiroItemComOs?.equipamento_id ? String(primeiroItemComOs.equipamento_id) : prev.equipamento_id,
        forma_pagamento_id: orc.forma_pagamento_id ? String(orc.forma_pagamento_id) : prev.forma_pagamento_id,
        parcelas: orc.parcelas || prev.parcelas,
        valor_total: prev.valor_total || (orc.valor_total ? String(orc.valor_total) : ''),
        descricao: prev.descricao || `Ref. Orçamento ${orc.codigo_orcamento}${orc.observacoes ? ` — ${orc.observacoes.slice(0, 70)}` : ''}`
      }));
    } else {
      setNotaEdicao(prev => ({
        ...prev,
        orcamento_externo_id: String(orc.id),
        fornecedor_id: orc.fornecedor_id ? String(orc.fornecedor_id) : prev.fornecedor_id,
        setor_id: orc.setor_id ? String(orc.setor_id) : prev.setor_id,
        chamado_id: primeiroItemComOs?.chamado_id ? String(primeiroItemComOs.chamado_id) : prev.chamado_id,
        equipamento_id: primeiroItemComOs?.equipamento_id ? String(primeiroItemComOs.equipamento_id) : prev.equipamento_id,
        forma_pagamento_id: orc.forma_pagamento_id ? String(orc.forma_pagamento_id) : prev.forma_pagamento_id,
        parcelas: orc.parcelas || prev.parcelas
      }));
    }
  };

  const abrirModalEditar = (nota) => {
    setNotaEdicao({
      id: nota.id,
      numero_nf: nota.numero_nf || '',
      serie: nota.serie || '',
      chave_acesso: nota.chave_acesso || '',
      fornecedor_id: nota.fornecedor_id ? String(nota.fornecedor_id) : '',
      solicitacao_compra_id: nota.solicitacao_compra_id ? String(nota.solicitacao_compra_id) : '',
      lote_compra_codigo: nota.lote_compra_codigo || '',
      orcamento_externo_id: nota.orcamento_externo_id ? String(nota.orcamento_externo_id) : '',
      chamado_id: nota.os_vinculada_id ? String(nota.os_vinculada_id) : '',
      setor_id: nota.setor_id ? String(nota.setor_id) : '',
      equipamento_id: nota.equipamento_id ? String(nota.equipamento_id) : '',
      data_emissao: nota.data_emissao ? nota.data_emissao.split('T')[0] : '',
      data_recebimento: nota.data_recebimento ? nota.data_recebimento.split('T')[0] : '',
      valor_total: nota.valor_total || '',
      forma_pagamento_id: nota.forma_pagamento_id ? String(nota.forma_pagamento_id) : '',
      parcelas: nota.parcelas || 1,
      descricao: nota.descricao || '',
      status: nota.status || 'Pendente'
    });
    setModalEditarAberto(true);
  };

  const handleSalvarEdicaoNota = async (e) => {
    e.preventDefault();
    setSalvandoEdicao(true);
    try {
      const res = await fetch(`${API_URL}/notas-fiscais/${notaEdicao.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': obterNivelUsuario()
        },
        body: JSON.stringify(notaEdicao)
      });

      if (res.ok) {
        alert('Nota Fiscal, meio de pagamento e vínculos atualizados com sucesso! 📝✅');
        setModalEditarAberto(false);
        carregarDados();
      } else {
        const err = await res.json();
        alert(`Erro: ${err.error || 'Falha ao atualizar nota.'}`);
      }
    } catch {
      alert('Erro de comunicação com o servidor.');
    } finally {
      setSalvandoEdicao(false);
    }
  };

  const handleImportarXML = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setArquivosNota(prev => ({ ...prev, xml: file }));

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target.result;
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(text, 'text/xml');

        const nNF = xmlDoc.querySelector('nNF')?.textContent || '';
        const serie = xmlDoc.querySelector('serie')?.textContent || '';
        const dhEmi = xmlDoc.querySelector('dhEmi')?.textContent || xmlDoc.querySelector('dEmi')?.textContent || '';
        const dataFormatada = dhEmi ? dhEmi.split('T')[0] : '';
        const vNF = xmlDoc.querySelector('vNF')?.textContent || '';

        const infNFe = xmlDoc.querySelector('infNFe');
        let chaveAcesso = '';
        if (infNFe && infNFe.getAttribute('Id')) {
          chaveAcesso = infNFe.getAttribute('Id').replace(/\D/g, '');
        }

        const emitCNPJ = xmlDoc.querySelector('emit > CNPJ')?.textContent || '';
        const emitNome = xmlDoc.querySelector('emit > xNome')?.textContent || '';

        let idFornecedorEncontrado = '';
        if (emitCNPJ) {
          const fEncontrado = fornecedores.find(f => f.cnpj && f.cnpj.replace(/\D/g, '') === emitCNPJ.replace(/\D/g, ''));
          if (fEncontrado) idFornecedorEncontrado = fEncontrado.id;
        }
        if (!idFornecedorEncontrado && emitNome) {
          const fEncontrado = fornecedores.find(
            f =>
              f.nome_fantasia?.toLowerCase().includes(emitNome.toLowerCase().trim()) ||
              f.razao_social?.toLowerCase().includes(emitNome.toLowerCase().trim())
          );
          if (fEncontrado) idFornecedorEncontrado = fEncontrado.id;
        }

        const detList = xmlDoc.querySelectorAll('det');
        const itensLidos = [];

        detList.forEach(det => {
          const xProd = det.querySelector('prod > xProd')?.textContent || 'Produto';
          const cProd = det.querySelector('prod > cProd')?.textContent || '';
          const qCom = Number(det.querySelector('prod > qCom')?.textContent || 0);
          const vUnCom = Number(det.querySelector('prod > vUnCom')?.textContent || 0);

          if (qCom > 0) {
            const itemEstoqueCasado = estoqueItens.find(
              ei =>
                (ei.referencia && cProd && ei.referencia.trim() === cProd.trim()) ||
                (ei.nome && ei.nome.toLowerCase().trim() === xProd.toLowerCase().trim())
            );

            if (itemEstoqueCasado) {
              itensLidos.push({
                item_id: itemEstoqueCasado.id,
                nome: itemEstoqueCasado.nome,
                referencia: itemEstoqueCasado.referencia || cProd,
                local_estoque_id: itemEstoqueCasado.local_estoque_id || null,
                quantidade: qCom,
                valor_unitario: vUnCom || itemEstoqueCasado.valor_unitario,
                isNovo: false
              });
            } else {
              itensLidos.push({
                item_id: null,
                nome: xProd,
                referencia: cProd,
                local_estoque_id: null,
                quantidade: qCom,
                valor_unitario: vUnCom,
                isNovo: true
              });
            }
          }
        });

        if (itensLidos.length > 0) setItensNovosNota(itensLidos);

        const dupList = xmlDoc.querySelectorAll('cobr > dup');
        const boletosLidos = [];

        if (!notaAtualEhCartao) {
          dupList.forEach((dup, idx) => {
            const nDup = dup.querySelector('nDup')?.textContent || `${idx + 1}/${dupList.length}`;
            const dVenc = dup.querySelector('dVenc')?.textContent || '';
            const vDup = dup.querySelector('vDup')?.textContent || '0';

            boletosLidos.push({
              parcela: nDup,
              data_vencimento: dVenc,
              valor_boleto: Number(vDup).toFixed(2),
              codigo_barras: '',
              linha_digitavel: ''
            });
          });
        }

        setBoletosNovosNota(boletosLidos);

        setNovaNota(prev => ({
          ...prev,
          numero_nf: nNF,
          serie: serie,
          chave_acesso: chaveAcesso,
          data_emissao: dataFormatada || prev.data_emissao,
          valor_total: vNF,
          parcelas: boletosLidos.length > 0 ? boletosLidos.length : prev.parcelas,
          fornecedor_id: idFornecedorEncontrado ? String(idFornecedorEncontrado) : prev.fornecedor_id,
          descricao: `Importada via XML [Emitente: ${emitNome} - CNPJ: ${emitCNPJ}]`
        }));

        alert(
          `✅ XML processado com sucesso!\n• NF nº: ${nNF}\n• Emitente: ${emitNome}\n• Itens mapeados: ${itensLidos.length}\n• Parcelas identificadas: ${boletosLidos.length}${notaAtualEhCartao ? ' (ignoradas pois já está vinculada a Cartão)' : ''}`
        );
      } catch (err) {
        console.error('Erro ao processar XML:', err);
        alert('❌ Erro ao ler a estrutura do arquivo XML.');
      }
    };
    reader.readAsText(file);
  };

  const handleExtrairNotaOCR = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reaproveita a foto/PDF como anexo DANFE para salvar junto com a NF
    setArquivosNota(prev => ({ ...prev, danfe: file }));
    setLendoOcr(true);

    const formData = new FormData();
    formData.append('arquivo', file);

    try {
      const res = await fetch(`${API_URL}/notas-fiscais/extrair-dados`, {
        method: 'POST',
        headers: {
          'x-usuario-nivel': obterNivelUsuario()
        },
        body: formData
      });

      const data = await res.json();

      if (!res.ok || !data.sucesso) {
        alert(`❌ Erro na leitura: ${data.error || 'Não foi possível extrair os dados da nota.'}`);
        return;
      }

      // Resolve o fornecedor pelo ID retornado ou cruzando CNPJ/nome localmente
      let idFornecedor = data.fornecedor_id ? String(data.fornecedor_id) : '';
      if (!idFornecedor && data.cnpj_fornecedor) {
        const cnpjLimpo = String(data.cnpj_fornecedor).replace(/\D/g, '');
        const fEncontrado = fornecedores.find(
          f => f.cnpj && f.cnpj.replace(/\D/g, '') === cnpjLimpo
        );
        if (fEncontrado) idFornecedor = String(fEncontrado.id);
      }
      if (!idFornecedor && data.nome_fornecedor) {
        const nomeBuscado = data.nome_fornecedor.toLowerCase().trim();
        const fEncontrado = fornecedores.find(
          f =>
            f.nome_fantasia?.toLowerCase().includes(nomeBuscado) ||
            f.razao_social?.toLowerCase().includes(nomeBuscado)
        );
        if (fEncontrado) idFornecedor = String(fEncontrado.id);
      }

      // Mapeia os itens retornados tentando casar com o estoque existente
      const itensMapeados = Array.isArray(data.itens)
        ? data.itens.map(it => {
            const nomeItem = String(it.nome || 'Item').trim();
            const refItem = String(it.referencia || '').trim();
            const casado = estoqueItens.find(
              ei =>
                (ei.referencia && refItem && ei.referencia.trim() === refItem) ||
                (ei.nome && ei.nome.toLowerCase().trim() === nomeItem.toLowerCase())
            );

            return casado
              ? {
                  item_id: casado.id,
                  nome: casado.nome,
                  referencia: casado.referencia || refItem,
                  local_estoque_id: casado.local_estoque_id || null,
                  quantidade: Number(it.quantidade || 1),
                  valor_unitario: Number(it.valor_unitario || casado.valor_unitario || 0),
                  isNovo: false
                }
              : {
                  item_id: null,
                  nome: nomeItem,
                  referencia: refItem,
                  local_estoque_id: null,
                  quantidade: Number(it.quantidade || 1),
                  valor_unitario: Number(it.valor_unitario || 0),
                  isNovo: true
                };
          })
        : [];

      if (itensMapeados.length > 0) {
        setItensNovosNota(itensMapeados);
      }

      setNovaNota(prev => ({
        ...prev,
        numero_nf: data.numero_nf || prev.numero_nf,
        serie: data.serie || prev.serie,
        chave_acesso: data.chave_acesso || prev.chave_acesso,
        data_emissao: data.data_emissao || prev.data_emissao,
        valor_total: data.valor_total ? String(Number(data.valor_total).toFixed(2)) : prev.valor_total,
        fornecedor_id: idFornecedor || prev.fornecedor_id,
        descricao:
          data.descricao ||
          (data.nome_fornecedor ? `Lida via OCR — ${data.nome_fornecedor}` : prev.descricao)
      }));

      alert(
        `✅ Nota lida via OCR!\n` +
        `• NF nº: ${data.numero_nf || 'Não identificado'}\n` +
        `• Fornecedor: ${data.fornecedor_cadastrado_nome || data.nome_fornecedor || 'Não identificado'}\n` +
        `• Valor Total: R$ ${Number(data.valor_total || 0).toFixed(2)}\n` +
        `• Itens encontrados: ${itensMapeados.length}\n\n` +
        `⚠️ Confira os campos antes de clicar em Salvar.`
      );
    } catch (err) {
      console.error('Erro no OCR:', err);
      alert('Falha de comunicação ao enviar a nota para leitura OCR.');
    } finally {
      setLendoOcr(false);
      e.target.value = '';
    }
  };

  const handleExportarExcel = async () => {
    setExportando(true);
    try {
      const res = await fetch(`${API_URL}/relatorios/exportar/notas-fiscais`, {
        headers: { 'x-usuario-nivel': obterNivelUsuario() }
      });

      if (!res.ok) throw new Error('Falha ao gerar arquivo Excel.');

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `notas_fiscais_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      alert('Erro ao exportar Excel: ' + err.message);
    } finally {
      setExportando(false);
    }
  };

  const verBoletos = async (nota) => {
    setNotaSelecionada(nota);
    setFormaBaixaId(nota.forma_pagamento_id ? String(nota.forma_pagamento_id) : '');
    try {
      const res = await fetch(`${API_URL}/notas-fiscais/${nota.id}/boletos`, {
        method: 'GET',
        headers: { 'x-usuario-nivel': obterNivelUsuario() }
      });
      const data = await res.json();
      setBoletosNota(Array.isArray(data) ? data : []);
      setModalBoletosAberto(true);
    } catch {
      alert('Erro ao buscar boletos associados.');
    }
  };

  const verItensNota = async (nota) => {
    setNotaSelecionada(nota);
    setNovoItemNota({ item_id: '', quantidade: '', valor_unitario: '' });
    try {
      const res = await fetch(`${API_URL}/notas-fiscais/${nota.id}/itens`, {
        method: 'GET',
        headers: { 'x-usuario-nivel': obterNivelUsuario() }
      });
      const data = await res.json();
      setItensNota(Array.isArray(data) ? data : []);
      setModalItensAberto(true);
    } catch {
      setItensNota([]);
      setModalItensAberto(true);
    }
  };

  const abrirModalAnexos = (nota) => {
    setNotaSelecionada(nota);
    setNovosArquivosPos({ xml: null, danfe: null });
    setModalAnexosAberto(true);
  };

  const handleSalvarAnexosPosLançamento = async (e) => {
    e.preventDefault();
    if (!novosArquivosPos.danfe && !novosArquivosPos.xml) {
      alert('Selecione pelo menos um arquivo para anexar.');
      return;
    }

    setEnviandoAnexos(true);
    const formData = new FormData();
    if (novosArquivosPos.danfe) formData.append('danfe', novosArquivosPos.danfe);
    if (novosArquivosPos.xml) formData.append('xml', novosArquivosPos.xml);

    try {
      const res = await fetch(`${API_URL}/notas-fiscais/${notaSelecionada.id}/anexos`, {
        method: 'PATCH',
        headers: { 'x-usuario-nivel': obterNivelUsuario() },
        body: formData
      });

      if (res.ok) {
        alert('Documentos anexados à nota fiscal com sucesso!');
        setModalAnexosAberto(false);
        setNovosArquivosPos({ xml: null, danfe: null });
        carregarDados();
      } else {
        const err = await res.json();
        alert(`Erro: ${err.error || 'Falha ao enviar anexos.'}`);
      }
    } catch {
      alert('Falha na comunicação com o servidor ao anexar documentos.');
    } finally {
      setEnviandoAnexos(false);
    }
  };

  const handleAdicionarItemTemp = () => {
    if (!itemTemp.quantidade || Number(itemTemp.quantidade) <= 0) {
      alert('Informe uma quantidade válida maior que zero.');
      return;
    }

    let itemFormatado = {};

    if (isNovoCadastroItem) {
      if (!itemTemp.nome.trim()) {
        alert('Digite o nome do novo insumo para cadastrar.');
        return;
      }
      itemFormatado = {
        item_id: null,
        nome: itemTemp.nome.trim(),
        referencia: itemTemp.referencia.trim() || '',
        local_estoque_id: itemTemp.local_estoque_id || null,
        quantidade: Number(itemTemp.quantidade),
        valor_unitario: Number(itemTemp.valor_unitario || 0),
        isNovo: true
      };
    } else {
      if (!itemTemp.item_id) {
        alert('Selecione um insumo da lista ou escolha cadastrar um novo.');
        return;
      }
      const insumoSel = estoqueItens.find(i => String(i.id) === String(itemTemp.item_id));
      const valorUnitarioFinal =
        itemTemp.valor_unitario !== '' && !isNaN(Number(itemTemp.valor_unitario))
          ? Number(itemTemp.valor_unitario)
          : Number(insumoSel?.valor_unitario || 0);

      itemFormatado = {
        item_id: itemTemp.item_id,
        nome: insumoSel?.nome || 'Insumo',
        referencia: insumoSel?.referencia || '',
        quantidade: Number(itemTemp.quantidade),
        valor_unitario: valorUnitarioFinal,
        isNovo: false
      };
    }

    setItensNovosNota([...itensNovosNota, itemFormatado]);
    setItemTemp({ item_id: '', nome: '', referencia: '', local_estoque_id: '', quantidade: '', valor_unitario: '' });
    setIsNovoCadastroItem(false);
  };

  const handleRemoverItemTemp = (index) => {
    setItensNovosNota(itensNovosNota.filter((_, i) => i !== index));
  };

  const handleRemoverBoletoTemp = (index) => {
    setBoletosNovosNota(boletosNovosNota.filter((_, i) => i !== index));
  };

  const totalItensModal = useMemo(() => {
    return itensNovosNota.reduce((acc, it) => acc + Number(it.quantidade || 0) * Number(it.valor_unitario || 0), 0);
  }, [itensNovosNota]);

  const totalBoletosModal = useMemo(() => {
    return boletosNovosNota.reduce((acc, b) => acc + Number(b.valor_boleto || 0), 0);
  }, [boletosNovosNota]);

  const valorTotalNFInformado = Number(novaNota.valor_total || 0);

  const handleSalvarNota = async (e) => {
    e.preventDefault();
    const formData = new FormData();
    Object.keys(novaNota).forEach(key => formData.append(key, novaNota[key]));
    if (arquivosNota.xml) formData.append('xml', arquivosNota.xml);
    if (arquivosNota.danfe) formData.append('danfe', arquivosNota.danfe);

    if (solicitacoesSelecionadasIds.length > 0) {
      formData.append('solicitacoes_compra_ids', JSON.stringify(solicitacoesSelecionadasIds));
      formData.append('solicitacao_compra_id', String(solicitacoesSelecionadasIds[0]));
    }

    formData.append('dar_entrada_estoque', String(darEntradaEstoque));

    if (itensNovosNota.length > 0) {
      formData.append('itens', JSON.stringify(itensNovosNota));
    }

    if (boletosNovosNota.length > 0 && !notaAtualEhCartao) {
      formData.append('boletos', JSON.stringify(boletosNovosNota));
    }

    try {
      const res = await fetch(`${API_URL}/notas-fiscais`, {
        method: 'POST',
        headers: { 'x-usuario-nivel': obterNivelUsuario() },
        body: formData
      });
      const dataRes = await res.json();
      if (res.ok) {
        alert(dataRes.message || 'Nota Fiscal salva com sucesso! 📦🧾');
        setModalNotaAberto(false);
        setNovaNota(estadoInicialNovaNota);
        setSolicitacoesSelecionadasIds([]);
        setLoteFiltroModal('');
        setDarEntradaEstoque(false);
        setArquivosNota({ xml: null, danfe: null });
        setItensNovosNota([]);
        setBoletosNovosNota([]);
        carregarDados();
      } else {
        alert(`Erro: ${dataRes.error}`);
      }
    } catch {
      alert('Falha na comunicação com o servidor.');
    }
  };

  const handleAnexarBoleto = async (e) => {
    e.preventDefault();
    const formData = new FormData();
    formData.append('nota_fiscal_id', notaSelecionada.id);
    if (notaSelecionada.forma_pagamento_id) {
      formData.append('forma_pagamento_id', notaSelecionada.forma_pagamento_id);
    }
    Object.keys(novoBoleto).forEach(key => formData.append(key, novoBoleto[key]));
    if (arquivoBoleto) formData.append('boleto_pdf', arquivoBoleto);

    try {
      const res = await fetch(`${API_URL}/boletos`, {
        method: 'POST',
        headers: { 'x-usuario-nivel': obterNivelUsuario() },
        body: formData
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message || 'Boleto anexado!');
        setNovoBoleto({ parcela: '1/1', codigo_barras: '', linha_digitavel: '', valor_boleto: '', data_vencimento: '', forma_pagamento_id: '' });
        setArquivoBoleto(null);
        verBoletos(notaSelecionada);
        carregarDados();
      } else {
        alert(data.error || 'Não foi possível incluir o boleto.');
      }
    } catch {
      alert('Erro ao anexar boleto.');
    }
  };

  const handleBaixarBoleto = async (boletoId) => {
    const formData = new FormData();
    formData.append('data_pagamento', dataBaixa);
    if (formaBaixaId) formData.append('forma_pagamento_id', formaBaixaId);
    if (comprovanteBoleto) formData.append('comprovante_pdf', comprovanteBoleto);

    try {
      const res = await fetch(`${API_URL}/boletos/${boletoId}/pagar`, {
        method: 'PATCH',
        headers: { 'x-usuario-nivel': obterNivelUsuario() },
        body: formData
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message || 'Parcela quitada com sucesso!');
        setComprovanteBoleto(null);
        if (data.nota_quitada) {
          setNotaSelecionada(prev => (prev ? { ...prev, status: 'Paga' } : prev));
        }
        verBoletos(notaSelecionada);
        carregarDados();
      } else {
        alert(data.error || 'Erro ao dar baixa no pagamento.');
      }
    } catch {
      alert('Erro ao dar baixa no pagamento.');
    }
  };

  const handleLancarItemEstoqueAvulso = async (e) => {
    e.preventDefault();
    if (!novoItemNota.item_id || !novoItemNota.quantidade) {
      alert('Selecione o insumo e informe a quantidade.');
      return;
    }

    setSalvandoItem(true);
    try {
      const res = await fetch(`${API_URL}/notas-fiscais/${notaSelecionada.id}/itens`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': obterNivelUsuario()
        },
        body: JSON.stringify(novoItemNota)
      });

      const data = await res.json();
      if (res.ok) {
        alert('Item lançado no estoque!');
        setNovoItemNota({ item_id: '', quantidade: '', valor_unitario: '' });
        verItensNota(notaSelecionada);
        carregarDados();
      } else {
        alert(`Erro: ${data.error || 'Falha ao lançar item.'}`);
      }
    } catch {
      alert('Erro ao conectar com o servidor.');
    } finally {
      setSalvandoItem(false);
    }
  };

  const handleExcluirNota = async (id) => {
    if (!window.confirm('🚨 Tem certeza? Isso apagará a nota e todos os seus boletos associados permanentemente.')) return;
    try {
      const res = await fetch(`${API_URL}/notas-fiscais/${id}`, {
        method: 'DELETE',
        headers: { 'x-usuario-nivel': obterNivelUsuario() }
      });
      if (res.ok) {
        alert('Removido com sucesso!');
        carregarDados();
      }
    } catch {
      alert('Erro ao excluir nota.');
    }
  };

  // =========================================================================
  // HANDLERS ABA 3: CADASTRO DE MEIOS DE PAGAMENTO & CARTÕES
  // =========================================================================
  const handleEditarFp = (fp) => {
    setFpEditandoId(fp.id);
    setFormFp({
      nome: fp.nome,
      tipo: fp.tipo,
      ultimos_digitos: fp.ultimos_digitos || '',
      bandeira_banco: fp.bandeira_banco || '',
      dia_fechamento: fp.dia_fechamento || '',
      dia_vencimento: fp.dia_vencimento || '',
      limite_mensal: fp.limite_mensal || '',
      ativo: Number(fp.ativo) === 1
    });
  };

  const limparFormFp = () => {
    setFpEditandoId(null);
    setFormFp({
      nome: '',
      tipo: 'Cartão de Crédito',
      ultimos_digitos: '',
      bandeira_banco: '',
      dia_fechamento: '',
      dia_vencimento: '',
      limite_mensal: '',
      ativo: true
    });
  };

  const handleSalvarFp = async (e) => {
    e.preventDefault();
    setSalvandoFp(true);
    try {
      const url = fpEditandoId ? `${API_URL}/formas-pagamento/${fpEditandoId}` : `${API_URL}/formas-pagamento`;
      const method = fpEditandoId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': obterNivelUsuario()
        },
        body: JSON.stringify(formFp)
      });
      if (res.ok) {
        alert(fpEditandoId ? 'Meio de pagamento atualizado!' : 'Meio de pagamento cadastrado!');
        limparFormFp();
        carregarDados();
      } else {
        const err = await res.json();
        alert(err.error || 'Erro ao salvar meio de pagamento.');
      }
    } catch {
      alert('Erro de conexão.');
    } finally {
      setSalvandoFp(false);
    }
  };

  // Filtros Aba 1
  const notasFiltradas = notas.filter(nota => {
    const termo = buscaInteligente.toLowerCase().trim();
    const matchBusca =
      !termo ||
      nota.numero_nf?.toLowerCase().includes(termo) ||
      nota.fornecedor_nome?.toLowerCase().includes(termo) ||
      nota.chave_acesso?.toLowerCase().includes(termo) ||
      nota.forma_pagamento_nome?.toLowerCase().includes(termo) ||
      nota.setor_nome?.toLowerCase().includes(termo) ||
      String(nota.os_vinculada_id || '').includes(termo) ||
      String(nota.oss_vinculadas_ids || '').includes(termo) ||
      String(nota.solicitacao_compra_id || '').includes(termo) ||
      String(nota.solicitacoes_vinculadas_ids || '').includes(termo) ||
      nota.codigo_orcamento?.toLowerCase().includes(termo);

    const matchFornecedor = !fornecedorFiltro || String(nota.fornecedor_id) === String(fornecedorFiltro);
    const matchForma = !formaPagamentoFiltro || String(nota.forma_pagamento_id) === String(formaPagamentoFiltro);

    let matchData = true;
    if (dataInicio && dataFim && nota.data_emissao) {
      const dataEmissao = new Date(nota.data_emissao).toISOString().split('T')[0];
      matchData = dataEmissao >= dataInicio && dataEmissao <= dataFim;
    }

    let matchStatus = true;
    if (statusFiltro === 'atrasados') matchStatus = Number(nota.boletos_atrasados) > 0;
    if (statusFiltro === 'vencendo') matchStatus = Number(nota.boletos_vencendo_breve) > 0;
    if (statusFiltro === 'sem_boletos') matchStatus = Number(nota.total_boletos) === 0;

    return matchBusca && matchFornecedor && matchForma && matchData && matchStatus;
  });

  // Métricas Aba 1
  const totalNotas = notas.length;
  const valorTotalFiltrado = notasFiltradas.reduce((acc, n) => acc + Number(n.valor_total || 0), 0);
  const totalAtrasadosQtd = notas.reduce((acc, n) => acc + Number(n.boletos_atrasados || 0), 0);
  const totalBreveQtd = notas.reduce((acc, n) => acc + Number(n.boletos_vencendo_breve || 0), 0);
  const totalSemBoletoQtd = notas.filter(n => Number(n.total_boletos || 0) === 0).length;
  const valorTotalAtrasado = notas
    .filter(n => Number(n.boletos_atrasados || 0) > 0)
    .reduce((acc, n) => acc + Number(n.valor_total || 0), 0);

  const totalPaginas = Math.ceil(notasFiltradas.length / itensPorPagina) || 1;
  const indexInicio = (paginaAtual - 1) * itensPorPagina;
  const notasPaginadas = notasFiltradas.slice(indexInicio, indexInicio + itensPorPagina);

  // Totais Aba 2 (Conciliação Geral)
  const totalConciliacao = extratoConciliacao.reduce((acc, item) => acc + Number(item.valor || 0), 0);

  // Agrupamentos Aba 2 (Lotes de Cartão & Parcelas)
  const lotesAgrupados = useMemo(() => {
    const mapa = new Map();

    lotesCartao.forEach(item => {
      if (filtroLoteCodigo !== 'todos' && item.lote_compra_codigo !== filtroLoteCodigo) return;

      if (!mapa.has(item.lote_compra_codigo)) {
        mapa.set(item.lote_compra_codigo, {
          lote_codigo: item.lote_compra_codigo,
          cartao_nome: item.cartao_nome,
          ultimos_digitos: item.ultimos_digitos,
          data_compra: item.data_compra,
          total_parcelas: item.total_parcelas,
          comprasMap: new Map(),
          valor_no_periodo: 0
        });
      }

      const grupo = mapa.get(item.lote_compra_codigo);
      grupo.valor_no_periodo += Number(item.valor_parcela || 0);

      if (!grupo.comprasMap.has(item.solicitacao_compra_id)) {
        grupo.comprasMap.set(item.solicitacao_compra_id, {
          solicitacao_compra_id: item.solicitacao_compra_id,
          chamado_id: item.chamado_id,
          fornecedor_nome: item.fornecedor_nome_resolvido || item.fornecedor_nome,
          destino: item.setor_destino_resolvido || item.setor_destino,
          ativo_nome: item.ativo_nome,
          ativo_patrimonio: item.ativo_patrimonio,
          descricao: item.descricao_resumo,
          parcelas: item.sc_parcelas || item.total_parcelas || 1,
          status_pagamento_compra: item.status_pagamento_compra || 'Em Aberto',
          parcelas_pagas_sc: Number(item.parcelas_pagas_sc || 0),
          parcelas_totais_sc: Number(item.parcelas_totais_sc || item.total_parcelas || 1),
          valor_total_compra: Number(item.sc_valor_total || 0)
        });
      }
    });

    return Array.from(mapa.values()).map(g => ({
      ...g,
      compras: Array.from(g.comprasMap.values())
    }));
  }, [lotesCartao, filtroLoteCodigo]);

  const parcelasFiltradasLote = useMemo(() => {
    return lotesCartao.filter(
      item => filtroLoteCodigo === 'todos' || item.lote_compra_codigo === filtroLoteCodigo
    );
  }, [lotesCartao, filtroLoteCodigo]);

  const totalParcelasCartaoPeriodo = useMemo(() => {
    return parcelasFiltradasLote.reduce((acc, p) => acc + Number(p.valor_parcela || 0) + Number(p.encargos_ajuste || 0), 0);
  }, [parcelasFiltradasLote]);

  const codigosLotesDisponiveis = useMemo(() => {
    return Array.from(new Set(lotesCartao.map(item => item.lote_compra_codigo)));
  }, [lotesCartao]);

  const renderizarBadgeConciliacao = (nota) => {
    if (nota.status === 'Cobertura Cartão' || nota.lote_compra_codigo || nota.forma_pagamento_tipo === 'Cartão de Crédito') {
      return (
        <span className="px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded-md text-[9px] font-black uppercase tracking-wider flex items-center gap-1 border border-indigo-200 w-fit">
          💳 Pago via Fatura Cartão
        </span>
      );
    }
    if (Number(nota.total_boletos) === 0) {
      return (
        <span className="px-2 py-0.5 bg-slate-100 text-slate-500 rounded-md text-[9px] font-black uppercase tracking-wider flex items-center gap-1 w-fit">
          <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span> Sem Duplicatas
        </span>
      );
    }
    if (Number(nota.boletos_atrasados) > 0) {
      return (
        <span className="px-2 py-0.5 bg-rose-50 text-rose-700 rounded-md text-[9px] font-black uppercase tracking-wider flex items-center gap-1 border border-rose-200 animate-pulse w-fit">
          🚨 {nota.boletos_atrasados} Vencido(s)
        </span>
      );
    }
    if (Number(nota.boletos_vencendo_breve) > 0) {
      return (
        <span className="px-2 py-0.5 bg-amber-50 text-amber-700 rounded-md text-[9px] font-black uppercase tracking-wider flex items-center gap-1 border border-amber-200 w-fit">
          ⏳ Vence em Breve
        </span>
      );
    }
    if (nota.proximo_vencimento) {
      return (
        <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md text-[9px] font-black uppercase tracking-wider flex items-center gap-1 border border-blue-100 w-fit">
          🗓️ Próx: {new Date(nota.proximo_vencimento).toLocaleDateString('pt-BR')}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-md text-[9px] font-black uppercase tracking-wider flex items-center gap-1 border border-emerald-200 w-fit">
        ✓ 100% Quitado
      </span>
    );
  };

  return (
    <div className="p-6 bg-slate-50 min-h-screen font-sans text-slate-800">
      {/* CSS DE IMPRESSÃO PARA CONCILIAÇÃO DE FATURA */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; background: white !important; }
          .area-impressao-fiscal, .area-impressao-fiscal * { visibility: visible !important; }
          .area-impressao-fiscal {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
          }
          .hide-print { display: none !important; }
        }
      `}</style>

      {/* HEADER DA PÁGINA + NAVEGAÇÃO POR ABAS */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 mb-6 bg-white p-6 rounded-3xl shadow-sm border border-slate-100 hide-print">
        <div>
          <div className="flex items-center gap-2">
            <span className="bg-emerald-600 p-2 rounded-2xl text-white text-xs font-black shadow-sm">🧾</span>
            <h1 className="text-xl font-black text-slate-800 tracking-tight uppercase">
              Módulo Fiscal, Cartões & Contas a Pagar
            </h1>
          </div>
          <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-wider">
            Rastreabilidade OC / Orçamento → Nota Fiscal → OS/Setor/Ativo e Conciliação por Meio de Pagamento
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* SELETOR DE ABAS DO MÓDULO FISCAL */}
          <div className="bg-slate-100 p-1 rounded-2xl flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setAbaAtiva('notas')}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase transition-all ${
                abaAtiva === 'notas' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              🧾 Notas & Boletos
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('conciliacao')}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase transition-all ${
                abaAtiva === 'conciliacao' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              💳 Extrato por Cartão / Pagto
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('formas_pagamento')}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase transition-all ${
                abaAtiva === 'formas_pagamento' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              ⚙️ Cartões & Contas ({todasFormasPagamento.length})
            </button>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* ABA 1: NOTAS FISCAIS & BOLETOS                                        */}
      {/* ===================================================================== */}
      {abaAtiva === 'notas' && (
        <>
          {/* BARRA DE AÇÕES RÁPIDAS */}
          <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
            <input
              type="text"
              placeholder="🔍 Buscar NF, OC, OS, fornecedor, cartão ou setor..."
              className="px-4 py-2.5 border-2 border-slate-100 rounded-xl w-full md:w-96 outline-none focus:border-blue-500 transition-all text-xs font-bold bg-white text-slate-800 shadow-2xs"
              value={buscaInteligente}
              onChange={e => { setBuscaInteligente(e.target.value); setPaginaAtual(1); }}
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportarExcel}
                disabled={exportando}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-black shadow-md text-xs uppercase tracking-wider transition-all flex items-center gap-1.5 disabled:opacity-50"
              >
                <span>📊</span> {exportando ? '...' : 'Excel'}
              </button>

              <button
                onClick={() => {
                  setNovaNota(estadoInicialNovaNota);
                  setSolicitacoesSelecionadasIds([]);
                  setLoteFiltroModal('');
                  setDarEntradaEstoque(false);
                  setArquivosNota({ xml: null, danfe: null });
                  setItensNovosNota([]);
                  setBoletosNovosNota([]);
                  setIsNovoCadastroItem(false);
                  setModalNotaAberto(true);
                }}
                className="bg-blue-600 text-white px-5 py-2.5 rounded-xl font-black shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all text-xs uppercase tracking-wider"
              >
                + Lançar Nova Nota
              </button>
            </div>
          </div>

          {/* CARDS DE MONITORAMENTO */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <button
              type="button"
              onClick={() => { setStatusFiltro(statusFiltro === 'atrasados' ? 'todos' : 'atrasados'); setPaginaAtual(1); }}
              className={`p-4 rounded-2xl border transition-all text-left flex flex-col justify-between ${
                statusFiltro === 'atrasados' ? 'bg-rose-600 text-white border-rose-600 shadow-md' : 'bg-white border-slate-100 hover:bg-rose-50/40'
              }`}
            >
              <div className="flex justify-between items-start">
                <span className={`text-[10px] font-black uppercase tracking-widest ${statusFiltro === 'atrasados' ? 'text-rose-100' : 'text-slate-400'}`}>
                  Títulos em Atraso
                </span>
                <span className="text-base">🚨</span>
              </div>
              <div className="mt-2">
                <span className={`text-xl font-black font-mono block ${statusFiltro === 'atrasados' ? 'text-white' : 'text-rose-600'}`}>
                  R$ {valorTotalAtrasado.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className={`text-[10px] font-bold uppercase mt-0.5 block ${statusFiltro === 'atrasados' ? 'text-rose-100' : 'text-slate-500'}`}>
                  {totalAtrasadosQtd} título(s) pendente(s)
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => { setStatusFiltro(statusFiltro === 'vencendo' ? 'todos' : 'vencendo'); setPaginaAtual(1); }}
              className={`p-4 rounded-2xl border transition-all text-left flex flex-col justify-between ${
                statusFiltro === 'vencendo' ? 'bg-amber-500 text-white border-amber-500 shadow-md' : 'bg-white border-slate-100 hover:bg-amber-50/40'
              }`}
            >
              <div className="flex justify-between items-start">
                <span className={`text-[10px] font-black uppercase tracking-widest ${statusFiltro === 'vencendo' ? 'text-amber-100' : 'text-slate-400'}`}>
                  Vencendo em 5 Dias
                </span>
                <span className="text-base">⏰</span>
              </div>
              <div className="mt-2">
                <span className={`text-xl font-black font-mono block ${statusFiltro === 'vencendo' ? 'text-white' : 'text-amber-600'}`}>
                  {totalBreveQtd} Parcela(s)
                </span>
                <span className={`text-[10px] font-bold uppercase mt-0.5 block ${statusFiltro === 'vencendo' ? 'text-amber-100' : 'text-slate-500'}`}>
                  Atenção para provisão de caixa
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => { setStatusFiltro(statusFiltro === 'sem_boletos' ? 'todos' : 'sem_boletos'); setPaginaAtual(1); }}
              className={`p-4 rounded-2xl border transition-all text-left flex flex-col justify-between ${
                statusFiltro === 'sem_boletos' ? 'bg-indigo-600 text-white border-indigo-600 shadow-md' : 'bg-white border-slate-100 hover:bg-indigo-50/40'
              }`}
            >
              <div className="flex justify-between items-start">
                <span className={`text-[10px] font-black uppercase tracking-widest ${statusFiltro === 'sem_boletos' ? 'text-indigo-100' : 'text-slate-400'}`}>
                  Sem Duplicata / Cartão
                </span>
                <span className="text-base">📄</span>
              </div>
              <div className="mt-2">
                <span className={`text-xl font-black font-mono block ${statusFiltro === 'sem_boletos' ? 'text-white' : 'text-indigo-600'}`}>
                  {totalSemBoletoQtd} Nota(s)
                </span>
                <span className={`text-[10px] font-bold uppercase mt-0.5 block ${statusFiltro === 'sem_boletos' ? 'text-indigo-100' : 'text-slate-500'}`}>
                  Cartão, PIX, Dinheiro ou s/ boleto
                </span>
              </div>
            </button>

            <div className="p-4 rounded-2xl border bg-white border-slate-100 flex flex-col justify-between">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Volume Filtrado</span>
                <span className="text-base">💼</span>
              </div>
              <div className="mt-2">
                <span className="text-xl font-black text-slate-900 font-mono block">
                  R$ {valorTotalFiltrado.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className="text-[10px] font-bold text-slate-400 uppercase mt-0.5 block">
                  {notasFiltradas.length} de {totalNotas} documento(s)
                </span>
              </div>
            </div>
          </div>

          {/* BARRA DE FILTROS AVANÇADOS */}
          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm mb-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="text-[9px] font-black text-slate-400 uppercase block mb-0.5">Fornecedor</label>
                <select
                  className="px-3 py-2 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-blue-500"
                  value={fornecedorFiltro}
                  onChange={e => { setFornecedorFiltro(e.target.value); setPaginaAtual(1); }}
                >
                  <option value="">Todos os Fornecedores</option>
                  {fornecedores.map(f => (
                    <option key={f.id} value={f.id}>{f.nome_fantasia}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[9px] font-black text-slate-400 uppercase block mb-0.5">Meio de Pagamento</label>
                <select
                  className="px-3 py-2 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-blue-500"
                  value={formaPagamentoFiltro}
                  onChange={e => { setFormaPagamentoFiltro(e.target.value); setPaginaAtual(1); }}
                >
                  <option value="">Todos os Meios</option>
                  {todasFormasPagamento.map(fp => (
                    <option key={fp.id} value={fp.id}>
                      {fp.nome} {fp.ultimos_digitos ? `(Final ${fp.ultimos_digitos})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[9px] font-black text-slate-400 uppercase block mb-0.5">Emissão De</label>
                <input
                  type="date"
                  className="px-2.5 py-1.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-blue-500"
                  value={dataInicio}
                  onChange={e => { setDataInicio(e.target.value); setPaginaAtual(1); }}
                />
              </div>

              <div>
                <label className="text-[9px] font-black text-slate-400 uppercase block mb-0.5">Até</label>
                <input
                  type="date"
                  className="px-2.5 py-1.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-blue-500"
                  value={dataFim}
                  onChange={e => { setDataFim(e.target.value); setPaginaAtual(1); }}
                />
              </div>

              {(fornecedorFiltro || formaPagamentoFiltro || statusFiltro !== 'todos' || dataInicio || dataFim || buscaInteligente) && (
                <button
                  type="button"
                  onClick={() => {
                    setFornecedorFiltro('');
                    setFormaPagamentoFiltro('');
                    setStatusFiltro('todos');
                    setDataInicio('');
                    setDataFim('');
                    setBuscaInteligente('');
                    setPaginaAtual(1);
                  }}
                  className="mt-3 text-[10px] font-black text-rose-500 hover:underline uppercase"
                >
                  ✕ Limpar Filtros
                </button>
              )}
            </div>

            <div className="text-right">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Subtotal</span>
              <span className="text-base font-black text-slate-800 font-mono">
                R$ {valorTotalFiltrado.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {/* TABELA DE NOTAS FISCAIS */}
          <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
            {loading ? (
              <div className="p-10 text-center text-xs font-bold text-slate-400 uppercase tracking-wider animate-pulse">Carregando carteira de títulos...</div>
            ) : notasFiltradas.length === 0 ? (
              <div className="p-10 text-center text-xs font-bold text-slate-400 uppercase tracking-wider">Nenhuma nota fiscal localizada com os filtros aplicados.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50/70 text-[10px] font-black text-slate-400 tracking-widest uppercase border-b border-slate-100">
                    <tr>
                      <th className="p-4">Nota / Rastreabilidade (OC / OS / ORC)</th>
                      <th className="p-4">Fornecedor & Centro de Custo</th>
                      <th className="p-4">Data / Valor</th>
                      <th className="p-4">Meio de Pagamento & Status</th>
                      <th className="p-4">Docs</th>
                      <th className="p-4 text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs font-medium">
                    {notasPaginadas.map(nota => {
                      const ocsLista = nota.solicitacoes_vinculadas_ids
                        ? String(nota.solicitacoes_vinculadas_ids).split(',')
                        : nota.solicitacao_compra_id
                        ? [String(nota.solicitacao_compra_id)]
                        : [];
                      const ossLista = nota.oss_vinculadas_ids
                        ? String(nota.oss_vinculadas_ids).split(',')
                        : nota.os_vinculada_id
                        ? [String(nota.os_vinculada_id)]
                        : [];

                      return (
                        <tr key={nota.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="p-4 align-top">
                            <div className="font-bold text-slate-800 text-sm flex items-center gap-1.5">
                              <span>NF #{nota.numero_nf}</span>
                              <span className="text-slate-400 font-normal text-xs">({nota.serie || 'Única'})</span>
                            </div>

                            <div className="mt-1 flex flex-wrap gap-1">
                              {ocsLista.map(ocId => (
                                <span key={ocId} className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-md text-[9px] font-black uppercase border border-amber-200">
                                  🛒 OC #{ocId}
                                </span>
                              ))}
                              {ossLista.map(osId => (
                                <span key={osId} className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded-md text-[9px] font-black uppercase border border-blue-200">
                                  🔧 OS #{osId}
                                </span>
                              ))}
                              {nota.codigo_orcamento && (
                                <span className="px-2 py-0.5 bg-purple-100 text-purple-800 rounded-md text-[9px] font-black uppercase border border-purple-200">
                                  📑 {nota.codigo_orcamento}
                                </span>
                              )}
                              {nota.lote_compra_codigo && (
                                <span className="px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded-md text-[9px] font-mono font-black border border-indigo-200">
                                  {nota.lote_compra_codigo}
                                </span>
                              )}
                            </div>

                            {nota.chave_acesso && (
                              <button
                                type="button"
                                onClick={() => copiarTexto(nota.chave_acesso, nota.id)}
                                className="text-[10px] font-mono text-slate-400 hover:text-blue-600 transition-colors block mt-1"
                              >
                                {copiadoId === nota.id ? '✓ Copiado!' : `Chave: ${nota.chave_acesso.slice(0, 10)}...${nota.chave_acesso.slice(-4)}`}
                              </button>
                            )}
                          </td>

                          <td className="p-4 align-top">
                            <p className="text-xs font-black text-slate-800 uppercase">{nota.fornecedor_nome}</p>
                            {nota.setor_nome && (
                              <span className="text-[10px] font-bold text-blue-600 block mt-0.5">📍 Setor: {nota.setor_nome}</span>
                            )}
                            {nota.equipamento_nome && (
                              <span className="text-[10px] font-bold text-slate-600 block">
                                ⚙️ {nota.equipamento_nome} {nota.equipamento_patrimonio ? `(PAT: ${nota.equipamento_patrimonio})` : ''}
                              </span>
                            )}
                            {nota.descricao && <p className="text-[10px] text-slate-400 truncate max-w-xs mt-0.5">{nota.descricao}</p>}
                          </td>

                          <td className="p-4 align-top">
                            <div className="font-black text-slate-900 font-mono text-sm">
                              R$ {Number(nota.valor_total || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                              Emissão: {nota.data_emissao ? new Date(nota.data_emissao).toLocaleDateString('pt-BR') : '---'}
                            </div>
                          </td>

                          <td className="p-4 align-top space-y-1">
                            {nota.forma_pagamento_nome ? (
                              <div className="inline-flex items-center gap-1 px-2 py-0.5 bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-md text-[10px] font-black">
                                <span>💳 {nota.forma_pagamento_nome}</span>
                                {nota.forma_pagamento_digitos && <span>({nota.forma_pagamento_digitos})</span>}
                                {Number(nota.parcelas) > 1 && <span>• {nota.parcelas}x</span>}
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-400 italic block">Meio pagto não definido</span>
                            )}

                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                                nota.status === 'Paga'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : nota.status === 'Cobertura Cartão'
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : nota.status === 'Cancelada'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}>
                                {nota.status || 'Pendente'}
                              </span>
                              {renderizarBadgeConciliacao(nota)}
                            </div>
                          </td>

                          <td className="p-4 align-top">
                            <div className="flex items-center gap-1">
                              {nota.url_xml && (
                                <a href={`${API_URL.replace('/api', '')}${nota.url_xml}`} target="_blank" rel="noreferrer" className="text-[10px] font-black bg-blue-50 text-blue-600 px-2 py-1 rounded-lg uppercase">
                                  XML
                                </a>
                              )}
                              {nota.url_danfe && (
                                <a href={`${API_URL.replace('/api', '')}${nota.url_danfe}`} target="_blank" rel="noreferrer" className="text-[10px] font-black bg-purple-50 text-purple-600 px-2 py-1 rounded-lg uppercase">
                                  DANFE
                                </a>
                              )}
                              {!nota.url_xml && !nota.url_danfe && <span className="text-[10px] text-slate-300 italic">---</span>}
                            </div>
                          </td>

                          <td className="p-4 align-top text-center">
                            <div className="flex justify-center items-center gap-1 flex-wrap">
                              <button
                                onClick={() => abrirModalEditar(nota)}
                                className="px-2 py-1.5 bg-blue-50 text-blue-700 rounded-xl hover:bg-blue-600 hover:text-white transition-all text-[10px] font-black uppercase"
                                title="Editar"
                              >
                                ✏️
                              </button>
                              <button
                                onClick={() => abrirModalAnexos(nota)}
                                className="px-2 py-1.5 bg-amber-50 text-amber-700 rounded-xl hover:bg-amber-600 hover:text-white transition-all text-[10px] font-black uppercase"
                                title="Anexar DANFE/XML"
                              >
                                📎
                              </button>
                              <button
                                onClick={() => verItensNota(nota)}
                                className="px-2 py-1.5 bg-indigo-50 text-indigo-600 rounded-xl hover:bg-indigo-600 hover:text-white transition-all text-[10px] font-black uppercase"
                                title="Itens da Nota"
                              >
                                📦
                              </button>
                              <button
                                onClick={() => verBoletos(nota)}
                                className="px-2.5 py-1.5 bg-emerald-50 text-emerald-700 rounded-xl hover:bg-emerald-600 hover:text-white transition-all text-[10px] font-black uppercase"
                              >
                                📁 Boletos ({nota.total_boletos || 0})
                              </button>
                              <button
                                onClick={() => handleExcluirNota(nota.id)}
                                className="p-1.5 bg-rose-50 text-rose-500 rounded-xl hover:bg-rose-500 hover:text-white transition-all text-xs"
                                title="Excluir"
                              >
                                🗑️
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* PAGINAÇÃO */}
            {notasFiltradas.length > 0 && (
              <div className="p-4 bg-slate-50/50 border-t border-slate-100 flex justify-between items-center">
                <span className="text-[11px] font-bold text-slate-400">
                  Exibindo <strong>{notasPaginadas.length}</strong> de <strong>{notasFiltradas.length}</strong> notas fiscais
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPaginaAtual(prev => Math.max(prev - 1, 1))}
                    disabled={paginaAtual === 1}
                    className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-600 disabled:opacity-40"
                  >
                    Anterior
                  </button>
                  <span className="text-xs font-black text-slate-700 px-2">{paginaAtual} / {totalPaginas}</span>
                  <button
                    onClick={() => setPaginaAtual(prev => Math.min(prev + 1, totalPaginas))}
                    disabled={paginaAtual === totalPaginas}
                    className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-600 disabled:opacity-40"
                  >
                    Próxima
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* ABA 2: CONCILIAÇÃO DE FATURAS & LOTES DE CARTÃO                       */}
      {/* ===================================================================== */}
      {abaAtiva === 'conciliacao' && (
        <div className="space-y-6">
          {/* ALTERNADOR DE VISÃO DA CONCILIAÇÃO */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-3xl border border-slate-100 shadow-sm hide-print">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setModoExtrato('geral')}
                className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase transition-all ${
                  modoExtrato === 'geral'
                    ? 'bg-blue-600 text-white shadow-md'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                📄 Extrato Geral (Boletos & Faturas por Vencimento)
              </button>
              <button
                type="button"
                onClick={() => {
                  setModoExtrato('lotes_cartao');
                  if (concDataFim <= hojeStr) {
                    setConcDataFim(daquiUmAnoStr);
                  }
                }}
                className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase transition-all ${
                  modoExtrato === 'lotes_cartao'
                    ? 'bg-indigo-700 text-white shadow-md'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                💳 Lotes Fechados & Parcelas de Cartão
              </button>
            </div>

            {modoExtrato === 'lotes_cartao' && (
              <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-100">
                💡 Período ampliado para 12 meses para exibir todas as parcelas futuras de compras parceladas.
              </span>
            )}
          </div>

          {/* FILTROS DE CONCILIAÇÃO */}
          <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end hide-print">
            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                Vencimento Inicial
              </label>
              <input
                type="date"
                value={concDataInicio}
                onChange={e => setConcDataInicio(e.target.value)}
                className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800"
              />
            </div>

            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                Vencimento Final
              </label>
              <input
                type="date"
                value={concDataFim}
                onChange={e => setConcDataFim(e.target.value)}
                className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800"
              />
            </div>

            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Cartão / Conta Específica</label>
              <select
                value={concFormaId}
                onChange={e => setConcFormaId(e.target.value)}
                className="w-full p-2.5 border-2 border-blue-100 rounded-xl text-xs font-bold bg-blue-50/40 text-slate-900"
              >
                <option value="todos">💳 Todos os Cartões / Contas</option>
                {todasFormasPagamento.map(fp => (
                  <option key={fp.id} value={fp.id}>
                    {fp.nome} {fp.ultimos_digitos ? `(Final ${fp.ultimos_digitos})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {modoExtrato === 'geral' ? (
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Modalidade</label>
                <select
                  value={concTipo}
                  onChange={e => setConcTipo(e.target.value)}
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800"
                >
                  <option value="todos">Todas as Modalidades</option>
                  <option value="Cartão de Crédito">Cartão de Crédito</option>
                  <option value="Cartão de Débito">Cartão de Débito</option>
                  <option value="PIX">PIX</option>
                  <option value="Boleto">Boleto Bancário</option>
                  <option value="Dinheiro">Dinheiro / Caixa</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Filtrar por Lote</label>
                <select
                  value={filtroLoteCodigo}
                  onChange={e => setFiltroLoteCodigo(e.target.value)}
                  className="w-full p-2.5 border-2 border-indigo-100 rounded-xl text-xs font-bold bg-indigo-50/40 text-slate-900"
                >
                  <option value="todos">📦 Todos os Lotes ({codigosLotesDisponiveis.length})</option>
                  {codigosLotesDisponiveis.map(cod => (
                    <option key={cod} value={cod}>{cod}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-black text-xs uppercase shadow-md"
              >
                🖨️ Imprimir Relatório
              </button>
            </div>
          </div>

          {/* ================================================================= */}
          {/* VISÃO A: EXTRATO GERAL CONSOLIDADO                                */}
          {/* ================================================================= */}
          {modoExtrato === 'geral' && (
            <div className="area-impressao-fiscal space-y-4">
              <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <span className="text-[10px] font-black text-blue-600 uppercase tracking-widest block">
                    Fechamento & Conciliação de Despesas (Sem Duplicidade)
                  </span>
                  <h2 className="text-lg font-black text-slate-900 uppercase mt-0.5">
                    {concFormaId === 'todos'
                      ? 'Consolidado Geral de Meios de Pagamento'
                      : todasFormasPagamento.find(f => String(f.id) === String(concFormaId))?.nome || 'Meio Selecionado'}
                  </h2>
                  <p className="text-xs text-slate-500 font-bold">
                    Vencimentos de {new Date(concDataInicio + 'T12:00:00').toLocaleDateString('pt-BR')} até{' '}
                    {new Date(concDataFim + 'T12:00:00').toLocaleDateString('pt-BR')} ({extratoConciliacao.length} título(s))
                  </p>
                </div>

                <div className="bg-emerald-50 border border-emerald-200 px-6 py-4 rounded-2xl text-right">
                  <span className="text-[10px] font-black text-emerald-700 uppercase block">Total Apurado no Período</span>
                  <span className="text-2xl font-black font-mono text-emerald-700">
                    R$ {totalConciliacao.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
                {loadingConciliacao ? (
                  <div className="p-10 text-center text-xs font-bold text-slate-400">Calculando extrato...</div>
                ) : extratoConciliacao.length === 0 ? (
                  <div className="p-10 text-center text-xs font-bold text-slate-400 italic">
                    Nenhum boleto ou parcela de cartão registrado para este meio de pagamento no período selecionado.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b">
                      <tr>
                        <th className="p-4">Vencimento</th>
                        <th className="p-4">Documento / Rastreio</th>
                        <th className="p-4">Meio de Pagamento</th>
                        <th className="p-4">Fornecedor / Destino (Setor & Ativo)</th>
                        <th className="p-4 text-center">Parcela / Status</th>
                        <th className="p-4 text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {extratoConciliacao.map((item, idx) => (
                        <tr key={`${item.origem}-${item.registro_id}-${idx}`} className="hover:bg-slate-50/60">
                          <td className="p-4 font-mono font-bold text-slate-600">
                            {item.data_evento ? new Date(item.data_evento).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '---'}
                          </td>
                          <td className="p-4">
                            <span className="font-black text-slate-800 block">{item.documento}</span>
                            <div className="flex gap-1 mt-0.5 flex-wrap">
                              {item.ordem_compra_id && (
                                <span className="text-[9px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-black">
                                  OC #{item.ordem_compra_id}
                                </span>
                              )}
                              {item.chamado_id && (
                                <span className="text-[9px] bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded font-black">
                                  OS #{item.chamado_id}
                                </span>
                              )}
                              {item.lote_compra_codigo && (
                                <span className="text-[9px] bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded font-mono font-black">
                                  {item.lote_compra_codigo}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-4">
                            <span className="px-2.5 py-1 bg-indigo-50 text-indigo-800 rounded-lg font-black text-[10px]">
                              {item.forma_pagamento_nome} {item.ultimos_digitos ? `(${item.ultimos_digitos})` : ''}
                            </span>
                          </td>
                          <td className="p-4">
                            <div className="font-bold text-slate-800 uppercase">{item.fornecedor_nome || 'Fornecedor não vinculado'}</div>
                            <div className="text-[10px] text-blue-600 font-bold">
                              📍 {item.setor_nome} {item.equipamento_nome ? `• ⚙️ ${item.equipamento_nome}` : ''}
                            </div>
                            {item.detalhes && <div className="text-[10px] text-slate-400 truncate max-w-xs">{item.detalhes}</div>}
                          </td>
                          <td className="p-4 text-center">
                            <span className="font-bold text-slate-700 block">{item.parcela_texto || `${item.parcelas || 1}x`}</span>
                            <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                              item.status_titulo === 'Paga' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                            }`}>
                              {item.status_titulo || 'Aberta'}
                            </span>
                          </td>
                          <td className="p-4 text-right font-mono font-black text-slate-900">
                            R$ {Number(item.valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* VISÃO B: LOTES DE COMPRA NO CARTÃO & CRONOGRAMA DE PARCELAS       */}
          {/* ================================================================= */}
          {modoExtrato === 'lotes_cartao' && (
            <div className="area-impressao-fiscal space-y-6">
              {/* CABEÇALHO DO RELATÓRIO DE PARCELAS */}
              <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <span className="text-[10px] font-black text-indigo-700 uppercase tracking-widest block">
                    Relatório Analítico de Faturas, Parcelamento & Conciliação Bancária
                  </span>
                  <h2 className="text-lg font-black text-slate-900 uppercase mt-0.5">
                    {concFormaId === 'todos'
                      ? 'Todos os Cartões — Lotes e Parcelas'
                      : todasFormasPagamento.find(f => String(f.id) === String(concFormaId))?.nome || 'Cartão Selecionado'}
                  </h2>
                  <p className="text-xs text-slate-500 font-bold">
                    Vencimentos de {new Date(concDataInicio + 'T12:00:00').toLocaleDateString('pt-BR')} até{' '}
                    {new Date(concDataFim + 'T12:00:00').toLocaleDateString('pt-BR')} • {lotesAgrupados.length} lote(s) • {parcelasFiltradasLote.length} parcela(s)
                  </p>
                </div>

                <div className="bg-indigo-50 border border-indigo-200 px-6 py-4 rounded-2xl text-right">
                  <span className="text-[10px] font-black text-indigo-700 uppercase block">Total de Parcelas + Encargos no Período</span>
                  <span className="text-2xl font-black font-mono text-indigo-800">
                    R$ {totalParcelasCartaoPeriodo.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {loadingLotes ? (
                <div className="bg-white p-10 rounded-3xl text-center text-xs font-bold text-slate-400">
                  Carregando lotes e parcelas do cartão...
                </div>
              ) : lotesAgrupados.length === 0 ? (
                <div className="bg-white p-10 rounded-3xl text-center text-xs font-bold text-slate-400 italic">
                  Nenhuma parcela de lote encontrada para os vencimentos e cartão selecionados.
                </div>
              ) : (
                <>
                  {/* BLOCO 1: DETALHAMENTO DOS LOTES FECHADOS */}
                  <div className="space-y-4">
                    <h3 className="text-xs font-black text-slate-600 uppercase tracking-wider px-1">
                      1. Detalhamento dos Lotes Fechados (Compras, Parcelamento, Destino & Liquidação)
                    </h3>

                    {lotesAgrupados.map(lote => {
                      const totalOriginalLote = lote.compras.reduce((acc, c) => acc + Number(c.valor_total_compra || 0), 0);
                      return (
                        <div key={lote.lote_codigo} className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
                          <div className="bg-slate-900 text-white px-5 py-3.5 flex flex-wrap justify-between items-center gap-2">
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <span className="font-mono font-black text-xs bg-indigo-600 px-2.5 py-1 rounded-lg">
                                {lote.lote_codigo}
                              </span>
                              <span className="text-xs font-black">
                                💳 {lote.cartao_nome} {lote.ultimos_digitos ? `(Final ${lote.ultimos_digitos})` : ''}
                              </span>
                              <span className="text-[11px] text-slate-300 font-bold">
                                - Compra em {lote.data_compra ? new Date(lote.data_compra).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '---'}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 flex-wrap">
                              <button
                                type="button"
                                disabled={liquidandoAlvo === `lote-${lote.lote_codigo}`}
                                onClick={() => abrirModalConciliarCartao('lote', lote.lote_codigo, `Lote Completo ${lote.lote_codigo}`)}
                                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-black uppercase hide-print cursor-pointer"
                              >
                                {liquidandoAlvo === `lote-${lote.lote_codigo}` ? '...' : '✅ Conciliar & Liquidar Lote'}
                              </button>
                              <div className="text-right">
                                <span className="text-[10px] text-slate-400 uppercase font-bold mr-2">Total do Lote:</span>
                                <span className="font-mono font-black text-sm text-emerald-400">
                                  R$ {totalOriginalLote.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                              </div>
                            </div>
                          </div>

                          <table className="w-full text-left text-xs border-collapse">
                            <thead className="bg-slate-50 text-[10px] font-black text-slate-400 uppercase border-b">
                              <tr>
                                <th className="p-3.5">OC / OS</th>
                                <th className="p-3.5">Itens / Descrição</th>
                                <th className="p-3.5">Fornecedor</th>
                                <th className="p-3.5">Destino (Setor / Local do Ativo)</th>
                                <th className="p-3.5 text-center">Condição & Liquidação</th>
                                <th className="p-3.5 text-right">Valor OC</th>
                                <th className="p-3.5 text-center hide-print">Baixa</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {lote.compras.map(c => {
                                const liquidada = c.status_pagamento_compra === 'Liquidado';
                                const parcelada = Number(c.parcelas || 1) > 1;
                                return (
                                  <tr key={c.solicitacao_compra_id} className="hover:bg-slate-50/60">
                                    <td className="p-3.5 font-mono font-black text-blue-600">
                                      #{c.solicitacao_compra_id}
                                      {c.chamado_id && (
                                        <span className="block text-[9px] text-indigo-700 font-bold">OS #{c.chamado_id}</span>
                                      )}
                                    </td>
                                    <td className="p-3.5 font-bold text-slate-800">{c.descricao}</td>
                                    <td className="p-3.5 text-slate-600 font-bold uppercase">{c.fornecedor_nome}</td>
                                    <td className="p-3.5">
                                      <span className="text-[11px] font-black text-blue-700 block">
                                        📍 {c.destino}
                                      </span>
                                      {c.ativo_nome && (
                                        <span className="text-[10px] font-bold text-slate-500 block mt-0.5">
                                          ⚙️ Ativo: {c.ativo_nome} {c.ativo_patrimonio ? `(PAT: ${c.ativo_patrimonio})` : ''}
                                        </span>
                                      )}
                                    </td>
                                    <td className="p-3.5 text-center">
                                      <div className="flex flex-col items-center gap-1">
                                        <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                                          parcelada ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                                        }`}>
                                          {parcelada ? `🔄 Parcelado ${c.parcelas}x` : '1x À Vista'}
                                        </span>
                                        <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                                          liquidada ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-50 text-rose-700 border border-rose-200'
                                        }`}>
                                          {liquidada
                                            ? '✅ Liquidado'
                                            : `⏳ Em Aberto (${c.parcelas_pagas_sc}/${c.parcelas_totais_sc} pagas)`}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="p-3.5 text-right font-mono font-black text-slate-900">
                                      R$ {Number(c.valor_total_compra || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </td>
                                    <td className="p-3.5 text-center hide-print">
                                      <button
                                        type="button"
                                        disabled={liquidandoAlvo === `solicitacao-${c.solicitacao_compra_id}`}
                                        onClick={() =>
                                          liquidada
                                            ? handleLiquidarCartao('solicitacao', c.solicitacao_compra_id, 'Aberta')
                                            : abrirModalConciliarCartao('solicitacao', c.solicitacao_compra_id, `OC #${c.solicitacao_compra_id}`)
                                        }
                                        className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase cursor-pointer ${
                                          liquidada
                                            ? 'bg-slate-100 hover:bg-amber-100 text-slate-600'
                                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                        }`}
                                      >
                                        {liquidada ? '↩ Estornar' : '✅ Liquidar'}
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      );
                    })}
                  </div>

                  {/* BLOCO 2: CRONOGRAMA DE PARCELAS POR DATA DE VENCIMENTO */}
                  <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
                    <div className="bg-slate-50 px-5 py-3.5 border-b flex justify-between items-center">
                      <h3 className="text-xs font-black text-slate-700 uppercase tracking-wider">
                        2. Cronograma de Parcelas por Vencimento da Fatura ({parcelasFiltradasLote.length} parcela(s))
                      </h3>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-slate-50/70 text-[10px] font-black text-slate-400 uppercase border-b">
                          <tr>
                            <th className="p-3.5">Vencimento Fatura</th>
                            <th className="p-3.5">Cartão</th>
                            <th className="p-3.5">Lote / OC & Conciliação</th>
                            <th className="p-3.5">Destino (Setor / Local do Ativo)</th>
                            <th className="p-3.5 text-center">Parcela</th>
                            <th className="p-3.5 text-center">Status</th>
                            <th className="p-3.5 text-right">Valor + Encargos</th>
                            <th className="p-3.5 text-center hide-print">Quitar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {parcelasFiltradasLote.map(p => {
                            const paga = p.status_fatura === 'Paga';
                            const encargos = Number(p.encargos_ajuste || 0);
                            const valorFinalParcela = Number(p.valor_parcela || 0) + encargos;

                            return (
                              <tr key={p.id} className="hover:bg-slate-50/60">
                                <td className="p-3.5 font-mono font-black text-slate-800">
                                  {p.data_vencimento ? new Date(p.data_vencimento).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '---'}
                                </td>
                                <td className="p-3.5">
                                  <span className="px-2 py-0.5 bg-indigo-50 text-indigo-800 rounded font-black text-[10px]">
                                    {p.cartao_nome} {p.ultimos_digitos ? `(${p.ultimos_digitos})` : ''}
                                  </span>
                                </td>
                                <td className="p-3.5">
                                  <span className="font-mono font-bold text-slate-700 block">{p.lote_compra_codigo}</span>
                                  <span className="text-[10px] text-slate-500 block">{p.descricao_resumo}</span>
                                  {p.observacao_conciliacao && (
                                    <span className="text-[10px] text-emerald-700 font-bold block mt-0.5">
                                      📝 {p.observacao_conciliacao}
                                    </span>
                                  )}
                                  {p.url_comprovante_fatura && (
                                    <a
                                      href={`${API_URL.replace('/api', '')}${p.url_comprovante_fatura}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-block mt-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded text-[9px] font-black uppercase"
                                    >
                                      📎 Ver Comprovante Fatura
                                    </a>
                                  )}
                                </td>
                                <td className="p-3.5 font-bold text-blue-700 text-[11px]">
                                  📍 {p.setor_destino_resolvido || p.setor_destino}
                                </td>
                                <td className="p-3.5 text-center font-black text-slate-700">
                                  {p.numero_parcela}/{p.total_parcelas}
                                </td>
                                <td className="p-3.5 text-center">
                                  <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                                    paga ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                                  }`}>
                                    {paga ? '✅ Paga' : '⏳ Aberta'}
                                  </span>
                                </td>
                                <td className="p-3.5 text-right font-mono font-black text-slate-900">
                                  R$ {valorFinalParcela.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  {encargos !== 0 && (
                                    <span className="block text-[9px] font-bold text-amber-700">
                                      (Ajuste: {encargos > 0 ? `+R$ ${encargos.toFixed(2)}` : `-R$ ${Math.abs(encargos).toFixed(2)}`})
                                    </span>
                                  )}
                                </td>
                                <td className="p-3.5 text-center hide-print">
                                  <button
                                    type="button"
                                    disabled={liquidandoAlvo === `parcela-${p.id}`}
                                    onClick={() =>
                                      paga
                                        ? handleLiquidarCartao('parcela', p.id, 'Aberta')
                                        : abrirModalConciliarCartao('parcela', p.id, `Parcela ${p.numero_parcela}/${p.total_parcelas} (${p.lote_compra_codigo})`)
                                    }
                                    className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase cursor-pointer ${
                                      paga
                                        ? 'bg-slate-100 hover:bg-amber-100 text-slate-600'
                                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                    }`}
                                  >
                                    {paga ? '↩ Reabrir' : '✅ Pagar'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* ABA 3: CADASTRO DE CARTÕES & MEIOS DE PAGAMENTO                       */}
      {/* ===================================================================== */}
      {abaAtiva === 'formas_pagamento' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4">
            <form onSubmit={handleSalvarFp} className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
              <div className="flex justify-between items-center border-b pb-2">
                <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest">
                  {fpEditandoId ? '✏️ Editar Meio de Pagamento' : '💳 Novo Cartão / Conta / Meio'}
                </h3>
                {fpEditandoId && (
                  <button type="button" onClick={limparFormFp} className="text-[10px] font-black text-rose-500 uppercase">
                    Cancelar
                  </button>
                )}
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Identificação / Apelido *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Cartão Crédito Inter Diretoria"
                  value={formFp.nome}
                  onChange={e => setFormFp({ ...formFp, nome: e.target.value })}
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Tipo *</label>
                  <select
                    value={formFp.tipo}
                    onChange={e => setFormFp({ ...formFp, tipo: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800"
                  >
                    <option value="Cartão de Crédito">Cartão de Crédito</option>
                    <option value="Cartão de Débito">Cartão de Débito</option>
                    <option value="PIX">PIX</option>
                    <option value="Boleto">Boleto</option>
                    <option value="Dinheiro">Dinheiro / Caixa</option>
                    <option value="Transferência">Transferência / TED</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Últimos 4 Dígitos</label>
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="Ex: 4412"
                    value={formFp.ultimos_digitos}
                    onChange={e => setFormFp({ ...formFp, ultimos_digitos: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-mono font-bold bg-slate-50 text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Banco / Bandeira</label>
                  <input
                    type="text"
                    placeholder="Ex: Itaú / Mastercard"
                    value={formFp.bandeira_banco}
                    onChange={e => setFormFp({ ...formFp, bandeira_banco: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Limite Mensal (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Opcional"
                    value={formFp.limite_mensal}
                    onChange={e => setFormFp({ ...formFp, limite_mensal: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-mono font-bold bg-slate-50 text-slate-800"
                  />
                </div>
              </div>

              {formFp.tipo === 'Cartão de Crédito' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Dia Fechamento</label>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      placeholder="Ex: 10"
                      value={formFp.dia_fechamento}
                      onChange={e => setFormFp({ ...formFp, dia_fechamento: e.target.value })}
                      className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Dia Vencimento</label>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      placeholder="Ex: 17"
                      value={formFp.dia_vencimento}
                      onChange={e => setFormFp({ ...formFp, dia_vencimento: e.target.value })}
                      className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800"
                    />
                  </div>
                </div>
              )}

              {fpEditandoId && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="chkFpAtivo"
                    checked={formFp.ativo}
                    onChange={e => setFormFp({ ...formFp, ativo: e.target.checked })}
                  />
                  <label htmlFor="chkFpAtivo" className="text-xs font-bold text-slate-700 cursor-pointer">
                    Meio de pagamento ativo para novas autorizações
                  </label>
                </div>
              )}

              <button
                type="submit"
                disabled={salvandoFp}
                className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl font-black text-xs uppercase shadow-md"
              >
                {salvandoFp ? 'Salvando...' : fpEditandoId ? 'Atualizar Cadastro' : '+ Cadastrar Meio de Pagamento'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b">
                <tr>
                  <th className="p-4">Meio de Pagamento</th>
                  <th className="p-4">Modalidade</th>
                  <th className="p-4">Banco / Final</th>
                  <th className="p-4 text-center">Ciclo Fatura</th>
                  <th className="p-4 text-center">Status</th>
                  <th className="p-4 text-center">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {todasFormasPagamento.map(fp => (
                  <tr key={fp.id} className="hover:bg-slate-50">
                    <td className="p-4 font-black text-slate-800">{fp.nome}</td>
                    <td className="p-4 font-bold text-blue-700">{fp.tipo}</td>
                    <td className="p-4 font-mono text-slate-600">
                      {fp.bandeira_banco || '---'} {fp.ultimos_digitos ? `• Final ${fp.ultimos_digitos}` : ''}
                    </td>
                    <td className="p-4 text-center text-[11px] text-slate-500">
                      {fp.dia_fechamento || fp.dia_vencimento
                        ? `Fecha dia ${fp.dia_fechamento || '-'} / Vence dia ${fp.dia_vencimento || '-'}`
                        : 'À vista'}
                    </td>
                    <td className="p-4 text-center">
                      <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase ${
                        Number(fp.ativo) === 1 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                      }`}>
                        {Number(fp.ativo) === 1 ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="p-4 text-center">
                      <button
                        type="button"
                        onClick={() => handleEditarFp(fp)}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-800 hover:text-white rounded-xl text-[10px] font-black uppercase"
                      >
                        ✏️ Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: LANÇAR NOVA NOTA FISCAL (MÚLTIPLAS OCs / LOTE + ITENS)      */}
      {/* ===================================================================== */}
      {modalNotaAberto && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center bg-blue-600 shrink-0">
              <span>🆕 Novo Lançamento Fiscal, Múltiplas OCs & Itens</span>
              <button onClick={() => setModalNotaAberto(false)} className="text-sm font-bold">✕</button>
            </div>

            <form onSubmit={handleSalvarNota} className="p-6 sm:p-8 space-y-6 overflow-y-auto flex-1">
              {/* LEITURA RÁPIDA DE XML + OCR DE FOTO / PDF */}
              <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-blue-50 p-4 rounded-2xl border-2 border-dashed border-blue-200 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-black text-blue-700 uppercase flex items-center gap-1.5">
                    <span>⚡</span> Auto-Preenchimento Inteligente (XML ou Foto/PDF)
                  </span>
                  <p className="text-[10px] text-slate-500 font-bold mt-0.5">
                    Use XML quando tiver o arquivo, ou tire uma foto da nota física (DANFE, nota antiga ou NFS-e).
                  </p>
                  {lendoOcr && (
                    <p className="text-[10px] font-black text-indigo-700 animate-pulse mt-1">
                      ⏳ Lendo dados da nota com IA... aguarde alguns segundos.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 justify-end">
                  <label className="cursor-pointer bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-wider shadow-md">
                    📥 XML
                    <input type="file" accept=".xml" className="hidden" onChange={handleImportarXML} />
                  </label>

                  <label className={`cursor-pointer bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-wider shadow-md ${lendoOcr ? 'opacity-50 pointer-events-none' : ''}`}>
                    {lendoOcr ? '⏳ Lendo...' : '📷 Tirar Foto (OCR)'}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      disabled={lendoOcr}
                      onChange={handleExtrairNotaOCR}
                    />
                  </label>

                  <label className={`cursor-pointer bg-slate-800 hover:bg-slate-900 text-white px-3.5 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-wider shadow-md ${lendoOcr ? 'opacity-50 pointer-events-none' : ''}`}>
                    {lendoOcr ? '...' : '📄 PDF / Img (OCR)'}
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      className="hidden"
                      disabled={lendoOcr}
                      onChange={handleExtrairNotaOCR}
                    />
                  </label>
                </div>
              </div>

              {/* AVISO DE TRAVA ANTI-DUPLICIDADE QUANDO COBERTA POR CARTÃO */}
              {notaAtualEhCartao && (
                <div className="bg-indigo-50 border border-indigo-200 p-3.5 rounded-2xl text-xs font-bold text-indigo-900">
                  💳 <strong>Modo Cobertura Fiscal de Cartão ativo:</strong> Esta NF será registrada sem gerar boletos para não duplicar a cobrança já lançada na fatura do cartão.
                </div>
              )}

              {/* BLOCO DE RASTREABILIDADE MÚLTIPLA (VÁRIAS OCs / LOTE / ORÇAMENTO / OS) */}
              <div className="bg-amber-50/60 p-4 rounded-2xl border border-amber-200 space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-[10px] font-black text-amber-900 uppercase tracking-widest">
                    🔗 Vincular Solicitações de Compra (1 ou mais OCs) & Importar Itens Automaticamente
                  </span>

                  {lotesDisponiveisParaNf.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-black text-purple-900 uppercase">Puxar Lote:</span>
                      <select
                        value={loteFiltroModal}
                        onChange={e => handleSelecionarLoteNaNota(e.target.value)}
                        className="p-1.5 border border-purple-300 rounded-lg bg-purple-50 text-purple-900 font-mono font-black text-[10px]"
                      >
                        <option value="">Selecionar Lote...</option>
                        {lotesDisponiveisParaNf.map(cod => (
                          <option key={cod} value={cod}>{cod}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* CHECKBOXES DE SOLICITAÇÕES DE COMPRA */}
                <div className="bg-white border border-amber-200 rounded-xl p-2.5 max-h-40 overflow-y-auto space-y-1.5">
                  {solicitacoesCompra.filter(s => s.status !== 'Negado').length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic text-center py-2">Nenhuma solicitação disponível.</p>
                  ) : (
                    solicitacoesCompra
                      .filter(s => s.status !== 'Negado')
                      .map(s => {
                        const checked = solicitacoesSelecionadasIds.includes(Number(s.id));
                        const vOc = Number(s.valor_real || 0) > 0 ? Number(s.valor_real) : Number(s.valor_total_calculado || 0);
                        return (
                          <label
                            key={s.id}
                            className={`flex items-center justify-between gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                              checked ? 'bg-amber-100/70 border-amber-400' : 'bg-slate-50/50 border-slate-100 hover:bg-slate-100'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleSolicitacaoNaNota(s.id)}
                                className="w-4 h-4 rounded accent-amber-600 cursor-pointer shrink-0"
                              />
                              <span className="font-mono font-black text-blue-700 shrink-0">OC #{s.id}</span>
                              {s.chamado_id && (
                                <span className="px-1.5 py-0.5 bg-blue-100 text-blue-800 rounded text-[9px] font-black shrink-0">
                                  OS #{s.chamado_id}
                                </span>
                              )}
                              {s.lote_compra_codigo && (
                                <span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-800 rounded text-[9px] font-mono font-black shrink-0">
                                  {s.lote_compra_codigo}
                                </span>
                              )}
                              <span className="font-bold text-slate-800 truncate">
                                {s.setor_nome || 'Geral'} — {s.motivo || 'Sem descrição'}
                              </span>
                            </div>
                            <span className="font-mono font-black text-slate-900 shrink-0">
                              R$ {vOc.toFixed(2)}
                            </span>
                          </label>
                        );
                      })
                  )}
                </div>

                {importandoItensOc && (
                  <p className="text-[10px] font-black text-indigo-700 animate-pulse">
                    ⏳ Importando itens das solicitações selecionadas...
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-[9px] font-black text-purple-900 uppercase block mb-1">
                      Orçamento Externo de Serviço (Opcional)
                    </label>
                    <select
                      className="w-full p-2.5 border-2 border-purple-200 rounded-xl bg-white font-bold text-xs text-slate-800"
                      value={novaNota.orcamento_externo_id}
                      onChange={e => handleSelecionarOrcamentoExterno(e.target.value, 'novo')}
                    >
                      <option value="">Sem orçamento externo prévio</option>
                      {orcamentosExternos
                        .filter(o => o.status !== 'Rejeitado')
                        .map(o => (
                          <option key={o.id} value={o.id}>
                            {o.codigo_orcamento} ({o.status}) — {o.fornecedor_nome} | R$ {Number(o.valor_total || 0).toFixed(2)}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[9px] font-black text-blue-900 uppercase block mb-1">
                      OS Principal (Apropria custo / histórico)
                    </label>
                    <select
                      className="w-full p-2.5 border-2 border-blue-200 rounded-xl bg-white font-bold text-xs text-slate-800"
                      value={novaNota.chamado_id}
                      onChange={e => {
                        const chId = e.target.value;
                        const ch = chamadosAbertos.find(c => String(c.id) === String(chId));
                        setNovaNota(prev => ({
                          ...prev,
                          chamado_id: chId,
                          setor_id: ch?.setor_id ? String(ch.setor_id) : prev.setor_id,
                          equipamento_id: ch?.equipamento_id ? String(ch.equipamento_id) : prev.equipamento_id
                        }));
                      }}
                    >
                      <option value="">Múltiplas OSs / Sem OS única</option>
                      {chamadosAbertos.map(c => (
                        <option key={c.id} value={c.id}>
                          OS #{c.id} — {c.setor_nome || 'Geral'} | {c.titulo?.slice(0, 35)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[9px] font-black text-slate-600 uppercase block mb-1">
                      Setor / Centro de Custo
                    </label>
                    <select
                      className="w-full p-2.5 border border-slate-200 rounded-xl bg-white font-bold text-xs text-slate-800"
                      value={novaNota.setor_id}
                      onChange={e => setNovaNota({ ...novaNota, setor_id: e.target.value })}
                    >
                      <option value="">Geral / Rateado pelas OCs</option>
                      {setores.map(s => (
                        <option key={s.id} value={s.id}>{s.nome}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[9px] font-black text-slate-600 uppercase block mb-1">
                      Equipamento / Ativo Patrimonial
                    </label>
                    <select
                      className="w-full p-2.5 border border-slate-200 rounded-xl bg-white font-bold text-xs text-slate-800"
                      value={novaNota.equipamento_id}
                      onChange={e => setNovaNota({ ...novaNota, equipamento_id: e.target.value })}
                    >
                      <option value="">Nenhum ativo específico</option>
                      {equipamentos.map(eq => (
                        <option key={eq.id} value={eq.id}>
                          {eq.nome} (PAT: {eq.patrimonio || 'S/P'})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* DADOS FISCAIS E MEIO DE PAGAMENTO */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Número da NF *</label>
                  <input
                    type="text"
                    required
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl font-bold text-xs bg-white text-slate-800"
                    value={novaNota.numero_nf}
                    onChange={e => setNovaNota({ ...novaNota, numero_nf: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Série</label>
                  <input
                    type="text"
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-medium bg-white text-slate-800"
                    value={novaNota.serie}
                    onChange={e => setNovaNota({ ...novaNota, serie: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Data de Emissão *</label>
                  <input
                    type="date"
                    required
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs bg-white text-slate-800 font-bold"
                    value={novaNota.data_emissao}
                    onChange={e => setNovaNota({ ...novaNota, data_emissao: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Valor Total (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-black font-mono bg-white text-slate-800"
                    value={novaNota.valor_total}
                    onChange={e => setNovaNota({ ...novaNota, valor_total: e.target.value })}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Fornecedor *</label>
                  <select
                    required
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl bg-white font-bold text-xs text-slate-800"
                    value={novaNota.fornecedor_id}
                    onChange={e => setNovaNota({ ...novaNota, fornecedor_id: e.target.value })}
                  >
                    <option value="">Selecione o Fornecedor</option>
                    {fornecedores.map(f => (
                      <option key={f.id} value={f.id}>{f.nome_fantasia}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[10px] font-black text-indigo-700 uppercase block mb-1">
                    💳 Meio de Pagamento / Cartão Utilizado
                  </label>
                  <div className="flex gap-2">
                    <select
                      className="flex-1 p-2.5 border-2 border-indigo-100 rounded-xl bg-indigo-50/40 font-bold text-xs text-slate-900"
                      value={novaNota.forma_pagamento_id}
                      onChange={e => {
                        const fpId = e.target.value;
                        const fp = formasPagamento.find(x => String(x.id) === String(fpId));
                        const ehCredito = fp?.tipo === 'Cartão de Crédito';
                        if (ehCredito) setBoletosNovosNota([]);
                        setNovaNota(prev => ({
                          ...prev,
                          forma_pagamento_id: fpId,
                          status: ehCredito ? 'Cobertura Cartão' : (prev.status === 'Cobertura Cartão' ? 'Pendente' : prev.status)
                        }));
                      }}
                    >
                      <option value="">Selecione o Cartão, PIX, Dinheiro ou Boleto...</option>
                      {formasPagamento.map(fp => (
                        <option key={fp.id} value={fp.id}>
                          {fp.nome} {fp.ultimos_digitos ? `(Final ${fp.ultimos_digitos})` : ''}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      max="48"
                      title="Parcelas"
                      className="w-16 p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold text-center bg-white"
                      value={novaNota.parcelas}
                      onChange={e => setNovaNota({ ...novaNota, parcelas: e.target.value })}
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Chave de Acesso (44 dígitos)</label>
                  <input
                    type="text"
                    maxLength={44}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl font-mono text-xs bg-white text-slate-800"
                    value={novaNota.chave_acesso}
                    onChange={e => setNovaNota({ ...novaNota, chave_acesso: e.target.value })}
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Status Financeiro</label>
                  <select
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl font-bold text-xs bg-white text-slate-800"
                    value={notaAtualEhCartao ? 'Cobertura Cartão' : novaNota.status}
                    disabled={notaAtualEhCartao}
                    onChange={e => setNovaNota({ ...novaNota, status: e.target.value })}
                  >
                    <option value="Pendente">⏳ Pendente</option>
                    <option value="Paga">✅ Paga / Liquidada</option>
                    <option value="Cobertura Cartão">💳 Cobertura Cartão</option>
                    <option value="Cancelada">❌ Cancelada</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">DANFE (PDF / Foto)</label>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    className="w-full text-[10px] font-mono p-1.5 border rounded-xl"
                    onChange={e => setArquivosNota({ ...arquivosNota, danfe: e.target.files[0] })}
                  />
                  {arquivosNota.danfe && (
                    <span className="text-[9px] font-bold text-emerald-700 block mt-0.5 truncate">
                      📎 {arquivosNota.danfe.name}
                    </span>
                  )}
                </div>

                <div className="sm:col-span-4">
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Descrição / Observação Fiscal</label>
                  <input
                    type="text"
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs bg-white text-slate-800"
                    value={novaNota.descricao}
                    onChange={e => setNovaNota({ ...novaNota, descricao: e.target.value })}
                  />
                </div>
              </div>

              {/* CONFERÊNCIA DE TOTAIS */}
              {valorTotalNFInformado > 0 && (
                <div className="p-3 rounded-2xl border bg-slate-50 grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-[9px] font-black text-slate-400 uppercase block">Total Nota</span>
                    <span className="font-mono font-black text-slate-800">R$ {valorTotalNFInformado.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-slate-400 uppercase block">Itens Vinculados</span>
                    <span className="font-mono font-black text-indigo-600">R$ {totalItensModal.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-slate-400 uppercase block">Duplicatas XML</span>
                    <span className="font-mono font-black text-emerald-600">
                      {notaAtualEhCartao ? 'Bloqueado (Cartão)' : `R$ ${totalBoletosModal.toFixed(2)}`}
                    </span>
                  </div>
                </div>
              )}

              {/* BLOCO DE ITENS DA NOTA */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <h4 className="text-xs font-black text-slate-700 uppercase">
                    📦 Itens da Nota Fiscal ({itensNovosNota.length})
                  </h4>

                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="flex items-center gap-1.5 text-[10px] font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg cursor-pointer">
                      <input
                        type="checkbox"
                        checked={darEntradaEstoque}
                        onChange={e => setDarEntradaEstoque(e.target.checked)}
                        className="rounded accent-emerald-600 cursor-pointer"
                      />
                      <span>Creditar saldo físico no Estoque ao salvar</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        setIsNovoCadastroItem(!isNovoCadastroItem);
                        setItemTemp({ item_id: '', nome: '', referencia: '', local_estoque_id: '', quantidade: '', valor_unitario: '' });
                      }}
                      className="text-[10px] font-black text-blue-600 uppercase bg-blue-50 px-3 py-1 rounded-lg cursor-pointer"
                    >
                      {isNovoCadastroItem ? '← Selecionar Existente' : '➕ Novo Insumo'}
                    </button>
                  </div>
                </div>

                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                  {!isNovoCadastroItem ? (
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                      <div className="sm:col-span-2">
                        <select
                          className="w-full p-2 border rounded-xl text-xs bg-white font-bold"
                          value={itemTemp.item_id}
                          onChange={e => {
                            const insumoSel = estoqueItens.find(i => String(i.id) === String(e.target.value));
                            setItemTemp({
                              ...itemTemp,
                              item_id: e.target.value,
                              valor_unitario: insumoSel?.valor_unitario || ''
                            });
                          }}
                        >
                          <option value="">Selecione o Insumo...</option>
                          {estoqueItens.map(i => (
                            <option key={i.id} value={i.id}>{i.nome}</option>
                          ))}
                        </select>
                      </div>
                      <input
                        type="number"
                        min="1"
                        placeholder="Qtd"
                        className="p-2 border rounded-xl text-xs bg-white font-bold"
                        value={itemTemp.quantidade}
                        onChange={e => setItemTemp({ ...itemTemp, quantidade: e.target.value })}
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Unit. R$"
                        className="p-2 border rounded-xl text-xs bg-white font-mono font-bold"
                        value={itemTemp.valor_unitario}
                        onChange={e => setItemTemp({ ...itemTemp, valor_unitario: e.target.value })}
                      />
                      <button
                        type="button"
                        onClick={handleAdicionarItemTemp}
                        className="py-2 bg-indigo-600 text-white font-black text-xs uppercase rounded-xl cursor-pointer"
                      >
                        + Incluir
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                      <input
                        type="text"
                        placeholder="Nome do novo insumo..."
                        className="sm:col-span-2 p-2 border rounded-xl text-xs bg-white font-bold"
                        value={itemTemp.nome}
                        onChange={e => setItemTemp({ ...itemTemp, nome: e.target.value })}
                      />
                      <input
                        type="number"
                        min="1"
                        placeholder="Qtd"
                        className="p-2 border rounded-xl text-xs bg-white font-bold"
                        value={itemTemp.quantidade}
                        onChange={e => setItemTemp({ ...itemTemp, quantidade: e.target.value })}
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Unit. R$"
                        className="p-2 border rounded-xl text-xs bg-white font-mono font-bold"
                        value={itemTemp.valor_unitario}
                        onChange={e => setItemTemp({ ...itemTemp, valor_unitario: e.target.value })}
                      />
                      <button
                        type="button"
                        onClick={handleAdicionarItemTemp}
                        className="py-2 bg-emerald-600 text-white font-black text-xs uppercase rounded-xl cursor-pointer"
                      >
                        + Adicionar
                      </button>
                    </div>
                  )}
                </div>

                {itensNovosNota.length > 0 && (
                  <div className="border rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 text-[9px] font-black uppercase text-slate-500">
                        <tr>
                          <th className="p-2.5">Item / Origem (OC / OS)</th>
                          <th className="p-2.5 text-center">Qtd</th>
                          <th className="p-2.5 text-right">Unit.</th>
                          <th className="p-2.5 text-center">Remover</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {itensNovosNota.map((item, idx) => (
                          <tr key={idx}>
                            <td className="p-2.5">
                              <span className="font-bold text-slate-800 block">{item.nome}</span>
                              {(item.solicitacao_compra_id || item.chamado_id) && (
                                <span className="text-[9px] font-black text-amber-800">
                                  {item.solicitacao_compra_id ? `OC #${item.solicitacao_compra_id}` : ''}
                                  {item.chamado_id ? ` • OS #${item.chamado_id}` : ''}
                                  {item.setor_destino ? ` • ${item.setor_destino}` : ''}
                                </span>
                              )}
                            </td>
                            <td className="p-2.5 text-center font-bold text-indigo-600">{item.quantidade}</td>
                            <td className="p-2.5 text-right font-mono">R$ {Number(item.valor_unitario).toFixed(2)}</td>
                            <td className="p-2.5 text-center">
                              <button type="button" onClick={() => handleRemoverItemTemp(idx)} className="text-rose-500 font-black cursor-pointer">✕</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {!notaAtualEhCartao && boletosNovosNota.length > 0 && (
                <div className="border-t pt-4 space-y-2">
                  <h4 className="text-xs font-black text-slate-700 uppercase">🗓️ Parcelas do XML ({boletosNovosNota.length})</h4>
                  <div className="border rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 text-[9px] font-black uppercase text-slate-500">
                        <tr>
                          <th className="p-2.5">Parcela</th>
                          <th className="p-2.5">Vencimento</th>
                          <th className="p-2.5 text-right">Valor</th>
                          <th className="p-2.5 text-center">Remover</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {boletosNovosNota.map((b, bIdx) => (
                          <tr key={bIdx}>
                            <td className="p-2.5 font-bold">{b.parcela}</td>
                            <td className="p-2.5 font-mono">{b.data_vencimento}</td>
                            <td className="p-2.5 text-right font-mono font-bold">R$ {Number(b.valor_boleto).toFixed(2)}</td>
                            <td className="p-2.5 text-center">
                              <button type="button" onClick={() => handleRemoverBoletoTemp(bIdx)} className="text-rose-500 font-black cursor-pointer">✕</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 border-t pt-4">
                <button type="button" onClick={() => setModalNotaAberto(false)} className="px-6 py-3 text-slate-400 font-black text-xs uppercase cursor-pointer">Cancelar</button>
                <button type="submit" className="px-8 py-3 rounded-2xl text-white font-black text-xs uppercase bg-blue-600 shadow-xl cursor-pointer">
                  Salvar Nota Fiscal & Vínculos
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: EDITAR NOTA FISCAL & VÍNCULOS                                */}
      {/* ===================================================================== */}
      {modalEditarAberto && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden flex flex-col">
            <div className="p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center bg-slate-900">
              <span>✏️ Editar Nota Fiscal #{notaEdicao.numero_nf}</span>
              <button onClick={() => setModalEditarAberto(false)} className="text-sm font-bold">✕</button>
            </div>

            <form onSubmit={handleSalvarEdicaoNota} className="p-6 space-y-4 overflow-y-auto max-h-[85vh]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-2xl border">
                <div>
                  <label className="text-[9px] font-black text-amber-900 uppercase block mb-1">🛒 Ordem de Compra (OC)</label>
                  <select
                    className="w-full p-2.5 border rounded-xl bg-white font-bold text-xs"
                    value={notaEdicao.solicitacao_compra_id}
                    onChange={e => handleSelecionarOrdemCompra(e.target.value)}
                  >
                    <option value="">Sem vínculo com OC</option>
                    {solicitacoesCompra.map(s => (
                      <option key={s.id} value={s.id}>OC #{s.id} — {s.fornecedor_nome || 'S/ Forn'}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[9px] font-black text-purple-900 uppercase block mb-1">📑 Orçamento Externo</label>
                  <select
                    className="w-full p-2.5 border rounded-xl bg-white font-bold text-xs"
                    value={notaEdicao.orcamento_externo_id}
                    onChange={e => handleSelecionarOrcamentoExterno(e.target.value, 'editar')}
                  >
                    <option value="">Sem vínculo com Orçamento</option>
                    {orcamentosExternos.map(o => (
                      <option key={o.id} value={o.id}>
                        {o.codigo_orcamento} — {o.fornecedor_nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[9px] font-black text-blue-900 uppercase block mb-1">🔧 Ordem de Serviço (OS)</label>
                  <select
                    className="w-full p-2.5 border rounded-xl bg-white font-bold text-xs"
                    value={notaEdicao.chamado_id}
                    onChange={e => setNotaEdicao({ ...notaEdicao, chamado_id: e.target.value })}
                  >
                    <option value="">Sem vínculo com OS</option>
                    {chamadosAbertos.map(c => (
                      <option key={c.id} value={c.id}>OS #{c.id} — {c.titulo?.slice(0, 30)}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[9px] font-black text-slate-600 uppercase block mb-1">📍 Setor / Centro de Custo</label>
                  <select
                    className="w-full p-2.5 border rounded-xl bg-white font-bold text-xs"
                    value={notaEdicao.setor_id}
                    onChange={e => setNotaEdicao({ ...notaEdicao, setor_id: e.target.value })}
                  >
                    <option value="">Geral</option>
                    {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[9px] font-black text-slate-600 uppercase block mb-1">⚙️ Equipamento / Ativo</label>
                  <select
                    className="w-full p-2.5 border rounded-xl bg-white font-bold text-xs"
                    value={notaEdicao.equipamento_id}
                    onChange={e => setNotaEdicao({ ...notaEdicao, equipamento_id: e.target.value })}
                  >
                    <option value="">Nenhum ativo</option>
                    {equipamentos.map(eq => <option key={eq.id} value={eq.id}>{eq.nome} (PAT: {eq.patrimonio || 'S/P'})</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Número NF *</label>
                  <input
                    type="text"
                    required
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold"
                    value={notaEdicao.numero_nf}
                    onChange={e => setNotaEdicao({ ...notaEdicao, numero_nf: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Fornecedor *</label>
                  <select
                    required
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold"
                    value={notaEdicao.fornecedor_id}
                    onChange={e => setNotaEdicao({ ...notaEdicao, fornecedor_id: e.target.value })}
                  >
                    <option value="">Selecione...</option>
                    {fornecedores.map(f => <option key={f.id} value={f.id}>{f.nome_fantasia}</option>)}
                  </select>
                </div>

                <div>
                  <label className="text-[9px] font-black text-indigo-700 uppercase block mb-1">💳 Meio de Pagamento</label>
                  <select
                    className="w-full p-2.5 border-2 border-indigo-100 rounded-xl text-xs font-bold bg-indigo-50/30"
                    value={notaEdicao.forma_pagamento_id}
                    onChange={e => setNotaEdicao({ ...notaEdicao, forma_pagamento_id: e.target.value })}
                  >
                    <option value="">Não informado</option>
                    {formasPagamento.map(fp => (
                      <option key={fp.id} value={fp.id}>
                        {fp.nome} {fp.ultimos_digitos ? `(Final ${fp.ultimos_digitos})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Parcelas & Status</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="1"
                      className="w-16 p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold text-center"
                      value={notaEdicao.parcelas}
                      onChange={e => setNotaEdicao({ ...notaEdicao, parcelas: e.target.value })}
                    />
                    <select
                      className="flex-1 p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold"
                      value={notaEdicao.status}
                      onChange={e => setNotaEdicao({ ...notaEdicao, status: e.target.value })}
                    >
                      <option value="Pendente">⏳ Pendente</option>
                      <option value="Paga">✅ Paga</option>
                      <option value="Cobertura Cartão">💳 Cobertura Cartão</option>
                      <option value="Cancelada">❌ Cancelada</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Data Emissão *</label>
                  <input
                    type="date"
                    required
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold"
                    value={notaEdicao.data_emissao}
                    onChange={e => setNotaEdicao({ ...notaEdicao, data_emissao: e.target.value })}
                  />
                </div>

                <div>
                  <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Valor Total (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-black font-mono"
                    value={notaEdicao.valor_total}
                    onChange={e => setNotaEdicao({ ...notaEdicao, valor_total: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setModalEditarAberto(false)} className="px-5 py-2.5 text-slate-400 font-black text-xs uppercase">Cancelar</button>
                <button type="submit" disabled={salvandoEdicao} className="px-6 py-2.5 bg-blue-600 text-white font-black text-xs uppercase rounded-xl">
                  {salvandoEdicao ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: GESTÃO DE BOLETOS (BLOQUEADO SE NF FOR COBERTURA CARTÃO)     */}
      {/* ===================================================================== */}
      {modalBoletosAberto && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center bg-slate-800">
              <span>🗓️ Cronograma de Cobranças: NF #{notaSelecionada?.numero_nf}</span>
              <button onClick={() => setModalBoletosAberto(false)} className="text-sm font-bold">✕</button>
            </div>

            <div className="p-6 space-y-6 max-h-[78vh] overflow-y-auto">
              {(notaSelecionada?.status === 'Cobertura Cartão' ||
                Boolean(notaSelecionada?.lote_compra_codigo) ||
                notaSelecionada?.forma_pagamento_tipo === 'Cartão de Crédito') ? (
                <div className="bg-indigo-50 border border-indigo-200 p-4 rounded-2xl text-xs font-bold text-indigo-900">
                  💳 Esta Nota Fiscal é documento de cobertura fiscal de compra feita no <strong>Cartão de Crédito</strong>
                  {notaSelecionada?.lote_compra_codigo ? ` (${notaSelecionada.lote_compra_codigo})` : ''}.
                  A cobrança é controlada na aba <strong>Extrato por Cartão / Pagto</strong>, sem geração de boletos para evitar duplicidade no caixa.
                </div>
              ) : (
                <form onSubmit={handleAnexarBoleto} className="bg-slate-50 p-4 rounded-2xl border grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Parcela</label>
                    <input type="text" className="w-full p-2 border rounded-xl text-xs font-bold bg-white" value={novoBoleto.parcela} onChange={e => setNovoBoleto({ ...novoBoleto, parcela: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Valor (R$) *</label>
                    <input type="number" step="0.01" required className="w-full p-2 border rounded-xl text-xs font-bold bg-white" value={novoBoleto.valor_boleto} onChange={e => setNovoBoleto({ ...novoBoleto, valor_boleto: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Vencimento *</label>
                    <input type="date" required className="w-full p-2 border rounded-xl text-xs font-bold bg-white" value={novoBoleto.data_vencimento} onChange={e => setNovoBoleto({ ...novoBoleto, data_vencimento: e.target.value })} />
                  </div>
                  <button type="submit" className="py-2.5 bg-emerald-600 text-white font-black text-xs uppercase rounded-xl">+ Incluir</button>

                  <div className="sm:col-span-2">
                    <input type="text" placeholder="Linha digitável (opcional)..." className="w-full p-2 border rounded-xl text-xs font-mono bg-white" value={novoBoleto.linha_digitavel} onChange={e => setNovoBoleto({ ...novoBoleto, linha_digitavel: e.target.value })} />
                  </div>
                  <div className="sm:col-span-2">
                    <input type="file" accept=".pdf" className="text-xs font-mono" onChange={e => setArquivoBoleto(e.target.files[0])} />
                  </div>
                </form>
              )}

              <div className="space-y-2">
                {boletosNota.length === 0 ? (
                  <p className="text-slate-400 text-xs font-bold uppercase text-center py-6">Nenhum boleto gerado.</p>
                ) : (
                  boletosNota.map(b => (
                    <div key={b.id} className="border rounded-2xl p-4 bg-white flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-700 text-sm">Parcela {b.parcela}</span>
                          <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${b.status_pagamento === 'Pago' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                            {b.status_pagamento}
                          </span>
                          {b.forma_pagamento_nome && (
                            <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                              {b.forma_pagamento_nome}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Vencimento: <strong>{new Date(b.data_vencimento).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}</strong>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="font-black text-slate-800 text-base font-mono">R$ {Number(b.valor_boleto).toFixed(2)}</div>
                        {b.status_pagamento !== 'Pago' && (
                          <div className="flex flex-col gap-1 bg-slate-50 p-2 rounded-xl border">
                            <select
                              value={formaBaixaId}
                              onChange={e => setFormaBaixaId(e.target.value)}
                              className="p-1 border rounded text-[10px] font-bold bg-white"
                            >
                              <option value="">Conta / Meio de Baixa...</option>
                              {formasPagamento.map(fp => (
                                <option key={fp.id} value={fp.id}>{fp.nome}</option>
                              ))}
                            </select>
                            <input type="file" accept=".pdf" className="text-[9px] w-40" onChange={e => setComprovanteBoleto(e.target.files[0])} />
                            <button type="button" onClick={() => handleBaixarBoleto(b.id)} className="bg-emerald-600 text-white font-black text-[10px] px-3 py-1.5 rounded-lg uppercase">
                              Quitar Parcela
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: ITENS DA NOTA                                                */}
      {/* ===================================================================== */}
      {modalItensAberto && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center bg-indigo-600">
              <span>📦 Itens da Nota: NF #{notaSelecionada?.numero_nf}</span>
              <button onClick={() => setModalItensAberto(false)} className="text-sm font-bold">✕</button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <form onSubmit={handleLancarItemEstoqueAvulso} className="bg-slate-50 p-4 rounded-2xl border grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
                <div className="sm:col-span-2">
                  <select
                    required
                    className="w-full p-2 border rounded-xl text-xs bg-white font-bold"
                    value={novoItemNota.item_id}
                    onChange={e => {
                      const itemSel = estoqueItens.find(i => String(i.id) === String(e.target.value));
                      setNovoItemNota({
                        ...novoItemNota,
                        item_id: e.target.value,
                        valor_unitario: itemSel ? itemSel.valor_unitario : novoItemNota.valor_unitario
                      });
                    }}
                  >
                    <option value="">Selecione o Insumo...</option>
                    {estoqueItens.map(i => (
                      <option key={i.id} value={i.id}>{i.nome} (Saldo: {i.quantidade})</option>
                    ))}
                  </select>
                </div>
                <input
                  type="number"
                  min="1"
                  required
                  placeholder="Qtd"
                  className="p-2 border rounded-xl text-xs bg-white font-bold"
                  value={novoItemNota.quantidade}
                  onChange={e => setNovoItemNota({ ...novoItemNota, quantidade: e.target.value })}
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Unit. R$"
                  className="p-2 border rounded-xl text-xs bg-white font-mono font-bold"
                  value={novoItemNota.valor_unitario}
                  onChange={e => setNovoItemNota({ ...novoItemNota, valor_unitario: e.target.value })}
                />
                <button type="submit" disabled={salvandoItem} className="py-2 bg-indigo-600 text-white font-black text-xs uppercase rounded-xl">
                  {salvandoItem ? '...' : '+ Lançar'}
                </button>
              </form>

              <table className="w-full text-left text-xs border rounded-2xl overflow-hidden">
                <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-400">
                  <tr>
                    <th className="p-3">Item / Origem</th>
                    <th className="p-3 text-center">Qtd</th>
                    <th className="p-3 text-right">Unit.</th>
                    <th className="p-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {Array.isArray(itensNota) && itensNota.length > 0 ? (
                    itensNota.map((item, idx) => (
                      <tr key={item.id || idx}>
                        <td className="p-3">
                          <span className="font-bold text-slate-800 block">{item.descricao_item || item.item_nome || item.nome || 'Item'}</span>
                          {(item.solicitacao_compra_id || item.chamado_id) && (
                            <span className="text-[9px] font-black text-amber-800">
                              {item.solicitacao_compra_id ? `OC #${item.solicitacao_compra_id}` : ''}
                              {item.chamado_id ? ` • OS #${item.chamado_id}` : ''}
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-center font-bold text-indigo-600">{item.quantidade}</td>
                        <td className="p-3 text-right font-mono">R$ {Number(item.valor_unitario || 0).toFixed(2)}</td>
                        <td className="p-3 text-right font-mono font-bold">
                          R$ {Number(item.valor_total_item ?? (Number(item.quantidade || 0) * Number(item.valor_unitario || 0))).toFixed(2)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="4" className="p-6 text-center text-slate-400 font-bold italic">
                        Nenhum item vinculado a esta nota fiscal até o momento.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 5: ANEXAR ARQUIVOS PÓS-LANÇAMENTO                               */}
      {/* ===================================================================== */}
      {modalAnexosAberto && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center bg-amber-600">
              <span>📎 Anexar Arquivos: NF #{notaSelecionada?.numero_nf}</span>
              <button onClick={() => setModalAnexosAberto(false)} className="text-sm font-bold">✕</button>
            </div>

            <form onSubmit={handleSalvarAnexosPosLançamento} className="p-6 space-y-4">
              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">DANFE (PDF / Imagem)</label>
                <input
                  type="file"
                  accept=".pdf,image/*"
                  className="w-full text-xs p-2 border-2 border-dashed rounded-xl"
                  onChange={e => setNovosArquivosPos(prev => ({ ...prev, danfe: e.target.files[0] }))}
                />
              </div>
              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">XML NF-e</label>
                <input
                  type="file"
                  accept=".xml"
                  className="w-full text-xs p-2 border-2 border-dashed rounded-xl"
                  onChange={e => setNovosArquivosPos(prev => ({ ...prev, xml: e.target.files[0] }))}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalAnexosAberto(false)} className="px-4 py-2 text-slate-400 font-black text-xs uppercase">Cancelar</button>
                <button type="submit" disabled={enviandoAnexos} className="px-6 py-2.5 bg-amber-600 text-white font-black text-xs uppercase rounded-xl">
                  {enviandoAnexos ? 'Enviando...' : 'Salvar Anexo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 6: CONCILIAÇÃO E BAIXA DE FATURA DE CARTÃO (COM COMPROVANTE)    */}
      {/* ===================================================================== */}
      {modalConciliarCartao && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center bg-indigo-700">
              <span>💳 Conciliar & Baixar Fatura: {modalConciliarCartao.titulo}</span>
              <button onClick={() => setModalConciliarCartao(null)} className="text-sm font-bold">✕</button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleLiquidarCartao(modalConciliarCartao.tipoAcao, modalConciliarCartao.idAlvo, 'Paga', {
                  encargos: encargosFatura,
                  observacao: obsConciliacaoFatura,
                  arquivo: comprovanteFaturaPdf
                });
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                  Encargos / Juros / IOF ou Ajuste de Centavos (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0.00 (use negativo para desconto/estorno)"
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-mono font-bold"
                  value={encargosFatura}
                  onChange={e => setEncargosFatura(e.target.value)}
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                  Observação de Conciliação Bancária
                </label>
                <input
                  type="text"
                  placeholder="Ex: Pago via débito automático Itaú em 17/01"
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold"
                  value={obsConciliacaoFatura}
                  onChange={e => setObsConciliacaoFatura(e.target.value)}
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                  Comprovante de Pagamento da Fatura (PDF / Imagem)
                </label>
                <input
                  type="file"
                  accept=".pdf,image/*"
                  className="w-full text-xs p-2 border-2 border-dashed rounded-xl"
                  onChange={e => setComprovanteFaturaPdf(e.target.files[0])}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setModalConciliarCartao(null)}
                  className="px-4 py-2 text-slate-400 font-black text-xs uppercase"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={Boolean(liquidandoAlvo)}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase rounded-xl shadow-md"
                >
                  {liquidandoAlvo ? 'Processando...' : '✅ Confirmar Liquidação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}