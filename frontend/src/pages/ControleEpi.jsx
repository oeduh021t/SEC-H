import { useEffect, useState, useCallback, useRef } from 'react';

export default function ControleEpi() {
  const [abaAtiva, setAbaAtiva] = useState('colaboradores'); // 'colaboradores' | 'catalogo'
  const [entregasItens, setEntregasItens] = useState([]);
  const [catalogo, setCatalogo] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filtros
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('todos'); // 'todos', 'pendente', 'em_dia', 'vencendo', 'vencido'
  const [filtroNivel, setFiltroNivel] = useState('todos');

  // Paginação (15 por página)
  const [paginaAtual, setPaginaAtual] = useState(1);
  const [itensPorPagina, setItensPorPagina] = useState(15);

  // Modal Nova Entrega Multi-Itens
  const [modalEntregaAberto, setModalEntregaAberto] = useState(false);
  const [usuarioId, setUsuarioId] = useState('');
  const [dataEntrega, setDataEntrega] = useState(new Date().toISOString().split('T')[0]);
  const [observacao, setObservacao] = useState('');
  const [arquivo, setArquivo] = useState(null);
  const [itensCarrinho, setItensCarrinho] = useState([]);
  const [enviando, setEnviando] = useState(false);

  // Formulário de adição de item dentro do Modal de Entrega
  const [modoItemAvulso, setModoItemAvulso] = useState(false);
  const [epiSelecionadoId, setEpiSelecionadoId] = useState('');
  const [descricaoAvulsa, setDescricaoAvulsa] = useState('');
  const [numeroCaItem, setNumeroCaItem] = useState('');
  const [quantidadeItem, setQuantidadeItem] = useState(1);
  const [motivoItem, setMotivoItem] = useState('Primeira Entrega');
  const [vidaUtilItem, setVidaUtilItem] = useState(180);

  // Canvas Nativo de Assinatura
  const canvasRef = useRef(null);
  const [desenhando, setDesenhando] = useState(false);
  const [temAssinatura, setTemAssinatura] = useState(false);

  // Modal Prontuário Individual (Histórico + Devolução + Impressão Ficha NR-6)
  const [prontuarioUser, setProntuarioUser] = useState(null);
  const [historicoProntuario, setHistoricoProntuario] = useState([]);
  const [loadingProntuario, setLoadingProntuario] = useState(false);

  // Modal Catálogo (Novo / Editar EPI)
  const [modalCatalogoAberto, setModalCatalogoAberto] = useState(false);
  const [epiEditandoId, setEpiEditandoId] = useState(null);
  const [formCatalogo, setFormCatalogo] = useState({
    nome: '',
    categoria: 'Proteção Visual',
    numero_ca: '',
    validade_ca: '',
    vida_util_dias: 180,
    estoque_atual: 0,
    estoque_minimo: 2
  });

  const API_URL = '/api';
  const BASE_URL = '';

  const obterUsuarioLogado = () => {
    try {
      const savedUser = localStorage.getItem('user');
      return savedUser ? JSON.parse(savedUser) : { nivel: '', id: null };
    } catch {
      return { nivel: '', id: null };
    }
  };

  const carregarDados = useCallback(async () => {
    setLoading(true);
    try {
      const headers = { 'x-usuario-nivel': obterUsuarioLogado().nivel };
      const [resEntregas, resCatalogo, resUsers] = await Promise.all([
        fetch(`${API_URL}/epis`, { headers }).then(r => r.json()),
        fetch(`${API_URL}/epis/catalogo`, { headers }).then(r => r.json()),
        fetch(`${API_URL}/usuarios`, { headers }).then(r => r.json())
      ]);

      setEntregasItens(Array.isArray(resEntregas) ? resEntregas : []);
      setCatalogo(Array.isArray(resCatalogo) ? resCatalogo : []);
      setUsuarios(Array.isArray(resUsers) ? resUsers : []);
    } catch (err) {
      console.error("Erro ao carregar dados de EPI:", err);
    } finally {
      setLoading(false);
    }
  }, [API_URL]);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  // Reseta para página 1 sempre que mudar busca, filtros ou quantidade por página
  useEffect(() => {
    setPaginaAtual(1);
  }, [busca, filtroStatus, filtroNivel, itensPorPagina]);

  // =========================================================================
  // FUNÇÕES DO CANVAS DE ASSINATURA NATIVO (MOUSE + TOUCH)
  // =========================================================================
  const obterCoordenadas = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height)
    };
  };

  const iniciarDesenho = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { x, y } = obterCoordenadas(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDesenhando(true);
  };

  const desenhar = (e) => {
    if (!desenhando) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { x, y } = obterCoordenadas(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setTemAssinatura(true);
  };

  const pararDesenho = () => {
    setDesenhando(false);
  };

  const limparAssinatura = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setTemAssinatura(false);
  };

  // =========================================================================
  // HANDLERS DO MODAL DE ENTREGA MULTI-ITENS
  // =========================================================================
  const handleAbrirModalEntrega = (preUsuarioId = '') => {
    setUsuarioId(preUsuarioId);
    setDataEntrega(new Date().toISOString().split('T')[0]);
    setObservacao('');
    setArquivo(null);
    setItensCarrinho([]);
    setModoItemAvulso(catalogo.length === 0);
    setEpiSelecionadoId('');
    setDescricaoAvulsa('');
    setNumeroCaItem('');
    setQuantidadeItem(1);
    setMotivoItem('Primeira Entrega');
    setVidaUtilItem(180);
    setTemAssinatura(false);
    setModalEntregaAberto(true);
  };

  const handleSelecionarEpiCatalogo = (id) => {
    setEpiSelecionadoId(id);
    const encontrado = catalogo.find(c => Number(c.id) === Number(id));
    if (encontrado) {
      setNumeroCaItem(encontrado.numero_ca);
      setVidaUtilItem(encontrado.vida_util_dias || 180);
    } else {
      setNumeroCaItem('');
      setVidaUtilItem(180);
    }
  };

  const handleAdicionarItemCarrinho = () => {
    if (!modoItemAvulso) {
      const epi = catalogo.find(c => Number(c.id) === Number(epiSelecionadoId));
      if (!epi) return alert("Selecione um EPI do catálogo.");
      if (Number(quantidadeItem) > Number(epi.estoque_atual)) {
        if (!window.confirm(`Estoque atual de "${epi.nome}" é ${epi.estoque_atual}. Deseja adicionar mesmo assim?`)) {
          return;
        }
      }
      setItensCarrinho(prev => [
        ...prev,
        {
          temp_id: Date.now() + Math.random(),
          epi_id: epi.id,
          nome_exibicao: epi.nome,
          descricao_avulsa: null,
          numero_ca: numeroCaItem || epi.numero_ca,
          quantidade: Number(quantidadeItem) || 1,
          motivo_entrega: motivoItem,
          vida_util_dias: Number(vidaUtilItem) || 180
        }
      ]);
      setEpiSelecionadoId('');
      setNumeroCaItem('');
      setQuantidadeItem(1);
    } else {
      if (!descricaoAvulsa.trim() || !numeroCaItem.trim()) {
        return alert("Informe a descrição e o número do C.A. do EPI avulso.");
      }
      setItensCarrinho(prev => [
        ...prev,
        {
          temp_id: Date.now() + Math.random(),
          epi_id: null,
          nome_exibicao: descricaoAvulsa.trim(),
          descricao_avulsa: descricaoAvulsa.trim(),
          numero_ca: numeroCaItem.trim(),
          quantidade: Number(quantidadeItem) || 1,
          motivo_entrega: motivoItem,
          vida_util_dias: Number(vidaUtilItem) || 180
        }
      ]);
      setDescricaoAvulsa('');
      setNumeroCaItem('');
      setQuantidadeItem(1);
    }
  };

  const handleRemoverItemCarrinho = (tempId) => {
    setItensCarrinho(prev => prev.filter(i => i.temp_id !== tempId));
  };

  const handleSalvarEntrega = async (e) => {
    e.preventDefault();
    if (!usuarioId) return alert("Selecione o colaborador.");
    if (itensCarrinho.length === 0) return alert("Adicione pelo menos 1 EPI à lista de entrega.");

    setEnviando(true);
    const userLogado = obterUsuarioLogado();
    const formData = new FormData();
    formData.append('usuario_id', usuarioId);
    if (userLogado.id) formData.append('responsavel_id', userLogado.id);
    formData.append('data_entrega', dataEntrega);
    formData.append('observacao', observacao);
    formData.append('itens', JSON.stringify(itensCarrinho));

    if (arquivo) {
      formData.append('termo_pdf', arquivo);
    }
    if (temAssinatura && canvasRef.current) {
      formData.append('assinatura_base64', canvasRef.current.toDataURL('image/png'));
    }

    try {
      const res = await fetch(`${API_URL}/epis`, {
        method: 'POST',
        headers: { 'x-usuario-nivel': userLogado.nivel },
        body: formData
      });

      if (res.ok) {
        alert("Entrega de EPIs registrada com sucesso! 🥽✅");
        setModalEntregaAberto(false);
        carregarDados();
      } else {
        const err = await res.json();
        alert(`Erro: ${err.error || 'Falha ao salvar.'}`);
      }
    } catch {
      alert("Erro ao conectar com o servidor.");
    } finally {
      setEnviando(false);
    }
  };

  // =========================================================================
  // PRONTUÁRIO INDIVIDUAL & DEVOLUÇÃO DE EPI
  // =========================================================================
  const handleAbrirProntuario = async (colaborador) => {
    setProntuarioUser(colaborador);
    setLoadingProntuario(true);
    try {
      const headers = { 'x-usuario-nivel': obterUsuarioLogado().nivel };
      const res = await fetch(`${API_URL}/epis/colaborador/${colaborador.usuario_id}`, { headers });
      const data = await res.json();
      setHistoricoProntuario(Array.isArray(data) ? data : []);
    } catch {
      setHistoricoProntuario([]);
    } finally {
      setLoadingProntuario(false);
    }
  };

  const handleDevolverItem = async (item) => {
    const acao = window.prompt(
      `Registrar baixa do EPI: "${item.epi_nome}"\nDigite o motivo (ex: Desgaste natural, Troca por novo, Desligamento):`,
      'Substituição por desgaste'
    );
    if (acao === null) return;

    const retornarEstoque = window.confirm("Este EPI está em condições de retornar ao estoque? (OK = Sim, Cancelar = Descartar)");

    try {
      const res = await fetch(`${API_URL}/epis/itens/${item.item_id}/devolver`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': obterUsuarioLogado().nivel
        },
        body: JSON.stringify({
          status_item: retornarEstoque ? 'Devolvido' : 'Descartado',
          motivo_devolucao: acao,
          retornar_estoque: retornarEstoque
        })
      });

      if (res.ok) {
        handleAbrirProntuario(prontuarioUser);
        carregarDados();
      }
    } catch {
      alert("Erro ao registrar devolução.");
    }
  };

  const handleExcluirEntrega = async (entregaId) => {
    if (!window.confirm("Deseja realmente excluir este lançamento completo?")) return;
    try {
      const res = await fetch(`${API_URL}/epis/${entregaId}`, {
        method: 'DELETE',
        headers: { 'x-usuario-nivel': obterUsuarioLogado().nivel }
      });
      if (res.ok) {
        if (prontuarioUser) handleAbrirProntuario(prontuarioUser);
        carregarDados();
      }
    } catch {
      alert("Erro ao excluir.");
    }
  };

  // =========================================================================
  // HANDLERS DO CATÁLOGO DE EPIs
  // =========================================================================
  const handleAbrirModalCatalogo = (epi = null) => {
    if (epi) {
      setEpiEditandoId(epi.id);
      setFormCatalogo({
        nome: epi.nome,
        categoria: epi.categoria || 'Geral',
        numero_ca: epi.numero_ca,
        validade_ca: epi.validade_ca ? epi.validade_ca.split('T')[0] : '',
        vida_util_dias: epi.vida_util_dias || 180,
        estoque_atual: epi.estoque_atual || 0,
        estoque_minimo: epi.estoque_minimo || 2
      });
    } else {
      setEpiEditandoId(null);
      setFormCatalogo({
        nome: '',
        categoria: 'Proteção Visual',
        numero_ca: '',
        validade_ca: '',
        vida_util_dias: 180,
        estoque_atual: 0,
        estoque_minimo: 2
      });
    }
    setModalCatalogoAberto(true);
  };

  const handleSalvarCatalogo = async (e) => {
    e.preventDefault();
    const url = epiEditandoId ? `${API_URL}/epis/catalogo/${epiEditandoId}` : `${API_URL}/epis/catalogo`;
    const method = epiEditandoId ? 'PUT' : 'POST';

    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': obterUsuarioLogado().nivel
        },
        body: JSON.stringify(formCatalogo)
      });
      if (res.ok) {
        setModalCatalogoAberto(false);
        carregarDados();
      } else {
        const err = await res.json();
        alert(err.error || "Erro ao salvar EPI no catálogo.");
      }
    } catch {
      alert("Erro de conexão.");
    }
  };

  // =========================================================================
  // CONSOLIDAÇÃO POR COLABORADOR (PARA A VISÃO PRINCIPAL)
  // =========================================================================
  const listaConsolidada = usuarios.map(u => {
    const todosItensUser = entregasItens.filter(i => Number(i.usuario_id) === Number(u.id));
    const itensEmUso = todosItensUser.filter(i => i.status_item === 'Em Uso');
    const temVencido = itensEmUso.some(i => i.dias_para_vencer !== null && Number(i.dias_para_vencer) < 0);
    const temVencendo = itensEmUso.some(i => i.dias_para_vencer !== null && Number(i.dias_para_vencer) >= 0 && Number(i.dias_para_vencer) <= 15);

    let situacao = 'pendente';
    if (itensEmUso.length > 0) {
      if (temVencido) situacao = 'vencido';
      else if (temVencendo) situacao = 'vencendo';
      else situacao = 'em_dia';
    } else if (todosItensUser.length > 0) {
      situacao = 'pendente';
    }

    return {
      usuario_id: u.id,
      usuario_nome: u.nome,
      usuario_login: u.login,
      usuario_nivel: u.nivel,
      itens_em_uso: itensEmUso,
      total_historico: todosItensUser.length,
      ultima_data: todosItensUser[0]?.data_entrega || null,
      situacao
    };
  });

  const dadosFiltrados = listaConsolidada.filter(item => {
    const termo = busca.toLowerCase();
    const matchBusca =
      item.usuario_nome?.toLowerCase().includes(termo) ||
      item.usuario_login?.toLowerCase().includes(termo) ||
      item.itens_em_uso.some(i =>
        i.epi_nome?.toLowerCase().includes(termo) ||
        i.numero_ca?.toLowerCase().includes(termo)
      );

    const matchStatus = filtroStatus === 'todos' ? true : item.situacao === filtroStatus;
    const matchNivel = filtroNivel === 'todos' ? true : item.usuario_nivel?.toLowerCase() === filtroNivel.toLowerCase();

    return matchBusca && matchStatus && matchNivel;
  });

  // Cálculo da Paginação
  const totalPaginas = Math.max(1, Math.ceil(dadosFiltrados.length / itensPorPagina));
  const paginaSegura = Math.min(paginaAtual, totalPaginas);
  const indiceInicio = (paginaSegura - 1) * itensPorPagina;
  const indiceFim = indiceInicio + itensPorPagina;
  const dadosPaginados = dadosFiltrados.slice(indiceInicio, indiceFim);

  const gerarNumerosPaginas = () => {
    const paginas = [];
    if (totalPaginas <= 7) {
      for (let i = 1; i <= totalPaginas; i++) paginas.push(i);
    } else {
      paginas.push(1);
      if (paginaSegura > 3) paginas.push('...');
      const inicio = Math.max(2, paginaSegura - 1);
      const fim = Math.min(totalPaginas - 1, paginaSegura + 1);
      for (let i = inicio; i <= fim; i++) paginas.push(i);
      if (paginaSegura < totalPaginas - 2) paginas.push('...');
      paginas.push(totalPaginas);
    }
    return paginas;
  };

  // Indicadores
  const totalGeral = usuarios.length;
  const totalEmDia = listaConsolidada.filter(i => i.situacao === 'em_dia').length;
  const totalAlertasVencimento = listaConsolidada.filter(i => i.situacao === 'vencido' || i.situacao === 'vencendo').length;
  const totalPendentes = listaConsolidada.filter(i => i.situacao === 'pendente').length;

  if (loading) return <div className="p-10 text-center font-bold text-slate-400">Carregando módulo NR-6 / EPIs...</div>;

  return (
    <div className="p-6 bg-slate-50 min-h-screen font-sans text-slate-800">
      
      {/* CSS DE IMPRESSÃO A4 */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; background: white !important; }
          .area-impressao-ativa, .area-impressao-ativa * { visibility: visible !important; }
          .area-impressao-ativa {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            background: white !important;
            box-shadow: none !important;
          }
          .hide-print { display: none !important; }
          @page { size: A4 portrait; margin: 12mm; }
        }
      `}</style>

      {/* HEADER PRINCIPAL */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 mb-6 flex flex-col lg:flex-row justify-between lg:items-center gap-4 hide-print">
        <div>
          <h1 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <span className="bg-emerald-500 p-2 rounded-xl text-white text-sm">🥽</span> GESTÃO DE EPIs & CONFORMIDADE NR-6
          </h1>
          <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-wider">
            Controle de C.A., Vida Útil, Estoque e Termos de Responsabilidade
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {/* SELETOR DE ABAS */}
          <div className="bg-slate-100 p-1 rounded-xl flex gap-1 mr-2">
            <button
              onClick={() => setAbaAtiva('colaboradores')}
              className={`px-4 py-2 rounded-lg text-xs font-black uppercase transition-all ${
                abaAtiva === 'colaboradores' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              👷 Colaboradores
            </button>
            <button
              onClick={() => setAbaAtiva('catalogo')}
              className={`px-4 py-2 rounded-lg text-xs font-black uppercase transition-all ${
                abaAtiva === 'catalogo' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              📦 Catálogo & Estoque ({catalogo.length})
            </button>
          </div>

          {abaAtiva === 'colaboradores' ? (
            <>
              <button
                onClick={() => window.print()}
                className="bg-slate-800 hover:bg-slate-700 text-white px-4 py-2.5 rounded-xl font-black shadow-md transition-all text-xs uppercase tracking-wider flex items-center gap-2"
              >
                🖨️ Imprimir Relação
              </button>
              <button
                onClick={() => handleAbrirModalEntrega('')}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-black shadow-lg shadow-emerald-100 transition-all text-xs uppercase"
              >
                + Nova Entrega
              </button>
            </>
          ) : (
            <button
              onClick={() => handleAbrirModalCatalogo(null)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-black shadow-lg shadow-emerald-100 transition-all text-xs uppercase"
            >
              + Cadastrar EPI no Catálogo
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* ABA 1: CONTROLE POR COLABORADOR                                       */}
      {/* ===================================================================== */}
      {abaAtiva === 'colaboradores' && (
        <>
          {/* FILTROS */}
          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 hide-print">
            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Buscar Colaborador ou EPI / C.A.</label>
              <input
                type="text"
                placeholder="🔍 Nome, login, bota, óculos, C.A..."
                className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold outline-none bg-slate-50 focus:border-emerald-500 text-black"
                value={busca}
                onChange={e => setBusca(e.target.value)}
              />
            </div>

            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Situação NR-6</label>
              <select
                value={filtroStatus}
                onChange={e => setFiltroStatus(e.target.value)}
                className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold outline-none bg-slate-50 focus:border-emerald-500 text-slate-700 cursor-pointer"
              >
                <option value="todos">⭐ Todos os Colaboradores</option>
                <option value="em_dia">🟢 Em Dia (EPIs Vigentes)</option>
                <option value="vencendo">🟡 Vencendo em até 15 dias</option>
                <option value="vencido">🔴 Com EPI Vencido (Troca Obrigatória)</option>
                <option value="pendente">⚪ Sem EPI Ativo / Pendente</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Perfil de Acesso</label>
              <select
                value={filtroNivel}
                onChange={e => setFiltroNivel(e.target.value)}
                className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold outline-none bg-slate-50 focus:border-emerald-500 text-slate-700 cursor-pointer"
              >
                <option value="todos">⭐ Todos os Perfis</option>
                <option value="tecnico">🔧 Técnicos</option>
                <option value="coordenador">📋 Coordenadores</option>
                <option value="usuario">👤 Usuários de Setor</option>
                <option value="admin">🛡️ Administradores</option>
              </select>
            </div>
          </div>

          {/* CARDS DE INDICADORES */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6 hide-print">
            <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Total Equipe</span>
              <span className="text-2xl font-black text-slate-800">{totalGeral}</span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Conformidade OK</span>
              <span className="text-2xl font-black text-emerald-600">{totalEmDia}</span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Troca / Vencimento</span>
              <span className="text-2xl font-black text-rose-600">{totalAlertasVencimento}</span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Pendentes de EPI</span>
              <span className="text-2xl font-black text-amber-600">{totalPendentes}</span>
            </div>
          </div>

          {/* TABELA GERAL (Imprimível se Prontuário não estiver aberto) */}
          <div className={!prontuarioUser ? 'area-impressao-ativa' : 'hide-print'}>
            <div className="hidden print:block bg-white p-4 border-b-2 border-slate-900 mb-6">
              <div className="flex justify-between items-center">
                <div>
                  <h1 className="text-lg font-black uppercase text-slate-900">CLÍNICA MATERNO INFANTIL DOMINGOS LOURENÇO</h1>
                  <p className="text-xs font-bold text-slate-600 uppercase">Engenharia Clínica & SESMT — Relatório Geral de EPIs em Uso (NR-6)</p>
                </div>
                <div className="text-right text-[10px] font-mono text-slate-500">
                  <div>Emissão: {new Date().toLocaleDateString('pt-BR')}</div>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden print:border-none print:shadow-none">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50/80 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100 print:text-slate-700">
                  <tr>
                    <th className="p-4">Colaborador</th>
                    <th className="p-4">EPIs Ativos em Uso (C.A. & Validade)</th>
                    <th className="p-4 text-center">Situação NR-6</th>
                    <th className="p-4 text-center hide-print">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs font-medium">
                  {dadosPaginados.length === 0 ? (
                    <tr>
                      <td colSpan="4" className="text-center py-10 text-xs font-bold text-slate-400 italic">
                        Nenhum colaborador localizado com os filtros atuais.
                      </td>
                    </tr>
                  ) : (
                    dadosPaginados.map(item => (
                      <tr key={item.usuario_id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="p-4 align-top">
                          <div className="font-black text-slate-800 uppercase">{item.usuario_nome}</div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {item.usuario_login} • <span className="uppercase font-bold">{item.usuario_nivel}</span>
                          </div>
                        </td>

                        <td className="p-4 align-top">
                          {item.itens_em_uso.length === 0 ? (
                            <span className="text-slate-300 italic text-[11px]">Nenhum EPI ativo registrado</span>
                          ) : (
                            <div className="space-y-1.5">
                              {item.itens_em_uso.map(epi => {
                                const vencido = epi.dias_para_vencer !== null && Number(epi.dias_para_vencer) < 0;
                                const vencendo = epi.dias_para_vencer !== null && Number(epi.dias_para_vencer) >= 0 && Number(epi.dias_para_vencer) <= 15;
                                return (
                                  <div key={epi.item_id} className="flex flex-wrap items-center gap-2 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                                    <span className="font-bold text-slate-700">
                                      {epi.quantidade}x {epi.epi_nome}
                                    </span>
                                    <span className="font-mono text-[10px] bg-white px-1.5 py-0.5 rounded border text-slate-500">
                                      C.A. {epi.numero_ca}
                                    </span>
                                    {epi.data_vencimento_uso && (
                                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                        vencido ? 'bg-rose-100 text-rose-700' : vencendo ? 'bg-amber-100 text-amber-700' : 'text-slate-400'
                                      }`}>
                                        Troca: {new Date(epi.data_vencimento_uso).toLocaleDateString('pt-BR')}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>

                        <td className="p-4 text-center align-top">
                          {item.situacao === 'em_dia' && (
                            <span className="px-3 py-1 bg-emerald-100 text-emerald-700 rounded-xl text-[10px] font-black uppercase">
                              ✓ Em Dia
                            </span>
                          )}
                          {item.situacao === 'vencendo' && (
                            <span className="px-3 py-1 bg-amber-100 text-amber-700 rounded-xl text-[10px] font-black uppercase">
                              ⏳ Troca Próxima
                            </span>
                          )}
                          {item.situacao === 'vencido' && (
                            <span className="px-3 py-1 bg-rose-100 text-rose-700 rounded-xl text-[10px] font-black uppercase">
                              🚨 EPI Vencido
                            </span>
                          )}
                          {item.situacao === 'pendente' && (
                            <span className="px-3 py-1 bg-slate-100 text-slate-500 rounded-xl text-[10px] font-black uppercase">
                              ⚠️ Pendente
                            </span>
                          )}
                        </td>

                        <td className="p-4 text-center align-top hide-print">
                          <div className="flex justify-center gap-1.5">
                            <button
                              onClick={() => handleAbrirModalEntrega(item.usuario_id)}
                              className="px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white border border-emerald-200 rounded-xl font-black text-[10px] uppercase transition-all"
                            >
                              + Entregar
                            </button>
                            <button
                              onClick={() => handleAbrirProntuario(item)}
                              className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white border border-blue-200 rounded-xl font-black text-[10px] uppercase transition-all"
                            >
                              📜 Prontuário ({item.total_historico})
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              {/* RODAPÉ DE PAGINAÇÃO */}
              {dadosFiltrados.length > 0 && (
                <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-4 hide-print">
                  <div className="flex items-center gap-3 text-xs font-bold text-slate-500">
                    <span>
                      Mostrando <strong className="text-slate-800">{indiceInicio + 1}</strong> a{' '}
                      <strong className="text-slate-800">{Math.min(indiceFim, dadosFiltrados.length)}</strong> de{' '}
                      <strong className="text-slate-800">{dadosFiltrados.length}</strong> colaboradores
                    </span>

                    <select
                      value={itensPorPagina}
                      onChange={e => setItensPorPagina(Number(e.target.value))}
                      className="p-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 font-bold text-[11px] outline-none cursor-pointer"
                    >
                      <option value={15}>15 / pág</option>
                      <option value={30}>30 / pág</option>
                      <option value={50}>50 / pág</option>
                      <option value={100}>100 / pág</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={paginaSegura === 1}
                      onClick={() => setPaginaAtual(p => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-xl text-xs font-black border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-all"
                    >
                      ‹ Anterior
                    </button>

                    {gerarNumerosPaginas().map((pag, idx) =>
                      pag === '...' ? (
                        <span key={`dots-${idx}`} className="px-2 text-xs font-bold text-slate-400">
                          ...
                        </span>
                      ) : (
                        <button
                          key={pag}
                          type="button"
                          onClick={() => setPaginaAtual(pag)}
                          className={`w-8 h-8 rounded-xl text-xs font-black transition-all ${
                            paginaSegura === pag
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {pag}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      disabled={paginaSegura === totalPaginas}
                      onClick={() => setPaginaAtual(p => Math.min(totalPaginas, p + 1))}
                      className="px-3 py-1.5 rounded-xl text-xs font-black border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-all"
                    >
                      Próxima ›
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* ABA 2: CATÁLOGO & ESTOQUE DE EPIs                                     */}
      {/* ===================================================================== */}
      {abaAtiva === 'catalogo' && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50/80 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
              <tr>
                <th className="p-4">Equipamento (EPI)</th>
                <th className="p-4">Categoria</th>
                <th className="p-4">Nº C.A. / Validade MTE</th>
                <th className="p-4 text-center">Vida Útil Padrão</th>
                <th className="p-4 text-center">Estoque Atual</th>
                <th className="p-4 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs font-medium">
              {catalogo.length === 0 ? (
                <tr>
                  <td colSpan="6" className="text-center py-10 text-xs font-bold text-slate-400 italic">
                    Nenhum EPI cadastrado no catálogo ainda. Clique em "+ Cadastrar EPI no Catálogo".
                  </td>
                </tr>
              ) : (
                catalogo.map(epi => {
                  const estoqueBaixo = Number(epi.estoque_atual) <= Number(epi.estoque_minimo);
                  const caVencido = epi.validade_ca && new Date(epi.validade_ca) < new Date();
                  return (
                    <tr key={epi.id} className="hover:bg-slate-50/50">
                      <td className="p-4 font-black text-slate-800">{epi.nome}</td>
                      <td className="p-4">
                        <span className="px-2.5 py-1 bg-slate-100 text-slate-600 rounded-lg text-[10px] font-bold uppercase">
                          {epi.categoria}
                        </span>
                      </td>
                      <td className="p-4 font-mono">
                        <div className="font-bold text-slate-700">C.A.: {epi.numero_ca}</div>
                        {epi.validade_ca && (
                          <div className={`text-[10px] ${caVencido ? 'text-rose-600 font-bold' : 'text-slate-400'}`}>
                            Validade C.A.: {new Date(epi.validade_ca).toLocaleDateString('pt-BR')} {caVencido && '(VENCIDO)'}
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-center font-bold text-slate-600">{epi.vida_util_dias} dias</td>
                      <td className="p-4 text-center">
                        <span className={`px-3 py-1 rounded-xl text-[11px] font-black ${
                          estoqueBaixo ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {epi.estoque_atual} un. {estoqueBaixo && '⚠️'}
                        </span>
                      </td>
                      <td className="p-4 text-center">
                        <button
                          onClick={() => handleAbrirModalCatalogo(epi)}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-800 hover:text-white rounded-xl font-black text-[10px] uppercase transition-all"
                        >
                          ✏️ Editar / Repor
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: NOVA ENTREGA MULTI-ITENS + ASSINATURA DIGITAL                */}
      {/* ===================================================================== */}
      {modalEntregaAberto && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto hide-print">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden my-8">
            <div className="bg-emerald-600 p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center">
              <span>🥽 Registrar Entrega de EPIs (Termo NR-6)</span>
              <button onClick={() => setModalEntregaAberto(false)}>✕</button>
            </div>

            <form onSubmit={handleSalvarEntrega} className="p-6 space-y-5 max-h-[85vh] overflow-y-auto">
              {/* DADOS DO COLABORADOR E DATA */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Colaborador *</label>
                  <select
                    required
                    value={usuarioId}
                    onChange={e => setUsuarioId(e.target.value)}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-black outline-none focus:border-emerald-500"
                  >
                    <option value="">Selecione o Colaborador...</option>
                    {usuarios.map(u => (
                      <option key={u.id} value={u.id}>{u.nome} ({u.login})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Data da Entrega *</label>
                  <input
                    type="date"
                    required
                    value={dataEntrega}
                    onChange={e => setDataEntrega(e.target.value)}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-black outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* BLOCO PARA ADICIONAR EPIs AO KIT */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-[11px] font-black uppercase text-slate-700">1. Adicionar EPIs à Entrega</span>
                  <button
                    type="button"
                    onClick={() => setModoItemAvulso(!modoItemAvulso)}
                    className="text-[10px] font-black text-blue-600 hover:underline uppercase"
                  >
                    {modoItemAvulso ? '📦 Selecionar do Catálogo' : '✍️ Digitar EPI Avulso'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-5">
                    <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Equipamento</label>
                    {!modoItemAvulso ? (
                      <select
                        value={epiSelecionadoId}
                        onChange={e => handleSelecionarEpiCatalogo(e.target.value)}
                        className="w-full p-2 border rounded-xl text-xs font-bold bg-white text-black"
                      >
                        <option value="">Escolha no catálogo...</option>
                        {catalogo.map(c => (
                          <option key={c.id} value={c.id}>
                            {c.nome} (Est: {c.estoque_atual})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        placeholder="Ex: Luva Nitrílica..."
                        value={descricaoAvulsa}
                        onChange={e => setDescricaoAvulsa(e.target.value)}
                        className="w-full p-2 border rounded-xl text-xs font-bold bg-white text-black"
                      />
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Nº C.A.</label>
                    <input
                      type="text"
                      placeholder="12345"
                      value={numeroCaItem}
                      onChange={e => setNumeroCaItem(e.target.value)}
                      className="w-full p-2 border rounded-xl text-xs font-bold bg-white text-black"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Qtd</label>
                    <input
                      type="number"
                      min="1"
                      value={quantidadeItem}
                      onChange={e => setQuantidadeItem(e.target.value)}
                      className="w-full p-2 border rounded-xl text-xs font-bold bg-white text-black"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Troca (Dias)</label>
                    <input
                      type="number"
                      min="1"
                      value={vidaUtilItem}
                      onChange={e => setVidaUtilItem(e.target.value)}
                      className="w-full p-2 border rounded-xl text-xs font-bold bg-white text-black"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 items-end">
                  <div className="flex-1 w-full">
                    <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">Motivo do Fornecimento (NR-6)</label>
                    <select
                      value={motivoItem}
                      onChange={e => setMotivoItem(e.target.value)}
                      className="w-full p-2 border rounded-xl text-xs font-bold bg-white text-black"
                    >
                      <option value="Primeira Entrega">🟢 Primeira Entrega</option>
                      <option value="Substituição por Desgaste">🔄 Substituição por Desgaste</option>
                      <option value="Danos em Serviço">⚠️ Danos em Serviço</option>
                      <option value="Extravio">🚨 Extravio / Perda</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleAdicionarItemCarrinho}
                    className="w-full sm:w-auto px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-black text-xs uppercase"
                  >
                    + Incluir Item
                  </button>
                </div>

                {/* LISTA DE ITENS INCLUÍDOS NA ENTREGA */}
                {itensCarrinho.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-3">
                    {itensCarrinho.map(it => (
                      <div key={it.temp_id} className="flex justify-between items-center bg-white p-2.5 rounded-xl border border-slate-200 text-xs">
                        <div>
                          <span className="font-black text-slate-800">{it.quantidade}x {it.nome_exibicao}</span>
                          <span className="ml-2 font-mono text-[10px] text-slate-500">C.A.: {it.numero_ca}</span>
                          <span className="ml-2 text-[10px] text-blue-600 font-bold">({it.motivo_entrega} • {it.vida_util_dias}d)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoverItemCarrinho(it.temp_id)}
                          className="text-rose-500 hover:text-rose-700 font-black px-2"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ASSINATURA DIGITAL NA TELA OU ANEXO PDF */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-[10px] font-black text-slate-400 uppercase">Assinatura Digital do Colaborador</label>
                    <button type="button" onClick={limparAssinatura} className="text-[10px] font-bold text-rose-500 hover:underline">
                      Limpar
                    </button>
                  </div>
                  <canvas
                    ref={canvasRef}
                    width={400}
                    height={130}
                    onMouseDown={iniciarDesenho}
                    onMouseMove={desenhar}
                    onMouseUp={pararDesenho}
                    onMouseLeave={pararDesenho}
                    onTouchStart={iniciarDesenho}
                    onTouchMove={desenhar}
                    onTouchEnd={pararDesenho}
                    className="w-full h-28 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 cursor-crosshair touch-none"
                  />
                  <span className="text-[9px] text-slate-400 block mt-1">Assine com o mouse ou dedo no quadro acima.</span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Ou Anexar Termo Assinado (PDF/Foto)</label>
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      onChange={e => setArquivo(e.target.files[0])}
                      className="w-full p-2 border-2 border-dashed border-slate-200 rounded-xl text-xs font-bold text-slate-500 bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Observações Gerais</label>
                    <input
                      type="text"
                      placeholder="Opcional..."
                      value={observacao}
                      onChange={e => setObservacao(e.target.value)}
                      className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-medium bg-slate-50 text-black"
                    />
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalEntregaAberto(false)}
                  className="flex-1 bg-slate-100 py-3 rounded-xl font-black text-xs uppercase text-slate-500"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="flex-[2] bg-emerald-600 hover:bg-emerald-700 text-white py-3 rounded-xl font-black text-xs uppercase shadow-lg shadow-emerald-100 transition-all"
                >
                  {enviando ? 'Registrando...' : 'Confirmar Entrega & Baixar Estoque'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: PRONTUÁRIO INDIVIDUAL & FICHA NR-6 IMPRIMÍVEL                */}
      {/* ===================================================================== */}
      {prontuarioUser && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden my-8 area-impressao-ativa">
            
            {/* BARRA SUPERIOR DO MODAL (SOME NA IMPRESSÃO) */}
            <div className="bg-slate-800 p-5 text-white flex justify-between items-center hide-print">
              <div>
                <h2 className="text-sm font-black uppercase tracking-wider">📜 Prontuário Individual de EPI — {prontuarioUser.usuario_nome}</h2>
                <p className="text-[10px] text-slate-400 uppercase">Histórico de entregas, devoluções e termo NR-6 para auditoria</p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => window.print()}
                  className="bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 rounded-xl font-black text-xs uppercase"
                >
                  🖨️ Imprimir Ficha NR-6
                </button>
                <button
                  onClick={() => setProntuarioUser(null)}
                  className="bg-slate-700 hover:bg-slate-600 px-3 py-2 rounded-xl font-black text-xs"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="p-6 max-h-[82vh] overflow-y-auto print:max-h-none print:overflow-visible">
              {/* CABEÇALHO OFICIAL PARA IMPRESSÃO DA FICHA NR-6 */}
              <div className="border-2 border-slate-800 p-4 rounded-xl mb-5">
                <div className="flex justify-between items-start border-b border-slate-300 pb-3 mb-3">
                  <div>
                    <h1 className="text-base font-black uppercase text-slate-900">CLÍNICA MATERNO INFANTIL DOMINGOS LOURENÇO</h1>
                    <p className="text-[11px] font-bold text-slate-600 uppercase">Ficha Individual de Controle e Fornecimento de EPI (NR-6)</p>
                  </div>
                  <div className="text-right text-[10px] font-mono text-slate-600">
                    <div>Data Emissão: {new Date().toLocaleDateString('pt-BR')}</div>
                    <div>Matrícula/Login: {prontuarioUser.usuario_login}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs mb-3">
                  <div><strong>Colaborador:</strong> {prontuarioUser.usuario_nome}</div>
                  <div><strong>Função / Perfil:</strong> <span className="uppercase">{prontuarioUser.usuario_nivel}</span></div>
                </div>

                <p className="text-[10px] text-slate-600 leading-relaxed bg-slate-50 p-2.5 rounded border border-slate-200 text-justify">
                  <strong>TERMO DE RESPONSABILIDADE (NR-6):</strong> Declaro ter recebido gratuitamente os Equipamentos de Proteção Individual (EPIs) abaixo relacionados, em perfeitas condições de uso, bem como orientações quanto ao seu uso correto, guarda, higienização e conservação, comprometendo-me a utilizá-los durante toda a jornada de trabalho e comunicar imediatamente qualquer alteração que os torne impróprios para uso.
                </p>
              </div>

              {/* TABELA DE HISTÓRICO DO COLABORADOR */}
              {loadingProntuario ? (
                <div className="text-center py-8 text-xs font-bold text-slate-400">Carregando histórico...</div>
              ) : historicoProntuario.length === 0 ? (
                <div className="text-center py-8 text-xs font-bold text-slate-400">Nenhuma entrega registrada para este colaborador.</div>
              ) : (
                <table className="w-full text-left border-collapse border border-slate-300 text-xs">
                  <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-700">
                    <tr>
                      <th className="p-2.5 border border-slate-300">Data</th>
                      <th className="p-2.5 border border-slate-300">Qtd / Descrição do EPI</th>
                      <th className="p-2.5 border border-slate-300">Nº C.A.</th>
                      <th className="p-2.5 border border-slate-300">Motivo</th>
                      <th className="p-2.5 border border-slate-300">Status / Devolução</th>
                      <th className="p-2.5 border border-slate-300 text-center">Comprovante / Assinatura</th>
                      <th className="p-2.5 border border-slate-300 text-center hide-print">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historicoProntuario.map(h => (
                      <tr key={h.item_id}>
                        <td className="p-2.5 border border-slate-300 font-mono whitespace-nowrap">
                          {new Date(h.data_entrega).toLocaleDateString('pt-BR')}
                        </td>
                        <td className="p-2.5 border border-slate-300 font-bold">
                          {h.quantidade}x {h.epi_nome}
                        </td>
                        <td className="p-2.5 border border-slate-300 font-mono">{h.numero_ca}</td>
                        <td className="p-2.5 border border-slate-300 text-[11px]">{h.motivo_entrega}</td>
                        <td className="p-2.5 border border-slate-300 text-[11px]">
                          {h.status_item === 'Em Uso' ? (
                            <span className="font-bold text-emerald-700">Em Uso</span>
                          ) : (
                            <div>
                              <span className="font-bold text-slate-600">{h.status_item}</span>
                              {h.data_devolucao && (
                                <span className="block text-[10px] text-slate-500">
                                  Em {new Date(h.data_devolucao).toLocaleDateString('pt-BR')}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 border border-slate-300 text-center">
                          {h.assinatura_base64 ? (
                            <img src={h.assinatura_base64} alt="Assinatura" className="h-10 mx-auto object-contain" />
                          ) : h.url_termo ? (
                            <a
                              href={`${BASE_URL}${h.url_termo}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] font-bold text-blue-600 underline"
                            >
                              Termo Anexado
                            </a>
                          ) : (
                            <span className="text-[10px] text-slate-400">_____________________</span>
                          )}
                        </td>
                        <td className="p-2.5 border border-slate-300 text-center hide-print">
                          <div className="flex justify-center gap-1">
                            {h.status_item === 'Em Uso' && (
                              <button
                                onClick={() => handleDevolverItem(h)}
                                className="px-2 py-1 bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white border border-amber-200 rounded text-[10px] font-black uppercase"
                                title="Registrar devolução ou baixa"
                              >
                                Devolver
                              </button>
                            )}
                            <button
                              onClick={() => handleExcluirEntrega(h.entrega_id)}
                              className="px-2 py-1 bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white rounded text-[10px] font-black"
                              title="Excluir lançamento"
                            >
                              🗑️
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* CAMPO DE ASSINATURA GERAL PARA IMPRESSÃO EM PAPEL */}
              <div className="hidden print:grid grid-cols-2 gap-12 mt-14 pt-6 text-center text-xs">
                <div>
                  <div className="border-t border-slate-800 pt-1 font-bold uppercase">{prontuarioUser.usuario_nome}</div>
                  <div className="text-[10px] text-slate-500">Assinatura do Colaborador</div>
                </div>
                <div>
                  <div className="border-t border-slate-800 pt-1 font-bold uppercase">Engenharia Clínica / SESMT</div>
                  <div className="text-[10px] text-slate-500">Responsável pela Entrega</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: CADASTRAR / EDITAR EPI NO CATÁLOGO                           */}
      {/* ===================================================================== */}
      {modalCatalogoAberto && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 hide-print">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-slate-800 p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center">
              <span>📦 {epiEditandoId ? 'Editar EPI no Catálogo' : 'Novo EPI no Catálogo'}</span>
              <button onClick={() => setModalCatalogoAberto(false)}>✕</button>
            </div>

            <form onSubmit={handleSalvarCatalogo} className="p-6 space-y-4">
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Nome do EPI *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Bota de Segurança Isolante Elétrica"
                  value={formCatalogo.nome}
                  onChange={e => setFormCatalogo({ ...formCatalogo, nome: e.target.value })}
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-black"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Categoria</label>
                  <select
                    value={formCatalogo.categoria}
                    onChange={e => setFormCatalogo({ ...formCatalogo, categoria: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-black"
                  >
                    <option value="Proteção Visual">Proteção Visual</option>
                    <option value="Calçados">Calçados</option>
                    <option value="Luvas / Mãos">Luvas / Mãos</option>
                    <option value="Proteção Auditiva">Proteção Auditiva</option>
                    <option value="Proteção Respiratória">Proteção Respiratória</option>
                    <option value="Trabalho em Altura">Trabalho em Altura</option>
                    <option value="Geral">Geral</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Número do C.A. *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: 38452"
                    value={formCatalogo.numero_ca}
                    onChange={e => setFormCatalogo({ ...formCatalogo, numero_ca: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-black"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Validade do C.A. (MTE)</label>
                  <input
                    type="date"
                    value={formCatalogo.validade_ca}
                    onChange={e => setFormCatalogo({ ...formCatalogo, validade_ca: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-black"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Vida Útil Padrão (Dias)</label>
                  <input
                    type="number"
                    min="1"
                    value={formCatalogo.vida_util_dias}
                    onChange={e => setFormCatalogo({ ...formCatalogo, vida_util_dias: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-black"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Estoque Atual</label>
                  <input
                    type="number"
                    min="0"
                    value={formCatalogo.estoque_atual}
                    onChange={e => setFormCatalogo({ ...formCatalogo, estoque_atual: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-black"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Estoque Mínimo (Alerta)</label>
                  <input
                    type="number"
                    min="0"
                    value={formCatalogo.estoque_minimo}
                    onChange={e => setFormCatalogo({ ...formCatalogo, estoque_minimo: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-black"
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalCatalogoAberto(false)}
                  className="flex-1 bg-slate-100 py-3 rounded-xl font-black text-xs uppercase text-slate-500"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-[2] bg-emerald-600 hover:bg-emerald-700 text-white py-3 rounded-xl font-black text-xs uppercase shadow-lg"
                >
                  Salvar no Catálogo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}