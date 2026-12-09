import { useEffect, useState } from 'react';

const Fornecedores = () => {
  const [fornecedores, setFornecedores] = useState([]);
  const [busca, setBusca] = useState('');
  const [filtroEspecialidade, setFiltroEspecialidade] = useState('todos');
  const [filtroStatus, setFiltroStatus] = useState('todos'); // 'todos' | 'Ativo' | 'Inativo' | 'contrato_vencendo'
  const [loading, setLoading] = useState(true);
  const [exportando, setExportando] = useState(false);

  // Paginação Padronizada
  const [paginaAtual, setPaginaAtual] = useState(1);
  const [itensPorPagina, setItensPorPagina] = useState(15);

  // Modal Cadastro / Edição
  const [modalAberta, setModalAberta] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [contratoAtualUrl, setContratoAtualUrl] = useState(null);

  const estadoInicial = {
    nome_fantasia: '',
    razao_social: '',
    cnpj: '',
    contato: '',
    telefone: '',
    email: '',
    especialidade: '',
    numero_contrato: '',
    vencimento_contrato: '',
    sla_horas: '',
    observacoes: '',
    status: 'Ativo'
  };
  const [form, setForm] = useState(estadoInicial);
  const [arquivoContrato, setArquivoContrato] = useState(null);

  // Modal Extrato / Auditoria Rápida do Fornecedor
  const [extratoModal, setExtratoModal] = useState({ aberto: false, loading: false, dados: null });

  const API_URL = '/api';
  const BASE_URL = '';

  const obterNivelUsuario = () => {
    try {
      const savedUser = localStorage.getItem('user');
      return savedUser ? JSON.parse(savedUser).nivel : '';
    } catch {
      return '';
    }
  };

  // =========================================================================
  // MÁSCARAS DE FORMATAÇÃO (CNPJ & TELEFONE)
  // =========================================================================
  const formatarCnpj = (valor) => {
    const nums = valor.replace(/\D/g, '').slice(0, 14);
    return nums
      .replace(/^(\d{2})(\d)/, '$1.$2')
      .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1/$2')
      .replace(/(\d{4})(\d)/, '$1-$2');
  };

  const formatarTelefone = (valor) => {
    const nums = valor.replace(/\D/g, '').slice(0, 11);
    if (nums.length <= 10) {
      return nums
        .replace(/^(\d{2})(\d)/, '($1) $2')
        .replace(/(\d{4})(\d)/, '$1-$2');
    }
    return nums
      .replace(/^(\d{2})(\d)/, '($1) $2')
      .replace(/(\d{5})(\d)/, '$1-$2');
  };

  const carregarFornecedores = () => {
    setLoading(true);
    fetch(`${API_URL}/fornecedores`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-usuario-nivel': obterNivelUsuario()
      }
    })
      .then(res => {
        if (!res.ok) throw new Error(`Status ${res.status}`);
        return res.json();
      })
      .then(data => setFornecedores(Array.isArray(data) ? data : []))
      .catch(err => console.error("Erro ao buscar fornecedores:", err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    carregarFornecedores();
  }, []);

  useEffect(() => {
    setPaginaAtual(1);
  }, [busca, filtroEspecialidade, filtroStatus, itensPorPagina]);

  // 📊 EXPORTAR EXCEL (.XLSX)
  const handleExportarExcel = async () => {
    setExportando(true);
    try {
      const res = await fetch(`${API_URL}/relatorios/exportar/fornecedores`, {
        headers: { 'x-usuario-nivel': obterNivelUsuario() }
      });

      if (!res.ok) throw new Error("Falha ao gerar arquivo Excel.");

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = `catalogo_fornecedores_${new Date().toISOString().slice(0, 10)}.xlsx`;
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

  const abrirNovo = () => {
    setEditandoId(null);
    setContratoAtualUrl(null);
    setForm(estadoInicial);
    setArquivoContrato(null);
    setModalAberta(true);
  };

  const prepararEdicao = (f) => {
    setEditandoId(f.id);
    setContratoAtualUrl(f.contrato_url || null);
    setForm({
      nome_fantasia: f.nome_fantasia || '',
      razao_social: f.razao_social || '',
      cnpj: f.cnpj || '',
      contato: f.contato || '',
      telefone: f.telefone || '',
      email: f.email || '',
      especialidade: f.especialidade || '',
      numero_contrato: f.numero_contrato || '',
      vencimento_contrato: f.vencimento_contrato ? f.vencimento_contrato.split('T')[0] : '',
      sla_horas: f.sla_horas || '',
      observacoes: f.observacoes || '',
      status: f.status || 'Ativo'
    });
    setArquivoContrato(null);
    setModalAberta(true);
  };

  const excluirFornecedor = (f) => {
    if (window.confirm(`Deseja remover ou inativar o fornecedor "${f.nome_fantasia}"?`)) {
      fetch(`${API_URL}/fornecedores/${f.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': obterNivelUsuario()
        }
      })
        .then(async res => {
          const data = await res.json();
          if (!res.ok) {
            alert(data.error || "Você não possui permissão para excluir registros.");
          } else {
            alert(data.message);
            carregarFornecedores();
          }
        })
        .catch(err => console.error("Erro ao deletar fornecedor:", err));
    }
  };

  const salvar = (e) => {
    e.preventDefault();
    const url = editandoId ? `${API_URL}/fornecedores/${editandoId}` : `${API_URL}/fornecedores`;

    const formData = new FormData();
    Object.keys(form).forEach(key => {
      formData.append(key, form[key] ?? '');
    });

    if (arquivoContrato) {
      formData.append('contrato', arquivoContrato);
    }

    fetch(url, {
      method: editandoId ? 'PUT' : 'POST',
      headers: {
        'x-usuario-nivel': obterNivelUsuario()
      },
      body: formData
    })
      .then(async res => {
        const data = await res.json();
        if (res.ok) {
          alert(editandoId ? "Fornecedor atualizado com sucesso! ✏️" : "Fornecedor cadastrado com sucesso! 🚚✨");
          carregarFornecedores();
          setModalAberta(false);
          setEditandoId(null);
          setForm(estadoInicial);
          setArquivoContrato(null);
        } else {
          alert(data.error || "Erro ao salvar os dados do fornecedor.");
        }
      })
      .catch(err => console.error("Erro na requisição salvar:", err));
  };

  const abrirExtratoFornecedor = async (f) => {
    setExtratoModal({ aberto: true, loading: true, dados: null });
    try {
      const res = await fetch(`${API_URL}/fornecedores/${f.id}/extrato-completo`, {
        headers: { 'x-usuario-nivel': obterNivelUsuario() }
      });
      const data = await res.json();
      setExtratoModal({ aberto: true, loading: false, dados: res.ok ? data : null });
    } catch {
      setExtratoModal({ aberto: false, loading: false, dados: null });
      alert("Erro ao consultar histórico do fornecedor.");
    }
  };

  // Lista única de especialidades cadastradas para filtro dinâmico
  const listaEspecialidades = Array.from(new Set(fornecedores.map(f => f.especialidade).filter(Boolean)));

  // Filtragem
  const fornecedoresFiltrados = fornecedores.filter(f => {
    const termo = busca.toLowerCase().trim();
    const bateBusca = !termo ||
      f.nome_fantasia?.toLowerCase().includes(termo) ||
      f.razao_social?.toLowerCase().includes(termo) ||
      f.cnpj?.includes(termo) ||
      f.contato?.toLowerCase().includes(termo) ||
      f.numero_contrato?.toLowerCase().includes(termo);

    const bateEspecialidade = filtroEspecialidade === 'todos' || f.especialidade === filtroEspecialidade;

    let bateStatus = true;
    if (filtroStatus === 'Ativo' || filtroStatus === 'Inativo') {
      bateStatus = f.status === filtroStatus;
    } else if (filtroStatus === 'contrato_vencendo') {
      bateStatus = f.dias_vencimento_contrato !== null && Number(f.dias_vencimento_contrato) <= 30;
    }

    return bateBusca && bateEspecialidade && bateStatus;
  });

  // Métricas
  const totalCadastrados = fornecedores.length;
  const totalAtivos = fornecedores.filter(f => f.status === 'Ativo').length;
  const totalComContrato = fornecedores.filter(f => f.contrato_url || f.numero_contrato).length;
  const totalContratosAlerta = fornecedores.filter(
    f => f.dias_vencimento_contrato !== null && Number(f.dias_vencimento_contrato) <= 30
  ).length;

  // Paginação Numérica
  const totalPaginas = Math.max(1, Math.ceil(fornecedoresFiltrados.length / itensPorPagina));
  const paginaSegura = Math.min(paginaAtual, totalPaginas);
  const indexInicio = (paginaSegura - 1) * itensPorPagina;
  const indexFim = indexInicio + itensPorPagina;
  const fornecedoresPaginados = fornecedoresFiltrados.slice(indexInicio, indexFim);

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

  if (loading) return (
    <div className="p-12 text-center text-slate-400 font-bold uppercase text-xs tracking-widest animate-pulse">
      Carregando catálogo de fornecedores e parceiros...
    </div>
  );

  return (
    <div className="p-6 bg-slate-50 min-h-screen font-sans text-slate-800">
      
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6 bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
        <div>
          <h1 className="text-xl font-black text-slate-800 tracking-tight flex items-center gap-2">
            <span className="bg-blue-500 p-2 rounded-xl text-white text-xs">🚚</span> GESTÃO DE FORNECEDORES
          </h1>
          <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-wider">
            Parceiros técnicos, contratos vigentes (RDC 509), SLA e histórico
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <input
            type="text"
            placeholder="🔍 Nome, CNPJ, contrato ou contato..."
            className="px-4 py-2.5 border-2 border-slate-100 rounded-xl w-full sm:w-72 outline-none focus:border-blue-500 transition-all text-xs font-bold bg-slate-50 text-slate-800"
            value={busca}
            onChange={e => setBusca(e.target.value)}
          />

          <button
            type="button"
            onClick={handleExportarExcel}
            disabled={exportando}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
            title="Exportar fornecedores para planilha"
          >
            <span>📊</span> {exportando ? "..." : "Excel"}
          </button>

          <button
            onClick={abrirNovo}
            className="bg-blue-600 text-white px-5 py-2.5 rounded-xl font-black shadow-lg shadow-blue-100 hover:bg-blue-700 active:scale-95 transition-all text-xs uppercase tracking-wider"
          >
            + Novo Fornecedor
          </button>
        </div>
      </div>

      {/* CARDS DE STATUS (KPIS INTERATIVOS) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <button
          type="button"
          onClick={() => { setFiltroStatus('todos'); setFiltroEspecialidade('todos'); }}
          className={`p-4 rounded-2xl border transition-all text-left flex items-center justify-between ${
            filtroStatus === 'todos' ? 'bg-slate-900 text-white border-slate-900 shadow-md' : 'bg-white border-slate-100 hover:bg-slate-50'
          }`}
        >
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest block text-slate-400">Total Cadastrados</span>
            <span className="text-xl font-black mt-0.5">{totalCadastrados}</span>
          </div>
          <span className="text-xl">🏢</span>
        </button>

        <button
          type="button"
          onClick={() => setFiltroStatus('Ativo')}
          className={`p-4 rounded-2xl border transition-all text-left flex items-center justify-between ${
            filtroStatus === 'Ativo' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-white border-slate-100 hover:bg-emerald-50/50'
          }`}
        >
          <div>
            <span className={`text-[10px] font-black uppercase tracking-widest block ${filtroStatus === 'Ativo' ? 'text-emerald-100' : 'text-slate-400'}`}>Homologados Ativos</span>
            <span className={`text-xl font-black mt-0.5 ${filtroStatus === 'Ativo' ? 'text-white' : 'text-emerald-600'}`}>{totalAtivos}</span>
          </div>
          <span className="text-xl">✅</span>
        </button>

        <button
          type="button"
          onClick={() => setFiltroStatus('contrato_vencendo')}
          className={`p-4 rounded-2xl border transition-all text-left flex items-center justify-between ${
            filtroStatus === 'contrato_vencendo' ? 'bg-rose-600 text-white border-rose-600 shadow-md' : 'bg-white border-slate-100 hover:bg-rose-50/50'
          }`}
        >
          <div>
            <span className={`text-[10px] font-black uppercase tracking-widest block ${filtroStatus === 'contrato_vencendo' ? 'text-rose-100' : 'text-slate-400'}`}>Contratos Vencendo (30d)</span>
            <span className={`text-xl font-black mt-0.5 ${filtroStatus === 'contrato_vencendo' ? 'text-white' : 'text-rose-600'}`}>{totalContratosAlerta}</span>
          </div>
          <span className="text-xl">⏳</span>
        </button>

        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Com Contrato Registrado</span>
            <span className="text-xl font-black text-blue-600 mt-0.5">{totalComContrato}</span>
          </div>
          <span className="text-xl">📄</span>
        </div>
      </div>

      {/* BARRA DE FILTRO POR RAMO / ESPECIALIDADE */}
      <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="text-[9px] font-black text-slate-400 uppercase block mb-0.5">Filtrar por Especialidade</label>
            <select
              className="px-3 py-2 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
              value={filtroEspecialidade}
              onChange={e => setFiltroEspecialidade(e.target.value)}
            >
              <option value="todos">⭐ Todas as Especialidades</option>
              {listaEspecialidades.map((esp, i) => (
                <option key={i} value={esp}>{esp}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[9px] font-black text-slate-400 uppercase block mb-0.5">Filtrar por Situação</label>
            <select
              className="px-3 py-2 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
              value={filtroStatus}
              onChange={e => setFiltroStatus(e.target.value)}
            >
              <option value="todos">Todos os Status</option>
              <option value="Ativo">🟢 Ativos</option>
              <option value="Inativo">🔴 Inativos</option>
              <option value="contrato_vencendo">⏳ Contrato Vencido / Vencendo</option>
            </select>
          </div>

          {(filtroEspecialidade !== 'todos' || filtroStatus !== 'todos' || busca) && (
            <button
              type="button"
              onClick={() => { setFiltroEspecialidade('todos'); setFiltroStatus('todos'); setBusca(''); }}
              className="mt-3 text-[10px] font-black text-rose-500 hover:underline uppercase"
            >
              ✕ Limpar Filtros
            </button>
          )}
        </div>

        <span className="text-[10px] font-bold text-slate-400 uppercase">
          <strong>{fornecedoresFiltrados.length}</strong> parceiro(s) localizado(s)
        </span>
      </div>

      {/* TABELA PRINCIPAL */}
      <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50/70 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
              <tr>
                <th className="p-5">Empresa / Status</th>
                <th className="p-5">CNPJ / Especialidade</th>
                <th className="p-5">Contrato & Vigência</th>
                <th className="p-5">Contato & Atendimento</th>
                <th className="p-5 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs font-medium">
              {fornecedoresPaginados.map(f => {
                const diasVenc = f.dias_vencimento_contrato !== null && f.dias_vencimento_contrato !== undefined
                  ? Number(f.dias_vencimento_contrato)
                  : null;
                const contratoVencido = diasVenc !== null && diasVenc < 0;
                const contratoVencendo = diasVenc !== null && diasVenc >= 0 && diasVenc <= 30;

                return (
                  <tr key={f.id} className={`transition-colors ${f.status === 'Inativo' ? 'bg-slate-50/80 opacity-70' : 'hover:bg-slate-50/60'}`}>
                    
                    {/* NOME / RAZÃO */}
                    <td className="p-5 align-top">
                      <div className="font-black text-slate-800 text-sm uppercase tracking-tight">{f.nome_fantasia}</div>
                      <div className="text-[10px] text-slate-400 font-bold mt-0.5 truncate max-w-xs">
                        {f.razao_social || 'Razão social não informada'}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <span className={`px-2.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${
                          f.status === 'Ativo' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                        }`}>
                          ● {f.status || 'Ativo'}
                        </span>
                        {Number(f.total_os) > 0 && (
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[9px] font-black uppercase">
                            {f.total_os} OS
                          </span>
                        )}
                      </div>
                    </td>

                    {/* CNPJ / ESPECIALIDADE */}
                    <td className="p-5 align-top">
                      <div className="text-[11px] font-black text-slate-600 bg-slate-100 inline-block px-2 py-0.5 rounded font-mono uppercase">
                        {f.cnpj || 'SEM CNPJ'}
                      </div>
                      <div className="text-[10px] text-blue-600 font-black mt-1.5 uppercase tracking-wider">
                        🏷️ {f.especialidade || 'Geral / Manutenção'}
                      </div>
                      {f.sla_horas && (
                        <div className="text-[10px] text-slate-500 font-bold mt-1">
                          ⏱️ SLA Contrato: <strong>{f.sla_horas}h</strong>
                        </div>
                      )}
                    </td>

                    {/* CONTRATO & VIGÊNCIA */}
                    <td className="p-5 align-top">
                      {f.numero_contrato || f.vencimento_contrato || f.contrato_url ? (
                        <div className="space-y-1">
                          {f.numero_contrato && (
                            <div className="font-mono text-[11px] font-bold text-slate-700">
                              Nº {f.numero_contrato}
                            </div>
                          )}
                          {f.vencimento_contrato && (
                            <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-black ${
                              contratoVencido
                                ? 'bg-rose-100 text-rose-700'
                                : contratoVencendo
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}>
                              {contratoVencido
                                ? `🚨 Vencido (${new Date(f.vencimento_contrato).toLocaleDateString('pt-BR')})`
                                : `Vence: ${new Date(f.vencimento_contrato).toLocaleDateString('pt-BR')}`}
                            </span>
                          )}
                          {!f.numero_contrato && !f.vencimento_contrato && f.contrato_url && (
                            <span className="text-[10px] font-bold text-blue-600">PDF Anexado</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-300 italic">Avulso / Sem contrato</span>
                      )}
                    </td>

                    {/* CONTATO & ATENDIMENTO */}
                    <td className="p-5 align-top space-y-1">
                      <div className="text-xs font-bold text-slate-700">
                        👤 {f.contato || 'Atendimento Geral'}
                      </div>

                      {f.email && (
                        <div className="text-[10px] font-mono text-slate-500">
                          <a href={`mailto:${f.email}`} className="text-blue-600 hover:underline truncate max-w-xs block" title={`Enviar e-mail para ${f.email}`}>
                            ✉️ {f.email}
                          </a>
                        </div>
                      )}

                      {f.telefone && (
                        <div className="text-[10px] text-slate-600 font-bold">
                          <a
                            href={`https://wa.me/55${f.telefone.replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-700 hover:underline"
                            title="Chamar no WhatsApp"
                          >
                            📞 {f.telefone}
                          </a>
                        </div>
                      )}
                    </td>

                    {/* AÇÕES */}
                    <td className="p-5 align-top">
                      <div className="flex justify-center items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => abrirExtratoFornecedor(f)}
                          className="p-2 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-800 hover:text-white transition-all text-xs"
                          title="Extrato Financeiro & Histórico de OS"
                        >
                          📊
                        </button>

                        {f.contrato_url ? (
                          <a
                            href={`${BASE_URL}${f.contrato_url}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 bg-blue-50 text-blue-600 rounded-xl hover:bg-blue-600 hover:text-white transition-all border border-blue-100 text-xs"
                            title="Visualizar Contrato PDF"
                          >
                            📄
                          </a>
                        ) : (
                          <span className="p-2 bg-slate-50 text-slate-300 rounded-xl border border-slate-100 cursor-not-allowed text-xs" title="Sem contrato anexado">
                            📄
                          </span>
                        )}

                        <button
                          onClick={() => prepararEdicao(f)}
                          className="p-2 bg-amber-50 text-amber-600 rounded-xl hover:bg-amber-500 hover:text-white transition-all border border-amber-100 text-xs"
                          title="Editar Fornecedor"
                        >
                          ✏️
                        </button>

                        <button
                          onClick={() => excluirFornecedor(f)}
                          className="p-2 bg-rose-50 text-rose-500 rounded-xl hover:bg-rose-500 hover:text-white transition-all border border-rose-100 text-xs"
                          title="Inativar ou Remover Fornecedor"
                        >
                          🗑️
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {fornecedoresFiltrados.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-center p-12 text-xs font-bold text-slate-400 italic">
                    Nenhum fornecedor localizado com os critérios aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* RODAPÉ DE PAGINAÇÃO NUMÉRICA PADRONIZADA */}
        {fornecedoresFiltrados.length > 0 && (
          <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-4">
            <div className="flex items-center gap-3 text-xs font-bold text-slate-500">
              <span>
                Mostrando <strong className="text-slate-800">{indexInicio + 1}</strong> a{' '}
                <strong className="text-slate-800">{Math.min(indexFim, fornecedoresFiltrados.length)}</strong> de{' '}
                <strong className="text-slate-800">{fornecedoresFiltrados.length}</strong> fornecedores
              </span>

              <select
                value={itensPorPagina}
                onChange={e => setItensPorPagina(Number(e.target.value))}
                className="p-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 font-bold text-[11px] outline-none cursor-pointer"
              >
                <option value={15}>15 / pág</option>
                <option value={30}>30 / pág</option>
                <option value={50}>50 / pág</option>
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
                        ? 'bg-blue-600 text-white shadow-sm'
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

      {/* ===================================================================== */}
      {/* MODAL 1: CADASTRO / EDIÇÃO DE FORNECEDOR                              */}
      {/* ===================================================================== */}
      {modalAberta && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden my-8 animate-in zoom-in duration-200">
            <div className={`p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center ${editandoId ? 'bg-amber-500' : 'bg-blue-600'}`}>
              <span>{editandoId ? '✏️ Editar Fornecedor' : '🆕 Novo Fornecedor'}</span>
              <button type="button" onClick={() => setModalAberta(false)} className="hover:scale-110 transition-transform text-sm font-bold">✕</button>
            </div>

            <form onSubmit={salvar} className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-slate-800 max-h-[82vh] overflow-y-auto">
              <div className="sm:col-span-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Nome Fantasia *</label>
                <input
                  type="text"
                  required
                  value={form.nome_fantasia}
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl outline-none focus:border-blue-400 font-bold text-xs bg-slate-50 text-slate-800"
                  onChange={e => setForm({ ...form, nome_fantasia: e.target.value })}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Razão Social</label>
                <input
                  type="text"
                  value={form.razao_social}
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl outline-none text-xs font-medium bg-slate-50 text-slate-800"
                  onChange={e => setForm({ ...form, razao_social: e.target.value })}
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">CNPJ</label>
                <input
                  type="text"
                  value={form.cnpj}
                  placeholder="00.000.000/0001-00"
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl outline-none font-mono text-xs bg-slate-50 text-slate-800 font-bold"
                  onChange={e => setForm({ ...form, cnpj: formatarCnpj(e.target.value) })}
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Especialidade / Ramo</label>
                <input
                  type="text"
                  value={form.especialidade}
                  placeholder="Ex: Engenharia Clínica, Gases, Refrigeração"
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl outline-none text-xs bg-slate-50 text-slate-800 font-bold"
                  onChange={e => setForm({ ...form, especialidade: e.target.value })}
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Representante / Contato</label>
                <input
                  type="text"
                  value={form.contato}
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl outline-none text-xs bg-slate-50 text-slate-800 font-bold"
                  onChange={e => setForm({ ...form, contato: e.target.value })}
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Telefone / WhatsApp</label>
                <input
                  type="text"
                  value={form.telefone}
                  placeholder="(21) 99999-9999"
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl outline-none text-xs font-medium bg-slate-50 text-slate-800"
                  onChange={e => setForm({ ...form, telefone: formatarTelefone(e.target.value) })}
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">E-mail Comercial / Chamados</label>
                <input
                  type="email"
                  value={form.email}
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl outline-none text-xs font-mono bg-slate-50 text-slate-800"
                  onChange={e => setForm({ ...form, email: e.target.value })}
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Status Cadastral</label>
                <select
                  value={form.status}
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl outline-none bg-slate-50 font-bold text-xs text-slate-800"
                  onChange={e => setForm({ ...form, status: e.target.value })}
                >
                  <option value="Ativo">🟢 Ativo</option>
                  <option value="Inativo">🔴 Inativo</option>
                </select>
              </div>

              {/* BLOCO DE DADOS CONTRATUAIS (RDC 509) */}
              <div className="sm:col-span-2 bg-blue-50/50 p-4 rounded-2xl border border-blue-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[9px] font-black text-blue-700 uppercase block mb-1">Nº do Contrato</label>
                  <input
                    type="text"
                    placeholder="Ex: CT-2026/04"
                    value={form.numero_contrato}
                    onChange={e => setForm({ ...form, numero_contrato: e.target.value })}
                    className="w-full p-2 border border-blue-100 rounded-xl text-xs font-bold bg-white text-slate-800"
                  />
                </div>
                <div>
                  <label className="text-[9px] font-black text-blue-700 uppercase block mb-1">Vencimento Contrato</label>
                  <input
                    type="date"
                    value={form.vencimento_contrato}
                    onChange={e => setForm({ ...form, vencimento_contrato: e.target.value })}
                    className="w-full p-2 border border-blue-100 rounded-xl text-xs font-bold bg-white text-slate-800"
                  />
                </div>
                <div>
                  <label className="text-[9px] font-black text-blue-700 uppercase block mb-1">SLA Atendimento (Horas)</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Ex: 24"
                    value={form.sla_horas}
                    onChange={e => setForm({ ...form, sla_horas: e.target.value })}
                    className="w-full p-2 border border-blue-100 rounded-xl text-xs font-bold bg-white text-slate-800"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Observações / Escopo Coberto</label>
                <textarea
                  rows={2}
                  placeholder="Ex: Contrato cobre preventiva mensal e corretiva sem peças nos respiradores da UTI..."
                  value={form.observacoes}
                  onChange={e => setForm({ ...form, observacoes: e.target.value })}
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl outline-none text-xs font-medium bg-slate-50 text-slate-800"
                />
              </div>

              {/* UPLOAD DE CONTRATO EM PDF */}
              <div className="sm:col-span-2 bg-slate-50 p-4 rounded-2xl border-2 border-dashed border-slate-200">
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                    Anexar Contrato / Alvará (PDF ou Imagem)
                  </label>
                  {contratoAtualUrl && (
                    <a
                      href={`${BASE_URL}${contratoAtualUrl}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] font-black text-blue-600 hover:underline uppercase"
                    >
                      📄 Ver arquivo atual salvo
                    </a>
                  )}
                </div>
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  className="text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-black file:bg-slate-800 file:text-white hover:file:bg-slate-900 file:cursor-pointer"
                  onChange={e => setArquivoContrato(e.target.files[0])}
                />
                {contratoAtualUrl && (
                  <p className="text-[10px] text-slate-400 mt-1">
                    Se deixar vazio, o contrato atual será mantido.
                  </p>
                )}
              </div>

              {/* RODAPÉ DO FORMULÁRIO */}
              <div className="sm:col-span-2 flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button type="button" onClick={() => setModalAberta(false)} className="px-6 py-3 text-slate-400 font-black text-[10px] uppercase tracking-widest hover:text-slate-600 transition-colors">
                  Cancelar
                </button>
                <button type="submit" className={`px-8 py-3 rounded-2xl text-white font-black text-xs uppercase tracking-widest shadow-xl transition-all active:scale-95 ${editandoId ? 'bg-amber-500 shadow-amber-100' : 'bg-blue-600 shadow-blue-100'}`}>
                  {editandoId ? 'Atualizar Fornecedor' : 'Salvar Fornecedor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: EXTRATO FINANCEIRO & HISTÓRICO DO FORNECEDOR                 */}
      {/* ===================================================================== */}
      {extratoModal.aberto && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-150">
            <div className="bg-slate-900 p-5 text-white flex justify-between items-center">
              <div>
                <h2 className="text-xs font-black uppercase tracking-widest">
                  📊 Extrato Consolidado — {extratoModal.dados?.fornecedor?.nome_fantasia || 'Carregando...'}
                </h2>
                <p className="text-[10px] text-slate-400 uppercase mt-0.5">
                  Histórico de OSs, Orçamentos Aprovados, Notas Fiscais e Custódia
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExtratoModal({ aberto: false, loading: false, dados: null })}
                className="bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-xl text-xs font-black"
              >
                ✕
              </button>
            </div>

            <div className="p-6 max-h-[80vh] overflow-y-auto space-y-5">
              {extratoModal.loading || !extratoModal.dados ? (
                <div className="py-10 text-center text-xs font-bold text-slate-400">
                  Consolidando histórico financeiro e técnico...
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
                      <span className="text-[9px] font-black text-slate-400 uppercase block">Gasto em OS</span>
                      <span className="text-base font-black text-slate-800">
                        R$ {Number(extratoModal.dados.resumo_financeiro.total_gasto_chamados || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="bg-emerald-50 p-3.5 rounded-2xl border border-emerald-100">
                      <span className="text-[9px] font-black text-emerald-700 uppercase block">Orç. Aprovados</span>
                      <span className="text-base font-black text-emerald-700">
                        R$ {Number(extratoModal.dados.resumo_financeiro.total_orcamentos_aprovados || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="bg-blue-50 p-3.5 rounded-2xl border border-blue-100">
                      <span className="text-[9px] font-black text-blue-700 uppercase block">Notas Fiscais</span>
                      <span className="text-base font-black text-blue-700">
                        R$ {Number(extratoModal.dados.resumo_financeiro.total_notas_fiscais || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="bg-amber-50 p-3.5 rounded-2xl border border-amber-100">
                      <span className="text-[9px] font-black text-amber-700 uppercase block">Chamados / Saídas</span>
                      <span className="text-base font-black text-amber-700">
                        {extratoModal.dados.chamados.length} OS / {extratoModal.dados.resumo_financeiro.total_saidas_prontuario} Saídas
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                      Últimas Ordens de Serviço Vinculadas ({extratoModal.dados.chamados.length})
                    </h3>
                    {extratoModal.dados.chamados.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">Nenhuma OS vinculada a este fornecedor.</p>
                    ) : (
                      <div className="border border-slate-100 rounded-2xl overflow-hidden">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-400">
                            <tr>
                              <th className="p-3">OS</th>
                              <th className="p-3">Equipamento / Assunto</th>
                              <th className="p-3">Status</th>
                              <th className="p-3 text-right">Valor</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {extratoModal.dados.chamados.slice(0, 10).map(c => (
                              <tr key={c.id}>
                                <td className="p-3 font-mono font-bold text-blue-600">#{c.id}</td>
                                <td className="p-3">
                                  <div className="font-bold text-slate-800">{c.equipamento_nome || c.titulo}</div>
                                  <div className="text-[10px] text-slate-400">{c.setor_nome || 'Geral'}</div>
                                </td>
                                <td className="p-3 text-[10px] font-black uppercase">{c.status}</td>
                                <td className="p-3 text-right font-mono font-bold">
                                  R$ {Number(c.custo_servico || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Fornecedores;