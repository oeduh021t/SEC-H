import { useEffect, useState } from "react";

export function GestaoEstoque() {
  const [itens, setItens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState("");
  const [exportando, setExportando] = useState(false);

  // Formulário Principal (Cadastro/Edição)
  const [itemIdEditando, setItemIdEditando] = useState(null);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [referencia, setReferencia] = useState("");
  const [quantidade, setQuantidade] = useState(0);
  const [valorUnitario, setValorUnitario] = useState(0.0);
  const [estoqueMinimo, setEstoqueMinimo] = useState(5);
  const [numNota, setNumNota] = useState("");
  const [localEstoqueId, setLocalEstoqueId] = useState("");
  const [locaisEstoque, setLocaisEstoque] = useState([]);

  // Filtros e Ordenação
  const [filtroLocalId, setFiltroLocalId] = useState("todos");
  const [filtroApenasCriticos, setFiltroApenasCriticos] = useState(false);
  const [ordenarPor, setOrdenarPor] = useState("nome"); // 'nome' | 'criticos' | 'valor'

  // Paginação Padronizada
  const [paginaAtual, setPaginaAtual] = useState(1);
  const [itensPorPagina, setItensPorPagina] = useState(15);

  // Modais de Histórico (Entradas e Saídas)
  const [modalHistoricoItem, setModalHistoricoItem] = useState(null);
  const [abaHistorico, setAbaHistorico] = useState("entradas");
  const [historicoEntradas, setHistoricoEntradas] = useState([]);
  const [historicoSaidas, setHistoricoSaidas] = useState([]);
  const [loadingHistorico, setLoadingHistorico] = useState(false);

  // Modal de Entrada Rápida
  const [modalEntradaRapida, setModalEntradaRapida] = useState(null);
  const [qtdEntradaRapida, setQtdEntradaRapida] = useState(1);
  const [valorEntradaRapida, setValorEntradaRapida] = useState(0.0);
  const [notaEntradaRapida, setNotaEntradaRapida] = useState("");
  const [salvandoEntradaRapida, setSalvandoEntradaRapida] = useState(false);

  // Modal de Ajuste / Balanço Físico
  const [modalAjuste, setModalAjuste] = useState(null);
  const [novaQtdAjuste, setNovaQtdAjuste] = useState(0);
  const [motivoAjuste, setMotivoAjuste] = useState("");
  const [salvandoAjuste, setSalvandoAjuste] = useState(false);

  // Modal de Etiqueta QR (com controle de área de impressão)
  const [modalEtiqueta, setModalEtiqueta] = useState(null);

  const API_URL = "/api";

  const obterNivelUsuario = () => {
    const userLogado = localStorage.getItem("user");
    if (!userLogado) return "ADMIN";
    try {
      const parsed = JSON.parse(userLogado);
      return parsed.nivel || "ADMIN";
    } catch {
      return "ADMIN";
    }
  };

  const carregarEstoque = async () => {
    setLoading(true);
    try {
      const nivelUsuario = obterNivelUsuario();
      const headersComNivel = {
        "Content-Type": "application/json",
        "x-usuario-nivel": nivelUsuario,
      };

      const [resEstoque, resLocais] = await Promise.all([
        fetch(`${API_URL}/estoque`, { method: "GET", headers: headersComNivel }),
        fetch(`${API_URL}/locais-estoque`, { method: "GET", headers: headersComNivel }),
      ]);

      const dataEstoque = await resEstoque.json();
      const dataLocais = await resLocais.json();

      setItens(Array.isArray(dataEstoque) ? dataEstoque : []);
      setLocaisEstoque(Array.isArray(dataLocais) ? dataLocais : []);
    } catch (err) {
      console.error("Erro ao carregar almoxarifado:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarEstoque();
  }, []);

  useEffect(() => {
    setPaginaAtual(1);
  }, [busca, filtroLocalId, filtroApenasCriticos, ordenarPor, itensPorPagina]);

  const handleSalvarItem = async (e) => {
    e.preventDefault();
    if (!nome) return;

    const nivelUsuario = obterNivelUsuario();

    const payload = {
      nome: nome.trim(),
      descricao: descricao ? descricao.trim() : null,
      quantidade: Number(quantidade),
      valor_unitario: Number(valorUnitario),
      estoque_minimo: Number(estoqueMinimo || 0),
      num_nota: numNota,
      referencia: referencia ? referencia.trim() : null,
      local_estoque_id: localEstoqueId ? Number(localEstoqueId) : null,
    };

    try {
      const url = itemIdEditando ? `${API_URL}/estoque/${itemIdEditando}` : `${API_URL}/estoque`;
      const metodo = itemIdEditando ? "PUT" : "POST";

      const res = await fetch(url, {
        method: metodo,
        headers: {
          "Content-Type": "application/json",
          "x-usuario-nivel": nivelUsuario,
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        alert(itemIdEditando ? "Insumo atualizado com sucesso! ✏️" : "Item cadastrado no estoque! 📦");
        limparFormulario();
        carregarEstoque();
      } else {
        alert("Erro ao salvar o item.");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAbrirEntradaRapida = (item) => {
    setModalEntradaRapida(item);
    setQtdEntradaRapida(1);
    setValorEntradaRapida(Number(item.valor_unitario || 0));
    setNotaEntradaRapida("");
  };

  const handleSalvarEntradaRapida = async (e) => {
    e.preventDefault();
    if (!modalEntradaRapida || qtdEntradaRapida <= 0 || salvandoEntradaRapida) return;

    setSalvandoEntradaRapida(true);
    try {
      const res = await fetch(`${API_URL}/estoque/${modalEntradaRapida.id}/entrada-rapida`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-usuario-nivel": obterNivelUsuario(),
        },
        body: JSON.stringify({
          quantidade_adicionada: Number(qtdEntradaRapida),
          novo_valor_unitario: Number(valorEntradaRapida),
          num_nota: notaEntradaRapida,
        }),
      });

      if (res.ok) {
        alert(`+${qtdEntradaRapida} un. adicionadas ao saldo de "${modalEntradaRapida.nome}"! 📦✅`);
        setModalEntradaRapida(null);
        carregarEstoque();
      } else {
        alert("Erro ao dar entrada rápida.");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSalvandoEntradaRapida(false);
    }
  };

  const handleAbrirAjuste = (item) => {
    setModalAjuste(item);
    setNovaQtdAjuste(Number(item.quantidade || 0));
    setMotivoAjuste("");
  };

  const handleSalvarAjuste = async (e) => {
    e.preventDefault();
    if (!modalAjuste || salvandoAjuste) return;

    setSalvandoAjuste(true);
    try {
      const res = await fetch(`${API_URL}/estoque/${modalAjuste.id}/ajuste-inventario`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-usuario-nivel": obterNivelUsuario(),
        },
        body: JSON.stringify({
          nova_quantidade: Number(novaQtdAjuste),
          motivo: motivoAjuste.trim() || "Acerto de contagem física",
        }),
      });

      const data = await res.json();
      if (res.ok) {
        alert(data.message);
        setModalAjuste(null);
        carregarEstoque();
      } else {
        alert(data.error || "Erro ao ajustar inventário.");
      }
    } catch {
      alert("Erro de conexão.");
    } finally {
      setSalvandoAjuste(false);
    }
  };

  const handleExcluirItem = async (item) => {
    if (!window.confirm(`Deseja excluir o cadastro de "${item.nome}"?`)) return;
    try {
      const res = await fetch(`${API_URL}/estoque/${item.id}`, {
        method: "DELETE",
        headers: { "x-usuario-nivel": obterNivelUsuario() },
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message);
        carregarEstoque();
      } else {
        alert(data.error || "Não foi possível excluir este item.");
      }
    } catch {
      alert("Erro de conexão.");
    }
  };

  const handleIniciarEdicao = (item) => {
    setItemIdEditando(item.id);
    setNome(item.nome || "");
    setDescricao(item.descricao || "");
    setReferencia(item.referencia || "");
    setQuantidade(item.quantidade || 0);
    setValorUnitario(item.valor_unitario || 0.0);
    setEstoqueMinimo(item.estoque_minimo || 5);
    setLocalEstoqueId(item.local_estoque_id || "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const limparFormulario = () => {
    setItemIdEditando(null);
    setNome("");
    setDescricao("");
    setReferencia("");
    setQuantidade(0);
    setValorUnitario(0.0);
    setEstoqueMinimo(5);
    setNumNota("");
    setLocalEstoqueId("");
  };

  const handleVerHistorico = async (item) => {
    setModalHistoricoItem(item);
    setLoadingHistorico(true);
    setAbaHistorico("entradas");

    try {
      const headers = { "x-usuario-nivel": obterNivelUsuario() };

      const [resEntradas, resSaidas] = await Promise.all([
        fetch(`${API_URL}/estoque/${item.id}/historico-entradas`, { headers }),
        fetch(`${API_URL}/estoque/${item.id}/historico-saidas`, { headers }),
      ]);

      const dataEntradas = await resEntradas.json();
      const dataSaidas = await resSaidas.json();

      setHistoricoEntradas(Array.isArray(dataEntradas) ? dataEntradas : []);
      setHistoricoSaidas(Array.isArray(dataSaidas) ? dataSaidas : []);
    } catch (err) {
      console.error("Erro ao buscar histórico do insumo:", err);
      alert("Erro ao carregar movimentações do insumo.");
    } finally {
      setLoadingHistorico(false);
    }
  };

  const handleExportarExcel = async () => {
    setExportando(true);
    try {
      const res = await fetch(`${API_URL}/relatorios/exportar/estoque`, {
        headers: { "x-usuario-nivel": obterNivelUsuario() },
      });

      if (!res.ok) throw new Error("Falha ao gerar arquivo Excel.");

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = `estoque_insumos_${new Date().toISOString().slice(0, 10)}.xlsx`;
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

  // Filtragem e Ordenação
  const itensFiltrados = itens
    .filter((item) => {
      const termoBusca = busca.toLowerCase();
      const nomeBate = item.nome ? item.nome.toLowerCase().includes(termoBusca) : false;
      const refBate = item.referencia ? item.referencia.toLowerCase().includes(termoBusca) : false;
      const descBate = item.descricao ? item.descricao.toLowerCase().includes(termoBusca) : false;
      const buscaBate = nomeBate || refBate || descBate;

      const localBate = filtroLocalId === "todos" || String(item.local_estoque_id) === String(filtroLocalId);
      const criticoBate = !filtroApenasCriticos || Number(item.quantidade) <= Number(item.estoque_minimo || 5);

      return buscaBate && localBate && criticoBate;
    })
    .sort((a, b) => {
      if (ordenarPor === "criticos") {
        const diffA = Number(a.quantidade) - Number(a.estoque_minimo || 5);
        const diffB = Number(b.quantidade) - Number(b.estoque_minimo || 5);
        return diffA - diffB;
      }
      if (ordenarPor === "valor") {
        const subA = Number(a.quantidade) * Number(a.valor_unitario || 0);
        const subB = Number(b.quantidade) * Number(b.valor_unitario || 0);
        return subB - subA;
      }
      return (a.nome || "").localeCompare(b.nome || "", "pt-BR");
    });

  const totalPecasGeral = itens.reduce((acc, item) => acc + Number(item.quantidade), 0);
  const capitalInvestido = itens.reduce((acc, item) => acc + Number(item.quantidade) * Number(item.valor_unitario || 0), 0);
  const itensCriticos = itens.filter((i) => Number(i.quantidade) <= Number(i.estoque_minimo || 5)).length;

  // Paginação Numérica
  const totalPaginas = Math.max(1, Math.ceil(itensFiltrados.length / itensPorPagina));
  const paginaSegura = Math.min(paginaAtual, totalPaginas);
  const indexInicio = (paginaSegura - 1) * itensPorPagina;
  const indexFim = indexInicio + itensPorPagina;
  const itensPaginados = itensFiltrados.slice(indexInicio, indexFim);

  const gerarNumerosPaginas = () => {
    const paginas = [];
    if (totalPaginas <= 7) {
      for (let i = 1; i <= totalPaginas; i++) paginas.push(i);
    } else {
      paginas.push(1);
      if (paginaSegura > 3) paginas.push("...");
      const inicio = Math.max(2, paginaSegura - 1);
      const fim = Math.min(totalPaginas - 1, paginaSegura + 1);
      for (let i = inicio; i <= fim; i++) paginas.push(i);
      if (paginaSegura < totalPaginas - 2) paginas.push("...");
      paginas.push(totalPaginas);
    }
    return paginas;
  };

  if (loading) return <div className="p-12 text-center font-black text-slate-400 uppercase text-xs animate-pulse">Carregando almoxarifado...</div>;

  return (
    <div className="p-6 bg-slate-50 min-h-screen font-sans text-slate-800">
      
      {/* CSS IMPRESSÃO (SUPORTA TANTO O RELATÓRIO QUANTO A ETIQUETA QR) */}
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
            box-shadow: none !important;
          }
          .hide-print { display: none !important; }
        }
      `}</style>

      {/* HEADER DA TELA */}
      <div className="mb-6 bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 hide-print">
        <div>
          <h1 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <span className="bg-blue-500 p-2 rounded-xl text-white text-xs">📦</span> GESTÃO DE PEÇAS E ESTOQUE
          </h1>
          <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-wider">Controle Patrimonial & Alertas de Reposição</p>
        </div>

        <div className="flex flex-wrap gap-2 w-full xl:w-auto">
          <select
            className="p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold outline-none bg-slate-50 focus:border-blue-500 text-slate-700 cursor-pointer"
            value={filtroLocalId}
            onChange={(e) => setFiltroLocalId(e.target.value)}
          >
            <option value="todos">🏬 Todos os Estoques</option>
            {locaisEstoque.map((l) => (
              <option key={l.id} value={l.id}>📍 {l.nome}</option>
            ))}
          </select>

          <select
            className="p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold outline-none bg-slate-50 focus:border-blue-500 text-slate-700 cursor-pointer"
            value={ordenarPor}
            onChange={(e) => setOrdenarPor(e.target.value)}
            title="Ordenar tabela"
          >
            <option value="nome">🔤 Ordem A-Z</option>
            <option value="criticos">🚨 Mais Críticos Primeiro</option>
            <option value="valor">💰 Maior Valor em Estoque</option>
          </select>

          <input
            type="text"
            placeholder="🔍 Nome, ref ou especificação..."
            className="p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold outline-none bg-slate-50 w-full sm:w-56 focus:border-blue-500 transition-colors text-slate-800"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />

          <button
            type="button"
            onClick={handleExportarExcel}
            disabled={exportando}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase transition-all shadow-md active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
            title="Exportar inventário para planilha"
          >
            <span>📊</span> {exportando ? "..." : "Excel"}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-black uppercase transition-all shadow-md active:scale-95 flex items-center gap-1.5"
            title="Imprimir Relatório"
          >
            <span>🖨️</span> PDF
          </button>
        </div>
      </div>

      {/* CARDS DE STATUS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 hide-print">
        <div 
          onClick={() => setFiltroApenasCriticos(false)}
          className={`p-5 rounded-2xl shadow-sm border transition-all cursor-pointer flex flex-col justify-between ${
            !filtroApenasCriticos ? 'bg-white border-slate-200 shadow-md' : 'bg-slate-50 border-slate-100 opacity-80'
          }`}
        >
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Total Peças Físicas</span>
          <span className="text-2xl font-black text-slate-800 mt-1">{totalPecasGeral} un.</span>
        </div>

        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex flex-col justify-between">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Capital Investido</span>
          <span className="text-2xl font-black text-emerald-600 mt-1">
            R$ {capitalInvestido.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>

        <div 
          onClick={() => setFiltroApenasCriticos(!filtroApenasCriticos)}
          className={`p-5 rounded-2xl shadow-sm border transition-all cursor-pointer flex flex-col justify-between ${
            filtroApenasCriticos ? 'bg-rose-600 text-white border-rose-600 shadow-md' : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
          }`}
          title="Clique para filtrar apenas os itens que precisam de reposição"
        >
          <div className="flex justify-between items-center">
            <span className={`text-[10px] font-black uppercase tracking-widest ${filtroApenasCriticos ? 'text-rose-100' : 'text-rose-500'}`}>
              🚨 Necessitam Reposição
            </span>
            <span className="text-[10px] font-bold underline">{filtroApenasCriticos ? 'Ver Todos' : 'Filtrar'}</span>
          </div>
          <span className={`text-2xl font-black mt-1 ${filtroApenasCriticos ? 'text-white' : 'text-rose-600'}`}>
            {itensCriticos} Insumos
          </span>
        </div>
      </div>

      <div className={`grid grid-cols-1 lg:grid-cols-12 gap-6 ${!modalEtiqueta ? 'area-impressao-ativa' : 'hide-print'}`}>
        
        {/* FORMULÁRIO DE CADASTRO/EDIÇÃO */}
        <div className="lg:col-span-4 hide-print">
          <form onSubmit={handleSalvarItem} className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest">
                {itemIdEditando ? "✏️ Editar Insumo" : "Novo Item de Estoque"}
              </h3>
              {itemIdEditando && (
                <button type="button" onClick={limparFormulario} className="text-[10px] text-rose-500 font-bold uppercase hover:underline">
                  Cancelar
                </button>
              )}
            </div>

            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Nome do Item *</label>
              <input
                required
                type="text"
                className="w-full p-3 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 outline-none focus:bg-white focus:border-blue-500 text-slate-800"
                placeholder="Ex: Lâmpada LED 15W"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            </div>

            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Referência / Part Number</label>
              <input
                type="text"
                className="w-full p-3 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 outline-none focus:bg-white focus:border-blue-500 text-slate-800"
                placeholder="Ex: REF-1052X"
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
              />
            </div>

            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Escopo / Gestão de Estoque *</label>
              <select
                required
                className="w-full p-3 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 outline-none focus:bg-white focus:border-blue-500 text-slate-700"
                value={localEstoqueId}
                onChange={(e) => setLocalEstoqueId(e.target.value)}
              >
                <option value="">Selecione o Escopo...</option>
                {locaisEstoque.map((l) => (
                  <option key={l.id} value={l.id}>{l.nome}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Descrição / Especificações</label>
              <textarea
                rows={2}
                className="w-full p-3 border-2 border-slate-100 rounded-xl text-xs font-medium bg-slate-50 outline-none resize-none focus:bg-white focus:border-blue-500 text-slate-800"
                placeholder="Detalhes técnicos..."
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[9px] font-black text-slate-400 uppercase mb-1 block">Qtd Inicial</label>
                <input
                  min="0"
                  disabled={itemIdEditando !== null}
                  type="number"
                  className="w-full p-3 border-2 border-slate-100 rounded-xl text-center font-bold bg-slate-50 outline-none text-slate-800 disabled:opacity-50"
                  value={quantidade}
                  onChange={(e) => setQuantidade(e.target.value)}
                />
              </div>
              <div>
                <label className="text-[9px] font-black text-slate-400 uppercase mb-1 block">Preço Unit.</label>
                <input
                  min="0"
                  step="0.01"
                  type="number"
                  className="w-full p-3 border-2 border-slate-100 rounded-xl text-center font-mono font-bold bg-slate-50 outline-none text-slate-800"
                  value={valorUnitario}
                  onChange={(e) => setValorUnitario(e.target.value)}
                />
              </div>
              <div>
                <label className="text-[9px] font-black text-slate-400 uppercase mb-1 block">Estoque Mín.</label>
                <input
                  min="0"
                  type="number"
                  className="w-full p-3 border-2 border-slate-100 rounded-xl text-center font-bold bg-slate-50 outline-none text-slate-800"
                  value={estoqueMinimo}
                  onChange={(e) => setEstoqueMinimo(e.target.value)}
                />
              </div>
            </div>

            {!itemIdEditando && (
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Número da Nota Fiscal (Opcional)</label>
                <input
                  type="text"
                  className="w-full p-3 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 outline-none focus:bg-white focus:border-blue-500 text-slate-800"
                  placeholder="Ex: NF-e 000.123"
                  value={numNota}
                  onChange={(e) => setNumNota(e.target.value)}
                />
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-widest rounded-xl shadow-md transition-all active:scale-[0.98]"
            >
              {itemIdEditando ? "💾 Salvar Alterações" : "💾 Cadastrar no Sistema"}
            </button>
          </form>
        </div>

        {/* TABELA DE ITENS */}
        <div className="lg:col-span-8 bg-white p-6 rounded-3xl shadow-sm border border-slate-100 space-y-4">
          <div className="flex justify-between items-center border-b pb-2">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest">
              Itens em Almoxarifado
            </h3>
            <span className="text-[10px] font-bold text-slate-400 uppercase">
              {itensFiltrados.length} Registros
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] font-black text-slate-400 uppercase tracking-wider bg-slate-50/50">
                  <th className="p-3">Item / Especificação</th>
                  <th className="p-3">Local</th>
                  <th className="p-3 text-center">Status / Qtd</th>
                  <th className="p-3 text-right">Preço Unit.</th>
                  <th className="p-3 text-right">Subtotal</th>
                  <th className="p-3 text-center hide-print">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 text-xs">
                {itensPaginados.map((item) => {
                  const localObj = locaisEstoque.find((l) => String(l.id) === String(item.local_estoque_id));
                  const nomeLocal = localObj ? localObj.nome : "Geral";
                  const qtdMinima = Number(item.estoque_minimo ?? 5);
                  const isZerado = Number(item.quantidade) === 0;
                  const isCritico = Number(item.quantidade) <= qtdMinima;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="p-3 pr-2">
                        <div className="font-black text-slate-700">{item.nome}</div>
                        {item.referencia && (
                          <span className="text-[9px] font-mono font-bold text-slate-400 block">Ref: {item.referencia}</span>
                        )}
                      </td>

                      <td className="p-3">
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[9px] font-bold uppercase">
                          📍 {nomeLocal}
                        </span>
                      </td>

                      <td className="p-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            isZerado
                              ? 'bg-rose-600 text-white'
                              : isCritico
                              ? 'bg-rose-100 text-rose-700 border border-rose-200 animate-pulse'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}>
                            {item.quantidade} un.
                          </span>
                          {isCritico && (
                            <span className="text-[8px] font-black text-rose-500 uppercase">Mín: {qtdMinima} un.</span>
                          )}
                        </div>
                      </td>

                      <td className="p-3 text-right font-mono text-slate-500 font-medium">
                        R$ {Number(item.valor_unitario || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="p-3 text-right font-mono font-black text-slate-800">
                        R$ {(Number(item.quantidade) * Number(item.valor_unitario || 0)).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      
                      <td className="p-3 text-center hide-print">
                        <div className="flex justify-center gap-1">
                          <button
                            onClick={() => handleAbrirEntradaRapida(item)}
                            className="p-1.5 bg-emerald-50 text-emerald-600 hover:bg-emerald-600 hover:text-white rounded-lg transition-all text-xs font-bold"
                            title="Entrada Rápida / Reabastecer"
                          >
                            ➕
                          </button>
                          <button
                            onClick={() => handleAbrirAjuste(item)}
                            className="p-1.5 bg-slate-100 text-slate-600 hover:bg-slate-700 hover:text-white rounded-lg transition-all text-xs"
                            title="Ajuste de Inventário / Balanço"
                          >
                            ⚖️
                          </button>
                          <button
                            onClick={() => handleVerHistorico(item)}
                            className="p-1.5 bg-blue-50 text-blue-600 hover:bg-blue-600 hover:text-white rounded-lg transition-all text-xs"
                            title="Ver Extrato (Entradas e Saídas)"
                          >
                            📜
                          </button>
                          <button
                            onClick={() => handleIniciarEdicao(item)}
                            className="p-1.5 bg-amber-50 text-amber-600 hover:bg-amber-500 hover:text-white rounded-lg transition-all text-xs"
                            title="Editar Insumo"
                          >
                            ✏️
                          </button>
                          <button
                            onClick={() => setModalEtiqueta(item)}
                            className="p-1.5 bg-purple-50 text-purple-600 hover:bg-purple-600 hover:text-white rounded-lg transition-all text-xs"
                            title="Imprimir Etiqueta QR"
                          >
                            🏷️
                          </button>
                          <button
                            onClick={() => handleExcluirItem(item)}
                            className="p-1.5 bg-rose-50 text-rose-500 hover:bg-rose-600 hover:text-white rounded-lg transition-all text-xs"
                            title="Excluir Cadastro"
                          >
                            🗑️
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {itensFiltrados.length === 0 && (
                  <tr>
                    <td colSpan="6" className="p-10 text-center text-xs font-bold text-slate-400 italic">
                      Nenhum insumo localizado para os filtros aplicados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* PAGINAÇÃO NUMÉRICA PADRONIZADA */}
          {itensFiltrados.length > 0 && (
            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-3 mt-4 hide-print">
              <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500">
                <span>
                  Mostrando <strong className="text-slate-800">{indexInicio + 1}</strong> a{' '}
                  <strong className="text-slate-800">{Math.min(indexFim, itensFiltrados.length)}</strong> de{' '}
                  <strong className="text-slate-800">{itensFiltrados.length}</strong>
                </span>
                <select
                  value={itensPorPagina}
                  onChange={e => setItensPorPagina(Number(e.target.value))}
                  className="p-1 border border-slate-200 rounded-lg bg-white text-slate-700 font-bold text-[10px] outline-none cursor-pointer"
                >
                  <option value={15}>15 / pág</option>
                  <option value={30}>30 / pág</option>
                  <option value={50}>50 / pág</option>
                </select>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPaginaAtual(prev => Math.max(prev - 1, 1))}
                  disabled={paginaSegura === 1}
                  className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  ‹
                </button>

                {gerarNumerosPaginas().map((pag, idx) =>
                  pag === "..." ? (
                    <span key={`dots-${idx}`} className="px-1.5 text-xs font-bold text-slate-400">...</span>
                  ) : (
                    <button
                      key={pag}
                      type="button"
                      onClick={() => setPaginaAtual(pag)}
                      className={`w-7 h-7 rounded-lg text-xs font-black transition-all ${
                        paginaSegura === pag
                          ? "bg-blue-600 text-white shadow-sm"
                          : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {pag}
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => setPaginaAtual(prev => Math.min(prev + 1, totalPaginas))}
                  disabled={paginaSegura === totalPaginas}
                  className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  ›
                </button>
              </div>
            </div>
          )}
        </div>

      </div>

      {/* MODAL DE ENTRADA RÁPIDA */}
      {modalEntradaRapida && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 hide-print">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-150">
            <div className="bg-emerald-600 p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center">
              <span>➕ Entrada Rápida de Estoque</span>
              <button onClick={() => setModalEntradaRapida(null)}>✕</button>
            </div>

            <form onSubmit={handleSalvarEntradaRapida} className="p-6 space-y-4">
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                <span className="text-[10px] font-black text-slate-400 uppercase block">Item a Reabastecer:</span>
                <span className="text-sm font-black text-slate-800">{modalEntradaRapida.nome}</span>
                <span className="text-xs text-slate-500 block mt-0.5">Saldo atual: <strong>{modalEntradaRapida.quantidade} un.</strong></span>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Quantidade a Adicionar *</label>
                <input
                  required
                  min="1"
                  type="number"
                  className="w-full p-3 border-2 border-slate-100 rounded-xl text-center text-lg font-black bg-slate-50 outline-none focus:bg-white focus:border-emerald-500 text-slate-800"
                  value={qtdEntradaRapida}
                  onChange={(e) => setQtdEntradaRapida(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Preço Unitário (R$)</label>
                  <input
                    min="0"
                    step="0.01"
                    type="number"
                    className="w-full p-3 border-2 border-slate-100 rounded-xl font-mono text-center font-bold bg-slate-50 outline-none focus:bg-white focus:border-emerald-500 text-slate-800"
                    value={valorEntradaRapida}
                    onChange={(e) => setValorEntradaRapida(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Nota Fiscal / Ref.</label>
                  <input
                    type="text"
                    placeholder="Ex: NF-e 1234"
                    className="w-full p-3 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 outline-none focus:bg-white focus:border-emerald-500 text-slate-800"
                    value={notaEntradaRapida}
                    onChange={(e) => setNotaEntradaRapida(e.target.value)}
                  />
                </div>
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  disabled={salvandoEntradaRapida}
                  onClick={() => setModalEntradaRapida(null)}
                  className="flex-1 py-3 bg-slate-100 text-slate-600 font-black text-xs uppercase rounded-xl disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoEntradaRapida}
                  className="flex-[2] py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase rounded-xl shadow-md transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {salvandoEntradaRapida ? "Gravando..." : "➕ Confirmar Entrada"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE AJUSTE / BALANÇO FÍSICO */}
      {modalAjuste && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 hide-print">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-150">
            <div className="bg-slate-800 p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center">
              <span>⚖️ Ajuste de Inventário Físico</span>
              <button onClick={() => setModalAjuste(null)}>✕</button>
            </div>

            <form onSubmit={handleSalvarAjuste} className="p-6 space-y-4">
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                <span className="text-[10px] font-black text-slate-400 uppercase block">Item:</span>
                <span className="text-sm font-black text-slate-800">{modalAjuste.nome}</span>
                <span className="text-xs text-slate-500 block mt-0.5">Saldo no sistema: <strong>{modalAjuste.quantidade} un.</strong></span>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Nova Quantidade Contada (Física) *</label>
                <input
                  required
                  min="0"
                  type="number"
                  className="w-full p-3 border-2 border-slate-100 rounded-xl text-center text-lg font-black bg-slate-50 outline-none focus:bg-white focus:border-blue-500 text-slate-800"
                  value={novaQtdAjuste}
                  onChange={(e) => setNovaQtdAjuste(e.target.value)}
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Motivo do Ajuste *</label>
                <input
                  required
                  type="text"
                  placeholder="Ex: Contagem mensal, item avariado na prateleira..."
                  className="w-full p-3 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 outline-none focus:bg-white focus:border-blue-500 text-slate-800"
                  value={motivoAjuste}
                  onChange={(e) => setMotivoAjuste(e.target.value)}
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalAjuste(null)}
                  className="flex-1 py-3 bg-slate-100 text-slate-600 font-black text-xs uppercase rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoAjuste}
                  className="flex-[2] py-3 bg-slate-800 hover:bg-slate-900 text-white font-black text-xs uppercase rounded-xl shadow-md"
                >
                  {salvandoAjuste ? "Salvando..." : "Confirmar Ajuste"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE HISTÓRICO COM ABAS (ENTRADAS E SAÍDAS POR OS/SETOR) */}
      {modalHistoricoItem && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 hide-print">
          <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-150">
            <div className="bg-slate-900 p-5 text-white flex justify-between items-center">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Extrato de Movimentações
                </span>
                <h2 className="text-sm font-black uppercase text-white mt-0.5">
                  {modalHistoricoItem.nome}
                </h2>
              </div>
              <button 
                onClick={() => setModalHistoricoItem(null)}
                className="text-slate-400 hover:text-white font-bold text-base p-1"
              >
                ✕
              </button>
            </div>

            <div className="flex border-b border-slate-100 bg-slate-50 px-6 pt-3 gap-3">
              <button
                type="button"
                onClick={() => setAbaHistorico("entradas")}
                className={`pb-3 px-3 text-xs font-black uppercase tracking-wider border-b-2 transition-all flex items-center gap-1.5 ${
                  abaHistorico === "entradas"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-400 hover:text-slate-600"
                }`}
              >
                <span>📥</span> Entradas / Ajustes ({historicoEntradas.length})
              </button>
              <button
                type="button"
                onClick={() => setAbaHistorico("saidas")}
                className={`pb-3 px-3 text-xs font-black uppercase tracking-wider border-b-2 transition-all flex items-center gap-1.5 ${
                  abaHistorico === "saidas"
                    ? "border-amber-600 text-amber-600"
                    : "border-transparent text-slate-400 hover:text-slate-600"
                }`}
              >
                <span>📤</span> Saídas por OS / Setor ({historicoSaidas.length})
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
              {loadingHistorico ? (
                <div className="text-center py-10 text-xs text-slate-400 font-bold uppercase animate-pulse">
                  Carregando movimentações...
                </div>
              ) : abaHistorico === "entradas" ? (
                historicoEntradas.length === 0 ? (
                  <div className="text-center py-10 text-xs text-slate-400 font-bold uppercase">
                    Nenhuma entrada fiscal registrada para este insumo.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-[9px] font-black text-slate-400 uppercase border-b">
                        <th className="p-3">Data</th>
                        <th className="p-3">Nota Fiscal / Motivo</th>
                        <th className="p-3">Fornecedor</th>
                        <th className="p-3 text-center">Quantidade</th>
                        <th className="p-3 text-right">Valor Unit.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs font-medium">
                      {historicoEntradas.map((h) => (
                        <tr key={h.id}>
                          <td className="p-3 font-mono text-[11px]">
                            {new Date(h.data_entrada).toLocaleDateString("pt-BR")}
                          </td>
                          <td className="p-3 font-bold text-slate-700">
                            {h.num_nota || "Entrada Avulsa"}
                          </td>
                          <td className="p-3 text-slate-500 uppercase">
                            {h.fornecedor_nome || "---"}
                          </td>
                          <td className={`p-3 text-center font-bold ${Number(h.quantidade) < 0 ? 'text-rose-600' : 'text-blue-600'}`}>
                            {Number(h.quantidade) > 0 ? `+${h.quantidade}` : h.quantidade} un.
                          </td>
                          <td className="p-3 text-right font-mono">
                            R$ {Number(h.valor_unitario || 0).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              ) : (
                historicoSaidas.length === 0 ? (
                  <div className="text-center py-10 text-xs text-slate-400 font-bold uppercase">
                    Nenhuma saída vinculada a chamados ou OS para este insumo.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-[9px] font-black text-slate-400 uppercase border-b">
                        <th className="p-3">Data Uso</th>
                        <th className="p-3">OS / Chamado</th>
                        <th className="p-3">Setor Atendido</th>
                        <th className="p-3 text-center">Qtd Utilizada</th>
                        <th className="p-3 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs font-medium">
                      {historicoSaidas.map((s) => (
                        <tr key={s.id}>
                          <td className="p-3 font-mono text-[11px]">
                            {new Date(s.data_saida).toLocaleDateString("pt-BR")}
                          </td>
                          <td className="p-3">
                            <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded text-[11px]">
                              #{s.chamado_id}
                            </span>
                            {s.chamado_titulo && (
                              <span className="text-slate-500 block text-[10px] truncate max-w-[200px]">
                                {s.chamado_titulo}
                              </span>
                            )}
                          </td>
                          <td className="p-3 font-bold text-slate-700 uppercase">
                            📍 {s.setor_nome || "Setor Não Informado"}
                          </td>
                          <td className="p-3 text-center font-black text-amber-600">
                            -{s.quantidade} un.
                          </td>
                          <td className="p-3 text-right font-mono text-slate-700">
                            R$ {(Number(s.quantidade) * Number(s.valor_unitario_na_epoca || 0)).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              )}

              <div className="pt-3 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={() => setModalHistoricoItem(null)}
                  className="px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-xs uppercase rounded-xl transition-colors"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE ETIQUETA QR (IMPRESSÃO CORRIGIDA) */}
      {modalEtiqueta && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white p-6 rounded-3xl shadow-2xl max-w-sm w-full text-center space-y-4">
            <h3 className="font-black text-xs uppercase text-slate-400 hide-print">Etiqueta de Prateleira</h3>
            
            <div className="area-impressao-ativa border-2 border-dashed border-slate-800 p-4 rounded-2xl space-y-2 bg-white text-black font-sans">
              <span className="text-[10px] font-black uppercase block tracking-widest text-slate-500">HOSPITAL DOMINGOS LOURENÇO</span>
              <h2 className="font-black text-sm uppercase leading-tight">{modalEtiqueta.nome}</h2>
              <p className="font-mono text-xs font-bold text-slate-700">REF: {modalEtiqueta.referencia || "S/R"}</p>
              
              <div className="flex justify-center py-2">
                <img 
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=ITEM-${modalEtiqueta.id}`} 
                  alt="QR Code Insumo" 
                  className="w-24 h-24"
                />
              </div>
              <span className="text-[9px] font-mono text-slate-500 block">ID INTERNO: #{modalEtiqueta.id}</span>
            </div>

            <div className="flex gap-2 hide-print">
              <button onClick={() => setModalEtiqueta(null)} className="flex-1 py-2 bg-slate-100 rounded-xl text-xs font-bold uppercase text-slate-500">Cancelar</button>
              <button onClick={() => window.print()} className="flex-1 py-2 bg-purple-600 text-white rounded-xl text-xs font-black uppercase">🖨️ Imprimir</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default GestaoEstoque;