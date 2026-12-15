import { useEffect, useState, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';

const Preventivas = () => {
    const [dados, setDados] = useState([]);
    const [setores, setSetores] = useState([]);
    const [tipos, setTipos] = useState([]);
    const [loading, setLoading] = useState(true);
    const [exportando, setExportando] = useState(false);
    const [imprimindoTudo, setImprimindoTudo] = useState(false);

    // Controle de Modais e Formulário
    const [modalBaixa, setModalBaixa] = useState(false);
    const [selecionado, setSelecionado] = useState(null);
    const [relatorio, setRelatorio] = useState('');
    const [arquivoLaudo, setArquivoLaudo] = useState(null);

    // Segmentação e Modos de Visualização
    const [abaDominio, setAbaDominio] = useState('todos'); // 'todos' | 'pmoc' | 'clinica' | 'infra'
    const [modoAgrupamento, setModoAgrupamento] = useState('setor'); // 'setor' | 'tipo' | 'lista'
    const [gruposRecolhidos, setGruposRecolhidos] = useState({});

    // Estados dos Filtros Dinâmicos
    const [busca, setBusca] = useState('');
    const [setorSelecionado, setSetorSelecionado] = useState('todos');
    const [tipoSelecionado, setTipoSelecionado] = useState('todos');
    const [filtroStatusCard, setFiltroStatusCard] = useState('todos');

    // Paginação (usada no modo 'lista')
    const [paginaAtual, setPaginaAtual] = useState(1);
    const itensPorPagina = 15;

    const timerImpressaoRef = useRef(null);
    const API_URL = '/api';

    const obterNivelUsuario = () => {
        const savedUser = localStorage.getItem('user');
        return savedUser ? JSON.parse(savedUser).nivel : '';
    };

    const carregarDados = async () => {
        setLoading(true);
        try {
            const headersComNivel = {
                'Content-Type': 'application/json',
                'x-usuario-nivel': obterNivelUsuario()
            };

            const [resPreventivas, resSetores, resTipos] = await Promise.all([
                fetch(`${API_URL}/preventivas`, { headers: headersComNivel }).then(res => res.json()),
                fetch(`${API_URL}/setores`, { headers: headersComNivel }).then(res => res.json()),
                fetch(`${API_URL}/tipos-equipamentos`, { headers: headersComNivel }).then(res => res.json())
            ]);

            setDados(Array.isArray(resPreventivas) ? resPreventivas : []);
            setSetores(Array.isArray(resSetores) ? resSetores : []);
            setTipos(Array.isArray(resTipos) ? resTipos : []);
        } catch (err) {
            console.error("Erro ao carregar dados de preventivas:", err);
            setDados([]);
            setSetores([]);
            setTipos([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { carregarDados(); }, []);

    // Classificação automática por Domínio Técnico (PMOC vs Infra vs Engenharia Clínica)
    const classificarDominio = (item) => {
        const texto = `${item.tipo_nome || ''} ${item.nome || ''}`.toUpperCase();
        if (
            texto.includes('AR CONDICIONADO') ||
            texto.includes('SPLIT') ||
            texto.includes('ACJ') ||
            texto.includes('EXAUSTOR') ||
            texto.includes('CORTINA DE AR') ||
            texto.includes('CLIMATIZ') ||
            texto.includes('FANCOIL') ||
            texto.includes('CHILLER')
        ) {
            return 'pmoc';
        }
        if (
            texto.includes('VACUO') ||
            texto.includes('VÁCUO') ||
            texto.includes('COMPRESSOR') ||
            texto.includes('GERADOR') ||
            texto.includes('BOMBA') ||
            texto.includes('NOBREAK') ||
            texto.includes('QUADRO') ||
            texto.includes('TRANSFORMADOR') ||
            texto.includes('BEBEDOURO')
        ) {
            return 'infra';
        }
        return 'clinica';
    };

    // Impressão respeitando exatamente os filtros ativos e sem corte de paginação
    const handleImprimirCompleto = () => {
        if (timerImpressaoRef.current) clearTimeout(timerImpressaoRef.current);
        setImprimindoTudo(true);
        setGruposRecolhidos({});

        requestAnimationFrame(() => {
            timerImpressaoRef.current = setTimeout(() => {
                window.print();
            }, 250);
        });
    };

    useEffect(() => {
        const handleAposImprimir = () => {
            if (timerImpressaoRef.current) clearTimeout(timerImpressaoRef.current);
            setImprimindoTudo(false);
        };
        window.addEventListener('afterprint', handleAposImprimir);
        return () => {
            if (timerImpressaoRef.current) clearTimeout(timerImpressaoRef.current);
            window.removeEventListener('afterprint', handleAposImprimir);
        };
    }, []);

    // Exportar Planilha Excel
    const handleExportarExcel = async () => {
        setExportando(true);
        try {
            const res = await fetch(`${API_URL}/relatorios/exportar/preventivas`, {
                headers: { 'x-usuario-nivel': obterNivelUsuario() }
            });

            if (!res.ok) throw new Error("Falha ao gerar arquivo Excel.");

            const blob = await res.blob();
            const downloadUrl = window.URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = downloadUrl;
            a.download = `cronograma_preventivas_${new Date().toISOString().slice(0, 10)}.xlsx`;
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

    const handleBaixa = (e) => {
        e.preventDefault();
        const userLogado = localStorage.getItem('user');
        const tecnicoNome = userLogado ? JSON.parse(userLogado).nome : 'Técnico do Sistema';

        const formData = new FormData();
        formData.append('equipamento_id', selecionado.id);
        formData.append('relatorio_tecnico', relatorio);
        formData.append('tecnico_nome', tecnicoNome);

        if (arquivoLaudo) {
            formData.append('arquivo', arquivoLaudo);
        }

        fetch(`${API_URL}/preventivas/baixa`, {
            method: 'POST',
            headers: {
                'x-usuario-nivel': obterNivelUsuario()
            },
            body: formData
        }).then((res) => {
            if (res.ok) {
                alert("Baixa de preventiva registrada e cronologia atualizada! 📅🎉");
                setModalBaixa(false);
                setRelatorio('');
                setArquivoLaudo(null);
                carregarDados();
            } else {
                alert("Erro ao registrar a baixa da preventiva.");
            }
        });
    };

    const obterLocalizacaoCompleta = (p) => {
        if (p.setor_completo) return p.setor_completo;
        if (p.setor_pai_nome) return `${p.setor_pai_nome} > ${p.setor_nome}`;
        return p.setor_nome || 'Setor não definido';
    };

    // Contadores por Domínio (para as abas superiores)
    const contadoresDominio = useMemo(() => {
        return dados.reduce((acc, item) => {
            const dom = classificarDominio(item);
            acc.todos++;
            acc[dom]++;
            if (item.dias_restantes < 0) {
                acc.atrasadasPorDominio[dom]++;
            }
            return acc;
        }, {
            todos: 0,
            pmoc: 0,
            clinica: 0,
            infra: 0,
            atrasadasPorDominio: { pmoc: 0, clinica: 0, infra: 0 }
        });
    }, [dados]);

    // Dados filtrados pelo Domínio + Busca + Setor + Tipo (base para KPIs da aba ativa)
    const dadosBaseDominio = useMemo(() => {
        return dados.filter(p => {
            if (abaDominio !== 'todos' && classificarDominio(p) !== abaDominio) return false;

            const termo = busca.trim().toLowerCase();
            const localizacao = obterLocalizacaoCompleta(p).toLowerCase();

            const matchesBusca =
                !termo ||
                (p.nome && p.nome.toLowerCase().includes(termo)) ||
                (p.patrimonio && p.patrimonio.toLowerCase().includes(termo)) ||
                localizacao.includes(termo) ||
                (p.tipo_nome && p.tipo_nome.toLowerCase().includes(termo));

            const matchesSetor = setorSelecionado === 'todos' || String(p.setor_id) === String(setorSelecionado);
            const matchesTipo = tipoSelecionado === 'todos' || String(p.tipo_id) === String(tipoSelecionado);

            return matchesBusca && matchesSetor && matchesTipo;
        });
    }, [dados, abaDominio, busca, setorSelecionado, tipoSelecionado]);

    // KPIs dinâmicos da aba/filtro selecionado
    const totais = useMemo(() => {
        return dadosBaseDominio.reduce((acc, curr) => {
            if (curr.dias_restantes < 0) acc.atrasadas++;
            else if (curr.dias_restantes <= 15) acc.criticas++;
            else acc.emDia++;
            return acc;
        }, { atrasadas: 0, criticas: 0, emDia: 0 });
    }, [dadosBaseDominio]);

    // Aplicação final de todos os filtros (Domínio + Busca + Setor + Tipo + Status do Card)
    const dadosFiltrados = useMemo(() => {
        return dadosBaseDominio.filter(p => {
            if (filtroStatusCard === 'atrasadas') return p.dias_restantes < 0;
            if (filtroStatusCard === 'criticas') return p.dias_restantes >= 0 && p.dias_restantes <= 15;
            if (filtroStatusCard === 'emDia') return p.dias_restantes > 15;
            return true;
        });
    }, [dadosBaseDominio, filtroStatusCard]);

    // Resumo textual dos filtros ativos para exibir na impressão
    const resumoFiltrosAtivos = useMemo(() => {
        const partes = [];
        if (abaDominio !== 'todos') {
            partes.push(
                `Domínio: ${abaDominio === 'pmoc' ? 'PMOC' : abaDominio === 'infra' ? 'Infraestrutura' : 'Engenharia Clínica'}`
            );
        }
        if (setorSelecionado !== 'todos') {
            const sObj = setores.find(s => String(s.id) === String(setorSelecionado));
            const nomeS = sObj ? (sObj.setor_pai_nome ? `${sObj.setor_pai_nome} > ${sObj.nome}` : sObj.nome) : setorSelecionado;
            partes.push(`Setor: ${nomeS}`);
        }
        if (tipoSelecionado !== 'todos') {
            const tObj = tipos.find(t => String(t.id) === String(tipoSelecionado));
            partes.push(`Tipo: ${tObj ? tObj.nome : tipoSelecionado}`);
        }
        if (filtroStatusCard !== 'todos') {
            partes.push(
                `Status: ${filtroStatusCard === 'atrasadas' ? 'Atrasadas' : filtroStatusCard === 'criticas' ? 'Atenção (15d)' : 'Em Dia'}`
            );
        }
        if (busca.trim()) {
            partes.push(`Busca: "${busca.trim()}"`);
        }
        return partes.length > 0 ? partes.join(' • ') : 'Todos os registros (sem filtro específico)';
    }, [abaDominio, setorSelecionado, tipoSelecionado, filtroStatusCard, busca, setores, tipos]);

    // Agrupamento inteligente construído EXCLUSIVAMENTE a partir de dadosFiltrados
    const gruposSegmentados = useMemo(() => {
        if (modoAgrupamento === 'lista') return [];

        const mapa = {};
        dadosFiltrados.forEach(item => {
            const chave = modoAgrupamento === 'setor'
                ? obterLocalizacaoCompleta(item)
                : (item.tipo_nome || 'Outros Equipamentos');

            if (!mapa[chave]) {
                mapa[chave] = {
                    titulo: chave,
                    itens: [],
                    atrasados: 0,
                    criticos: 0,
                    emDia: 0
                };
            }
            mapa[chave].itens.push(item);
            if (item.dias_restantes < 0) mapa[chave].atrasados++;
            else if (item.dias_restantes <= 15) mapa[chave].criticos++;
            else mapa[chave].emDia++;
        });

        return Object.values(mapa).sort((a, b) => {
            if (b.atrasados !== a.atrasados) return b.atrasados - a.atrasados;
            if (b.criticos !== a.criticos) return b.criticos - a.criticos;
            return a.titulo.localeCompare(b.titulo);
        });
    }, [dadosFiltrados, modoAgrupamento]);

    const toggleGrupo = (titulo) => {
        setGruposRecolhidos(prev => ({ ...prev, [titulo]: !prev[titulo] }));
    };

    const expandirOuRecolherTodos = (recolher) => {
        if (!recolher) {
            setGruposRecolhidos({});
            return;
        }
        const novo = {};
        gruposSegmentados.forEach(g => { novo[g.titulo] = true; });
        setGruposRecolhidos(novo);
    };

    const formatarDataLocal = (dataStr) => {
        if (!dataStr || String(dataStr).startsWith('1970')) return 'Nunca Realizada';
        const apenasData = String(dataStr).split('T')[0];
        const partes = apenasData.split('-');
        if (partes.length === 3) {
            const [ano, mes, dia] = partes;
            return `${dia.padStart(2, '0')}/${mes.padStart(2, '0')}/${ano}`;
        }
        return '---';
    };

    const alternarFiltroCard = (tipoCard) => {
        setFiltroStatusCard(prev => prev === tipoCard ? 'todos' : tipoCard);
        setPaginaAtual(1);
    };

    const totalPaginas = Math.ceil(dadosFiltrados.length / itensPorPagina) || 1;
    const indexInicio = (paginaAtual - 1) * itensPorPagina;
    const dadosPaginados = imprimindoTudo
        ? dadosFiltrados
        : dadosFiltrados.slice(indexInicio, indexInicio + itensPorPagina);

    // Renderizador reutilizável de linha da tabela
    const renderLinhaEquipamento = (p, ocultarColunaLocal = false) => {
        const temPai = Boolean(p.setor_pai_nome);
        const isAtrasada = p.dias_restantes < 0;
        const isVenceHoje = p.dias_restantes === 0;
        const isCritica = p.dias_restantes > 0 && p.dias_restantes <= 15;

        const rowStyle = isAtrasada
            ? 'bg-red-50/40 hover:bg-red-50/70 border-l-4 border-l-red-500'
            : isVenceHoje
            ? 'bg-amber-100/40 hover:bg-amber-100/70 border-l-4 border-l-amber-500'
            : isCritica
            ? 'bg-amber-50/30 hover:bg-amber-50/60 border-l-4 border-l-amber-400'
            : 'hover:bg-slate-50/60 border-l-4 border-l-transparent';

        return (
            <tr key={p.id} className={`transition-colors text-slate-800 ${rowStyle}`}>
                <td className="p-3.5">
                    <div className="font-black text-slate-700 uppercase">{p.nome}</div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-2">
                        <span>Patrimônio: {p.patrimonio || 'S/P'}</span>
                        {ocultarColunaLocal && <span className="text-slate-500 font-sans font-bold uppercase">• {p.tipo_nome}</span>}
                    </div>
                </td>
                {!ocultarColunaLocal && (
                    <td className="p-3.5">
                        {temPai ? (
                            <div className="flex flex-col">
                                <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-1">
                                    <span>🏢</span> {p.setor_pai_nome}
                                </span>
                                <span className="font-black text-blue-600 uppercase tracking-wide text-xs">
                                    {p.setor_nome || 'Setor não definido'}
                                </span>
                            </div>
                        ) : (
                            <div className="font-black text-blue-600 uppercase tracking-wider">
                                {p.setor_nome || 'Setor não definido'}
                            </div>
                        )}
                        <div className="text-[9px] text-slate-400 font-bold uppercase mt-0.5">{p.tipo_nome}</div>
                    </td>
                )}
                {ocultarColunaLocal && modoAgrupamento === 'tipo' && (
                    <td className="p-3.5">
                        <div className="font-black text-blue-600 uppercase tracking-wide text-xs">
                            {obterLocalizacaoCompleta(p)}
                        </div>
                    </td>
                )}
                <td className="p-3.5">
                    <div className="font-bold text-slate-700 flex items-center gap-1">
                        <span>📅</span>
                        <span>{p.data_vencimento ? formatarDataLocal(p.data_vencimento) : '---'}</span>
                        <span className="text-[10px] text-slate-400 font-normal">({p.periodicidade_preventiva}d)</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5 font-medium">Última: {formatarDataLocal(p.data_ultima_preventiva)}</div>
                </td>
                <td className="p-3.5">
                    {isAtrasada ? (
                        <span className="px-3 py-1 rounded-xl text-[9px] font-black uppercase tracking-wider inline-flex items-center gap-1 bg-red-100 text-red-700 border border-red-200">
                            🚨 Atrasada há {Math.abs(p.dias_restantes)} dias
                        </span>
                    ) : isVenceHoje ? (
                        <span className="px-3 py-1 rounded-xl text-[9px] font-black uppercase tracking-wider inline-flex items-center gap-1 bg-amber-500 text-white border border-amber-600 shadow-sm">
                            ⚡ Vence Hoje
                        </span>
                    ) : p.dias_restantes <= 7 ? (
                        <span className="px-3 py-1 rounded-xl text-[9px] font-black uppercase tracking-wider inline-flex items-center gap-1 bg-amber-100 text-amber-800 border border-amber-300">
                            ⚠️ Restam {p.dias_restantes} dias (Semana)
                        </span>
                    ) : isCritica ? (
                        <span className="px-3 py-1 rounded-xl text-[9px] font-black uppercase tracking-wider inline-block bg-amber-50 text-amber-700 border border-amber-200">
                            ⏳ Restam {p.dias_restantes} dias
                        </span>
                    ) : (
                        <span className="px-3 py-1 rounded-xl text-[9px] font-black uppercase tracking-wider inline-block bg-green-50 text-green-600 border border-green-100">
                            ✅ Restam {p.dias_restantes} dias
                        </span>
                    )}
                </td>
                <td className="p-3.5 text-center hide-print">
                    <div className="flex items-center justify-center gap-1.5">
                        <Link
                            to={`/prontuario/${p.id}`}
                            className="p-2 bg-blue-50 text-blue-600 hover:bg-blue-600 hover:text-white rounded-xl transition-all border border-blue-100 text-xs"
                            title="Ver Prontuário do Equipamento"
                        >
                            📋
                        </Link>

                        <button
                            onClick={() => { setSelecionado(p); setModalBaixa(true); }}
                            className="bg-green-600 hover:bg-green-700 text-white px-3.5 py-2 rounded-xl font-black text-[10px] uppercase shadow-md transition-all active:scale-[0.95] flex items-center gap-1 cursor-pointer"
                        >
                            <span>🔧</span> Dar Baixa
                        </button>
                    </div>
                </td>
            </tr>
        );
    };

    if (loading) return (
        <div className="p-10 text-center animate-pulse text-slate-500 font-black tracking-widest uppercase text-xs">
            ⌛ Mapeando cronograma e rotinas de PMOC...
        </div>
    );

    return (
        <div className="p-6 bg-slate-50 min-h-screen font-sans text-slate-800">

            {/* ESTILO DE IMPRESSÃO */}
            <style>{`
                @media print {
                    @page {
                        size: A4 portrait;
                        margin: 10mm;
                    }
                    body {
                        background: white !important;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                    body * {
                        visibility: hidden;
                    }
                    .relatorio-container,
                    .relatorio-container * {
                        visibility: visible;
                    }
                    .relatorio-container {
                        position: relative !important;
                        left: 0 !important;
                        top: 0 !important;
                        width: 100% !important;
                        margin: 0 !important;
                        padding: 0 !important;
                        overflow: visible !important;
                    }
                    .relatorio-container .overflow-x-auto {
                        overflow: visible !important;
                    }
                    tr {
                        page-break-inside: avoid !important;
                        break-inside: avoid !important;
                    }
                    thead {
                        display: table-header-group !important;
                    }
                    .hide-print {
                        display: none !important;
                    }
                }
            `}</style>

            {/* BARRA SUPERIOR DE AÇÕES */}
            <div className="flex flex-wrap justify-between items-center mb-5 hide-print gap-3">
                {/* SELETOR DE MODO DE VISUALIZAÇÃO */}
                <div className="bg-white p-1.5 rounded-2xl border border-slate-200 shadow-2xs flex items-center gap-1">
                    <button
                        type="button"
                        onClick={() => setModoAgrupamento('setor')}
                        className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                            modoAgrupamento === 'setor' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-500 hover:bg-slate-100'
                        }`}
                    >
                        🏢 Por Setor / Andar
                    </button>
                    <button
                        type="button"
                        onClick={() => setModoAgrupamento('tipo')}
                        className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                            modoAgrupamento === 'tipo' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-500 hover:bg-slate-100'
                        }`}
                    >
                        ⚙️ Por Tipo
                    </button>
                    <button
                        type="button"
                        onClick={() => { setModoAgrupamento('lista'); setPaginaAtual(1); }}
                        className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                            modoAgrupamento === 'lista' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-500 hover:bg-slate-100'
                        }`}
                    >
                        📄 Lista Única
                    </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {modoAgrupamento !== 'lista' && gruposSegmentados.length > 0 && (
                        <div className="flex gap-1 mr-1">
                            <button
                                type="button"
                                onClick={() => expandirOuRecolherTodos(false)}
                                className="bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 font-bold px-3 py-2 rounded-xl text-[10px] uppercase cursor-pointer"
                            >
                                Expandir Todos
                            </button>
                            <button
                                type="button"
                                onClick={() => expandirOuRecolherTodos(true)}
                                className="bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 font-bold px-3 py-2 rounded-xl text-[10px] uppercase cursor-pointer"
                            >
                                Recolher Todos
                            </button>
                        </div>
                    )}

                    {filtroStatusCard !== 'todos' && (
                        <button
                            onClick={() => setFiltroStatusCard('todos')}
                            className="bg-slate-200 hover:bg-slate-300 text-slate-600 font-black px-4 py-2.5 rounded-xl text-[10px] uppercase tracking-wider transition-colors cursor-pointer"
                        >
                            ❌ Limpar Status
                        </button>
                    )}

                    <button
                        onClick={handleExportarExcel}
                        disabled={exportando}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest shadow-md transition-all active:scale-95 flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                        <span>📊</span> {exportando ? "Gerando..." : "Excel"}
                    </button>

                    <button
                        onClick={handleImprimirCompleto}
                        className="bg-slate-800 hover:bg-slate-700 text-white px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest active:scale-95 transition-transform shadow-md flex items-center gap-2 cursor-pointer"
                    >
                        <span>🖨️</span> {imprimindoTudo ? "Preparando..." : "Imprimir / PDF"}
                    </button>
                </div>
            </div>

            {/* ABAS DE SEGMENTAÇÃO POR DOMÍNIO TÉCNICO */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5 hide-print">
                <button
                    type="button"
                    onClick={() => { setAbaDominio('todos'); setPaginaAtual(1); }}
                    className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                        abaDominio === 'todos'
                            ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                            : 'bg-white text-slate-700 border-slate-100 hover:border-slate-300'
                    }`}
                >
                    <div>
                        <span className={`text-[10px] font-black uppercase tracking-widest block ${abaDominio === 'todos' ? 'text-slate-400' : 'text-slate-400'}`}>
                            Parque Completo
                        </span>
                        <span className="text-base font-black mt-0.5 block">📋 Todos ({contadoresDominio.todos})</span>
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => { setAbaDominio('pmoc'); setPaginaAtual(1); }}
                    className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                        abaDominio === 'pmoc'
                            ? 'bg-sky-600 text-white border-sky-600 shadow-md'
                            : 'bg-white text-slate-700 border-slate-100 hover:border-sky-300'
                    }`}
                >
                    <div>
                        <span className={`text-[10px] font-black uppercase tracking-widest block ${abaDominio === 'pmoc' ? 'text-sky-100' : 'text-sky-600'}`}>
                            Climatização
                        </span>
                        <span className="text-base font-black mt-0.5 block">❄️ PMOC ({contadoresDominio.pmoc})</span>
                    </div>
                    {contadoresDominio.atrasadasPorDominio.pmoc > 0 && (
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${abaDominio === 'pmoc' ? 'bg-white text-sky-700' : 'bg-red-100 text-red-700'}`}>
                            {contadoresDominio.atrasadasPorDominio.pmoc} atr.
                        </span>
                    )}
                </button>

                <button
                    type="button"
                    onClick={() => { setAbaDominio('infra'); setPaginaAtual(1); }}
                    className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                        abaDominio === 'infra'
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-md'
                            : 'bg-white text-slate-700 border-slate-100 hover:border-indigo-300'
                    }`}
                >
                    <div>
                        <span className={`text-[10px] font-black uppercase tracking-widest block ${abaDominio === 'infra' ? 'text-indigo-100' : 'text-indigo-600'}`}>
                            Utilidades & Predial
                        </span>
                        <span className="text-base font-black mt-0.5 block">⚙️ Infra ({contadoresDominio.infra})</span>
                    </div>
                    {contadoresDominio.atrasadasPorDominio.infra > 0 && (
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${abaDominio === 'infra' ? 'bg-white text-indigo-700' : 'bg-red-100 text-red-700'}`}>
                            {contadoresDominio.atrasadasPorDominio.infra} atr.
                        </span>
                    )}
                </button>

                <button
                    type="button"
                    onClick={() => { setAbaDominio('clinica'); setPaginaAtual(1); }}
                    className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                        abaDominio === 'clinica'
                            ? 'bg-purple-600 text-white border-purple-600 shadow-md'
                            : 'bg-white text-slate-700 border-slate-100 hover:border-purple-300'
                    }`}
                >
                    <div>
                        <span className={`text-[10px] font-black uppercase tracking-widest block ${abaDominio === 'clinica' ? 'text-purple-100' : 'text-purple-600'}`}>
                            Equipamentos Médicos
                        </span>
                        <span className="text-base font-black mt-0.5 block">🏥 Clínica ({contadoresDominio.clinica})</span>
                    </div>
                    {contadoresDominio.atrasadasPorDominio.clinica > 0 && (
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${abaDominio === 'clinica' ? 'bg-white text-purple-700' : 'bg-red-100 text-red-700'}`}>
                            {contadoresDominio.atrasadasPorDominio.clinica} atr.
                        </span>
                    )}
                </button>
            </div>

            {/* BARRA DE FILTROS */}
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-4 mb-6 hide-print">
                <div className="md:col-span-6">
                    <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Busca Global (Multi-Campo)</label>
                    <input
                        type="text"
                        placeholder="🔍 Digite Nome do Equipamento, Patrimônio, Prédio ou Setor..."
                        className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 outline-none focus:border-blue-500 text-black"
                        value={busca}
                        onChange={e => { setBusca(e.target.value); setPaginaAtual(1); }}
                    />
                </div>
                <div className="md:col-span-3">
                    <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Filtrar por Setor</label>
                    <select
                        className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 outline-none focus:border-blue-500 text-slate-700"
                        value={setorSelecionado}
                        onChange={e => { setSetorSelecionado(e.target.value); setPaginaAtual(1); }}
                    >
                        <option value="todos">⭐ Todos os Setores</option>
                        {setores.map(s => {
                            const nomeExibicao = s.setor_pai_nome ? `${s.setor_pai_nome} > ${s.nome}` : s.nome;
                            return <option key={s.id} value={s.id}>{nomeExibicao}</option>;
                        })}
                    </select>
                </div>
                <div className="md:col-span-3">
                    <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Filtrar por Tipo</label>
                    <select
                        className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 outline-none focus:border-blue-500 text-slate-700"
                        value={tipoSelecionado}
                        onChange={e => { setTipoSelecionado(e.target.value); setPaginaAtual(1); }}
                    >
                        <option value="todos">⭐ Todos os Tipos</option>
                        {tipos.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
                    </select>
                </div>
            </div>

            {/* CONTAINER PRINCIPAL */}
            <div className="relatorio-container space-y-6">

                {/* TÍTULO E CABEÇALHO */}
                <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 print:border-none print:p-0 flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                    <div>
                        <h1 className="text-xl font-black text-slate-800 flex items-center gap-3">
                            <span className="bg-green-500 p-2 rounded-xl text-white text-sm hide-print">📅</span>
                            GESTÃO DE PREVENTIVAS / PMOC
                            {abaDominio !== 'todos' && (
                                <span className="text-xs font-black uppercase px-3 py-1 rounded-xl bg-slate-100 text-slate-600">
                                    {abaDominio === 'pmoc' ? '❄️ Climatização' : abaDominio === 'infra' ? '⚙️ Infraestrutura' : '🏥 Engenharia Clínica'}
                                </span>
                            )}
                        </h1>
                        <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-wider">
                            Controle segmentado de manutenção preventiva, PMOC e utilidades hospitalares
                        </p>
                        <p className="hidden print:block text-[11px] font-bold text-slate-700 mt-1">
                            Filtros aplicados: {resumoFiltrosAtivos}
                        </p>
                    </div>
                    <span className="text-xs font-black text-slate-500 uppercase">
                        {dadosFiltrados.length} {dadosFiltrados.length === 1 ? 'roteiro exibido' : 'roteiros exibidos'}
                    </span>
                </div>

                {/* PAINEL DE CARDS INTERATIVOS (DINÂMICOS POR ABA) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div
                        onClick={() => alternarFiltroCard('emDia')}
                        className={`p-4 rounded-2xl shadow-sm border bg-white flex items-center justify-between cursor-pointer select-none transition-all hover:shadow-md print:border-slate-100 ${
                            filtroStatusCard === 'emDia' ? 'border-green-500 ring-2 ring-green-500/20 bg-green-50/10' : 'border-slate-100'
                        }`}
                    >
                        <div>
                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Cronograma em Dia</span>
                            <p className="text-xl font-black text-green-600 mt-0.5">{totais.emDia} Ativos</p>
                        </div>
                        <span className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse hide-print" />
                    </div>

                    <div
                        onClick={() => alternarFiltroCard('criticas')}
                        className={`p-4 rounded-2xl shadow-sm border bg-white flex items-center justify-between cursor-pointer select-none transition-all hover:shadow-md print:border-slate-100 ${
                            filtroStatusCard === 'criticas' ? 'border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/10' : 'border-slate-100'
                        }`}
                    >
                        <div>
                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Atenção (Vence em 15 dias)</span>
                            <p className="text-xl font-black text-amber-500 mt-0.5">{totais.criticas} Ativos</p>
                        </div>
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500 hide-print" />
                    </div>

                    <div
                        onClick={() => alternarFiltroCard('atrasadas')}
                        className={`p-4 rounded-2xl shadow-sm border bg-white flex items-center justify-between cursor-pointer select-none transition-all hover:shadow-md print:border-slate-100 ${
                            filtroStatusCard === 'atrasadas' ? 'border-red-500 ring-2 ring-red-500/20 bg-red-50/10' : 'border-slate-100'
                        }`}
                    >
                        <div>
                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Atrasadas / Pendentes</span>
                            <p className="text-xl font-black text-red-500 mt-0.5">{totais.atrasadas} Roteiros</p>
                        </div>
                        <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping hide-print" />
                    </div>
                </div>

                {/* RENDERIZAÇÃO SEGMENTADA (POR SETOR OU POR TIPO) */}
                {modoAgrupamento !== 'lista' ? (
                    <div className="space-y-4">
                        {gruposSegmentados.length === 0 ? (
                            <div className="bg-white p-12 rounded-3xl border border-slate-100 text-center text-slate-400 font-bold italic">
                                Nenhum roteiro de manutenção preventiva atende aos critérios aplicados.
                            </div>
                        ) : (
                            gruposSegmentados.map(grupo => {
                                const recolhido = Boolean(gruposRecolhidos[grupo.titulo]);
                                return (
                                    <div key={grupo.titulo} className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden print:border-slate-200 print:rounded-xl">
                                        {/* CABEÇALHO DO BLOCO / SETOR */}
                                        <button
                                            type="button"
                                            onClick={() => toggleGrupo(grupo.titulo)}
                                            className="w-full px-6 py-4 bg-slate-50/90 hover:bg-slate-100/80 transition-colors flex flex-col sm:flex-row justify-between sm:items-center gap-2 text-left border-b border-slate-100 cursor-pointer"
                                        >
                                            <div className="flex items-center gap-3">
                                                <span className="text-xs font-black text-slate-400 hide-print">
                                                    {recolhido ? '▶' : '▼'}
                                                </span>
                                                <div>
                                                    <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
                                                        <span>{modoAgrupamento === 'setor' ? '🏢' : '⚙️'}</span>
                                                        <span>{grupo.titulo}</span>
                                                    </h3>
                                                    <span className="text-[10px] font-bold text-slate-400 uppercase">
                                                        {grupo.itens.length} {grupo.itens.length === 1 ? 'equipamento neste grupo' : 'equipamentos neste grupo'}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 flex-wrap">
                                                {grupo.atrasados > 0 && (
                                                    <span className="px-2.5 py-1 rounded-xl text-[10px] font-black uppercase bg-red-100 text-red-700 border border-red-200">
                                                        🚨 {grupo.atrasados} Atrasada(s)
                                                    </span>
                                                )}
                                                {grupo.criticos > 0 && (
                                                    <span className="px-2.5 py-1 rounded-xl text-[10px] font-black uppercase bg-amber-100 text-amber-800 border border-amber-200">
                                                        ⏳ {grupo.criticos} Atenção
                                                    </span>
                                                )}
                                                {grupo.emDia > 0 && (
                                                    <span className="px-2.5 py-1 rounded-xl text-[10px] font-black uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                        ✅ {grupo.emDia} Em Dia
                                                    </span>
                                                )}
                                            </div>
                                        </button>

                                        {/* TABELA INTERNA DO BLOCO */}
                                        {!recolhido && (
                                            <div className="overflow-x-auto">
                                                <table className="w-full text-left border-collapse">
                                                    <thead className="bg-white text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
                                                        <tr>
                                                            <th className="p-3.5">Equipamento Patrimonial</th>
                                                            {modoAgrupamento === 'tipo' && <th className="p-3.5">Setor / Andar</th>}
                                                            <th className="p-3.5">Vencimento / Ciclo</th>
                                                            <th className="p-3.5">Janela Operacional</th>
                                                            <th className="p-3.5 text-center hide-print">Ações</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-slate-100 text-xs">
                                                        {grupo.itens.map(p => renderLinhaEquipamento(p, true))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                ) : (
                    /* RENDERIZAÇÃO LISTA ÚNICA CLÁSSICA */
                    <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 print:p-0 print:border-none overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead className="bg-slate-50/70 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100 print:text-slate-700 print:bg-transparent">
                                    <tr>
                                        <th className="p-3.5">Equipamento Patrimonial</th>
                                        <th className="p-3.5">Localização / Tipo</th>
                                        <th className="p-3.5">Vencimento / Ciclo</th>
                                        <th className="p-3.5">Janela Operacional</th>
                                        <th className="p-3.5 text-center hide-print">Ações</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs">
                                    {dadosPaginados.map(p => renderLinhaEquipamento(p, false))}
                                </tbody>
                            </table>
                        </div>

                        {dadosFiltrados.length === 0 && (
                            <div className="p-12 text-center text-slate-400 font-bold italic">
                                Nenhum roteiro de manutenção preventiva atende aos critérios aplicados.
                            </div>
                        )}

                        {/* PAGINAÇÃO */}
                        {dadosFiltrados.length > 0 && (
                            <div className="p-4 bg-slate-50/50 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-3 mt-4 rounded-2xl hide-print">
                                <span className="text-[11px] font-bold text-slate-400">
                                    Exibindo <strong>{dadosPaginados.length}</strong> de <strong>{dadosFiltrados.length}</strong> rotinas mapeadas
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
                )}

            </div>

            {/* MODAL DE BAIXA */}
            {modalBaixa && selecionado && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 hide-print">
                    <form onSubmit={handleBaixa} className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-150">
                        <div className="bg-green-600 p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center">
                            <span>🔧 Registro de Manutenção Preventiva</span>
                            <button type="button" onClick={() => setModalBaixa(false)} className="hover:text-red-200 font-bold cursor-pointer">✕</button>
                        </div>
                        <div className="p-6 space-y-4">
                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                                <p className="text-[10px] font-black text-slate-400 uppercase">Ativo Alvo</p>
                                <p className="text-sm font-black text-slate-700 uppercase mt-0.5">{selecionado.nome}</p>
                                <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                                    Patrimônio: {selecionado.patrimonio || 'S/P'} | Setor: {obterLocalizacaoCompleta(selecionado)}
                                </p>
                            </div>
                            <div>
                                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Laudo / Relatório de Execução</label>
                                <textarea
                                    required
                                    value={relatorio}
                                    onChange={e => setRelatorio(e.target.value)}
                                    className="w-full border-2 border-slate-100 bg-slate-50/50 focus:bg-white rounded-2xl p-4 h-32 focus:border-green-500 outline-none transition-all resize-none text-xs font-medium text-slate-700 text-black"
                                    placeholder="Descreva detalhadamente as ações de manutenção efetuadas..."
                                />
                            </div>

                            <div className="bg-slate-50 p-4 rounded-2xl border-2 border-dashed border-slate-200">
                                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Comprovante / Ordem de Serviço Externa (Opcional)</label>
                                <input
                                    type="file"
                                    accept="image/*,application/pdf"
                                    className="text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-black file:bg-slate-800 file:text-white hover:file:bg-slate-900 file:cursor-pointer"
                                    onChange={e => setArquivoLaudo(e.target.files[0])}
                                />
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button type="button" onClick={() => setModalBaixa(false)} className="flex-1 bg-slate-100 text-slate-400 py-3.5 rounded-xl font-black text-xs uppercase hover:bg-slate-200 transition-colors cursor-pointer">Cancelar</button>
                                <button type="submit" className="flex-[2] bg-green-600 text-white py-3.5 rounded-xl font-black text-xs uppercase shadow-lg shadow-green-100 hover:bg-green-700 transition-all active:scale-95 cursor-pointer">💾 Confirmar Execução</button>
                            </div>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default Preventivas;