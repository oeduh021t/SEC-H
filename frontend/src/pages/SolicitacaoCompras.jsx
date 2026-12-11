import { useEffect, useState, Fragment } from 'react';

const SolicitacaoCompras = () => {
  const [solicitacoes, setSolicitacoes] = useState([]);
  const [setores, setSetores] = useState([]);
  const [equipamentos, setEquipamentos] = useState([]);
  const [fornecedores, setFornecedores] = useState([]); 
  const [notasFiscais, setNotasFiscais] = useState([]); 
  const [catalogoInsumos, setCatalogoInsumos] = useState([]);
  const [orcamentosExternos, setOrcamentosExternos] = useState([]);
  const [formasPagamento, setFormasPagamento] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exportando, setExportando] = useState(false);

  // Filtros
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('Todos');
  const [filtroSetor, setFiltroSetor] = useState('Todos');
  const [itemExpandidoId, setItemExpandidoId] = useState(null);

  // Paginação
  const [paginaAtual, setPaginaAtual] = useState(1);
  const itensPorPagina = 10;

  // Seleção em Lote (Check de Comprado no Cartão)
  const [selecionadosLote, setSelecionadosLote] = useState([]);
  const [modalLoteAberto, setModalLoteAberto] = useState(false);
  const [salvandoLote, setSalvandoLote] = useState(false);
  const [liquidandoId, setLiquidandoId] = useState(null);
  const [dadosLote, setDadosLote] = useState({
    forma_pagamento_id: '',
    fornecedor_id: '',
    data_compra: new Date().toISOString().split('T')[0],
    observacao_lote: '',
    valores_reais: {},   // { [solicitacao_id]: '123.45' }
    parcelas_por_oc: {}  // { [solicitacao_id]: 1 }
  });

  // Modal de Nova / Editar Solicitação
  const [modalNova, setModalNova] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [setorId, setSetorId] = useState('');
  const [fornecedorId, setFornecedorId] = useState(''); 
  const [equipamentoId, setEquipamentoId] = useState('');
  const [notaFiscalId, setNotaFiscalId] = useState('');
  const [orcamentoExternoId, setOrcamentoExternoId] = useState('');
  const [urgencia, setUrgencia] = useState('Média');
  const [motivo, setMotivo] = useState('');
  const [arquivosCotacao, setArquivosCotacao] = useState([]);
  const [anexosExistentes, setAnexosExistentes] = useState([]);

  // Modal de Baixa / Fechamento Individual
  const [modalBaixaAberta, setModalBaixaAberta] = useState(false);
  const [dadosBaixa, setDadosBaixa] = useState({
    id: null,
    status: '',
    valor_real: '',
    nota_fiscal_numero: '',
    alimentar_estoque: true,
    estoque_ja_alimentado: false
  });
  
  // Lista dinâmica de itens
  const [itens, setItens] = useState([{ insumo_id: '', descricao: '', quantidade: 1, valor_estimado: 0 }]);

  // Objeto para Impressão
  const [solicitacaoImpressao, setSolicitacaoImpressao] = useState(null);

  const API_URL = '/api';
  const BASE_URL = '';

  const obterUsuario = () => {
    const savedUser = localStorage.getItem('user');
    return savedUser ? JSON.parse(savedUser) : null;
  };

  const podeExcluir = ['admin', 'coordenador'].includes(obterUsuario()?.nivel || '');

  // Monta a hierarquia completa do setor (Ex: Prédio > Vestiário > Feminino)
  const formatarSetorHierarquico = (setorObj) => {
    if (!setorObj) return '';
    if (setorObj.setor_completo) return setorObj.setor_completo;
    if (setorObj.setor_pai_nome) return `${setorObj.setor_pai_nome} > ${setorObj.nome}`;

    const caminho = [setorObj.nome];
    let atual = setorObj;
    const visitados = new Set([atual.id]);

    while (atual?.setor_pai_id && !visitados.has(atual.setor_pai_id)) {
      visitados.add(atual.setor_pai_id);
      const pai = setores.find(st => Number(st.id) === Number(atual.setor_pai_id));
      if (!pai) break;
      caminho.unshift(pai.nome);
      atual = pai;
    }
    return caminho.join(' > ');
  };

  // Resolve destino físico priorizando: Setor da SC -> Setor do Ativo -> Setor Geral
  const obterNomeSetorSolicitacao = (sol) => {
    if (!sol) return 'Almoxarifado / Geral';
    if (sol.setor_completo) return sol.setor_completo;
    if (sol.setor_pai_nome) return `${sol.setor_pai_nome} > ${sol.setor_nome}`;
    if (sol.setor_id) {
      const encontrado = setores.find(st => Number(st.id) === Number(sol.setor_id));
      if (encontrado) return formatarSetorHierarquico(encontrado);
    }
    if (sol.equipamento_id) {
      const eq = equipamentos.find(e => Number(e.id) === Number(sol.equipamento_id));
      const eqSetorId = eq?.setor_id || eq?.id_setor;
      if (eqSetorId) {
        const setorEq = setores.find(st => Number(st.id) === Number(eqSetorId));
        if (setorEq) return formatarSetorHierarquico(setorEq);
      }
    }
    return sol.setor_nome || 'Almoxarifado / Geral';
  };

  const carregarDados = async () => {
    try {
      const headers = { 'x-usuario-nivel': obterUsuario()?.nivel || '' };
      const [resSol, resSet, resEq, resForn, resNf, resIns, resOrc, resFp] = await Promise.all([
        fetch(`${API_URL}/solicitacoes-compra`, { headers }).then(r => r.json()),
        fetch(`${API_URL}/setores`, { headers }).then(r => r.json()),
        fetch(`${API_URL}/equipamentos`, { headers }).then(r => r.json()),
        fetch(`${API_URL}/fornecedores`, { headers }).then(r => r.json()),
        fetch(`${API_URL}/notas-fiscais`, { headers }).then(r => r.json()),
        fetch(`${API_URL}/itens-estoque`, { headers }).then(r => r.json()).catch(() => []),
        fetch(`${API_URL}/orcamentos-externos`, { headers }).then(r => r.json()).catch(() => []),
        fetch(`${API_URL}/formas-pagamento`, { headers }).then(r => r.json()).catch(() => [])
      ]);

      setSolicitacoes(Array.isArray(resSol) ? resSol : []);
      setSetores(Array.isArray(resSet) ? resSet : []);
      setEquipamentos(Array.isArray(resEq) ? resEq : []);
      setFornecedores(Array.isArray(resForn) ? resForn : []);
      setNotasFiscais(Array.isArray(resNf) ? resNf : []);
      setCatalogoInsumos(Array.isArray(resIns) ? resIns : []);
      setOrcamentosExternos(Array.isArray(resOrc) ? resOrc : []);
      setFormasPagamento(Array.isArray(resFp) ? resFp : []);
    } catch (err) {
      console.error("Erro ao carregar dados:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { carregarDados(); }, []);

  // =========================================================================
  // HANDLERS DE SELEÇÃO, PARCELAMENTO POR ITEM E LIQUIDAÇÃO DO LOTE
  // =========================================================================
  const toggleSelecionarLote = (id) => {
    setSelecionadosLote(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const abrirModalFecharLote = () => {
    const escolhidas = solicitacoes.filter(s => selecionadosLote.includes(s.id));
    if (escolhidas.length === 0) return;

    const valoresIniciais = {};
    const parcelasIniciais = {};
    escolhidas.forEach(s => {
      const base = Number(s.valor_real || 0) > 0
        ? Number(s.valor_real)
        : Number(s.valor_total_calculado || 0);
      valoresIniciais[s.id] = base > 0 ? base.toFixed(2) : '';
      parcelasIniciais[s.id] = Number(s.parcelas || 1);
    });

    const primeiroFornId = escolhidas.find(s => s.fornecedor_id)?.fornecedor_id || '';
    const cartaoPadrao = formasPagamento.find(f => f.tipo === 'Cartão de Crédito') || formasPagamento[0];

    setDadosLote({
      forma_pagamento_id: cartaoPadrao ? String(cartaoPadrao.id) : '',
      fornecedor_id: primeiroFornId ? String(primeiroFornId) : '',
      data_compra: new Date().toISOString().split('T')[0],
      observacao_lote: '',
      valores_reais: valoresIniciais,
      parcelas_por_oc: parcelasIniciais
    });
    setModalLoteAberto(true);
  };

  const handleConfirmarFechamentoLote = async (e) => {
    e.preventDefault();
    if (!dadosLote.forma_pagamento_id) {
      alert("Selecione o cartão ou meio de pagamento utilizado.");
      return;
    }

    const itens_lote = selecionadosLote.map(id => ({
      solicitacao_id: id,
      valor_real: Number(String(dadosLote.valores_reais[id] || 0).replace(',', '.')),
      parcelas: Number(dadosLote.parcelas_por_oc[id] || 1)
    }));

    setSalvandoLote(true);
    try {
      const user = obterUsuario();
      const res = await fetch(`${API_URL}/solicitacoes-compra/fechar-lote`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': user?.nivel || ''
        },
        body: JSON.stringify({
          forma_pagamento_id: dadosLote.forma_pagamento_id,
          fornecedor_id: dadosLote.fornecedor_id || null,
          data_compra: dadosLote.data_compra,
          observacao_lote: dadosLote.observacao_lote,
          itens_lote
        })
      });

      const data = await res.json();
      if (res.ok) {
        alert(data.message || `Lote ${data.lote_codigo} fechado com sucesso! 💳✅`);
        setModalLoteAberto(false);
        setSelecionadosLote([]);
        carregarDados();
      } else {
        alert(`Erro: ${data.error || 'Falha ao fechar lote.'}`);
      }
    } catch (err) {
      console.error(err);
      alert("Erro de comunicação com o servidor ao fechar lote.");
    } finally {
      setSalvandoLote(false);
    }
  };

  const handleAlternarLiquidacaoSolicitacao = async (sol) => {
    const estaLiquidado = sol.status_pagamento_compra === 'Liquidado';
    const novoStatus = estaLiquidado ? 'Aberta' : 'Paga';
    const textoConfirm = estaLiquidado
      ? `Deseja estornar a liquidação da OC #${sol.id} para Em Aberto?`
      : `Confirmar que todas as parcelas da OC #${sol.id} (${sol.lote_compra_codigo}) foram PAGAS / LIQUIDADAS?`;

    if (!window.confirm(textoConfirm)) return;

    setLiquidandoId(sol.id);
    try {
      const res = await fetch(`${API_URL}/fiscal/lotes-cartao/liquidar`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': obterUsuario()?.nivel || ''
        },
        body: JSON.stringify({
          tipo_acao: 'solicitacao',
          id_alvo: sol.id,
          novo_status: novoStatus
        })
      });

      const data = await res.json();
      if (res.ok) {
        carregarDados();
      } else {
        alert(`Erro: ${data.error || 'Falha ao atualizar liquidação.'}`);
      }
    } catch {
      alert("Erro de comunicação com o servidor.");
    } finally {
      setLiquidandoId(null);
    }
  };

  const carregarAnexosSolicitacao = async (solId) => {
    try {
      const headers = { 'x-usuario-nivel': obterUsuario()?.nivel || '' };
      const res = await fetch(`${API_URL}/solicitacoes-compra/${solId}/anexos`, { headers });
      if (res.ok) {
        const dados = await res.json();
        setAnexosExistentes(dados || []);
        return dados || [];
      }
      return [];
    } catch (e) {
      console.error("Erro ao buscar anexos:", e);
      return [];
    }
  };

  const handleExportarExcel = async () => {
    setExportando(true);
    try {
      const res = await fetch(`${API_URL}/relatorios/exportar/solicitacoes-compra`, {
        headers: { 'x-usuario-nivel': obterUsuario()?.nivel || '' }
      });

      if (!res.ok) throw new Error("Falha ao gerar arquivo Excel.");

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = `solicitacoes_compras_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      alert("Erro ao exportar Excel: " + err.message);
    } finally {
      setExportando(false);
    }
  };

  const handleAbrirNova = () => {
    setEditandoId(null);
    setSetorId('');
    setFornecedorId('');
    setEquipamentoId('');
    setNotaFiscalId('');
    setOrcamentoExternoId('');
    setUrgencia('Média');
    setMotivo('');
    setArquivosCotacao([]);
    setAnexosExistentes([]);
    setItens([{ insumo_id: '', descricao: '', quantidade: 1, valor_estimado: 0 }]);
    setModalNova(true);
  };

  const handleAbrirEdicao = async (solicitacao) => {
    try {
      const headers = { 'x-usuario-nivel': obterUsuario()?.nivel || '' };
      const res = await fetch(`${API_URL}/solicitacoes-compra/${solicitacao.id}`, { headers });
      const data = await res.json();

      setEditandoId(data.id);
      setSetorId(data.setor_id || '');
      setFornecedorId(data.fornecedor_id || '');
      setEquipamentoId(data.equipamento_id || '');
      setNotaFiscalId(data.nota_fiscal_id || '');
      setOrcamentoExternoId(data.orcamento_externo_id || '');
      setUrgencia(data.urgencia || 'Média');
      setMotivo(data.motivo || '');
      setItens(data.itens && data.itens.length > 0 ? data.itens : [{ insumo_id: '', descricao: '', quantidade: 1, valor_estimado: 0 }]);
      setArquivosCotacao([]);
      carregarAnexosSolicitacao(data.id);
      setModalNova(true);
    } catch {
      alert("Erro ao carregar dados para edição.");
    }
  };

  // Importa fornecedor, equipamento e itens ao selecionar um Orçamento Externo
  const handleSelecionarOrcamentoExterno = async (novoOrcId) => {
    setOrcamentoExternoId(novoOrcId);
    if (!novoOrcId) return;

    const orcResumo = orcamentosExternos.find(o => String(o.id) === String(novoOrcId));
    if (orcResumo) {
      if (orcResumo.fornecedor_id && !fornecedorId) setFornecedorId(String(orcResumo.fornecedor_id));
      if (orcResumo.equipamento_id && !equipamentoId) setEquipamentoId(String(orcResumo.equipamento_id));
    }

    try {
      const headers = { 'x-usuario-nivel': obterUsuario()?.nivel || '' };
      const res = await fetch(`${API_URL}/orcamentos-externos/${novoOrcId}`, { headers });
      if (!res.ok) return;
      const detalhes = await res.json();

      if (detalhes.fornecedor_id) setFornecedorId(String(detalhes.fornecedor_id));
      if (detalhes.equipamento_id) setEquipamentoId(String(detalhes.equipamento_id));

      if (Array.isArray(detalhes.itens) && detalhes.itens.length > 0) {
        const desejaImportar = window.confirm(
          `O orçamento ${detalhes.codigo_orcamento || '#' + novoOrcId} possui ${detalhes.itens.length} item(ns). Deseja importar esses itens e valores para a solicitação?`
        );
        if (desejaImportar) {
          setItens(
            detalhes.itens.map(it => ({
              insumo_id: it.insumo_id || '',
              descricao: it.descricao || it.nome || '',
              quantidade: Number(it.quantidade || 1),
              valor_estimado: Number(it.valor_unitario || it.valor_estimado || 0)
            }))
          );
        }
      }
    } catch (e) {
      console.error("Erro ao importar itens do orçamento:", e);
    }
  };

  const handleAdicionarItem = () => {
    setItens([...itens, { insumo_id: '', descricao: '', quantidade: 1, valor_estimado: 0 }]);
  };

  const handleRemoverItem = (index) => {
    if (itens.length === 1) return;
    setItens(itens.filter((_, i) => i !== index));
  };

  const handleItemChange = (index, field, value) => {
    const novosItens = [...itens];
    novosItens[index][field] = value;
    
    if (field === 'insumo_id' && value) {
      const insumo = catalogoInsumos.find(i => String(i.id) === String(value));
      if (insumo) {
        novosItens[index].descricao = insumo.nome;
        novosItens[index].valor_estimado = Number(insumo.valor_unitario || 0);
      }
    }

    setItens(novosItens);
  };

  const handleSalvarSolicitacao = async (e) => {
    e.preventDefault();
    const user = obterUsuario();

    const payload = {
      solicitante_id: user?.id,
      setor_id: setorId || null,
      fornecedor_id: fornecedorId || null, 
      equipamento_id: equipamentoId || null,
      nota_fiscal_id: notaFiscalId || null,
      orcamento_externo_id: orcamentoExternoId || null,
      urgencia,
      motivo,
      itens
    };

    const url = editandoId 
      ? `${API_URL}/solicitacoes-compra/${editandoId}` 
      : `${API_URL}/solicitacoes-compra`;

    const method = editandoId ? 'PUT' : 'POST';

    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': user?.nivel || ''
        },
        body: JSON.stringify(payload)
      });

      const dataRes = await res.json();

      if (res.ok) {
        const idFinal = editandoId || dataRes.id;

        if (arquivosCotacao.length > 0 && idFinal) {
          const formDataAnexos = new FormData();
          Array.from(arquivosCotacao).forEach(file => {
            formDataAnexos.append('arquivos', file);
          });

          await fetch(`${API_URL}/solicitacoes-compra/${idFinal}/anexos`, {
            method: 'POST',
            headers: { 'x-usuario-nivel': user?.nivel || '' },
            body: formDataAnexos
          });
        }

        alert(editandoId ? "Solicitação e cotações atualizadas com sucesso! 🛒✏️" : "Solicitação gerada com comprovantes anexados! 🛒📋");
        setModalNova(false);
        carregarDados();
      } else {
        alert("Erro: " + (dataRes.error || "Falha ao salvar."));
      }
    } catch (err) {
      console.error(err);
      alert("Erro de conexão ao salvar solicitação.");
    }
  };

  const handleExcluirAnexo = async (anexoId) => {
    if (!window.confirm("Deseja remover este anexo de cotação?")) return;
    try {
      const headers = { 'x-usuario-nivel': obterUsuario()?.nivel || '' };
      const res = await fetch(`${API_URL}/solicitacoes-compra/anexos/${anexoId}`, {
        method: 'DELETE',
        headers
      });
      if (res.ok) {
        setAnexosExistentes(prev => prev.filter(a => a.id !== anexoId));
        carregarDados();
      } else {
        const err = await res.json();
        alert(`Erro: ${err.error || 'Sem permissão para excluir anexo.'}`);
      }
    } catch {
      alert("Erro ao excluir anexo.");
    }
  };

  const handleAlterarStatus = (id, novoStatus) => {
    if (novoStatus === 'Comprado' || novoStatus === 'Entregue') {
      const solicitacaoAtual = solicitacoes.find(s => s.id === id);
      const jaAlimentou = Number(solicitacaoAtual?.estoque_alimentado) === 1;

      setDadosBaixa({
        id,
        status: novoStatus,
        valor_real: solicitacaoAtual?.valor_real || solicitacaoAtual?.valor_total_calculado || '',
        nota_fiscal_numero: solicitacaoAtual?.nota_fiscal_numero || '',
        alimentar_estoque: !jaAlimentou,
        estoque_ja_alimentado: jaAlimentou
      });
      setModalBaixaAberta(true);
      return;
    }

    executarAlteracaoStatus(id, novoStatus, {});
  };

  const executarAlteracaoStatus = async (id, status, extras = {}) => {
    const user = obterUsuario();
    try {
      const res = await fetch(`${API_URL}/solicitacoes-compra/${id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': user?.nivel || ''
        },
        body: JSON.stringify({ status, usuario_id: user?.id, ...extras })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.message) alert(data.message);
        setModalBaixaAberta(false);
        carregarDados();
      } else {
        const err = await res.json();
        alert(`Erro: ${err.error || 'Não foi possível alterar o status.'}`);
      }
    } catch (err) {
      console.error(err);
      alert("Erro de conexão.");
    }
  };

  const handleExcluir = async (id) => {
    if (!window.confirm("🚨 Deseja cancelar/excluir esta solicitação de compra permanentemente?")) return;

    try {
      const res = await fetch(`${API_URL}/solicitacoes-compra/${id}`, {
        method: 'DELETE',
        headers: { 'x-usuario-nivel': obterUsuario()?.nivel || '' }
      });

      if (res.ok) {
        alert("Solicitação removida com sucesso.");
        setSelecionadosLote(prev => prev.filter(item => item !== id));
        carregarDados();
      } else {
        const err = await res.json();
        alert(`Erro: ${err.error || 'Sem permissão para excluir.'}`);
      }
    } catch {
      alert("Erro ao excluir solicitação.");
    }
  };

  const handleImprimir = async (id) => {
    try {
      const headers = { 'x-usuario-nivel': obterUsuario()?.nivel || '' };
      const [resData, resAnexos] = await Promise.all([
        fetch(`${API_URL}/solicitacoes-compra/${id}`, { headers }).then(r => r.json()),
        fetch(`${API_URL}/solicitacoes-compra/${id}/anexos`, { headers }).then(r => r.json()).catch(() => [])
      ]);

      setSolicitacaoImpressao({
        ...resData,
        anexos: Array.isArray(resAnexos) ? resAnexos : []
      });

      const tituloOriginal = document.title;
      document.title = `SEC-H - requisição nº ${id}`;

      const restaurarTitulo = () => {
        document.title = tituloOriginal;
        window.removeEventListener('afterprint', restaurarTitulo);
      };
      window.addEventListener('afterprint', restaurarTitulo);

      setTimeout(() => {
        window.print();
        setTimeout(() => {
          document.title = tituloOriginal;
        }, 1500);
      }, 350);
    } catch {
      alert("Erro ao preparar documento para impressão.");
    }
  };

  const isImagem = (url = '') => {
    return /\.(jpeg|jpg|png|webp|gif)$/i.test(url);
  };

  const renderizarMotivoComLinks = (texto) => {
    if (!texto) return null;
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const partes = texto.split(urlRegex);

    return partes.map((parte, i) => {
      if (parte.match(urlRegex)) {
        return (
          <a
            key={i}
            href={parte}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 hover:text-blue-800 font-bold underline inline-flex items-center gap-0.5 ml-1"
            title={parte}
          >
            🔗 Abrir Link
          </a>
        );
      }
      return parte;
    });
  };

  const formatarTextoParaImpressao = (texto) => {
    if (!texto) return '';
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const partes = texto.split(urlRegex);

    return partes.map((parte, index) => {
      if (parte.match(urlRegex)) {
        let textoBotao = '🔗 Acessar Link do Produto';
        try {
          const urlObj = new URL(parte);
          const dominio = urlObj.hostname.replace('www.', '');
          textoBotao = `🔗 Acessar Link (${dominio})`;
        } catch {
          textoBotao = '🔗 Acessar Link Externo';
        }

        return (
          <a
            key={index}
            href={parte}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center text-blue-800 underline font-black bg-blue-50 px-2 py-0.5 rounded border border-blue-200 mx-1 text-[10px]"
            title="Clique para abrir o link do anúncio"
          >
            {textoBotao}
          </a>
        );
      }
      return parte;
    });
  };

  const calcularTotalImpressao = (itensLista = []) => {
    return itensLista.reduce((acc, it) => acc + (Number(it.quantidade || 0) * Number(it.valor_estimado || 0)), 0);
  };

  const solicitacoesFiltradas = solicitacoes.filter(s => {
    const t = busca.toLowerCase();
    const setorHierarquico = obterNomeSetorSolicitacao(s).toLowerCase();

    const bateBusca = (
      (s.solicitante_nome && s.solicitante_nome.toLowerCase().includes(t)) ||
      (s.setor_nome && s.setor_nome.toLowerCase().includes(t)) ||
      setorHierarquico.includes(t) ||
      (s.fornecedor_nome && s.fornecedor_nome.toLowerCase().includes(t)) ||
      (s.equipamento_nome && s.equipamento_nome.toLowerCase().includes(t)) ||
      (s.motivo && s.motivo.toLowerCase().includes(t)) ||
      (s.nota_fiscal_numero && s.nota_fiscal_numero.toLowerCase().includes(t)) ||
      (s.lote_compra_codigo && s.lote_compra_codigo.toLowerCase().includes(t)) ||
      String(s.id).includes(t)
    );
    const bateStatus = filtroStatus === 'Todos' || s.status === filtroStatus;
    const bateSetor = filtroSetor === 'Todos' || String(s.setor_id) === String(filtroSetor);
    return bateBusca && bateStatus && bateSetor;
  });

  // Métricas consolidadas
  const totalGeralEstimado = solicitacoes.reduce((acc, s) => acc + Number(s.valor_total_calculado || 0), 0);
  const totalPendentes = solicitacoes.filter(s => s.status === 'Pendente').length;
  const solicitacoesConcluidas = solicitacoes.filter(s => s.status === 'Comprado' || s.status === 'Entregue');
  const totalRealPago = solicitacoesConcluidas.reduce((acc, s) => {
    const vReal = Number(s.valor_real || 0);
    return acc + (vReal > 0 ? vReal : Number(s.valor_total_calculado || 0));
  }, 0);

  const subtotalModal = itens.reduce((acc, it) => acc + (Number(it.quantidade || 0) * Number(String(it.valor_estimado || 0).replace(',', '.'))), 0);

  const totalPaginas = Math.ceil(solicitacoesFiltradas.length / itensPorPagina) || 1;
  const indexInicio = (paginaAtual - 1) * itensPorPagina;
  const solicitacoesPaginadas = solicitacoesFiltradas.slice(indexInicio, indexInicio + itensPorPagina);

  // Totais dinâmicos do Lote Selecionado
  const solicitacoesDoLote = solicitacoes.filter(s => selecionadosLote.includes(s.id));
  const totalEstimadoSelecionado = solicitacoesDoLote.reduce((acc, s) => {
    const v = Number(s.valor_real || 0) > 0 ? Number(s.valor_real) : Number(s.valor_total_calculado || 0);
    return acc + v;
  }, 0);

  const totalModalLote = solicitacoesDoLote.reduce((acc, s) => {
    const val = Number(String(dadosLote.valores_reais[s.id] || 0).replace(',', '.'));
    return acc + (isNaN(val) ? 0 : val);
  }, 0);

  const qtdItensParceladosNoLote = solicitacoesDoLote.filter(
    s => Number(dadosLote.parcelas_por_oc[s.id] || 1) > 1
  ).length;

  const cartaoSelecionadoObj = formasPagamento.find(f => String(f.id) === String(dadosLote.forma_pagamento_id));

  // Equipamentos filtrados pelo setor selecionado no modal
  const equipamentosDoSetor = setorId
    ? equipamentos.filter(eq => String(eq.setor_id || eq.id_setor || '') === String(setorId))
    : [];

  // Setores ordenados hierarquicamente
  const setoresOrdenadosHierarquia = [...setores]
    .map(s => ({ ...s, labelCompleto: formatarSetorHierarquico(s) }))
    .sort((a, b) => a.labelCompleto.localeCompare(b.labelCompleto));

  if (loading) return <div className="p-10 text-center font-bold text-slate-400 uppercase text-xs animate-pulse">Carregando solicitações de compras...</div>;

  return (
    <div className="p-6 bg-slate-50 min-h-screen font-sans text-slate-800">

      {/* ESTILOS DE IMPRESSÃO PROFISSIONAL A4 */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #documento-impressao, #documento-impressao * { visibility: visible !important; }
          #documento-impressao { 
            position: absolute !important; 
            left: 0 !important; 
            top: 0 !important; 
            width: 100% !important; 
            background: white !important; 
            padding: 0 !important; 
            margin: 0 !important; 
          }
          @page { 
            size: A4 portrait; 
            margin: 10mm 14mm; 
          }
        }
      `}</style>

      {/* HEADER */}
      <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 mb-6 flex flex-col md:flex-row justify-between md:items-center gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-black text-slate-800 flex items-center gap-2.5">
            <span className="bg-blue-600 p-2.5 rounded-2xl text-white shadow-md shadow-blue-200 text-base">🛒</span> 
            SOLICITAÇÃO & REQUISIÇÃO DE COMPRAS
          </h1>
          <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-wider">Hospital Domingos Lourenço — Engenharia & Suprimentos</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            placeholder="🔍 Buscar solicitação, lote, setor, fornecedor ou NF..."
            className="p-3 border-2 border-slate-100 rounded-2xl text-xs font-bold outline-none bg-slate-50 w-full sm:w-80 focus:border-blue-500 focus:bg-white transition-all text-slate-800"
            value={busca}
            onChange={e => { setBusca(e.target.value); setPaginaAtual(1); }}
          />

          <button
            onClick={handleExportarExcel}
            disabled={exportando}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-3 rounded-2xl font-black text-xs uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            title="Exportar requisições em planilha"
          >
            <span>📊</span> {exportando ? "..." : "Exportar Excel"}
          </button>

          <button
            onClick={handleAbrirNova}
            className="bg-blue-600 text-white px-6 py-3 rounded-2xl font-black shadow-lg shadow-blue-200 hover:bg-blue-700 active:scale-95 transition-all text-xs uppercase flex items-center gap-2 cursor-pointer"
          >
            <span>+</span> Nova Solicitação
          </button>
        </div>
      </div>

      {/* PAINEL DE MÉTRICAS (4 CARDS) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6 print:hidden">
        <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex flex-col justify-between">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Total de Pedidos</span>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-black text-slate-800">{solicitacoes.length}</span>
            <span className="text-xs font-bold text-slate-400">Pedidos registrados</span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex flex-col justify-between">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Pendentes de Aprovação</span>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-black text-amber-500">{totalPendentes}</span>
            <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2.5 py-1 rounded-xl">Aguardando</span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex flex-col justify-between">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Investimento Estimado</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-black text-slate-700">R$ {totalGeralEstimado.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span className="text-[10px] font-bold text-slate-400">Geral</span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex flex-col justify-between">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Real Pago / Concluído</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-black text-emerald-600">R$ {totalRealPago.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-xl">{solicitacoesConcluidas.length} Concluídos</span>
          </div>
        </div>
      </div>

      {/* BARRA DE AÇÃO DE LOTE DE COMPRA NO CARTÃO */}
      {selecionadosLote.length > 0 && (
        <div className="mb-4 p-4 bg-indigo-900 text-white rounded-2xl shadow-lg flex flex-col sm:flex-row justify-between items-center gap-3 print:hidden">
          <div className="flex items-center gap-3">
            <span className="bg-indigo-700 px-3 py-1 rounded-xl font-black text-xs">
              {selecionadosLote.length} selecionada(s)
            </span>
            <span className="text-xs font-bold text-indigo-100">
              Total estimado do lote:{' '}
              <strong className="text-white font-mono text-sm">
                R$ {totalEstimadoSelecionado.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelecionadosLote([])}
              className="px-3 py-2 bg-indigo-800 hover:bg-indigo-700 text-indigo-200 rounded-xl text-xs font-black uppercase cursor-pointer"
            >
              Limpar Seleção
            </button>
            <button
              type="button"
              onClick={abrirModalFecharLote}
              className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-black uppercase shadow-md transition-all cursor-pointer"
            >
              💳 Fechar Lote de Compra no Cartão
            </button>
          </div>
        </div>
      )}

      {/* FILTROS RÁPIDOS POR STATUS E POR SETOR */}
      <div className="flex flex-col lg:flex-row justify-between gap-3 mb-4 items-start lg:items-center print:hidden">
        <div className="flex flex-wrap gap-2 items-center">
          {['Todos', 'Pendente', 'Aprovado', 'Comprado', 'Entregue', 'Negado'].map(st => (
            <button
              key={st}
              onClick={() => { setFiltroStatus(st); setPaginaAtual(1); }}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                filtroStatus === st 
                  ? 'bg-slate-900 text-white shadow-md' 
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-100'
              }`}
            >
              {st === 'Todos' ? '📂 Todos' : st === 'Pendente' ? '🟡 Pendentes' : st === 'Aprovado' ? '🔵 Aprovados' : st === 'Comprado' ? '📦 Comprados' : st === 'Entregue' ? '🟢 Entregues' : '🔴 Negados'}
            </button>
          ))}
        </div>

        <div className="w-full lg:w-72">
          <select
            value={filtroSetor}
            onChange={e => { setFiltroSetor(e.target.value); setPaginaAtual(1); }}
            className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-500 shadow-2xs"
          >
            <option value="Todos">🏢 Filtrar por Setor / Prédio (Todos)</option>
            {setoresOrdenadosHierarquia.map(s => (
              <option key={s.id} value={s.id}>{s.labelCompleto}</option>
            ))}
          </select>
        </div>
      </div>

      {/* TABELA DE SOLICITAÇÕES */}
      <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden print:hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50/80 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
              <tr>
                <th className="p-4 w-10 text-center">
                  <input
                    type="checkbox"
                    title="Marcar todas desta página para lote"
                    checked={
                      solicitacoesPaginadas.length > 0 &&
                      solicitacoesPaginadas.every(s => selecionadosLote.includes(s.id))
                    }
                    onChange={(e) => {
                      if (e.target.checked) {
                        const novosIds = new Set([...selecionadosLote, ...solicitacoesPaginadas.map(s => s.id)]);
                        setSelecionadosLote(Array.from(novosIds));
                      } else {
                        const idsPagina = new Set(solicitacoesPaginadas.map(s => s.id));
                        setSelecionadosLote(selecionadosLote.filter(id => !idsPagina.has(id)));
                      }
                    }}
                    className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                  />
                </th>
                <th className="p-5">Nº / Data / Lote</th>
                <th className="p-5">Solicitante / Setor</th>
                <th className="p-5">Fornecedor / Pagamento & NF</th>
                <th className="p-5">Valores (Est. vs Real)</th>
                <th className="p-5">Urgência</th>
                <th className="p-5">Status (Dar Baixa)</th>
                <th className="p-5 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {solicitacoesPaginadas.map(s => {
                const marcado = selecionadosLote.includes(s.id);
                const temLote = Boolean(s.lote_compra_codigo);
                const estaLiquidado = s.status_pagamento_compra === 'Liquidado';
                const ehParcelado = Number(s.parcelas || 1) > 1 || s.status_pagamento_compra === 'Parcelado';

                return (
                  <Fragment key={s.id}>
                    <tr className={`hover:bg-slate-50/60 transition-colors ${marcado ? 'bg-indigo-50/50' : itemExpandidoId === s.id ? 'bg-blue-50/30' : ''}`}>
                      <td className="p-4 text-center">
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={() => toggleSelecionarLote(s.id)}
                          className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                          title="Selecionar para fechamento de lote de compra"
                        />
                      </td>
                      <td className="p-5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-black text-blue-600 bg-blue-50 px-2.5 py-1 rounded-xl">#{s.id}</span>
                          {s.chamado_id && (
                            <span className="text-[10px] font-black text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-lg" title="Gerado a partir de Ordem de Serviço">
                              OS #{s.chamado_id}
                            </span>
                          )}
                        </div>

                        {temLote && (
                          <div className="mt-1.5 flex flex-col gap-1">
                            <span className="text-[9px] font-mono font-black text-purple-800 bg-purple-100 border border-purple-200 px-1.5 py-0.5 rounded w-max">
                              💳 {s.lote_compra_codigo}
                            </span>

                            <div className="flex items-center gap-1 flex-wrap">
                              {ehParcelado && (
                                <span className="text-[9px] font-black text-amber-800 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded uppercase">
                                  🔄 Parcelado {s.parcelas}x
                                </span>
                              )}

                              {s.status_pagamento_compra && (
                                <span
                                  className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase ${
                                    estaLiquidado
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                      : 'bg-slate-100 text-slate-700 border border-slate-300'
                                  }`}
                                >
                                  {estaLiquidado ? '✅ Liquidado' : '🟡 Em Aberto'}
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="text-[10px] text-slate-400 font-bold mt-1.5">
                          {new Date(s.data_solicitacao).toLocaleDateString('pt-BR')}
                        </div>
                      </td>

                      <td className="p-5">
                        <div className="font-black text-slate-700 uppercase">{s.solicitante_nome}</div>
                        <div className="text-[10px] text-blue-600 font-bold uppercase mt-0.5">
                          {obterNomeSetorSolicitacao(s)}
                        </div>
                        {s.motivo && (
                          <p className="text-[10px] text-slate-500 line-clamp-2 mt-1 font-medium whitespace-pre-wrap break-words" title={s.motivo}>
                            📝 {renderizarMotivoComLinks(s.motivo)}
                          </p>
                        )}
                      </td>

                      <td className="p-5 font-bold text-slate-700">
                        {s.fornecedor_nome ? (
                          <span className="text-slate-800">🚚 {s.fornecedor_nome}</span>
                        ) : (
                          <span className="text-slate-400 font-normal italic">A definir / Cotação</span>
                        )}

                        {s.forma_pagamento_nome && (
                          <div className="text-[10px] font-black text-indigo-700 mt-0.5">
                            💳 {s.forma_pagamento_nome} {Number(s.parcelas) > 1 ? `(${s.parcelas}x)` : '(1x)'}
                          </div>
                        )}

                        {temLote && (
                          <button
                            type="button"
                            disabled={liquidandoId === s.id}
                            onClick={() => handleAlternarLiquidacaoSolicitacao(s)}
                            className={`mt-1.5 px-2 py-0.5 rounded-lg text-[9px] font-black uppercase border transition-all cursor-pointer ${
                              estaLiquidado
                                ? 'bg-slate-100 hover:bg-amber-50 text-slate-600 border-slate-300'
                                : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-2xs'
                            }`}
                            title={estaLiquidado ? 'Clique para reabrir parcelas' : 'Marcar compra e todas as parcelas como pagas'}
                          >
                            {liquidandoId === s.id
                              ? '...'
                              : estaLiquidado
                              ? '↩ Reabrir Pagto'
                              : '💰 Liquidar / Marcar Pago'}
                          </button>
                        )}

                        {s.nota_fiscal_numero && (
                          <div className="flex flex-col gap-1 mt-1">
                            <div className="flex items-center gap-1 text-[11px] text-slate-700 font-bold">
                              <span>📄 NF #{s.nota_fiscal_numero}</span>
                              {s.nf_url_danfe && (
                                <a
                                  href={`${BASE_URL}${s.nf_url_danfe}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-blue-600 hover:text-blue-800 text-[10px]"
                                  title="Abrir DANFE da Nota"
                                >
                                  ↗
                                </a>
                              )}
                            </div>

                            {s.total_boletos > 0 ? (
                              s.boletos_atrasados > 0 ? (
                                <span className="inline-flex items-center text-[9px] font-black text-rose-700 bg-rose-100 px-2 py-0.5 rounded-md uppercase w-max border border-rose-200 animate-pulse">
                                  🚨 Boleto Atrasado ({s.boletos_atrasados})
                                </span>
                              ) : s.boletos_vencendo_breve > 0 ? (
                                <span className="inline-flex items-center text-[9px] font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md uppercase w-max border border-amber-200">
                                  ⏳ Vence em Breve ({s.proximo_vencimento_boleto ? new Date(s.proximo_vencimento_boleto).toLocaleDateString('pt-BR') : ''})
                                </span>
                              ) : (
                                <span className="inline-flex items-center text-[9px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md uppercase w-max border border-emerald-200">
                                  ✓ Boletos em Dia / Quitado
                                </span>
                              )
                            ) : s.nota_fiscal_id ? (
                              <span className="text-[9px] text-slate-400 font-semibold italic">
                                Sem boletos vinculados
                              </span>
                            ) : null}
                          </div>
                        )}

                        {s.equipamento_nome && (
                          <div className="text-[10px] text-blue-600 font-bold mt-1">⚙ {s.equipamento_nome}</div>
                        )}
                      </td>

                      <td className="p-5 font-black text-slate-800">
                        <div className="text-slate-700">Est: R$ {Number(s.valor_total_calculado || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                        {s.valor_real && Number(s.valor_real) > 0 && (
                          <div className="text-[11px] text-emerald-600 font-bold mt-0.5">
                            Real: R$ {Number(s.valor_real).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                          <button 
                            onClick={() => {
                              if (itemExpandidoId === s.id) {
                                setItemExpandidoId(null);
                              } else {
                                setItemExpandidoId(s.id);
                                carregarAnexosSolicitacao(s.id);
                              }
                            }}
                            className="text-[10px] text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1 bg-blue-50 px-2 py-0.5 rounded-lg cursor-pointer"
                          >
                            <span>{s.total_itens || (s.itens?.length) || 1} item(ns)</span>
                            <span>{itemExpandidoId === s.id ? '▲' : '▼'}</span>
                          </button>

                          {Number(s.total_anexos || 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setItemExpandidoId(s.id);
                                carregarAnexosSolicitacao(s.id);
                              }}
                              className="text-[10px] text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 font-black px-2 py-0.5 rounded-lg cursor-pointer"
                              title="Ver cotações/documentos anexados"
                            >
                              📎 {s.total_anexos}
                            </button>
                          )}

                          {Number(s.estoque_alimentado) === 1 && (
                            <span
                              className="text-[9px] text-emerald-700 bg-emerald-50 border border-emerald-200 font-black px-1.5 py-0.5 rounded-md uppercase"
                              title="Itens já creditados no saldo do Almoxarifado"
                            >
                              📦 Estoque OK
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="p-5">
                        <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${
                          s.urgencia === 'Crítica' ? 'bg-rose-100 text-rose-700 border border-rose-200 animate-pulse' :
                          s.urgencia === 'Alta' ? 'bg-amber-100 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {s.urgencia}
                        </span>
                      </td>
                      
                      <td className="p-5">
                        <select
                          value={s.status}
                          onChange={e => handleAlterarStatus(s.id, e.target.value)}
                          className={`p-2 rounded-xl text-[10px] font-black uppercase outline-none border cursor-pointer transition-all shadow-sm ${
                            s.status === 'Entregue' || s.status === 'Comprado' ? 'bg-emerald-50 text-emerald-800 border-emerald-300' :
                            s.status === 'Aprovado' ? 'bg-blue-50 text-blue-800 border-blue-300' :
                            s.status === 'Negado' ? 'bg-rose-50 text-rose-800 border-rose-300' : 'bg-amber-50 text-amber-800 border-amber-300'
                          }`}
                        >
                          <option value="Pendente">🟡 Pendente</option>
                          <option value="Aprovado">🔵 Aprovado</option>
                          <option value="Comprado">📦 Comprado</option>
                          <option value="Entregue">🟢 Entregue / Baixado</option>
                          <option value="Negado">🔴 Negado / Cancelado</option>
                        </select>
                      </td>

                      <td className="p-5 text-center">
                        <div className="flex justify-center gap-1.5">
                          <button
                            onClick={() => handleAbrirEdicao(s)}
                            className="p-2 bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-700 rounded-xl font-bold text-xs transition-all cursor-pointer"
                            title="Editar Solicitação / Ver Cotações"
                          >
                            ✏️
                          </button>
                          <button
                            onClick={() => handleImprimir(s.id)}
                            className="p-2 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-slate-700 rounded-xl font-bold text-xs transition-all cursor-pointer"
                            title="Imprimir Requisição"
                          >
                            🖨️
                          </button>
                          {podeExcluir && (
                            <button
                              onClick={() => handleExcluir(s.id)}
                              className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl font-bold text-xs transition-all cursor-pointer"
                              title="Excluir Solicitação"
                            >
                              🗑️
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {itemExpandidoId === s.id && (
                      <tr className="bg-slate-50/80 border-b border-slate-200">
                        <td colSpan="8" className="p-4 sm:p-6">
                          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                            
                            <div className="lg:col-span-2 bg-white p-4 rounded-2xl border border-slate-200 shadow-inner">
                              <div className="flex justify-between items-center mb-3">
                                <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                                  📦 Itens da Solicitação #{s.id}
                                </span>
                                <span className="text-[10px] font-bold text-slate-500">
                                  Total: {s.itens?.length || 0} linha(s)
                                </span>
                              </div>

                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs border-collapse">
                                  <thead>
                                    <tr className="border-b border-slate-100 text-[10px] font-black text-slate-400 uppercase">
                                      <th className="py-2">Item / Peça</th>
                                      <th className="py-2 text-center">Tipo Almoxarifado</th>
                                      <th className="py-2 text-center">Qtd</th>
                                      <th className="py-2 text-right">Valor Est. Un.</th>
                                      <th className="py-2 text-right">Subtotal</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-50">
                                    {s.itens && s.itens.length > 0 ? (
                                      s.itens.map((it, idx) => (
                                        <tr key={idx} className="hover:bg-slate-50">
                                          <td className="py-2 font-bold text-slate-800">{it.descricao}</td>
                                          <td className="py-2 text-center">
                                            {it.insumo_id ? (
                                              <span className="bg-emerald-100 text-emerald-700 text-[9px] font-black px-2 py-0.5 rounded-md uppercase">
                                                ✓ Vinculado
                                              </span>
                                            ) : (
                                              <span className="bg-slate-100 text-slate-500 text-[9px] font-bold px-2 py-0.5 rounded-md uppercase">
                                                Avulso
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 text-center font-black text-slate-700">{it.quantidade} un.</td>
                                          <td className="py-2 text-right font-mono text-slate-600">
                                            R$ {Number(it.valor_estimado || 0).toFixed(2)}
                                          </td>
                                          <td className="py-2 text-right font-mono font-bold text-slate-800">
                                            R$ {(Number(it.quantidade || 0) * Number(it.valor_estimado || 0)).toFixed(2)}
                                          </td>
                                        </tr>
                                      ))
                                    ) : (
                                      <tr>
                                        <td colSpan="5" className="py-4 text-center text-slate-400 italic">
                                          Nenhum item discriminado.
                                        </td>
                                      </tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </div>

                            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-inner flex flex-col justify-between space-y-4">
                              <div>
                                <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block mb-2">
                                  📎 Cotações & Propostas Anexadas
                                </span>

                                <div className="space-y-1.5 max-h-32 overflow-y-auto">
                                  {anexosExistentes.map(anexo => (
                                    <div key={anexo.id} className="p-2 bg-slate-50 rounded-xl border border-slate-100 flex justify-between items-center text-xs">
                                      <span className="font-bold text-slate-700 truncate max-w-[150px]" title={anexo.nome_original || anexo.arquivo_nome}>
                                        📄 {anexo.nome_original || 'Cotação'}
                                      </span>
                                      <a
                                        href={`${BASE_URL}${anexo.arquivo_nome}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="px-2 py-1 bg-blue-50 text-blue-600 hover:bg-blue-600 hover:text-white rounded-lg text-[10px] font-black uppercase transition-all"
                                      >
                                        Abrir ↗
                                      </a>
                                    </div>
                                  ))}

                                  {anexosExistentes.length === 0 && (
                                    <p className="text-[11px] text-slate-400 italic py-2 text-center">
                                      Nenhum documento anexado.
                                    </p>
                                  )}
                                </div>
                              </div>

                              {(s.nota_fiscal_numero || temLote) && (
                                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1.5">
                                  <span className="text-[10px] font-black uppercase text-slate-500 block border-b pb-1">
                                    💰 Posição Financeira da Compra
                                  </span>
                                  {temLote && (
                                    <>
                                      <div className="flex justify-between text-slate-700">
                                        <span>Lote Cartão:</span>
                                        <strong className="font-mono text-purple-800">{s.lote_compra_codigo}</strong>
                                      </div>
                                      <div className="flex justify-between text-slate-700">
                                        <span>Condição / Status:</span>
                                        <strong className={estaLiquidado ? 'text-emerald-700' : 'text-amber-700'}>
                                          {s.parcelas || 1}x • {s.status_pagamento_compra || 'Em Aberto'}
                                        </strong>
                                      </div>
                                    </>
                                  )}
                                  {s.nota_fiscal_numero && (
                                    <div className="flex justify-between text-slate-700">
                                      <span>Faturado NF:</span>
                                      <strong className="font-mono text-emerald-700">
                                        R$ {Number(s.nf_valor_total || s.valor_real || 0).toFixed(2)}
                                      </strong>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}

              {solicitacoesFiltradas.length === 0 && (
                <tr>
                  <td colSpan="8" className="p-10 text-center text-slate-400 font-bold italic">
                    Nenhuma solicitação localizada com os filtros atuais.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINAÇÃO */}
        {solicitacoesFiltradas.length > 0 && (
          <div className="p-4 bg-slate-50/50 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-3">
            <span className="text-[11px] font-bold text-slate-400">
              Exibindo <strong>{solicitacoesPaginadas.length}</strong> de <strong>{solicitacoesFiltradas.length}</strong> requisições
            </span>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setPaginaAtual(prev => Math.max(prev - 1, 1))}
                disabled={paginaAtual === 1}
                className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                Anterior
              </button>
              <span className="text-xs font-black text-slate-700 px-2">
                {paginaAtual} / {totalPaginas}
              </span>
              <button
                onClick={() => setPaginaAtual(prev => Math.min(prev + 1, totalPaginas))}
                disabled={paginaAtual === totalPaginas}
                className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                Próxima
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* MODAL DE FECHAMENTO DE LOTE DE COMPRA NO CARTÃO                       */}
      {/* ===================================================================== */}
      {modalLoteAberto && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 print:hidden">
          <div className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="bg-indigo-900 p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center shrink-0">
              <span>💳 Fechar Lote de Compra no Cartão ({solicitacoesDoLote.length} Solicitação(ões))</span>
              <button onClick={() => setModalLoteAberto(false)} className="text-lg cursor-pointer">✕</button>
            </div>

            <form onSubmit={handleConfirmarFechamentoLote} className="p-6 space-y-5 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-indigo-50/60 p-4 rounded-2xl border border-indigo-100">
                <div>
                  <label className="text-[10px] font-black text-indigo-900 uppercase block mb-1">
                    💳 Cartão / Meio Utilizado *
                  </label>
                  <select
                    required
                    value={dadosLote.forma_pagamento_id}
                    onChange={e => setDadosLote({ ...dadosLote, forma_pagamento_id: e.target.value })}
                    className="w-full p-2.5 border-2 border-indigo-200 rounded-xl text-xs font-bold bg-white text-slate-900"
                  >
                    <option value="">Selecione o Cartão...</option>
                    {formasPagamento.map(fp => (
                      <option key={fp.id} value={fp.id}>
                        {fp.nome} {fp.ultimos_digitos ? `(Final ${fp.ultimos_digitos})` : ''} — {fp.tipo}
                      </option>
                    ))}
                  </select>
                  {cartaoSelecionadoObj && (cartaoSelecionadoObj.dia_fechamento || cartaoSelecionadoObj.dia_vencimento) && (
                    <span className="text-[10px] font-bold text-indigo-700 block mt-1">
                      🗓️ Fecha dia {cartaoSelecionadoObj.dia_fechamento || '-'} • Vence dia {cartaoSelecionadoObj.dia_vencimento || '-'}
                    </span>
                  )}
                </div>

                <div>
                  <label className="text-[10px] font-black text-indigo-900 uppercase block mb-1">
                    🚚 Fornecedor Cadastrado do Lote
                  </label>
                  <select
                    value={dadosLote.fornecedor_id}
                    onChange={e => setDadosLote({ ...dadosLote, fornecedor_id: e.target.value })}
                    className="w-full p-2.5 border-2 border-indigo-200 rounded-xl text-xs font-bold bg-white text-slate-900"
                  >
                    <option value="">Manter fornecedor de cada OC</option>
                    {fornecedores.map(f => (
                      <option key={f.id} value={f.id}>
                        {f.nome_fantasia}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                    Data da Compra *
                  </label>
                  <input
                    type="date"
                    required
                    value={dadosLote.data_compra}
                    onChange={e => setDadosLote({ ...dadosLote, data_compra: e.target.value })}
                    className="w-full p-2.5 border border-slate-200 rounded-xl text-xs font-bold bg-white"
                  />
                </div>
              </div>

              {/* LISTA DAS COMPRAS DO LOTE COM DESTINO, PARCELAS INDIVIDUAIS E VALOR REAL */}
              <div className="space-y-2">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                    Discriminação das Solicitações no Lote (Defina parcelas e valor real de cada item):
                  </span>
                  {qtdItensParceladosNoLote > 0 && (
                    <span className="text-[10px] font-black text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-full">
                      🔄 {qtdItensParceladosNoLote} pedido(s) sinalizado(s) como PARCELADO
                    </span>
                  )}
                </div>

                <div className="border rounded-2xl overflow-hidden divide-y">
                  {solicitacoesDoLote.map(s => {
                    const parcelasItem = Number(dadosLote.parcelas_por_oc[s.id] || 1);
                    const valorItem = Number(String(dadosLote.valores_reais[s.id] || 0).replace(',', '.'));
                    const ehParceladoItem = parcelasItem > 1;

                    return (
                      <div
                        key={s.id}
                        className={`p-3.5 flex flex-col lg:flex-row justify-between lg:items-center gap-3 ${
                          ehParceladoItem ? 'bg-amber-50/40' : 'bg-white'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-black text-xs text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                              #{s.id}
                            </span>
                            <span className="text-[10px] font-black text-slate-700 uppercase">
                              📍 {obterNomeSetorSolicitacao(s)}
                            </span>
                            {s.equipamento_nome && (
                              <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                                ⚙️ {s.equipamento_nome}
                              </span>
                            )}
                            {ehParceladoItem && (
                              <span className="text-[9px] font-black uppercase bg-amber-200 text-amber-900 px-2 py-0.5 rounded">
                                🔄 Parcelado ({parcelasItem}x de R$ {(valorItem / parcelasItem).toFixed(2)})
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate mt-1">
                            {s.motivo || 'Solicitação de compra'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <div>
                            <label className="text-[9px] font-black text-slate-400 uppercase block">Parcelas</label>
                            <select
                              value={parcelasItem}
                              onChange={e =>
                                setDadosLote(prev => ({
                                  ...prev,
                                  parcelas_por_oc: { ...prev.parcelas_por_oc, [s.id]: Number(e.target.value) }
                                }))
                              }
                              className={`p-2 border-2 rounded-xl font-black text-xs outline-none ${
                                ehParceladoItem
                                  ? 'border-amber-400 bg-amber-50 text-amber-900'
                                  : 'border-slate-200 bg-slate-50 text-slate-800'
                              }`}
                            >
                              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 18, 24].map(n => (
                                <option key={n} value={n}>{n === 1 ? '1x À vista' : `${n}x Parcelado`}</option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="text-[9px] font-black text-slate-400 uppercase block">Valor Real (R$)</label>
                            <input
                              type="number"
                              step="0.01"
                              required
                              value={dadosLote.valores_reais[s.id] ?? ''}
                              onChange={e =>
                                setDadosLote(prev => ({
                                  ...prev,
                                  valores_reais: { ...prev.valores_reais, [s.id]: e.target.value }
                                }))
                              }
                              className="w-28 p-2 border-2 border-slate-200 rounded-xl text-right font-mono font-black text-xs bg-slate-50 focus:border-indigo-500 focus:bg-white outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Observações do Fechamento / Nº do Pedido na Plataforma
                </label>
                <input
                  type="text"
                  placeholder="Ex: Pedido Mercado Livre #200000984123 — Frete grátis"
                  value={dadosLote.observacao_lote}
                  onChange={e => setDadosLote({ ...dadosLote, observacao_lote: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 rounded-xl text-xs font-medium"
                />
              </div>

              {/* RESUMO FINANCEIRO DO LOTE */}
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                  <span className="text-[10px] font-black text-emerald-800 uppercase block">
                    Projeção na Fatura do Cartão
                  </span>
                  <span className="text-xs font-bold text-emerald-900">
                    {solicitacoesDoLote.length} solicitação(ões) •{' '}
                    {qtdItensParceladosNoLote > 0
                      ? `${qtdItensParceladosNoLote} parcelada(s) com vencimentos calculados pelo ciclo do cartão`
                      : 'todas lançadas à vista (1x) na próxima fatura'}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-black text-emerald-700 uppercase block">Total Geral do Lote</span>
                  <span className="text-xl font-black font-mono text-emerald-700">
                    R$ {totalModalLote.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              <div className="flex gap-3 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setModalLoteAberto(false)}
                  className="flex-1 bg-slate-100 py-3 rounded-2xl font-black text-xs uppercase text-slate-600 hover:bg-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoLote}
                  className="flex-[2] bg-emerald-600 hover:bg-emerald-700 text-white py-3 rounded-2xl font-black text-xs uppercase shadow-lg cursor-pointer"
                >
                  {salvandoLote ? 'Processando Lote...' : '✅ Confirmar Compra & Gerar Parcelas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE NOVA / EDITAR SOLICITAÇÃO COM UPLOAD DE COTAÇÕES */}
      {modalNova && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 print:hidden">
          <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-150">
            <div className="bg-blue-600 p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center">
              <span>{editandoId ? `✏ Editar Solicitação #${editandoId}` : '🛒 Nova Solicitação de Compra'}</span>
              <button onClick={() => setModalNova(false)} className="text-lg cursor-pointer">✕</button>
            </div>

            <form onSubmit={handleSalvarSolicitacao} className="p-6 space-y-4 max-h-[85vh] overflow-y-auto">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Setor Destino</label>
                  <select 
                    value={setorId} 
                    onChange={e => {
                      const novoSetorId = e.target.value;
                      setSetorId(novoSetorId);

                      if (equipamentoId) {
                        const pertence = equipamentos.some(
                          eq => String(eq.id) === String(equipamentoId) && String(eq.setor_id || eq.id_setor || '') === String(novoSetorId)
                        );
                        if (!pertence) setEquipamentoId('');
                      }
                    }} 
                    className="w-full p-2.5 border-2 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-blue-500"
                  >
                    <option value="">Selecione o Setor...</option>
                    {setoresOrdenadosHierarquia.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.labelCompleto}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Fornecedor Sugerido</label>
                  <select value={fornecedorId} onChange={e => setFornecedorId(e.target.value)} className="w-full p-2.5 border-2 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-blue-500">
                    <option value="">Nenhum / A definir</option>
                    {fornecedores.map(f => <option key={f.id} value={f.id}>🚚 {f.nome_fantasia}</option>)}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                    Equipamento {setorId ? `(${equipamentosDoSetor.length})` : '(Opcional)'}
                  </label>
                  <select 
                    value={equipamentoId} 
                    onChange={e => setEquipamentoId(e.target.value)} 
                    disabled={!setorId}
                    className="w-full p-2.5 border-2 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="">
                      {!setorId ? 'Selecione o Setor primeiro...' : equipamentosDoSetor.length === 0 ? 'Nenhum ativo neste setor' : 'Nenhum ativo específico'}
                    </option>
                    {equipamentosDoSetor.map(eq => (
                      <option key={eq.id} value={eq.id}>
                        {eq.nome} (PAT: {eq.patrimonio || 'S/P'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Urgência</label>
                  <select value={urgencia} onChange={e => setUrgencia(e.target.value)} className="w-full p-2.5 border-2 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-blue-500">
                    <option value="Baixa">🟢 Baixa</option>
                    <option value="Média">🟡 Média</option>
                    <option value="Alta">🟠 Alta</option>
                    <option value="Crítica">🔴 Crítica</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Justificativa / Motivo da Compra *</label>
                <textarea required rows={3} value={motivo} onChange={e => setMotivo(e.target.value)} className="w-full p-3 border-2 rounded-xl text-xs bg-slate-50 font-medium text-slate-800 outline-none focus:border-blue-500" placeholder="Ex: Aquisição de peças para ar-condicionado dos leitos..." />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border-2 rounded-2xl">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Vincular Orçamento Externo (Importa Itens)</label>
                  <select 
                    value={orcamentoExternoId} 
                    onChange={e => handleSelecionarOrcamentoExterno(e.target.value)} 
                    className="w-full p-2.5 border-2 rounded-xl text-xs font-bold bg-white text-slate-800 outline-none focus:border-blue-500"
                  >
                    <option value="">Nenhum orçamento vinculado</option>
                    {orcamentosExternos.map(orc => (
                      <option key={orc.id} value={orc.id}>
                        📑 {orc.codigo_orcamento} — R$ {Number(orc.valor_total || 0).toFixed(2)} ({orc.fornecedor_nome})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Vincular Nota Fiscal Existente (Opcional)</label>
                  <select 
                    value={notaFiscalId} 
                    onChange={e => setNotaFiscalId(e.target.value)} 
                    className="w-full p-2.5 border-2 rounded-xl text-xs font-bold bg-white text-slate-800 outline-none focus:border-blue-500"
                  >
                    <option value="">Nenhuma nota vinculada</option>
                    {notasFiscais.map(nf => (
                      <option key={nf.id} value={nf.id}>
                        📄 NF #{nf.numero_nf} — R$ {Number(nf.valor_total || 0).toFixed(2)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border-2 rounded-2xl space-y-2">
                <label className="text-[10px] font-black text-slate-500 uppercase block">
                  📎 Anexar Cotações / Orçamentos / Fotos (PDF, Imagens)
                </label>
                <input
                  type="file"
                  multiple
                  accept="application/pdf,image/*"
                  onChange={e => setArquivosCotacao(e.target.files)}
                  className="text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-[10px] file:font-black file:bg-blue-600 file:text-white hover:file:bg-blue-700"
                />

                {anexosExistentes.length > 0 && (
                  <div className="pt-2 border-t mt-2 space-y-1">
                    <span className="text-[10px] font-black uppercase text-slate-400 block">Arquivos já salvos nesta solicitação:</span>
                    {anexosExistentes.map(anexo => (
                      <div key={anexo.id} className="flex justify-between items-center bg-white p-2 rounded-lg border text-xs">
                        <span className="font-bold text-slate-700 truncate max-w-[280px]">
                          📄 {anexo.nome_original || anexo.arquivo_nome}
                        </span>
                        <div className="flex gap-2">
                          <a href={`${BASE_URL}${anexo.arquivo_nome}`} target="_blank" rel="noreferrer" className="text-blue-600 font-bold hover:underline">Ver ↗</a>
                          {podeExcluir && (
                            <button type="button" onClick={() => handleExcluirAnexo(anexo.id)} className="text-rose-500 font-bold hover:underline cursor-pointer">Excluir ✕</button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-3">
                <div className="flex justify-between items-center border-b pb-2">
                  <div>
                    <span className="text-[10px] font-black text-slate-500 uppercase block">Itens da Solicitação</span>
                    <span className="text-[9px] text-slate-400">Selecione do Almoxarifado para auto-preencher ou digite manualmente</span>
                  </div>
                  <button type="button" onClick={handleAdicionarItem} className="text-xs font-black text-blue-600 hover:underline cursor-pointer">+ Adicionar Item</button>
                </div>

                {itens.map((item, index) => (
                  <div key={index} className="flex flex-col sm:flex-row gap-2 items-start sm:items-center bg-white p-3 rounded-xl border border-slate-200">
                    {catalogoInsumos.length > 0 && (
                      <select
                        value={item.insumo_id || ''}
                        onChange={e => handleItemChange(index, 'insumo_id', e.target.value)}
                        className="w-full sm:w-48 p-2 border rounded-lg text-[11px] font-bold bg-slate-50 text-slate-700 outline-none focus:border-blue-500"
                      >
                        <option value="">Item Avulso / Manual</option>
                        {catalogoInsumos.map(ins => (
                          <option key={ins.id} value={ins.id}>
                            📦 {ins.nome} (Saldo: {ins.quantidade || 0})
                          </option>
                        ))}
                      </select>
                    )}

                    <input
                      type="text"
                      required
                      placeholder="Descrição da peça ou insumo..."
                      className="flex-1 p-2 border rounded-lg text-xs font-bold bg-white text-slate-800 outline-none focus:border-blue-500 w-full"
                      value={item.descricao}
                      onChange={e => handleItemChange(index, 'descricao', e.target.value)}
                    />

                    <div className="flex gap-2 w-full sm:w-auto items-center">
                      <input
                        type="number"
                        min="1"
                        required
                        placeholder="Qtd"
                        className="w-16 p-2 border rounded-lg text-xs font-bold text-center bg-white text-slate-800 outline-none focus:border-blue-500"
                        value={item.quantidade}
                        onChange={e => handleItemChange(index, 'quantidade', e.target.value)}
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="R$ Est."
                        className="w-24 p-2 border rounded-lg text-xs font-bold bg-white text-slate-800 outline-none focus:border-blue-500 font-mono"
                        value={item.valor_estimado}
                        onChange={e => handleItemChange(index, 'valor_estimado', e.target.value)}
                      />
                      {itens.length > 1 && (
                        <button type="button" onClick={() => handleRemoverItem(index)} className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg font-black transition-all cursor-pointer">✕</button>
                      )}
                    </div>
                  </div>
                ))}

                <div className="pt-2 border-t flex justify-between items-center text-xs font-black text-slate-700">
                  <span>Total Estimado do Pedido:</span>
                  <span className="text-sm font-black text-emerald-600 font-mono">
                    R$ {subtotalModal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setModalNova(false)} className="flex-1 bg-slate-100 py-3 rounded-2xl font-black text-xs uppercase text-slate-600 hover:bg-slate-200 transition-all cursor-pointer">Cancelar</button>
                <button type="submit" className="flex-[2] bg-blue-600 text-white py-3 rounded-2xl font-black text-xs uppercase shadow-lg shadow-blue-200 hover:bg-blue-700 active:scale-95 transition-all cursor-pointer">
                  {editandoId ? 'Atualizar Solicitação' : 'Gerar Solicitação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE BAIXA */}
      {modalBaixaAberta && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 print:hidden">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-150">
            <div className="bg-emerald-600 p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center">
              <span>📦 Fechamento & Baixa de Pedido (#{dadosBaixa.id})</span>
              <button onClick={() => setModalBaixaAberta(false)} className="text-lg cursor-pointer">✕</button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-500 font-medium">
                Você está alterando o status para <strong className="text-slate-800 uppercase">{dadosBaixa.status}</strong>. Informe os dados fiscais e reais de compra:
              </p>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Número da Nota Fiscal (Opcional)</label>
                <input
                  type="text"
                  placeholder="Ex: 0582136"
                  className="w-full p-3 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-emerald-500"
                  value={dadosBaixa.nota_fiscal_numero}
                  onChange={e => setDadosBaixa({ ...dadosBaixa, nota_fiscal_numero: e.target.value })}
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Valor Real Pago (R$) (Opcional)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  className="w-full p-3 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-emerald-500 font-mono"
                  value={dadosBaixa.valor_real}
                  onChange={e => setDadosBaixa({ ...dadosBaixa, valor_real: e.target.value })}
                />
              </div>

              {dadosBaixa.estoque_ja_alimentado ? (
                <div className="bg-amber-50 p-3.5 rounded-2xl border border-amber-200 text-xs font-bold text-amber-900">
                  🔒 Os itens deste pedido já foram creditados no Almoxarifado anteriormente (proteção ativa contra duplicidade de saldo).
                </div>
              ) : (
                <div className="bg-emerald-50 p-3.5 rounded-2xl border border-emerald-200 flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="checkEstoque"
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    checked={dadosBaixa.alimentar_estoque}
                    onChange={e => setDadosBaixa({ ...dadosBaixa, alimentar_estoque: e.target.checked })}
                  />
                  <label htmlFor="checkEstoque" className="text-xs font-bold text-emerald-900 cursor-pointer">
                    Creditar peças vinculadas no Almoxarifado automaticamente
                  </label>
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalBaixaAberta(false)}
                  className="flex-1 bg-slate-100 py-3 rounded-2xl font-black text-xs uppercase text-slate-600 hover:bg-slate-200 transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => executarAlteracaoStatus(dadosBaixa.id, dadosBaixa.status, {
                    nota_fiscal_numero: dadosBaixa.nota_fiscal_numero || null,
                    valor_real: dadosBaixa.valor_real || null,
                    alimentar_estoque: dadosBaixa.alimentar_estoque
                  })}
                  className="flex-[2] bg-emerald-600 text-white py-3 rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-100 hover:bg-emerald-700 active:scale-95 transition-all cursor-pointer"
                >
                  Salvar & Concluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BLOCO PARA IMPRESSÃO A4 PROFISSIONAL (DIRETORIA) */}
      {solicitacaoImpressao && (
        <div id="documento-impressao" className="hidden print:block font-sans text-slate-800 bg-white">
          
          {/* CABEÇALHO EXECUTIVO */}
          <div className="flex justify-between items-center border-b-2 border-slate-900 pb-3 mb-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black text-xl shadow-sm">
                🏥
              </div>
              <div>
                <h1 className="text-base font-black uppercase tracking-tight text-slate-900 leading-tight">
                  CLÍNICA MATERNO INFANTIL DOMINGOS LOURENÇO
                </h1>
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  Setor de Engenharia Clínica & Infraestrutura Hospitalar
                </p>
                <p className="text-[9px] text-slate-400 font-semibold uppercase">
                  Formulário Oficial de Autorização de Compras e Despesas
                </p>
              </div>
            </div>

            <div className="text-right">
              <div className="inline-block bg-slate-100 border border-slate-300 px-3 py-1 rounded-lg">
                <span className="text-[9px] uppercase tracking-widest text-slate-500 font-black block">Requisição</span>
                <span className="text-base font-mono font-black text-slate-900">#{String(solicitacaoImpressao.id).padStart(4, '0')}</span>
              </div>
              <p className="text-[10px] font-bold text-slate-500 mt-1">
                Data: {new Date(solicitacaoImpressao.data_solicitacao).toLocaleDateString('pt-BR')}
              </p>
            </div>
          </div>

          {/* DADOS DA REQUISIÇÃO EM GRADE */}
          <div className="border border-slate-300 rounded-xl overflow-hidden mb-4 shadow-xs">
            <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300">
              <h2 className="text-[10px] font-black uppercase text-slate-700 tracking-wider">
1. Identificação do Pedido e Destinação
              </h2>
            </div>
            
            <div className="p-3 text-[11px] grid grid-cols-3 gap-y-2 gap-x-4 bg-white">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Solicitante Responsável:</span>
                <strong className="text-slate-900">{solicitacaoImpressao.solicitante_nome}</strong>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Setor Alvo / Destino:</span>
                <strong className="text-slate-900">{obterNomeSetorSolicitacao(solicitacaoImpressao)}</strong>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Grau de Urgência:</span>
                <span className={`inline-block font-black text-[10px] uppercase px-2 py-0.5 rounded ${
                  solicitacaoImpressao.urgencia === 'Crítica' ? 'bg-red-100 text-red-800 border border-red-300' :
                  solicitacaoImpressao.urgencia === 'Alta' ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                  'bg-slate-100 text-slate-700 border border-slate-300'
                }`}>
                  {solicitacaoImpressao.urgencia}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Fornecedor Sugerido:</span>
                <span className="text-slate-800 font-semibold">{solicitacaoImpressao.fornecedor_nome || 'A definir / Cotação'}</span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Ativo / Patrimônio:</span>
                <span className="text-slate-800 font-semibold">
                  {solicitacaoImpressao.equipamento_nome ? `${solicitacaoImpressao.equipamento_nome} (PAT: ${solicitacaoImpressao.equipamento_patrimonio || 'S/P'})` : 'Estrutura / Sem Ativo'}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Status da Requisição:</span>
                <strong className="text-slate-700 uppercase">{solicitacaoImpressao.status}</strong>
              </div>

              {solicitacaoImpressao.nota_fiscal_numero && (
                <div className="col-span-3 pt-1 border-t border-slate-100 flex items-center gap-3">
                  <span className="text-[10px] uppercase font-bold text-emerald-700">Nota Fiscal Faturada:</span>
                  <span className="font-mono font-bold text-slate-800">NF #{solicitacaoImpressao.nota_fiscal_numero}</span>
                  {solicitacaoImpressao.nota_fiscal_chave && (
                    <span className="text-[9px] font-mono text-slate-500 truncate">(Chave: {solicitacaoImpressao.nota_fiscal_chave})</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* JUSTIFICATIVA TÉCNICA */}
          <div className="border border-slate-300 rounded-xl overflow-hidden mb-5 shadow-xs">
            <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300">
              <h2 className="text-[10px] font-black uppercase text-slate-700 tracking-wider">
2. Justificativa da Aplicação / Motivo Operacional
              </h2>
            </div>
            <div className="p-3 text-[11px] text-slate-700 font-medium leading-relaxed bg-white whitespace-pre-wrap break-words">
              {formatarTextoParaImpressao(solicitacaoImpressao.motivo)}
            </div>
          </div>

          {/* TABELA DE ITENS */}
          <div className="border border-slate-300 rounded-xl overflow-hidden mb-5 shadow-xs">
            <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 flex justify-between items-center">
              <h2 className="text-[10px] font-black uppercase text-slate-700 tracking-wider">
3. Especificação dos Materiais / Itens Solicitados
              </h2>
              <span className="text-[9px] font-bold text-slate-500 uppercase">
                {solicitacaoImpressao.itens?.length || 0} item(ns)
              </span>
            </div>

            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[10px] font-black text-slate-600 uppercase border-b border-slate-300">
                  <th className="py-2 px-3 text-center w-10">Item</th>
                  <th className="py-2 px-3 text-left">Descrição do Material / Peça</th>
                  <th className="py-2 px-3 text-center w-16">Qtd</th>
                  <th className="py-2 px-3 text-right w-28">Val. Unit. Est.</th>
                  <th className="py-2 px-3 text-right w-32">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-[11px]">
                {solicitacaoImpressao.itens?.map((it, idx) => (
                  <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'}>
                    <td className="py-2 px-3 text-center font-bold text-slate-400">{idx + 1}</td>
                    <td className="py-2 px-3 font-bold text-slate-900">{it.descricao}</td>
                    <td className="py-2 px-3 text-center font-bold text-slate-800">{it.quantidade}</td>
                    <td className="py-2 px-3 text-right font-mono text-slate-700">
                      R$ {Number(it.valor_estimado || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                      R$ {(Number(it.quantidade || 0) * Number(it.valor_estimado || 0)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-400 font-bold text-xs text-slate-900">
                  <td colSpan="4" className="py-2.5 px-3 text-right uppercase tracking-wider font-black">
                    Valor Total Estimado da Requisição:
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-black text-sm text-slate-900">
                    R$ {calcularTotalImpressao(solicitacaoImpressao.itens).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* ANEXOS / FOTOS */}
          {solicitacaoImpressao.anexos && solicitacaoImpressao.anexos.length > 0 && (
            <div className="mb-5 border border-slate-300 rounded-xl overflow-hidden">
              <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300">
                <h3 className="text-[10px] font-black uppercase text-slate-700 tracking-wider">
4. Comprovantes / Cotações Anexadas
                </h3>
              </div>
              <div className="p-3 flex flex-wrap gap-3 items-start bg-white">
                {solicitacaoImpressao.anexos.map((anexo, idx) => (
                  <div key={idx} className="border border-slate-200 p-1 rounded-lg bg-slate-50 max-w-xs">
                    {isImagem(anexo.arquivo_nome) ? (
                      <img 
                        src={`${BASE_URL}${anexo.arquivo_nome}`} 
                        alt={anexo.nome_original || 'Anexo'} 
                        className="max-h-36 max-w-full object-contain rounded"
                      />
                    ) : (
                      <div className="p-2 text-[10px] font-bold text-slate-700">
                        📄 {anexo.nome_original || anexo.arquivo_nome} (Documento PDF)
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* DECLARAÇÃO E ASSINATURAS */}
          <div className="border border-slate-300 rounded-xl p-3 mb-8 bg-slate-50/50 text-[10px] text-slate-600 italic">
- Declaro para os devidos fins que os materiais e quantidades discriminados acima foram verificados junto à necessidade operacional do setor e ao estoque atual do Almoxarifado Central.
          </div>

          <div className="grid grid-cols-2 gap-12 text-center pt-6 max-w-2xl mx-auto">
            <div className="flex flex-col items-center">
              <div className="w-64 border-t-2 border-slate-800 mb-1.5"></div>
              <span className="text-[11px] font-black uppercase text-slate-900">Coordenação</span>
              <span className="text-[9px] text-slate-500">Responsável Técnico / Emissor</span>
              <span className="text-[9px] text-slate-400 mt-0.5">Data: ____/____/________</span>
            </div>

            <div className="flex flex-col items-center">
              <div className="w-64 border-t-2 border-slate-800 mb-1.5"></div>
              <span className="text-[11px] font-black uppercase text-slate-900">Diretoria Executiva / Financeiro</span>
              <span className="text-[9px] text-slate-500">Autorização de Pagamento / Compra</span>
              <span className="text-[9px] text-slate-400 mt-0.5">Data: ____/____/________</span>
            </div>
          </div>

        </div>
      )}
    </div>
  );
};

export default SolicitacaoCompras;