import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

export function GestaoSetores() {
  const [setores, setSetores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState("");
  const [exportando, setExportando] = useState(false);

  // Estados do Formulário (Cadastro / Edição)
  const [editandoId, setEditandoId] = useState(null);
  const [nome, setNome] = useState("");
  const [setorPaiId, setSetorPaiId] = useState("");

  // Modal de Placa QR Code Individual
  const [setorQrModal, setSetorQrModal] = useState(null);
  const [linkCopiado, setLinkCopiado] = useState(false);

  // Seleção Múltipla para Impressão em Lote (4 por folha A4)
  const [selecionadosQr, setSelecionadosQr] = useState([]);
  const [imprimindoLote, setImprimindoLote] = useState(false);

  // Paginação
  const [paginaAtual, setPaginaAtual] = useState(1);
  const itensPorPagina = 12;

  const API_URL = "/api";
  const URL_PUBLICA_QR = (import.meta.env.VITE_PUBLIC_URL || "https://sech.akaedns.com.br").replace(/\/$/, "");

  const obterNivelUsuario = () => {
    const savedUser = localStorage.getItem('user');
    return savedUser ? JSON.parse(savedUser).nivel : '';
  };

  const carregarSetores = async () => {
    try {
      const res = await fetch(`${API_URL}/setores`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "x-usuario-nivel": obterNivelUsuario()
        }
      }).then((res) => res.json());
      setSetores(res || []);
    } catch (err) {
      console.error("Erro ao carregar os setores:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarSetores();
  }, []);

  useEffect(() => {
    const handleAfterPrint = () => setImprimindoLote(false);
    window.addEventListener("afterprint", handleAfterPrint);
    return () => window.removeEventListener("afterprint", handleAfterPrint);
  }, []);

  const handleSubmitSetor = async (e) => {
    e.preventDefault();
    if (!nome) return;

    const dadosSetor = {
      nome: nome.trim(),
      setor_pai_id: setorPaiId && setorPaiId !== "" ? Number(setorPaiId) : null,
    };

    try {
      const url = editandoId ? `${API_URL}/setores/${editandoId}` : `${API_URL}/setores`;
      const metodo = editandoId ? "PUT" : "POST";

      const res = await fetch(url, {
        method: metodo,
        headers: { 
          "Content-Type": "application/json",
          "x-usuario-nivel": obterNivelUsuario()
        },
        body: JSON.stringify(dadosSetor),
      });

      const data = await res.json();

      if (res.ok) {
        alert(editandoId ? "Setor atualizado com sucesso! ✏️✨" : "Setor cadastrado com sucesso! 🏢✨");
        handleCancelarEdicao();
        carregarSetores();
      } else {
        alert(data.error || "Erro ao salvar o setor. Verifique suas permissões.");
      }
    } catch (err) {
      console.error(err);
      alert("Erro de conexão ao salvar setor.");
    }
  };

  const handleIniciarEdicao = async (setor) => {
    setEditandoId(setor.id);
    setNome(setor.nome_original || setor.nome.split(" > ").pop());
    
    try {
      const res = await fetch(`${API_URL}/setores/${setor.id}`, {
        headers: { "x-usuario-nivel": obterNivelUsuario() }
      });
      if (res.ok) {
        const dados = await res.json();
        setSetorPaiId(dados.setor_pai_id || "");
      }
    } catch (e) {
      setSetorPaiId("");
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelarEdicao = () => {
    setEditandoId(null);
    setNome("");
    setSetorPaiId("");
  };

  const handleExcluirSetor = async (id, nomeSetor) => {
    if (!window.confirm(`Deseja realmente excluir o setor "${nomeSetor}"?`)) return;

    try {
      const res = await fetch(`${API_URL}/setores/${id}`, {
        method: "DELETE",
        headers: { "x-usuario-nivel": obterNivelUsuario() }
      });
      const data = await res.json();

      if (res.ok) {
        alert("Setor excluído com sucesso! 🗑️");
        setSelecionadosQr(prev => prev.filter(item => Number(item) !== Number(id)));
        carregarSetores();
      } else {
        alert(data.error || "Erro ao excluir setor.");
      }
    } catch (err) {
      console.error(err);
      alert("Erro ao excluir setor.");
    }
  };

  const handleExportarExcel = async () => {
    setExportando(true);
    try {
      const res = await fetch(`${API_URL}/relatorios/exportar/setores`, {
        headers: { "x-usuario-nivel": obterNivelUsuario() }
      });

      if (!res.ok) throw new Error("Falha ao gerar o arquivo Excel.");

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = `estrutura_setores_${new Date().toISOString().slice(0, 10)}.xlsx`;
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

  const gerarUrlChamadoSetor = (setorId) => {
    return `${URL_PUBLICA_QR}/abrir-chamado-setor/${setorId}`;
  };

  const gerarImagemQrUrl = (setorId) => {
    const destino = encodeURIComponent(gerarUrlChamadoSetor(setorId));
    return `https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=8&data=${destino}`;
  };

  const handleCopiarLinkQr = (setorId) => {
    const link = gerarUrlChamadoSetor(setorId);
    navigator.clipboard.writeText(link).then(() => {
      setLinkCopiado(true);
      setTimeout(() => setLinkCopiado(false), 2000);
    });
  };

  const toggleSelecionadoQr = (id) => {
    setSelecionadosQr(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleImprimirLote4PorFolha = () => {
    if (selecionadosQr.length === 0) return;
    setSetorQrModal(null);
    setImprimindoLote(true);
    setTimeout(() => {
      window.print();
    }, 450);
  };

  const setoresFiltrados = setores.filter((s) =>
    s.nome.toLowerCase().includes(busca.toLowerCase())
  );

  const totalSetores = setores.length;
  const setoresPrincipais = setores.filter(s => !s.nome.includes(" > ")).length;
  const subSetores = totalSetores - setoresPrincipais;

  const totalPaginas = Math.ceil(setoresFiltrados.length / itensPorPagina) || 1;
  const indexInicio = (paginaAtual - 1) * itensPorPagina;
  const setoresPaginados = setoresFiltrados.slice(indexInicio, indexInicio + itensPorPagina);

  const todosDaPaginaMarcados =
    setoresPaginados.length > 0 &&
    setoresPaginados.every(s => selecionadosQr.includes(s.id));

  const toggleTodosPagina = () => {
    if (todosDaPaginaMarcados) {
      const idsPagina = new Set(setoresPaginados.map(s => s.id));
      setSelecionadosQr(prev => prev.filter(id => !idsPagina.has(id)));
    } else {
      const uniao = new Set([...selecionadosQr, ...setoresPaginados.map(s => s.id)]);
      setSelecionadosQr(Array.from(uniao));
    }
  };

  const setoresParaImpressaoLote = setores.filter(s => selecionadosQr.includes(s.id));

  if (loading) return (
    <div className="p-12 text-center text-slate-400 font-bold uppercase text-xs tracking-widest animate-pulse">
      Mapeando infraestrutura predial e salas...
    </div>
  );

  return (
    <div className="p-6 bg-slate-50 min-h-screen font-sans text-slate-800">

      {/* ESTILOS DE IMPRESSÃO (PLACA INDIVIDUAL OU LOTE 4 POR FOLHA A4) */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          ${imprimindoLote
            ? `
              #lote-qr-impressao, #lote-qr-impressao * { visibility: visible !important; }
              #lote-qr-impressao {
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                width: 100% !important;
                background: white !important;
                display: grid !important;
                grid-template-columns: repeat(2, 1fr) !important;
                gap: 8mm !important;
                padding: 4mm !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              .placa-qr-item {
                break-inside: avoid !important;
                page-break-inside: avoid !important;
                height: 126mm !important;
                display: flex !important;
                flex-direction: column !important;
                justify-content: space-between !important;
              }
            `
            : `
              #placa-qr-impressao, #placa-qr-impressao * { visibility: visible !important; }
              #placa-qr-impressao {
                position: fixed !important;
                inset: 0 !important;
                margin: auto !important;
                width: 130mm !important;
                height: fit-content !important;
                background: white !important;
                border: 3px solid #0f172a !important;
                border-radius: 20px !important;
                padding: 24px !important;
                box-shadow: none !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
            `
          }
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
        }
      `}</style>
      
      {/* CABEÇALHO */}
      <div className="mb-6 bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex flex-col lg:flex-row justify-between lg:items-center gap-4 print:hidden">
        <div>
          <h1 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <span className="bg-blue-500 p-2 rounded-xl text-white text-xs">🏢</span> GESTÃO E CADASTRO DE SETORES
          </h1>
          <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-wider">
            Mapeamento de Organograma, Prédios, Andares e Placas QR Code
          </p>
        </div>
        
        <div className="flex flex-wrap gap-2 w-full lg:w-auto">
          <input
            type="text"
            placeholder="🔍 Buscar setor ou subsetor..."
            className="p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold outline-none bg-slate-50 w-full sm:w-64 focus:border-blue-500 transition-colors"
            value={busca}
            onChange={(e) => { setBusca(e.target.value); setPaginaAtual(1); }}
          />

          {selecionadosQr.length > 0 && (
            <button
              type="button"
              onClick={handleImprimirLote4PorFolha}
              className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center gap-1.5 shrink-0 cursor-pointer"
              title="Imprimir placas selecionadas em grade 2x2 (4 por folha A4)"
            >
              <span>🖨️</span> Imprimir QRs ({selecionadosQr.length}) • 4/folha
            </button>
          )}

          <button
            onClick={handleExportarExcel}
            disabled={exportando}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center gap-1.5 disabled:opacity-50 shrink-0 cursor-pointer"
            title="Exportar organograma em planilha"
          >
            <span>📊</span> {exportando ? "..." : "Excel"}
          </button>
        </div>
      </div>

      {/* BARRA DE SELEÇÃO RÁPIDA PARA LOTE DE QR */}
      {selecionadosQr.length > 0 && (
        <div className="mb-5 bg-slate-900 text-white px-5 py-3 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-md print:hidden">
          <div className="text-xs font-bold">
            📱 <strong>{selecionadosQr.length}</strong> {selecionadosQr.length === 1 ? 'setor selecionado' : 'setores selecionados'} para impressão ({Math.ceil(selecionadosQr.length / 4)} {Math.ceil(selecionadosQr.length / 4) === 1 ? 'folha A4' : 'folhas A4'} • 4 placas por página)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelecionadosQr(setoresFiltrados.map(s => s.id))}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-xl text-[10px] font-black uppercase cursor-pointer"
            >
              Marcar Todos ({setoresFiltrados.length})
            </button>
            <button
              type="button"
              onClick={() => setSelecionadosQr([])}
              className="px-3 py-1.5 bg-rose-600/80 hover:bg-rose-600 rounded-xl text-[10px] font-black uppercase cursor-pointer"
            >
              Limpar Seleção
            </button>
          </div>
        </div>
      )}

      {/* CARDS DE RESUMO (KPIS) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 print:hidden">
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Total de Locais</span>
          <p className="text-xl font-black text-slate-800 mt-1">{totalSetores} Áreas Mapeadas</p>
        </div>
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Prédios / Setores Raiz</span>
          <p className="text-xl font-black text-blue-600 mt-1">{setoresPrincipais} Principais</p>
        </div>
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Salas / Subsetores</span>
          <p className="text-xl font-black text-purple-600 mt-1">{subSetores} Quartos/Salas</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 print:hidden">
        
        {/* FORMULÁRIO DE CADASTRO / EDIÇÃO */}
        <div className="lg:col-span-4">
          <form onSubmit={handleSubmitSetor} className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                <span>{editandoId ? "✏️" : "➕"}</span> {editandoId ? `Editando Setor #${editandoId}` : "Novo Local / Subsetor"}
              </h3>
              {editandoId && (
                <button
                  type="button"
                  onClick={handleCancelarEdicao}
                  className="text-[10px] font-bold text-red-500 hover:underline uppercase cursor-pointer"
                >
                  Cancelar
                </button>
              )}
            </div>
            
            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Nome do Setor / Sala *</label>
              <input
                required
                type="text"
                className="w-full p-3 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 outline-none focus:bg-white focus:border-blue-500 text-slate-800"
                placeholder="Ex: Sala 04, UTI Neo, 4º Andar"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            </div>

            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Vincular Dentro de (Setor Pai)</label>
              <select
                className="w-full p-3 border-2 border-slate-100 rounded-xl bg-slate-50 font-bold text-xs outline-none focus:bg-white focus:border-blue-500 text-slate-700"
                value={setorPaiId}
                onChange={(e) => setSetorPaiId(e.target.value)}
              >
                <option value="">⭐ Nenhum (Setor Principal / Prédio Raiz)</option>
                {setores.map((s) => (
                  Number(s.id) !== Number(editandoId) && (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  )
                ))}
              </select>
              <p className="text-[9px] font-bold text-slate-400 mt-1 leading-tight px-1">
                Ex: Para cadastrar o "Leito 02", selecione a "UTI Adulto" como pai.
              </p>
            </div>

            <button 
              type="submit" 
              className={`w-full py-3.5 font-black text-xs uppercase tracking-widest rounded-xl shadow-md transition-all active:scale-[0.98] cursor-pointer ${
                editandoId ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-100' : 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-100'
              }`}
            >
              {editandoId ? "💾 Salvar Alterações" : "💾 Cadastrar Localização"}
            </button>
          </form>
        </div>

        {/* TABELA DE VISUALIZAÇÃO HIERÁRQUICA */}
        <div className="lg:col-span-8 bg-white p-6 rounded-3xl shadow-sm border border-slate-100 space-y-4">
          <div className="flex justify-between items-center border-b pb-2">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest">
              Estrutura de Setores Cadastrados
            </h3>
            <span className="text-[10px] font-bold text-slate-400 uppercase">
              {setoresFiltrados.length} Registros
            </span>
          </div>
          
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] font-black text-slate-400 uppercase tracking-wider bg-slate-50/50">
                  <th className="p-3 w-9 text-center">
                    <input
                      type="checkbox"
                      checked={todosDaPaginaMarcados}
                      onChange={toggleTodosPagina}
                      className="w-4 h-4 rounded text-slate-900 cursor-pointer"
                      title="Selecionar todos desta página para imprimir QR"
                    />
                  </th>
                  <th className="p-3">ID</th>
                  <th className="p-3">Hierarquia & Localização</th>
                  <th className="p-3 text-center">Tipo</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {setoresPaginados.map((setor) => {
                  const partes = setor.nome.split(" > ");
                  const isPrincipal = partes.length === 1;
                  const marcado = selecionadosQr.includes(setor.id);

                  return (
                    <tr key={setor.id} className={`transition-colors ${marcado ? 'bg-blue-50/50' : 'hover:bg-slate-50/60'}`}>
                      <td className="p-3 text-center">
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={() => toggleSelecionadoQr(setor.id)}
                          className="w-4 h-4 rounded text-slate-900 cursor-pointer"
                        />
                      </td>

                      <td className="p-3 font-mono text-slate-400 font-bold">#{setor.id}</td>
                      
                      <td className="p-3 pr-2">
                        <div className="font-bold text-slate-700 tracking-tight uppercase flex flex-wrap items-center">
                          {partes.map((parte, index, arr) => (
                            <span key={index} className="inline-flex items-center">
                              {index > 0 && <span className="text-slate-300 font-normal mx-1.5">➔</span>}
                              <span className={index === arr.length - 1 ? "text-blue-600 font-black" : "text-slate-400 font-medium text-[11px]"}>
                                {parte}
                              </span>
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${
                          isPrincipal ? 'bg-blue-50 text-blue-700 border border-blue-100' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {isPrincipal ? '🏢 Prédio' : '🚪 Sala/Subsetor'}
                        </span>
                      </td>

                      <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => { setLinkCopiado(false); setSetorQrModal(setor); }}
                          className="inline-flex items-center gap-1 bg-slate-900 hover:bg-slate-700 text-white px-2.5 py-1.5 rounded-xl font-black text-[10px] uppercase tracking-wider transition-all active:scale-95 shadow-xs cursor-pointer"
                          title="Gerar Placa QR Code Individual"
                        >
                          📱 QR
                        </button>
                        <Link
                          to={`/setores/${setor.id}/prontuario`}
                          className="inline-flex items-center gap-1 bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-600 px-2.5 py-1.5 rounded-xl font-black text-[10px] uppercase tracking-wider transition-all border border-blue-100 active:scale-95 shadow-xs"
                          title="Prontuário"
                        >
                          📋
                        </Link>
                        <button
                          onClick={() => handleIniciarEdicao(setor)}
                          className="inline-flex items-center gap-1 bg-amber-50 hover:bg-amber-600 hover:text-white text-amber-600 px-2.5 py-1.5 rounded-xl font-black text-[10px] uppercase tracking-wider transition-all border border-amber-100 active:scale-95 shadow-xs cursor-pointer"
                          title="Editar Nome / Pai"
                        >
                          ✏️
                        </button>
                        <button
                          onClick={() => handleExcluirSetor(setor.id, setor.nome)}
                          className="inline-flex items-center gap-1 bg-red-50 hover:bg-red-600 hover:text-white text-red-600 px-2.5 py-1.5 rounded-xl font-black text-[10px] uppercase tracking-wider transition-all border border-red-100 active:scale-95 shadow-xs cursor-pointer"
                          title="Excluir Setor"
                        >
                          🗑️
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {setoresFiltrados.length === 0 && (
                  <tr>
                    <td colSpan="5" className="text-center py-10 text-xs font-bold text-slate-400 italic">
                      Nenhum setor ou subsetor localizado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* PAGINAÇÃO */}
          {setoresFiltrados.length > 0 && (
            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-2">
              <span className="text-[10px] font-bold text-slate-400">
                Página <strong>{paginaAtual}</strong> de <strong>{totalPaginas}</strong>
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setPaginaAtual(prev => Math.max(prev - 1, 1))}
                  disabled={paginaAtual === 1}
                  className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  Anterior
                </button>
                <button
                  onClick={() => setPaginaAtual(prev => Math.min(prev + 1, totalPaginas))}
                  disabled={paginaAtual === totalPaginas}
                  className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  Próxima
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* GRADE DE IMPRESSÃO EM LOTE (4 PLACAS QR POR FOLHA A4) */}
      {imprimindoLote && setoresParaImpressaoLote.length > 0 && (
        <div id="lote-qr-impressao" className="hidden print:grid">
          {setoresParaImpressaoLote.map((setor) => (
            <div
              key={setor.id}
              className="placa-qr-item border-2 border-dashed border-slate-400 p-2 rounded-2xl bg-white"
            >
              <div className="border-2 border-slate-900 rounded-2xl p-4 text-center bg-white h-full flex flex-col justify-between">
                <div className="border-b-2 border-slate-900 pb-2">
                  <span className="bg-slate-900 text-white text-[8px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-widest">
                    SEC-H • Engenharia Clínica & Manutenção
                  </span>
                  <h2 className="text-[11px] font-black text-slate-900 uppercase mt-1.5 leading-tight">
                    CLÍNICA MATERNO-INFANTIL DOMINGOS LOURENÇO
                  </h2>
                </div>

                <div className="bg-amber-50 border border-amber-300 rounded-xl p-2 my-1.5">
                  <span className="text-[8px] font-black uppercase tracking-widest text-amber-800 block">
                    📍 Local / Setor
                  </span>
                  <p className="text-xs font-black text-slate-900 uppercase mt-0.5 leading-tight line-clamp-2">
                    {setor.nome}
                  </p>
                </div>

                <div className="flex justify-center">
                  <img
                    src={gerarImagemQrUrl(setor.id)}
                    alt={`QR Code ${setor.nome}`}
                    className="w-36 h-36 border-2 border-slate-900 rounded-xl p-1.5 bg-white"
                  />
                </div>

                <div className="pt-1">
                  <p className="text-[10px] font-black text-slate-900 uppercase leading-tight">
                    Aponte a câmera para abrir um chamado
                  </p>
                  <p className="text-[8px] font-bold text-slate-500 mt-0.5">
                    Não precisa de senha • Atendimento rápido
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL DA PLACA QR CODE INDIVIDUAL */}
      {setorQrModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-150">
            <div className="bg-slate-900 p-4 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center print:hidden">
              <span>📱 Placa QR Code • Abertura de Chamados</span>
              <button
                type="button"
                onClick={() => setSetorQrModal(null)}
                className="text-slate-400 hover:text-white text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div
                id="placa-qr-impressao"
                className="border-2 border-slate-900 rounded-3xl p-6 text-center bg-white space-y-4 shadow-xs"
              >
                <div className="border-b-2 border-slate-900 pb-3">
                  <span className="bg-slate-900 text-white text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-widest">
                    SEC-H • Engenharia Clínica & Manutenção
                  </span>
                  <h2 className="text-base font-black text-slate-900 uppercase mt-2 leading-tight">
                    CLÍNICA MATERNO-INFANTIL DOMINGOS LOURENÇO
                  </h2>
                </div>

                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3">
                  <span className="text-[9px] font-black uppercase tracking-widest text-amber-800 block">
                    📍 Local / Setor
                  </span>
                  <p className="text-sm font-black text-slate-900 uppercase mt-0.5 leading-snug">
                    {setorQrModal.nome}
                  </p>
                </div>

                <div className="flex justify-center py-1">
                  <img
                    src={gerarImagemQrUrl(setorQrModal.id)}
                    alt={`QR Code ${setorQrModal.nome}`}
                    className="w-52 h-52 border-4 border-slate-900 rounded-2xl p-2 bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <p className="text-xs font-black text-slate-900 uppercase">
                    Aponte a câmera do celular para abrir um chamado
                  </p>
                  <p className="text-[10px] font-bold text-slate-500">
                    Não precisa de senha • Atendimento rápido no setor
                  </p>
                </div>
              </div>

              <div className="space-y-2 print:hidden">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopiarLinkQr(setorQrModal.id)}
                    className="flex-1 py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-black text-xs uppercase transition-all cursor-pointer"
                  >
                    {linkCopiado ? "✅ Link Copiado!" : "🔗 Copiar Link"}
                  </button>

                  <a
                    href={gerarUrlChamadoSetor(setorQrModal.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 py-2.5 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl font-black text-xs uppercase text-center transition-all"
                  >
                    👁️ Testar Tela ↗
                  </a>
                </div>

                <button
                  type="button"
                  onClick={() => { setImprimindoLote(false); window.print(); }}
                  className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg active:scale-95 transition-all cursor-pointer"
                >
                  🖨️ Imprimir Placa Individual
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default GestaoSetores;