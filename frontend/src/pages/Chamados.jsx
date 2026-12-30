import { useEffect, useState, useRef } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';

const formatarDataHora = (dataStr) => {
  if (!dataStr) return '---';
  const d = new Date(dataStr);
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};

const obterSetorFormatado = (chamado, listaSetores) => {
  if (!chamado) return 'Setor Não Definido';
  if (chamado.setor_completo) return chamado.setor_completo;

  if (chamado.setor_id && Array.isArray(listaSetores)) {
    const setorEncontrado = listaSetores.find(s => String(s.id) === String(chamado.setor_id));
    if (setorEncontrado?.nome) return setorEncontrado.nome;
  }

  return chamado.setor_nome || 'Setor Geral';
};

const Chamados = ({ user: userProp }) => {
  const navigate = useNavigate();
  const location = useLocation();

  const fileInputCameraRef = useRef(null);
  const fileInputGaleriaRef = useRef(null);
  const fileInputFotoEdicaoRef = useRef(null);
  
  const tituloRef = useRef(null);
  const descricaoRef = useRef(null);

  const tituloEdicaoRef = useRef(null);
  const descricaoEdicaoRef = useRef(null);

  const [chamados, setChamados] = useState([]);
  const [setores, setSetores] = useState([]);
  const [equipamentos, setEquipamentos] = useState([]);

  const [categorias, setCategorias] = useState([
    { id: 1, nome: 'Engenharia Clínica', icone: '🤖' },
    { id: 2, nome: 'Refrigeração', icone: '❄️' },
    { id: 3, nome: 'Elétrica', icone: '⚡' },
    { id: 4, nome: 'Hidráulica', icone: '💧' },
    { id: 5, nome: 'Predial', icone: '🏢' },
    { id: 6, nome: 'Marcenaria & Mobiliário', icone: '🪚' },
    { id: 7, nome: 'TI & Redes', icone: '💻' },
    { id: 8, nome: 'Telefonia & Segurança', icone: '📞' },
    { id: 9, nome: 'Hotelaria & Apoio', icone: '🛏️' },
    { id: 10, nome: 'Serralheria', icone: '🔩' }
  ]);

  const [agora, setAgora] = useState(new Date());

  const [user] = useState(() => {
    if (userProp) return userProp;
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  });

  const [modalAberta, setModalAberta] = useState(() => {
    return Boolean(
      location.state?.abrirModal ||
      location.state?.abrirModalCriacao ||
      location.state?.equipamento_id ||
      location.state?.equipamento
    );
  });

  const [modalObsAberta, setModalObsAberta] = useState(false);
  const [modalDetalhesAberta, setModalDetalhesAberta] = useState(false);
  const [modalEditarAberta, setModalEditarAberta] = useState(false);

  const [visualizadorAnexo, setVisualizadorAnexo] = useState(null);

  const [filtroStatus, setFiltroStatus] = useState(() => location.state?.filtroInicial || 'Todos');
  const [filtroEscopo, setFiltroEscopo] = useState('todos');
  const [busca, setBusca] = useState('');
  const [chamadoSelecionado, setChamadoSelecionado] = useState(null);
  const [fotosAbertura, setFotosAbertura] = useState([]);

  const [form, setForm] = useState(() => {
    const st = location.state || {};
    const eq = st.equipamento || {};
    return {
      setor_id: st.setor_id || eq.setor_id || '',
      equipamento_id: st.equipamento_id || eq.id || '',
      prioridade: st.prioridade || 'Média',
      categoria: st.categoria || 'Engenharia Clínica',
      impacto_assistencial: 'Sem Impacto Direto',
      leito_sala_afetada: '',
      ramal_contato: '',
      isRetroativo: false,
      data_abertura: ''
    };
  });

  const [fotoEdicao, setFotoEdicao] = useState(null);
  const [formEdicao, setFormEdicao] = useState({
    id: null,
    setor_id: '',
    equipamento_id: '',
    prioridade: 'Média',
    categoria: 'Engenharia Clínica',
    impacto_assistencial: 'Sem Impacto Direto',
    leito_sala_afetada: '',
    foto_abertura_atual: null
  });

  const [textoObs, setTextoObs] = useState('');
  const [documentoSelecionado, setDocumentoSelecionado] = useState(null);
  const [listaDocumentos, setListaDocumentos] = useState([]);
  const [enviandoDoc, setEnviandoDoc] = useState(false);

  const API_URL = '/api';
  const BASE_URL = window.location.port === '5173'
    ? `${window.location.protocol}//${window.location.hostname}:3000`
    : '';

  const obterNivelUsuario = () => user?.nivel || '';
  const nivelLimpo = (user?.nivel || '').toLowerCase().trim();
  const isUsuarioComum = nivelLimpo === 'usuario';
  const isAdminOuCoord = ['admin', 'coordenador'].includes(nivelLimpo);

  const adicionarFotosAbertura = (fileList) => {
    if (!fileList || fileList.length === 0) return;
    const novas = Array.from(fileList);
    setFotosAbertura((prev) => [...prev, ...novas]);
  };

  useEffect(() => {
    const timer = setInterval(() => setAgora(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (location.state) {
      const st = location.state;
      const eq = st.equipamento || {};

      const setorId = st.setor_id || eq.setor_id || '';
      const equipId = st.equipamento_id || eq.id || '';
      const deveAbrir = st.abrirModal || st.abrirModalCriacao || equipId || setorId;

      if (deveAbrir) {
        setForm(prev => ({
          ...prev,
          setor_id: setorId || prev.setor_id,
          equipamento_id: equipId || prev.equipamento_id,
          prioridade: st.prioridade || prev.prioridade,
          categoria: st.categoria || (eq.categoria_nome || prev.categoria)
        }));

        const tituloInicial = st.titulo || (eq.nome ? `Manutenção: ${eq.nome}` : '');
        if (tituloRef.current && tituloInicial) {
          tituloRef.current.value = tituloInicial;
        }

        if (descricaoRef.current && st.descricao_problema) {
          descricaoRef.current.value = st.descricao_problema;
        }

        setModalAberta(true);
      }
    }
  }, [location.state]);

  useEffect(() => {
    const handlePopState = () => {
      if (visualizadorAnexo) setVisualizadorAnexo(null);
      else if (modalDetalhesAberta) setModalDetalhesAberta(false);
      else if (modalAberta) setModalAberta(false);
      else if (modalEditarAberta) setModalEditarAberta(false);
      else if (modalObsAberta) setModalObsAberta(false);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [visualizadorAnexo, modalDetalhesAberta, modalAberta, modalEditarAberta, modalObsAberta]);

  const abrirVisualizadorInterno = (urlRelativaOuAbsoluta, titulo = 'Visualização de Arquivo', tipo = 'imagem') => {
    let urlFinal = urlRelativaOuAbsoluta;
    if (urlRelativaOuAbsoluta && !urlRelativaOuAbsoluta.startsWith('http')) {
      urlFinal = `${BASE_URL}${urlRelativaOuAbsoluta.startsWith('/') ? '' : '/'}${urlRelativaOuAbsoluta}`;
    }
    window.history.pushState({ visualizando: true }, '');
    setVisualizadorAnexo({ url: urlFinal, titulo, tipo });
  };

  const fecharVisualizadorInterno = () => {
    setVisualizadorAnexo(null);
  };

  const calcularTempoSLA = (dataInicioStr, dataFimStr, prioridade = 'Média', impacto = 'Sem Impacto Direto') => {
    if (!dataInicioStr) {
      return { texto: '---', horasDecorridas: 0, percentual: 0, atrasado: false, metaHoras: 24 };
    }
    
    let metaHoras = 24;
    if (['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(impacto)) {
      metaHoras = 1;
    } else {
      const metasHoras = { Urgente: 2, Alta: 6, 'Média': 24, Baixa: 48 };
      metaHoras = metasHoras[prioridade] || 24;
    }

    const inicio = new Date(dataInicioStr);
    const fim = dataFimStr ? new Date(dataFimStr) : agora;

    const diffMs = fim - inicio;
    const minutosTotais = Math.max(0, Math.floor(diffMs / (1000 * 60)));
    const horasDecorridas = minutosTotais / 60;
    const dias = Math.floor(minutosTotais / 1440);
    const horas = Math.floor((minutosTotais % 1440) / 60);
    const minutos = minutosTotais % 60;

    let texto = '';
    if (dias > 0) texto = `${dias}d ${horas}h ${minutos}m`;
    else if (horas > 0) texto = `${horas}h ${minutos}m`;
    else texto = `${minutos}m`;

    const percentual = Math.min(100, Math.round((horasDecorridas / metaHoras) * 100));
    const atrasado = horasDecorridas > metaHoras;

    return { texto, horasDecorridas, percentual, atrasado, metaHoras };
  };

  const carregarDados = () => {
    const headers = {
      'Content-Type': 'application/json',
      'x-usuario-nivel': obterNivelUsuario()
    };

    fetch(`${API_URL}/chamados`, { headers })
      .then(res => res.json())
      .then(data => setChamados(Array.isArray(data) ? data : []))
      .catch(() => setChamados([]));

    fetch(`${API_URL}/setores`, { headers })
      .then(res => res.json())
      .then(data => setSetores(Array.isArray(data) ? data : []))
      .catch(console.error);

    fetch(`${API_URL}/equipamentos`, { headers })
      .then(res => res.json())
      .then(data => setEquipamentos(Array.isArray(data) ? data : []))
      .catch(console.error);

    fetch(`${API_URL}/categorias-chamado`, { headers })
      .then(res => res.ok ? res.json() : [])
      .then(data => {
        if (Array.isArray(data) && data.length > 0) setCategorias(data);
      })
      .catch(console.error);
  };

  useEffect(() => {
    carregarDados();
  }, []);

  const carregarDocumentosDoChamado = (id) => {
    const headers = {
      'Content-Type': 'application/json',
      'x-usuario-nivel': obterNivelUsuario()
    };
    fetch(`${API_URL}/documentos?chamado_id=${id}`, { method: 'GET', headers })
      .then(res => res.json())
      .then(dataDocs => setListaDocumentos(Array.isArray(dataDocs) ? dataDocs : []))
      .catch(err => {
        console.error("Erro ao buscar documentos:", err);
        setListaDocumentos([]);
      });
  };

  const abrirDetalhes = (id) => {
    const headers = {
      'Content-Type': 'application/json',
      'x-usuario-nivel': obterNivelUsuario()
    };

    fetch(`${API_URL}/chamados/${id}`, { method: 'GET', headers })
      .then(res => res.json())
      .then(data => {
        setChamadoSelecionado(data);
        window.history.pushState({ modalDetalhes: true }, '');
        setModalDetalhesAberta(true);
        carregarDocumentosDoChamado(id);
      })
      .catch(err => console.error("Erro ao buscar detalhes:", err));
  };

  const abrirModalEdicao = (c) => {
    setFotoEdicao(null);
    setFormEdicao({
      id: c.id,
      setor_id: c.setor_id || '',
      equipamento_id: c.equipamento_id || '',
      prioridade: c.prioridade || 'Média',
      categoria: c.categoria || 'Engenharia Clínica',
      impacto_assistencial: c.impacto_assistencial || 'Sem Impacto Direto',
      leito_sala_afetada: c.leito_sala_afetada || '',
      foto_abertura_atual: c.foto_abertura || null
    });

    setModalEditarAberta(true);

    setTimeout(() => {
      if (tituloEdicaoRef.current) {
        tituloEdicaoRef.current.value = c.titulo || '';
      }
      if (descricaoEdicaoRef.current) {
        descricaoEdicaoRef.current.value = c.descricao_problema || '';
      }
    }, 0);
  };

  const salvarEdicaoChamado = async (e) => {
    e.preventDefault();
    try {
      const tituloValor = tituloEdicaoRef.current?.value || '';
      const descricaoValor = descricaoEdicaoRef.current?.value || '';

      const setorObj = setores.find(s => String(s.id) === String(formEdicao.setor_id));
      const nomeSetorFolha = setorObj ? setorObj.nome.split('>').pop().trim() : '';
      const localAfetado = ['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(formEdicao.impacto_assistencial)
        ? nomeSetorFolha
        : '';

      const formData = new FormData();
      formData.append('setor_id', formEdicao.setor_id);
      formData.append('equipamento_id', formEdicao.equipamento_id);
      formData.append('titulo', tituloValor);
      formData.append('descricao_problema', descricaoValor);
      formData.append('prioridade', formEdicao.prioridade);
      formData.append('categoria', formEdicao.categoria);
      formData.append('impacto_assistencial', formEdicao.impacto_assistencial);
      formData.append('leito_sala_afetada', localAfetado);
      formData.append('usuario_nome', user?.nome || 'Administrador');
      
      if (fotoEdicao) {
        formData.append('foto', fotoEdicao);
      }

      const res = await fetch(`${API_URL}/chamados/${formEdicao.id}/editar-dados`, {
        method: 'PUT',
        headers: {
          'x-usuario-nivel': obterNivelUsuario()
        },
        body: formData
      });

      if (res.ok) {
        alert("Chamado atualizado com sucesso! ✏️✅");
        setModalEditarAberta(false);
        setFotoEdicao(null);
        carregarDados();
        if (modalDetalhesAberta && chamadoSelecionado?.id === formEdicao.id) {
          abrirDetalhes(formEdicao.id);
        }
      } else {
        const errData = await res.json();
        alert(errData.error || "Erro ao salvar alterações.");
      }
    } catch (err) {
      alert("Erro de conexão ao atualizar chamado.");
    }
  };

  const enviarChamado = (e) => {
    e.preventDefault();

    const tituloValor = tituloRef.current?.value || '';
    const descricaoValor = descricaoRef.current?.value || '';

    const setorObj = setores.find(s => String(s.id) === String(form.setor_id));
    const nomeSetorFolha = setorObj ? setorObj.nome.split('>').pop().trim() : '';
    const localAfetado = ['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(form.impacto_assistencial)
      ? nomeSetorFolha
      : '';

    const formData = new FormData();
    formData.append('setor_id', form.setor_id);
    formData.append('equipamento_id', form.equipamento_id);
    formData.append('titulo', tituloValor);
    
    let relatoFormatado = descricaoValor;
    if (form.ramal_contato) {
      relatoFormatado = `📞 [CONTATO: ${form.ramal_contato}]\n\n${descricaoValor}`;
    }

    formData.append('descricao_problema', relatoFormatado);
    formData.append('prioridade', form.prioridade);
    formData.append('categoria', form.categoria);
    formData.append('impacto_assistencial', form.impacto_assistencial);
    formData.append('leito_sala_afetada', localAfetado);

    formData.append('usuario_id', user?.id || '');
    fotosAbertura.forEach((foto) => {
      formData.append('fotos', foto);
    });

    if (isAdminOuCoord && form.isRetroativo && form.data_abertura) {
      formData.append('data_abertura', form.data_abertura);
    }

    fetch(`${API_URL}/chamados`, {
      method: 'POST',
      headers: {
        'x-usuario-nivel': obterNivelUsuario()
      },
      body: formData
    }).then(() => {
      setModalAberta(false);
      setFotosAbertura([]);

      if (tituloRef.current) tituloRef.current.value = '';
      if (descricaoRef.current) descricaoRef.current.value = '';

      setForm({
        setor_id: '',
        equipamento_id: '',
        prioridade: 'Média',
        categoria: categorias[0]?.nome || 'Engenharia Clínica',
        impacto_assistencial: 'Sem Impacto Direto',
        leito_sala_afetada: '',
        ramal_contato: '',
        isRetroativo: false,
        data_abertura: ''
      });
      carregarDados();
    }).catch(console.error);
  };

  const handleReabrirChamado = (id) => {
    const motivo = prompt("Informe a justificativa para reabrir esta Ordem de Serviço:");
    if (motivo === null) return;
    if (!motivo.trim()) return alert("É obrigatório informar uma justificativa.");

    fetch(`${API_URL}/chamados/${id}/reabrir`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-usuario-nivel': obterNivelUsuario()
      },
      body: JSON.stringify({
        motivo_reabertura: motivo.trim(),
        usuario_nome: user?.nome || 'Administrador'
      })
    })
    .then(res => res.json())
    .then(data => {
      if (data.error) {
        alert(data.error);
      } else {
        alert("Chamado reaberto com sucesso! 🔄");
        carregarDados();
        if (modalDetalhesAberta) abrirDetalhes(id);
      }
    })
    .catch(console.error);
  };

  const handleUploadDocumento = (e) => {
    e.preventDefault();
    if (!documentoSelecionado) return alert("Selecione um arquivo PDF ou Imagem!");

    setEnviandoDoc(true);
    const formData = new FormData();
    formData.append('arquivo', documentoSelecionado);
    formData.append('chamado_id', chamadoSelecionado.id);
    formData.append('usuario_id', user?.id || 1);
    formData.append('setor_id', chamadoSelecionado.setor_id || '');
    formData.append('equipamento_id', chamadoSelecionado.equipamento_id || '');

    fetch(`${API_URL}/documentos`, {
      method: 'POST',
      headers: {
        'x-usuario-nivel': obterNivelUsuario()
      },
      body: formData
    })
    .then(res => res.json())
    .then(data => {
      if (data.error) {
        alert(data.error);
      } else {
        alert("Documento anexado com sucesso! ✅");
        setDocumentoSelecionado(null);
        carregarDocumentosDoChamado(chamadoSelecionado.id);
        carregarDados();
      }
    })
    .catch(err => {
      console.error("Erro no upload do documento:", err);
      alert("Falha ao subir anexo.");
    })
    .finally(() => setEnviandoDoc(false));
  };

  const salvarObs = (e) => {
    e.preventDefault();
    if (!isAdminOuCoord) {
      alert("Acesso negado.");
      return;
    }

    fetch(`${API_URL}/chamados/${chamadoSelecionado.id}/observacao`, {
      method: 'PATCH',
      headers: { 
        'Content-Type': 'application/json',
        'x-usuario-nivel': obterNivelUsuario()
      },
      body: JSON.stringify({
        nova_obs: textoObs,
        usuario_nome: user.nome,
        usuario_nivel: user.nivel
      })
    })
    .then(res => {
      if (res.ok) {
        setModalObsAberta(false);
        setTextoObs('');
        carregarDados();
        if (modalDetalhesAberta) abrirDetalhes(chamadoSelecionado.id);
      } else {
        alert("Erro nas permissões.");
      }
    }).catch(console.error);
  };

  const isManutencaoExterna = (c) => c.status === 'Aguardando Externa' || Number(c.em_manutencao_externa) === 1;

  const obterEstiloCard = (c) => {
    if (['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(c.impacto_assistencial) && c.status !== 'Concluído') {
      return 'bg-red-50/80 border-red-400 border-l-red-600 shadow-red-100 ring-2 ring-red-300/60';
    }
    if (isManutencaoExterna(c)) return 'bg-purple-50/60 border-purple-200 border-l-purple-600 shadow-purple-50';
    if (c.status === 'Aberto') return 'bg-red-50/40 border-red-200 border-l-red-500 shadow-red-50';
    if (c.status === 'Em Atendimento') return 'bg-amber-50/40 border-amber-200 border-l-amber-500 shadow-amber-50';
    return 'bg-emerald-50/30 border-emerald-200 border-l-emerald-500 shadow-emerald-50';
  };

  const obterBadgeStatus = (c) => {
    if (isManutencaoExterna(c)) return 'bg-purple-600 text-white shadow-sm shadow-purple-200';
    if (c.status === 'Aberto') return 'bg-red-500 text-white shadow-sm shadow-red-200';
    if (c.status === 'Em Atendimento') return 'bg-amber-500 text-white shadow-sm shadow-amber-200';
    return 'bg-emerald-600 text-white shadow-sm shadow-emerald-200';
  };

  const listaSegura = Array.isArray(chamados) ? chamados : [];

  const baseFiltrada = listaSegura.filter(c => {
    if (isUsuarioComum && String(c.usuario_abertura_id) !== String(user?.id)) {
      return false;
    }

    let bateEscopo = true;
    const nomeEscopoAtivo = (c.escopo_nome || '').toLowerCase();
    const isClinica = nomeEscopoAtivo.includes('clínica') || 
                      nomeEscopoAtivo.includes('clinica') || 
                      (!c.equipamento_id && c.categoria?.toLowerCase().includes('clínica'));

    if (filtroEscopo === 'clinica') bateEscopo = isClinica;
    else if (filtroEscopo === 'manutencao') bateEscopo = !isClinica;

    const setorFormatado = obterSetorFormatado(c, setores);

    const bateBusca = c.titulo?.toLowerCase().includes(busca.toLowerCase()) ||
                      c.id?.toString().includes(busca) ||
                      c.setor_nome?.toLowerCase().includes(busca.toLowerCase()) ||
                      setorFormatado.toLowerCase().includes(busca.toLowerCase()) ||
                      c.equip_nome?.toLowerCase().includes(busca.toLowerCase()) ||
                      c.leito_sala_afetada?.toLowerCase().includes(busca.toLowerCase()) ||
                      c.equip_pat?.toLowerCase().includes(busca.toLowerCase());

    return bateEscopo && bateBusca;
  });

  const filtrados = baseFiltrada.filter(c => {
    if (filtroStatus === 'Todos') return true;
    if (filtroStatus === 'Aguardando Externa') return isManutencaoExterna(c);
    return c.status === filtroStatus;
  });

  const totalTodos = baseFiltrada.length;
  const totalExternos = baseFiltrada.filter(c => isManutencaoExterna(c)).length;
  const totalAbertos = baseFiltrada.filter(c => c.status === 'Aberto').length;
  const totalAtendimento = baseFiltrada.filter(c => c.status === 'Em Atendimento').length;
  const totalConcluidos = baseFiltrada.filter(c => c.status === 'Concluído').length;

  return (
    <div className="p-3 sm:p-4 bg-slate-50 min-h-screen font-sans text-slate-800">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row justify-between items-center mb-6 gap-4 bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100">
        <h1 className="text-2xl sm:text-3xl font-black text-slate-800 flex items-center gap-3 w-full md:w-auto justify-between md:justify-start">
          <div className="flex items-center gap-2.5">
            <span className="bg-amber-100 p-2 rounded-xl text-amber-600">🎫</span>
            CHAMADOS / OS
          </div>
          {!isUsuarioComum && (
            <div className="flex items-center gap-1.5 md:hidden">
              <Link
                to="/chamados/celular"
                className="bg-emerald-600 text-white px-2.5 py-2 rounded-xl font-black text-xs shadow-md"
                title="Modo Celular"
              >
                📱 Celular
              </Link>
              <Link
                to="/painel-chamados"
                target="_blank"
                rel="noopener noreferrer"
                className="bg-indigo-600 text-white p-2 rounded-xl font-black text-xs shadow-md"
                title="Painel TV"
              >
                📺 TV
              </Link>
            </div>
          )}
        </h1>
        <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto items-stretch sm:items-center">
          <select
            value={filtroEscopo}
            onChange={(e) => setFiltroEscopo(e.target.value)}
            className="border-2 border-slate-100 rounded-xl p-2.5 outline-none font-black text-xs bg-slate-50 text-slate-700 focus:border-blue-500 transition-colors uppercase cursor-pointer"
          >
            <option value="todos">🏬 Todos os Escopos</option>
            <option value="clinica">🤖 Engenharia Clínica</option>
            <option value="manutencao">🏢 Manutenção Geral</option>
          </select>

          <input 
            type="text" 
            placeholder="Buscar por OS, ativo, setor, leito..." 
            value={busca} 
            className="border-2 border-slate-100 rounded-xl p-2.5 w-full md:w-64 outline-none font-bold text-slate-800 focus:border-blue-500 transition-colors text-sm" 
            onChange={(e) => setBusca(e.target.value)} 
          />

          {!isUsuarioComum && (
            <>
              <Link
                to="/chamados/celular"
                className="hidden md:flex bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-black shadow-lg shadow-emerald-100 transition-all items-center gap-2 active:scale-95"
              >
                <span>📱</span> MODO CELULAR
              </Link>

              <Link
                to="/painel-chamados"
                target="_blank"
                rel="noopener noreferrer"
                className="hidden md:flex bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl font-black shadow-lg shadow-indigo-100 transition-all items-center gap-2 active:scale-95"
              >
                <span>📺</span> PAINEL TV
              </Link>
            </>
          )}

          <button 
            onClick={() => { 
              if (tituloRef.current) tituloRef.current.value = '';
              if (descricaoRef.current) descricaoRef.current.value = '';
              setFotosAbertura([]);
              setForm({
                setor_id: '',
                equipamento_id: '',
                prioridade: 'Média',
                categoria: categorias[0]?.nome || 'Engenharia Clínica',
                impacto_assistencial: 'Sem Impacto Direto',
                leito_sala_afetada: '',
                ramal_contato: '',
                isRetroativo: false,
                data_abertura: ''
              }); 
              setModalAberta(true); 
            }} 
            className="bg-amber-500 hover:bg-amber-600 text-white px-6 py-3 sm:py-2.5 rounded-xl font-black shadow-lg shadow-amber-100 transition-all active:scale-95 text-center text-sm"
          >
            + NOVO CHAMADO
          </button>
        </div>
      </div>

      {/* FILTROS DE STATUS */}
      <div className="flex items-center gap-2 mb-6 bg-white p-2 sm:p-3 rounded-2xl shadow-sm border border-slate-100 overflow-x-auto no-scrollbar">
        {[
          { key: 'Todos', label: '📋 Todos', count: totalTodos, style: 'bg-slate-900 text-white', defaultStyle: 'bg-slate-100 text-slate-600' },
          { key: 'Aberto', label: '🔴 Abertos', count: totalAbertos, style: 'bg-red-500 text-white', defaultStyle: 'bg-red-50 text-red-700' },
          { key: 'Em Atendimento', label: '🟡 Em Atendimento', count: totalAtendimento, style: 'bg-amber-500 text-white', defaultStyle: 'bg-amber-50 text-amber-700' },
          { key: 'Aguardando Externa', label: '🚚 Manutenção Externa', count: totalExternos, style: 'bg-purple-600 text-white', defaultStyle: 'bg-purple-50 text-purple-700' },
          { key: 'Concluído', label: '🟢 Concluídos', count: totalConcluidos, style: 'bg-emerald-600 text-white', defaultStyle: 'bg-emerald-50 text-emerald-700' }
        ].map(item => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFiltroStatus(item.key)}
            className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-black uppercase transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              filtroStatus === item.key ? item.style : `${item.defaultStyle} hover:opacity-80`
            }`}
          >
            {item.label} ({item.count})
          </button>
        ))}
      </div>

      {/* GRID DE CARDS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {filtrados.map(c => {
          const sla = calcularTempoSLA(c.data_abertura, c.data_conclusao, c.prioridade, c.impacto_assistencial);
          const isConcluido = c.status === 'Concluído';
          const isAdmin = user?.nivel?.toLowerCase() === 'admin';
          const emExterna = isManutencaoExterna(c);
          const setorFormatado = obterSetorFormatado(c, setores);
          const ehImpactoCritico = ['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(c.impacto_assistencial);

          const corBarraSla = sla.atrasado 
            ? 'bg-red-500 animate-pulse' 
            : sla.percentual > 75 
              ? 'bg-amber-500' 
              : 'bg-emerald-500';

          return (
            <div 
              key={c.id} 
              className={`rounded-3xl border-2 border-l-[10px] flex flex-col justify-between overflow-hidden transition-all hover:shadow-xl hover:-translate-y-0.5 ${obterEstiloCard(c)}`}
            >
              <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex justify-between items-start gap-2 mb-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="bg-white/90 text-slate-800 font-black text-[10px] px-2 py-0.5 rounded-md border border-slate-200 shadow-xs">
                          #{c.id}
                        </span>
                        <h3 className="font-black text-slate-800 text-sm sm:text-base uppercase truncate" title={c.titulo}>
                          {c.titulo}
                        </h3>
                      </div>
                      <div className="text-[10px] sm:text-[11px] text-slate-500 font-bold uppercase mt-1 flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span title={setorFormatado}>
                          📍 {setorFormatado}
                        </span>
                        <span>•</span>
                        <span>📅 {formatarDataHora(c.data_abertura)}</span>
                        {c.categoria && (
                          <>
                            <span>•</span>
                            <span className="text-indigo-600 font-black">🏷️ {c.categoria}</span>
                          </>
                        )}
                        {c.escopo_nome && (
                          <>
                            <span>•</span>
                            <span className="text-emerald-700 font-black bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/60">
                              📦 {c.escopo_nome}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${obterBadgeStatus(c)}`}>
                        {emExterna ? '🚚 Externa' : c.status}
                      </span>
                      <span className={`text-[9px] font-black uppercase ${
                        c.prioridade === 'Urgente' ? 'text-red-600' : c.prioridade === 'Alta' ? 'text-amber-600' : 'text-slate-500'
                      }`}>
                        {c.prioridade || 'Média'}
                      </span>
                    </div>
                  </div>

                  {ehImpactoCritico && (
                    <div className="mb-2.5 px-3 py-1 bg-red-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wide flex items-center justify-between animate-pulse">
                      <span>🚨 {c.impacto_assistencial}</span>
                      {c.leito_sala_afetada && <span>🏥 {c.leito_sala_afetada}</span>}
                    </div>
                  )}

                  {/* BARRA DE PROGRESSO VISUAL DO SLA */}
                  <div className="bg-white/80 p-2.5 rounded-2xl border border-slate-200/60 mb-3 space-y-1.5">
                    <div className="flex justify-between items-center text-[10px]">
                      <div className="flex items-center gap-1.5 font-black text-slate-700">
                        <span>⏱️ SLA:</span>
                        <span className={sla.atrasado ? 'text-red-600 font-black' : 'text-slate-800'}>{sla.texto}</span>
                      </div>
                      <div className="text-[9px] font-bold text-slate-400 uppercase">
                        Meta: {sla.metaHoras}h {sla.atrasado && <strong className="text-red-500">⚠️ (Estourado)</strong>}
                      </div>
                    </div>
                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all duration-500 ${corBarraSla}`}
                        style={{ width: `${Math.min(sla.percentual, 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* EQUIPAMENTO VINCULADO COM LINK AO PRONTUÁRIO */}
                  {c.equip_nome && (
                    <div className="mb-3 p-2.5 bg-white/90 border border-slate-200/80 rounded-xl flex items-center justify-between text-xs hover:border-blue-300 transition-colors">
                      <div className="flex items-center gap-2 truncate">
                        <span className={emExterna ? 'text-purple-600' : 'text-blue-600'}>
                          {emExterna ? '🚚' : '🤖'}
                        </span>
                        <span className="font-black text-slate-700 truncate">
                          [{c.equip_pat || 'S/P'}] {c.equip_nome}
                        </span>
                      </div>
                      {c.equipamento_id && (
                        <Link
                          to={`/prontuario/${c.equipamento_id}`}
                          className="text-[10px] font-black uppercase text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded-lg shrink-0 transition-colors"
                          title="Ver prontuário do equipamento"
                        >
                          Prontuário ↗
                        </Link>
                      )}
                    </div>
                  )}

                  {/* RELATO DO SOLICITANTE COM FOTO OTIMIZADA */}
                  <div className="flex gap-3 bg-white/80 p-2.5 sm:p-3 rounded-2xl border border-slate-200/60 mb-3">
                    {c.foto_abertura && (
                      <img 
                        src={`${BASE_URL}${c.foto_abertura}`} 
                        className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-slate-200 shrink-0 cursor-pointer hover:opacity-80 transition-opacity shadow-sm" 
                        onClick={() => abrirVisualizadorInterno(c.foto_abertura, `Foto de Abertura - OS #${c.id}`, 'imagem')} 
                        alt="Miniatura Abertura" 
                        title="Toque para ampliar"
                      />
                    )}

                    <div className="flex-1 min-w-0">
                      <span className="text-[9px] font-black text-slate-400 uppercase block mb-0.5">Relato do Solicitante:</span>
                      <p className="text-xs font-medium text-slate-600 line-clamp-3 leading-relaxed">
                        {c.descricao_problema || "Sem descrição detalhada informada."}
                      </p>
                    </div>
                  </div>

                  {c.observacao_coordenador && (
                    <div className="mb-3 p-2.5 bg-cyan-50 border border-cyan-100 rounded-xl text-xs flex items-start gap-2">
                      <span className="text-cyan-600 text-sm">💬</span>
                      <div className="flex-1 min-w-0">
                        <span className="text-[9px] font-black text-cyan-700 uppercase block">Nota da Gestão:</span>
                        <p className="text-slate-600 font-medium line-clamp-1 italic text-[11px]">
                          {c.observacao_coordenador}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* RODAPÉ: RESPONSÁVEIS E AÇÕES */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/60 mt-2">
                  <div className="text-[10px] text-slate-500 font-bold flex flex-wrap items-center gap-2">
                    <span>👤 <strong className="text-slate-700">{c.solicitante_nome || 'Usuário'}</strong></span>
                    {c.tecnico_responsavel && (
                      <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md font-black border border-blue-200/60">
                        🛠️ {c.tecnico_responsavel}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button 
                      onClick={() => abrirDetalhes(c.id)} 
                      className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-[10px] font-black uppercase transition-all shadow-xs active:scale-95"
                    >
                      Detalhes
                    </button>

                    {isAdminOuCoord && !isConcluido && (
                      <button
                        onClick={() => abrirModalEdicao(c)}
                        className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded-xl text-[10px] font-black uppercase transition-all active:scale-95"
                      >
                        ✏️ Editar
                      </button>
                    )}

                    {c.status !== 'Concluído' && !isUsuarioComum && (
                      <button
                        onClick={() => navigate(`/chamados/${c.id}/tratar`)}
                        className={`px-3 py-1.5 text-white rounded-xl text-[10px] font-black uppercase shadow-sm transition-all active:scale-95 ${
                          emExterna 
                            ? 'bg-purple-600 hover:bg-purple-700 shadow-purple-100' 
                            : 'bg-blue-600 hover:bg-blue-700 shadow-blue-100'
                        }`}
                      >
                        {emExterna ? '🚚 Atender / Externa' : 'Atender'}
                      </button>
                    )}

                    {isConcluido && isAdmin && (
                      <button
                        onClick={() => handleReabrirChamado(c.id)}
                        className="px-3 py-1.5 bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-600 hover:text-white rounded-xl text-[10px] font-black uppercase transition-all active:scale-95"
                      >
                        🔄 Reabrir
                      </button>
                    )}

                    {!isUsuarioComum && (
                      <Link
                        to={`/chamados/${c.id}/imprimir`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-950 text-white rounded-xl text-[10px] font-black uppercase transition-all flex items-center justify-center shadow-xs"
                      >
                        🖨
                      </Link>
                    )}

                    {isAdminOuCoord && (
                      <button 
                        onClick={() => { setChamadoSelecionado(c); setTextoObs(''); setModalObsAberta(true); }} 
                        className="px-2.5 py-1.5 bg-cyan-50 hover:bg-cyan-100 text-cyan-700 border border-cyan-200 rounded-xl text-[10px] font-black uppercase transition-all active:scale-95"
                      >
                        💬 Obs
                      </button>
                    )}
                  </div>
                </div>

              </div>
            </div>
          );
        })}
      </div>

      {/* MODAL: DETALHES DO CHAMADO */}
      {modalDetalhesAberta && chamadoSelecionado && (() => {
        const slaModal = calcularTempoSLA(chamadoSelecionado.data_abertura, chamadoSelecionado.data_conclusao, chamadoSelecionado.prioridade, chamadoSelecionado.impacto_assistencial);
        const custoPecas = chamadoSelecionado.itens_vinculados?.reduce((acc, item) => acc + (Number(item.quantidade || 0) * Number(item.valor_unitario || 0)), 0) || 0;
        const custoServico = Number(chamadoSelecionado.custo_servico || 0) + Number(chamadoSelecionado.valor_servico_externo || 0);
        const custoTotalOS = custoServico + custoPecas;
        
        const isAberto = chamadoSelecionado.status === 'Aberto';
        const isEmAtendimento = chamadoSelecionado.status === 'Em Atendimento';
        const isExternaModal = isManutencaoExterna(chamadoSelecionado);
        const isConcluido = chamadoSelecionado.status === 'Concluído';
        const ehCriticoModal = ['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(chamadoSelecionado.impacto_assistencial);

        const listaFotosAntes = chamadoSelecionado.fotos_abertura?.length > 0
          ? chamadoSelecionado.fotos_abertura.map(f => f.url_foto)
          : (chamadoSelecionado.foto_abertura ? [chamadoSelecionado.foto_abertura] : []);

        const listaFotosDepois = chamadoSelecionado.fotos_conclusao?.length > 0
          ? chamadoSelecionado.fotos_conclusao.map(f => f.url_foto)
          : (chamadoSelecionado.foto_conclusao ? [chamadoSelecionado.foto_conclusao] : []);

        return (
          <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md flex items-center justify-center z-50 p-2 sm:p-4">
            <div className="bg-white w-full max-w-6xl h-[94vh] sm:h-[92vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-100">
              
              <div className="bg-slate-900 text-white px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-3 shrink-0">
                <div className="flex items-center gap-3 w-full md:w-auto justify-between md:justify-start">
                  <div className="flex items-center gap-2.5">
                    <button 
                      onClick={() => setModalDetalhesAberta(false)} 
                      className="p-2 bg-slate-800 hover:bg-slate-700 rounded-xl transition-all text-white text-xs font-black uppercase flex items-center gap-1 active:scale-95"
                    >
                      <span>←</span> Voltar
                    </button>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="bg-blue-600 text-white text-[10px] font-black px-2 py-0.5 rounded-md">
                          OS #{chamadoSelecionado.id}
                        </span>
                        <h2 className="font-black text-white text-sm sm:text-lg uppercase tracking-tight truncate max-w-[200px] sm:max-w-md">
                          {chamadoSelecionado.titulo}
                        </h2>
                      </div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>📍 {obterSetorFormatado(chamadoSelecionado, setores)}</span>
                        {chamadoSelecionado.data_abertura && (
                          <>
                            <span>•</span>
                            <span>🕒 Aberto em {formatarDataHora(chamadoSelecionado.data_abertura)}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <button 
                    onClick={() => setModalDetalhesAberta(false)} 
                    className="md:hidden text-lg text-slate-400"
                  >
                    ✕
                  </button>
                </div>

                <div className="flex items-center gap-2 bg-slate-800/90 px-3 py-1 rounded-2xl border border-slate-700 overflow-x-auto w-full md:w-auto justify-between">
                  <div className={`flex items-center gap-1.5 text-[10px] font-black uppercase whitespace-nowrap ${isAberto ? 'text-red-400' : 'text-slate-400'}`}>
                    <span className={`w-2 h-2 rounded-full ${isAberto ? 'bg-red-500 animate-ping' : 'bg-slate-600'}`}></span>
                    <span>Aberto</span>
                  </div>

                  <span className="text-slate-600 text-xs">➔</span>

                  <div className={`flex items-center gap-1.5 text-[10px] font-black uppercase whitespace-nowrap ${isEmAtendimento ? 'text-amber-400' : isConcluido ? 'text-slate-400' : 'text-slate-500'}`}>
                    <span className={`w-2 h-2 rounded-full ${isEmAtendimento ? 'bg-amber-400 animate-ping' : isConcluido ? 'bg-amber-500/50' : 'bg-slate-600'}`}></span>
                    <span>Atendimento</span>
                  </div>

                  <span className="text-slate-600 text-xs">➔</span>

                  <div className={`flex items-center gap-1.5 text-[10px] font-black uppercase whitespace-nowrap ${isExternaModal ? 'text-purple-400' : 'text-slate-500'}`}>
                    <span className={`w-2 h-2 rounded-full ${isExternaModal ? 'bg-purple-500 animate-ping' : 'bg-slate-600'}`}></span>
                    <span>Externa</span>
                  </div>

                  <span className="text-slate-600 text-xs">➔</span>

                  <div className={`flex items-center gap-1.5 text-[10px] font-black uppercase whitespace-nowrap ${isConcluido ? 'text-emerald-400' : 'text-slate-500'}`}>
                    <span className={`w-2 h-2 rounded-full ${isConcluido ? 'bg-emerald-400' : 'bg-slate-600'}`}></span>
                    <span>Concluído</span>
                  </div>
                </div>
              </div>

              {ehCriticoModal && (
                <div className="bg-red-600 text-white px-6 py-2 text-xs font-black uppercase tracking-wider flex items-center justify-between">
                  <span>🚨 IMPACTO: {chamadoSelecionado.impacto_assistencial}</span>
                  {chamadoSelecionado.leito_sala_afetada && <span>🏥 LEITO/SALA: {chamadoSelecionado.leito_sala_afetada}</span>}
                </div>
              )}

              {/* BARRA DE INDICADORES */}
              <div className={`bg-slate-100/70 p-3 sm:p-4 grid grid-cols-2 ${!isUsuarioComum ? 'md:grid-cols-4' : 'md:grid-cols-3'} gap-2 sm:gap-3 border-b border-slate-200 shrink-0`}>
                <div className="bg-white p-2.5 sm:p-3 rounded-2xl shadow-sm border border-slate-200/60">
                  <span className="text-[9px] font-black text-slate-400 uppercase block">Solicitante:</span>
                  <p className="font-bold text-xs text-slate-800 truncate mt-0.5">{chamadoSelecionado.solicitante_nome || 'Não identificado'}</p>
                </div>

                <div className="bg-white p-2.5 sm:p-3 rounded-2xl shadow-sm border border-slate-200/60">
                  <span className="text-[9px] font-black text-slate-400 uppercase block">Técnico:</span>
                  <p className="font-bold text-xs text-blue-600 truncate mt-0.5">{chamadoSelecionado.tecnico_responsavel || 'Aguardando'}</p>
                </div>

                <div className="bg-white p-2.5 sm:p-3 rounded-2xl shadow-sm border border-slate-200/60">
                  <span className="text-[9px] font-black text-slate-400 uppercase block">SLA:</span>
                  <p className={`font-black text-xs mt-0.5 ${slaModal.atrasado ? 'text-red-600' : 'text-slate-800'}`}>
                    ⏱️ {slaModal.texto}
                  </p>
                </div>

                {!isUsuarioComum && (
                  <div className="bg-white p-2.5 sm:p-3 rounded-2xl shadow-sm border border-slate-200/60">
                    <span className="text-[9px] font-black text-slate-400 uppercase block">Custo OS:</span>
                    <p className="font-black text-xs text-emerald-600 mt-0.5">
                      R$ {custoTotalOS.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  
                  {/* COLUNA ESQUERDA */}
                  <div className="lg:col-span-5 space-y-4">
                    
                    <div className="bg-white rounded-2xl shadow-sm p-4 border border-slate-200/70 space-y-3">
                      <h4 className="text-[11px] font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5 border-b pb-2">
                        <span>🤖</span> Equipamento / Ativo
                      </h4>
                      {chamadoSelecionado.equipamento_id ? (
                        <div className="space-y-1 text-xs">
                          <p className="font-black text-slate-800 uppercase">{chamadoSelecionado.eq_nome}</p>
                          <div className="grid grid-cols-2 gap-1 text-[10px] text-slate-500 font-bold">
                            <span>PAT: <strong className="text-slate-700">{chamadoSelecionado.patrimonio || 'S/P'}</strong></span>
                            <span>S/N: <strong className="text-slate-700">{chamadoSelecionado.num_serie || 'N/A'}</strong></span>
                            <span>Modelo: <strong className="text-slate-700">{chamadoSelecionado.modelo || 'S/M'}</strong></span>
                            <span>Marca: <strong className="text-slate-700">{chamadoSelecionado.fabricante || 'S/M'}</strong></span>
                          </div>
                        </div>
                      ) : (
                        <div className="p-3 bg-slate-50 rounded-xl text-center">
                          <p className="text-xs font-bold text-slate-500 uppercase">Infraestrutura Predial</p>
                          <span className="text-[9px] text-slate-400 font-medium italic">Nenhum equipamento específico associado</span>
                        </div>
                      )}
                    </div>

                    {/* INDICATIVO DE NOTA FISCAL VINCULADA */}
                    {!isUsuarioComum && chamadoSelecionado.notas_fiscais?.length > 0 && (
                      <div className="bg-white rounded-2xl shadow-sm p-4 border border-blue-200/80 space-y-2.5">
                        <h4 className="text-[11px] font-black text-blue-900 uppercase tracking-wider flex items-center justify-between border-b border-slate-100 pb-2">
                          <span className="flex items-center gap-1.5">
                            <span>🧾</span> Nota Fiscal Vinculada ({chamadoSelecionado.notas_fiscais.length})
                          </span>
                          <Link
                            to="/notas-fiscais"
                            className="text-[9px] font-black text-blue-600 hover:underline uppercase"
                          >
                            Ver Fiscal ↗
                          </Link>
                        </h4>

                        <div className="space-y-2">
                          {chamadoSelecionado.notas_fiscais.map((nf) => (
                            <div
                              key={nf.id}
                              className="p-2.5 bg-blue-50/50 rounded-xl border border-blue-100 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-black text-slate-800">
                                    NF #{nf.numero_nf}{nf.serie ? ` (${nf.serie})` : ''}
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase ${
                                      nf.status === 'Paga'
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : nf.status === 'Cancelada'
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-amber-100 text-amber-700'
                                    }`}
                                  >
                                    {nf.status || 'Pendente'}
                                  </span>
                                </div>
                                <p className="text-[10px] font-bold text-slate-500 truncate mt-0.5">
                                  {nf.fornecedor_nome || 'Fornecedor não informado'}
                                </p>
                                <p className="text-[10px] font-mono font-black text-emerald-700 mt-0.5">
                                  R$ {Number(nf.valor_total || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </p>
                              </div>

                              <div className="flex flex-col gap-1 shrink-0">
                                {nf.url_danfe && (
                                  <button
                                    type="button"
                                    onClick={() => abrirVisualizadorInterno(nf.url_danfe, `DANFE NF #${nf.numero_nf}`, 'pdf')}
                                    className="px-2 py-1 bg-purple-100 hover:bg-purple-600 text-purple-700 hover:text-white rounded-lg text-[9px] font-black uppercase transition-colors"
                                  >
                                    DANFE
                                  </button>
                                )}
                                {nf.url_xml && (
                                  <a
                                    href={`${BASE_URL}${nf.url_xml}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2 py-1 bg-blue-100 hover:bg-blue-600 text-blue-700 hover:text-white rounded-lg text-[9px] font-black uppercase text-center transition-colors"
                                  >
                                    XML
                                  </a>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="bg-white rounded-2xl shadow-sm p-4 border border-slate-200/70 space-y-3">
                      <h4 className="text-[11px] font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5 border-b pb-2">
                        <span>📷</span> Evidências Fotográficas
                      </h4>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">
                            Abertura (Antes) {listaFotosAntes.length > 1 ? `(${listaFotosAntes.length})` : ''}:
                          </label>
                          {listaFotosAntes.length > 0 ? (
                            <div className={`grid gap-1.5 ${listaFotosAntes.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                              {listaFotosAntes.map((url, idx) => (
                                <img
                                  key={`antes-${idx}`}
                                  src={`${BASE_URL}${url}`}
                                  className={`rounded-xl border border-slate-200 w-full object-cover cursor-pointer hover:opacity-80 transition-opacity shadow-sm ${listaFotosAntes.length === 1 ? 'h-28' : 'h-16'}`}
                                  onClick={() => abrirVisualizadorInterno(url, `Foto de Abertura ${idx + 1} - OS #${chamadoSelecionado.id}`, 'imagem')}
                                  alt={`Foto Abertura ${idx + 1}`}
                                  title="Toque para ampliar"
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="w-full h-28 rounded-xl border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-[10px] text-slate-400 font-bold uppercase italic text-center p-2">
                              Sem foto na abertura
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="text-[9px] font-black text-slate-400 uppercase block mb-1">
                            Conclusão (Depois) {listaFotosDepois.length > 1 ? `(${listaFotosDepois.length})` : ''}:
                          </label>
                          {listaFotosDepois.length > 0 ? (
                            <div className={`grid gap-1.5 ${listaFotosDepois.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                              {listaFotosDepois.map((url, idx) => (
                                <img
                                  key={`depois-${idx}`}
                                  src={`${BASE_URL}${url}`}
                                  className={`rounded-xl border border-slate-200 w-full object-cover cursor-pointer hover:opacity-80 transition-opacity shadow-sm ${listaFotosDepois.length === 1 ? 'h-28' : 'h-16'}`}
                                  onClick={() => abrirVisualizadorInterno(url, `Foto de Conclusão ${idx + 1} - OS #${chamadoSelecionado.id}`, 'imagem')}
                                  alt={`Foto Conclusão ${idx + 1}`}
                                  title="Toque para ampliar"
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="w-full h-28 rounded-xl border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-[10px] text-slate-400 font-bold uppercase italic text-center p-2">
                              Sem foto de conclusão
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* BLOCO DE LAUDOS E ARQUIVOS */}
                    <div className="bg-white rounded-2xl shadow-sm p-4 border border-slate-200/70 space-y-3">
                      <h4 className="text-[11px] font-black text-slate-800 uppercase tracking-wider flex items-center justify-between border-b pb-2">
                        <span className="flex items-center gap-1.5">
                          <span>📎</span> Laudos & Arquivos ({listaDocumentos.length})
                        </span>
                      </h4>
                      
                      {!isConcluido && (
                        <form onSubmit={handleUploadDocumento} className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-2">
                          <input 
                            type="file" 
                            accept="image/*,application/pdf" 
                            disabled={enviandoDoc} 
                            className="text-xs w-full block file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[10px] file:font-black file:bg-slate-200 file:text-slate-700 hover:file:bg-slate-300" 
                            onChange={(e) => setDocumentoSelecionado(e.target.files[0])} 
                          />
                          <button 
                            type="submit" 
                            disabled={enviandoDoc || !documentoSelecionado} 
                            className="w-full py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[10px] font-black uppercase transition-all shadow-sm active:scale-95 disabled:opacity-50"
                          >
                            {enviandoDoc ? 'Enviando...' : '+ Enviar Laudo / Documento'}
                          </button>
                        </form>
                      )}

                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {listaDocumentos.map((doc) => {
                          const isPdf = doc.tipo_mimetype?.includes('pdf') || doc.nome_original?.toLowerCase().endsWith('.pdf');
                          const linkCompleto = doc.url_arquivo?.startsWith('http')
                            ? doc.url_arquivo
                            : `${BASE_URL}${doc.url_arquivo?.startsWith('/') ? '' : '/'}${doc.url_arquivo}`;

                          return (
                            <div key={doc.id} className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center text-xs hover:bg-slate-100/70 transition-colors">
                              <div className="flex flex-col min-w-0 pr-2">
                                <span className="font-bold text-slate-800 truncate" title={doc.nome_original}>
                                  {isPdf ? '📄' : '📷'} {doc.nome_original}
                                </span>
                                <span className="text-[9px] text-slate-400">
                                  {doc.data_upload ? new Date(doc.data_upload).toLocaleString('pt-BR') : ''}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button 
                                  type="button" 
                                  onClick={() => abrirVisualizadorInterno(doc.url_arquivo, doc.nome_original, isPdf ? 'pdf' : 'imagem')} 
                                  className="text-blue-600 hover:text-blue-800 font-black text-[10px] uppercase bg-blue-50 px-2.5 py-1.5 rounded-lg border border-blue-100 active:scale-95 transition-all shadow-xs"
                                >
                                  Ver ↗
                                </button>
                                <a 
                                  href={linkCompleto} 
                                  target="_blank" 
                                  rel="noopener noreferrer" 
                                  download 
                                  className="text-slate-600 hover:text-slate-900 font-black text-[10px] uppercase bg-slate-200/60 px-2 py-1.5 rounded-lg active:scale-95 transition-all" 
                                  title="Baixar arquivo original"
                                >
                                  ⬇
                                </a>
                              </div>
                            </div>
                          );
                        })}
                        {listaDocumentos.length === 0 && (
                          <p className="text-[10px] text-slate-400 italic text-center py-2">Nenhum laudo anexado.</p>
                        )}
                      </div>
                    </div>

                  </div>

                  {/* COLUNA DIREITA */}
                  <div className="lg:col-span-7 space-y-4">
                    
                    <div className="bg-white rounded-2xl shadow-sm p-4 border border-slate-200/70 space-y-1.5">
                      <span className="text-[10px] font-black text-red-500 uppercase tracking-wider block">🚨 Problema Reportado na Abertura:</span>
                      <div className="p-3 bg-red-50/50 rounded-xl text-xs font-medium text-slate-700 border border-red-100 leading-relaxed whitespace-pre-wrap">
                        {chamadoSelecionado.descricao_problema}
                      </div>
                    </div>

                    {!isUsuarioComum && chamadoSelecionado.itens_vinculados?.length > 0 && (
                      <div className="bg-white rounded-2xl shadow-sm p-4 border border-slate-200/70 space-y-2.5">
                        <h4 className="text-[11px] font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5 border-b pb-2">
                          <span>📦</span> Peças e Insumos Deduzidos do Almoxarifado
                        </h4>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="text-[9px] font-black text-slate-400 uppercase border-b border-slate-100 bg-slate-50">
                                <th className="p-2">Item</th>
                                <th className="p-2 text-center">Qtd</th>
                                <th className="p-2 text-right">Valor Unit.</th>
                                <th className="p-2 text-right">Subtotal</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {chamadoSelecionado.itens_vinculados.map((item, idx) => (
                                <tr key={idx} className="hover:bg-slate-50/60">
                                  <td className="p-2 font-bold text-slate-700">{item.nome}</td>
                                  <td className="p-2 text-center font-bold text-slate-600">{item.quantidade} un.</td>
                                  <td className="p-2 text-right font-mono text-slate-500">R$ {Number(item.valor_unitario || 0).toFixed(2)}</td>
                                  <td className="p-2 text-right font-mono font-black text-slate-800">
                                    R$ {(Number(item.quantidade || 0) * Number(item.valor_unitario || 0)).toFixed(2)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    <div className="bg-white rounded-2xl shadow-sm p-4 border border-slate-200/70 space-y-3">
                      <h4 className="text-[11px] font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5 border-b pb-2">
                        <span>🕒</span> Linha do Tempo & Histórico da Intervenção
                      </h4>
                      <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                        {chamadoSelecionado.historico?.map((h, i) => (
                          <div key={i} className="flex gap-3 text-xs">
                            <div className={`w-2 rounded-full shrink-0 mt-1 ${h.texto_historico?.includes('MANUTENÇÃO EXTERNA') ? 'bg-purple-600' : 'bg-blue-500'}`}></div>
                            <div className="flex-1 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                              <div className="flex justify-between items-center text-[10px] font-black uppercase text-slate-400 mb-1">
                                <span className="text-slate-700 font-black">{h.tecnico_nome}</span>
                                <span>{new Date(h.data_registro).toLocaleString('pt-BR')}</span>
                              </div>
                              <p className="text-slate-600 font-medium whitespace-pre-wrap">{h.texto_historico}</p>
                            </div>
                          </div>
                        ))}
                        {(!chamadoSelecionado.historico || chamadoSelecionado.historico.length === 0) && (
                          <p className="text-xs font-bold text-slate-400 italic text-center py-4">Nenhum evento registrado ainda.</p>
                        )}
                      </div>
                    </div>

                    {isConcluido && (chamadoSelecionado.assinatura_tecnico || chamadoSelecionado.assinatura_setor) && (
                      <div className="bg-white rounded-2xl shadow-sm p-4 border border-slate-200/70 space-y-3">
                        <h4 className="text-[11px] font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5 border-b pb-2">
                          <span>✍️</span> Assinaturas Digitais Coletadas
                        </h4>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                            <span className="text-[9px] font-black text-slate-400 uppercase block mb-1">Técnico Executante</span>
                            {chamadoSelecionado.assinatura_tecnico ? (
                              <img src={chamadoSelecionado.assinatura_tecnico} className="h-14 mx-auto object-contain" alt="Assinatura Técnico" />
                            ) : (
                              <span className="text-[10px] text-slate-400 italic">Não coletada</span>
                            )}
                            <p className="text-[10px] font-bold text-slate-700 mt-1">{chamadoSelecionado.nome_tecnico || chamadoSelecionado.tecnico_responsavel}</p>
                          </div>

                          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                            <span className="text-[9px] font-black text-slate-400 uppercase block mb-1">Recebido no Setor</span>
                            {chamadoSelecionado.assinatura_setor ? (
                              <img src={chamadoSelecionado.assinatura_setor} className="h-14 mx-auto object-contain" alt="Assinatura Setor" />
                            ) : (
                              <span className="text-[10px] text-slate-400 italic">Não coletada</span>
                            )}
                            <p className="text-[10px] font-bold text-slate-700 mt-1">{chamadoSelecionado.nome_setor || 'Responsável'}</p>
                          </div>
                        </div>
                      </div>
                    )}

                  </div>

                </div>
              </div>

              <div className="bg-white px-4 sm:px-6 py-3 border-t border-slate-200 flex flex-wrap justify-between items-center gap-2 shrink-0">
                <div className="text-[11px] font-bold text-slate-500">
                  Status Atual: <strong className="text-slate-800 uppercase">{chamadoSelecionado.status}</strong>
                </div>

                <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-end">
                  {isAdminOuCoord && !isConcluido && (
                    <button 
                      onClick={() => abrirModalEdicao(chamadoSelecionado)} 
                      className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black uppercase transition-all shadow-sm active:scale-95 flex items-center gap-1"
                    >
                      <span>✏️</span> Editar
                    </button>
                  )}

                  {isAdminOuCoord && (
                    <button 
                      onClick={() => { setTextoObs(''); setModalObsAberta(true); }} 
                      className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl text-xs font-black uppercase transition-all shadow-sm active:scale-95"
                    >
                      + Obs
                    </button>
                  )}

                  {!isConcluido && !isUsuarioComum && (
                    <button
                      onClick={() => {
                        setModalDetalhesAberta(false);
                        navigate(`/chamados/${chamadoSelecionado.id}/tratar`);
                      }}
                      className={`px-4 py-2 text-white rounded-xl text-xs font-black uppercase shadow-md active:scale-95 flex items-center gap-1.5 ${
                        isExternaModal 
                          ? 'bg-purple-600 hover:bg-purple-700' 
                          : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                    >
                      <span>🛠️</span> Atender
                    </button>
                  )}

                  <Link
                    to={`/chamados/${chamadoSelecionado.id}/imprimir`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black uppercase transition-all shadow-md active:scale-95 flex items-center gap-1.5"
                  >
                    <span>🖨️</span> Imprimir
                  </Link>
                </div>
              </div>

            </div>
          </div>
        );
      })()}

      {/* MODAL: EDITAR CHAMADO */}
      {modalEditarAberta && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 text-slate-800">
          <form onSubmit={salvarEdicaoChamado} className="bg-white w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl">
            <div className="bg-slate-900 p-5 text-white font-black flex justify-between items-center text-base uppercase">
              <span>✏️ Editar Ordem de Serviço #{formEdicao.id}</span>
              <button type="button" onClick={() => setModalEditarAberta(false)} className="text-xl">✕</button>
            </div>
            
            <div className="p-6 sm:p-8 space-y-4 max-h-[80vh] overflow-y-auto">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Setor / Local Solicitante *</label>
                <select 
                  required 
                  className="w-full border-2 border-slate-100 p-3 rounded-xl font-bold bg-white text-sm outline-none focus:border-blue-500" 
                  value={formEdicao.setor_id} 
                  onChange={e => {
                    const novoSetorId = e.target.value;
                    setFormEdicao({
                      ...formEdicao,
                      setor_id: novoSetorId,
                      equipamento_id: '',
                      leito_sala_afetada: ''
                    });
                  }}
                >
                  <option value="">-- Selecione o Setor / Local --</option>
                  {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Equipamento Vinculado</label>
                  <select 
                    className="w-full border-2 border-slate-100 p-3 rounded-xl font-bold bg-white text-sm outline-none focus:border-blue-500" 
                    value={formEdicao.equipamento_id} 
                    onChange={e => setFormEdicao({ ...formEdicao, equipamento_id: e.target.value })}
                  >
                    <option value="">Sem ativo específico</option>
                    {equipamentos
                      .filter(eq => !formEdicao.setor_id || String(eq.setor_id) === String(formEdicao.setor_id))
                      .map(eq => (
                        <option key={eq.id} value={eq.id}>[{eq.patrimonio || 'S/P'}] {eq.nome}</option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Prioridade</label>
                  <select 
                    className="w-full border-2 border-slate-100 p-3 rounded-xl font-bold bg-white text-sm outline-none focus:border-blue-500" 
                    value={formEdicao.prioridade} 
                    onChange={e => setFormEdicao({ ...formEdicao, prioridade: e.target.value })}
                  >
                    <option value="Baixa">Baixa (48h)</option>
                    <option value="Média">Média (24h)</option>
                    <option value="Alta">Alta (6h)</option>
                    <option value="Urgente">Urgente (2h)</option>
                  </select>
                </div>
              </div>

              <div className="p-3.5 bg-amber-50/60 rounded-2xl border border-amber-200/90 space-y-2">
                <label className="block text-[10px] font-black text-amber-900 uppercase mb-1">
                  Impacto no Atendimento *
                </label>
                <select
                  className="w-full border-2 border-white p-2.5 rounded-xl font-bold text-xs outline-none bg-white text-slate-800 shadow-xs"
                  value={formEdicao.impacto_assistencial}
                  onChange={e => setFormEdicao({ ...formEdicao, impacto_assistencial: e.target.value })}
                >
                  <option value="Sem Impacto Direto">⚪ Sem Impacto Direto (Rotina Normal)</option>
                  <option value="Risco Potencial">🟡 Risco Potencial (Pode atrasar procedimentos)</option>
                  <option value="Leito/Sala Bloqueado">🚨 Leito ou Sala Bloqueada</option>
                  <option value="Risco Iminente à Vida">⚡ Risco Iminente à Vida (Suporte Vital)</option>
                </select>

                {['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(formEdicao.impacto_assistencial) && (
                  <div className="pt-2 border-t border-amber-200/60 text-[11px] font-bold text-red-600 flex items-center gap-1.5 animate-in fade-in duration-150">
                    <span>⚠️</span>
                    <span>Classificado como paragem crítica no setor selecionado acima.</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">
                  Especialidade Técnica *
                </label>
                <select 
                  required
                  className="w-full border-2 border-slate-100 p-3 rounded-xl font-bold bg-white text-sm outline-none focus:border-blue-500 text-slate-700" 
                  value={formEdicao.categoria} 
                  onChange={e => setFormEdicao({ ...formEdicao, categoria: e.target.value })}
                >
                  {categorias.map(cat => (
                    <option key={cat.id} value={cat.nome}>
                      {cat.icone ? `${cat.icone} ` : ''}{cat.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Assunto do Chamado *</label>
                <input 
                  ref={tituloEdicaoRef}
                  type="text" 
                  className="w-full border-2 border-slate-100 p-3 rounded-xl text-sm font-bold text-slate-800 outline-none focus:border-blue-500" 
                  required 
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Relato Descritivo do Problema *</label>
                <textarea 
                  ref={descricaoEdicaoRef}
                  className="w-full border-2 border-slate-100 p-3 rounded-xl h-28 text-sm font-medium text-slate-700 outline-none focus:border-blue-500 resize-none" 
                  required 
                />
              </div>

              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-2">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  Foto de Abertura (Evidência Inicial do Problema)
                </label>
                
                <input
                  ref={fileInputFotoEdicaoRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={e => {
                    if (e.target.files && e.target.files[0]) {
                      setFotoEdicao(e.target.files[0]);
                    }
                  }}
                />

                <div className="flex items-center gap-3">
                  {fotoEdicao ? (
                    <img
                      src={URL.createObjectURL(fotoEdicao)}
                      alt="Nova Foto"
                      className="w-14 h-14 rounded-xl object-cover border-2 border-amber-400 shrink-0 shadow-sm"
                    />
                  ) : formEdicao.foto_abertura_atual ? (
                    <img
                      src={`${BASE_URL}${formEdicao.foto_abertura_atual}`}
                      alt="Foto Atual"
                      className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0 shadow-sm"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl border border-dashed border-slate-300 bg-white flex items-center justify-center text-[9px] font-bold text-slate-400 uppercase shrink-0">
                      Sem foto
                    </div>
                  )}

                  <div className="flex-1">
                    <button
                      type="button"
                      onClick={() => fileInputFotoEdicaoRef.current?.click()}
                      className="w-full py-2 bg-white border border-slate-200 hover:border-amber-400 rounded-xl text-xs font-black uppercase text-slate-700 shadow-xs transition-colors"
                    >
                      {fotoEdicao || formEdicao.foto_abertura_atual ? "Substituir Foto" : "+ Adicionar Foto"}
                    </button>
                    {fotoEdicao && (
                      <button
                        type="button"
                        onClick={() => setFotoEdicao(null)}
                        className="text-[10px] text-rose-500 font-bold hover:underline mt-1 block"
                      >
                        Desfazer alteração
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button 
                  type="button" 
                  onClick={() => setModalEditarAberta(false)} 
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-500 py-3.5 rounded-2xl font-black text-xs uppercase transition-all"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  className="flex-[2] bg-blue-600 hover:bg-blue-700 text-white py-3.5 rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-blue-100 transition-all active:scale-[0.98]"
                >
                  Salvar Alterações
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: OBSERVAÇÃO COORDENADOR */}
      {modalObsAberta && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 text-slate-800">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-cyan-500 p-5 text-white font-black flex justify-between items-center text-lg uppercase">
              <span>Histórico da Coordenação</span>
              <button type="button" onClick={() => setModalObsAberta(false)} className="text-2xl">✕</button>
            </div>
            <form onSubmit={salvarObs} className="p-8">
              <div className="mb-6">
                <label className="text-[10px] font-black text-slate-400 uppercase mb-2 block tracking-widest">Histórico Anterior:</label>
                <div className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl p-4 h-48 overflow-y-auto text-sm text-slate-600 whitespace-pre-wrap font-medium shadow-inner">
                  {chamadoSelecionado?.observacao_coordenador || "Sem registros anteriores."}
                </div>
              </div>
              <div className="mb-6">
                <label className="text-[10px] font-black text-slate-400 uppercase mb-2 block tracking-widest">Nova Anotação:</label>
                <textarea required className="w-full border-2 border-slate-100 rounded-2xl p-4 h-32 focus:border-cyan-400 outline-none transition-all resize-none text-sm font-medium text-slate-800" placeholder="Escreva a nota..." value={textoObs} onChange={e => setTextoObs(e.target.value)} />
              </div>
              <button type="submit" className="w-full bg-cyan-500 hover:bg-cyan-600 text-white py-4 rounded-2xl font-black text-lg shadow-xl uppercase tracking-widest transition-all">ADICIONAR NOTA</button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL COMPLETO: NOVA SOLICITAÇÃO */}
      {modalAberta && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4 text-slate-800">
          <form onSubmit={enviarChamado} className="bg-white w-full max-w-2xl rounded-3xl overflow-hidden shadow-2xl border border-slate-100">
            <div className="bg-amber-500 p-5 text-white font-black flex justify-between items-center text-base sm:text-lg uppercase tracking-tight">
              <span className="flex items-center gap-2">
                <span>📣</span> Nova Ordem de Serviço / Chamado
              </span>
              <button 
                type="button" 
                onClick={() => { 
                  setModalAberta(false); 
                  setFotosAbertura([]); 
                  if (tituloRef.current) tituloRef.current.value = '';
                  if (descricaoRef.current) descricaoRef.current.value = '';
                }} 
                className="text-xl text-white hover:opacity-80"
              >
                ✕
              </button>
            </div>

            <div className="p-5 sm:p-7 space-y-4 max-h-[85vh] overflow-y-auto">
              
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">
                    Setor / Local Solicitante *
                  </label>
                  <select 
                    required 
                    className="w-full border-2 border-slate-100 p-2.5 rounded-xl font-bold bg-white text-xs outline-none focus:border-amber-500 text-slate-700" 
                    value={form.setor_id} 
                    onChange={e => {
                      const novoSetorId = e.target.value;
                      setForm(prev => ({
                        ...prev,
                        setor_id: novoSetorId,
                        equipamento_id: '',
                        leito_sala_afetada: ''
                      }));
                    }}
                  >
                    <option value="">-- Selecione o Setor / Local --</option>
                    {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">
                    Ramal / Contato
                  </label>
                  <input 
                    type="text" 
                    placeholder="Ex: Ramal 204" 
                    className="w-full border-2 border-slate-100 p-2.5 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-amber-500" 
                    value={form.ramal_contato} 
                    onChange={e => setForm({...form, ramal_contato: e.target.value})} 
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">
                    Equipamento do Setor (Opcional)
                  </label>
                  
                  {(() => {
                    const equipamentosDoSetor = equipamentos.filter(
                      eq => form.setor_id && String(eq.setor_id) === String(form.setor_id)
                    );

                    return (
                      <select 
                        disabled={!form.setor_id}
                        className={`w-full border-2 p-2.5 rounded-xl font-bold text-xs outline-none transition-colors ${
                          !form.setor_id 
                            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed' 
                            : 'bg-white border-slate-100 focus:border-amber-500 text-slate-700'
                        }`}
                        value={form.equipamento_id} 
                        onChange={e => setForm({...form, equipamento_id: e.target.value})}
                      >
                        {!form.setor_id ? (
                          <option value="">-- Primeiro selecione o setor --</option>
                        ) : (
                          <>
                            <option value="">Sem equipamento específico (Predial / Mobiliário)</option>
                            {equipamentosDoSetor.map(eq => (
                              <option key={eq.id} value={eq.id}>
                                [{eq.patrimonio || 'S/P'}] {eq.nome}
                              </option>
                            ))}
                            {equipamentosDoSetor.length === 0 && (
                              <option value="" disabled>Nenhum ativo alocado neste setor</option>
                            )}
                          </>
                        )}
                      </select>
                    );
                  })()}
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">
                    Especialidade Técnica *
                  </label>
                  <select 
                    required
                    className="w-full border-2 border-slate-100 p-2.5 rounded-xl font-bold bg-white text-xs outline-none focus:border-amber-500 text-slate-700" 
                    value={form.categoria} 
                    onChange={e => setForm({...form, categoria: e.target.value})}
                  >
                    {categorias.map(cat => (
                      <option key={cat.id} value={cat.nome}>
                        {cat.icone ? `${cat.icone} ` : ''}{cat.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 🏥 MATRIZ DE CRITICIDADE & IMPACTO ASSISTENCIAL */}
              <div className="p-3.5 bg-amber-50/60 rounded-2xl border border-amber-200/90 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black text-amber-900 uppercase mb-1">
                      Prioridade Solicitada
                    </label>
                    <select 
                      required
                      className="w-full border-2 border-white p-2.5 rounded-xl font-bold text-xs outline-none bg-white text-slate-800 shadow-xs" 
                      value={form.prioridade} 
                      onChange={e => setForm({...form, prioridade: e.target.value})}
                    >
                      <option value="Urgente">🚨 Urgente (Meta: 2h)</option>
                      <option value="Alta">⚠ Alta (Meta: 6h)</option>
                      <option value="Média">🟡 Média (Meta: 24h)</option>
                      <option value="Baixa">⚪ Baixa (Meta: 48h)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-amber-900 uppercase mb-1">
                      Impacto no Atendimento *
                    </label>
                    <select
                      value={form.impacto_assistencial}
                      onChange={e => setForm({ ...form, impacto_assistencial: e.target.value })}
                      className="w-full border-2 border-white p-2.5 rounded-xl font-bold text-xs outline-none bg-white text-slate-800 shadow-xs"
                    >
                      <option value="Sem Impacto Direto">⚪ Sem Impacto Direto (Rotina Normal)</option>
                      <option value="Risco Potencial">🟡 Risco Potencial (Pode atrasar procedimentos)</option>
                      <option value="Leito/Sala Bloqueado">🚨 Leito ou Sala Bloqueada</option>
                      <option value="Risco Iminente à Vida">⚡ Risco Iminente à Vida (Suporte Vital)</option>
                    </select>
                  </div>
                </div>

                {['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(form.impacto_assistencial) && (
                  <div className="pt-2 border-t border-amber-200/60 text-[11px] font-bold text-red-600 flex items-center gap-1.5 animate-in fade-in duration-150">
                    <span>⚠️</span>
                    <span>Classificado como paragem crítica no setor selecionado acima.</span>
                  </div>
                )}
              </div>

              {/* OPÇÃO DE LANÇAMENTO RETROATIVO: EXCLUSIVO ADMIN E COORDENADOR */}
              {isAdminOuCoord && (
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-black text-slate-600 uppercase flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={form.isRetroativo}
                        onChange={e => setForm({
                          ...form,
                          isRetroativo: e.target.checked,
                          data_abertura: e.target.checked ? form.data_abertura : ''
                        })}
                        className="w-4 h-4 rounded text-amber-500 focus:ring-0 cursor-pointer"
                      />
                      <span>Lançamento Retroativo (Gestão)</span>
                    </label>
                    {form.isRetroativo && (
                      <span className="text-[9px] font-black uppercase text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md">
                        ⚠️ Data Passada
                      </span>
                    )}
                  </div>

                  {form.isRetroativo && (
                    <div className="pt-1 animate-in fade-in duration-150">
                      <label className="block text-[9px] font-black text-slate-400 uppercase mb-1">
                        Data e Hora da Ocorrência Original *
                      </label>
                      <input
                        type="datetime-local"
                        required={form.isRetroativo}
                        max={new Date().toISOString().slice(0, 16)}
                        value={form.data_abertura}
                        onChange={e => setForm({ ...form, data_abertura: e.target.value })}
                        className="w-full border-2 border-amber-200 bg-white p-2 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">
                  Assunto Resumido da Ocorrência *
                </label>
                <input 
                  ref={tituloRef}
                  type="text" 
                  placeholder="Ex: Monitor multiparamétrico apitando sem parar, Incubadora sem aquecer..."
                  className="w-full border-2 border-slate-100 p-2.5 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-amber-500" 
                  required 
                />
              </div>

              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 space-y-2">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  Fotos ou Evidências do Problema {fotosAbertura.length > 0 && `(${fotosAbertura.length})`}
                </label>

                <input 
                  ref={fileInputCameraRef}
                  type="file" 
                  accept="image/*" 
                  capture="environment" 
                  className="hidden" 
                  onChange={(e) => {
                    adicionarFotosAbertura(e.target.files);
                    e.target.value = '';
                  }} 
                />
                <input 
                  ref={fileInputGaleriaRef}
                  type="file" 
                  accept="image/*" 
                  multiple
                  className="hidden" 
                  onChange={(e) => {
                    adicionarFotosAbertura(e.target.files);
                    e.target.value = '';
                  }} 
                />

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputCameraRef.current?.click()}
                    className="flex items-center justify-center gap-2 p-2.5 bg-white border border-slate-200 hover:border-amber-400 rounded-xl text-xs font-black uppercase text-slate-700 shadow-xs active:scale-95 transition-all"
                  >
                    <span className="text-base">📸</span> Tirar Foto
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputGaleriaRef.current?.click()}
                    className="flex items-center justify-center gap-2 p-2.5 bg-white border border-slate-200 hover:border-amber-400 rounded-xl text-xs font-black uppercase text-slate-700 shadow-xs active:scale-95 transition-all"
                  >
                    <span className="text-base">📁</span> Galeria/Arquivo
                  </button>
                </div>

                {fotosAbertura.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                    {fotosAbertura.map((foto, idx) => (
                      <div key={idx} className="relative">
                        <img
                          src={URL.createObjectURL(foto)}
                          alt={`Preview ${idx + 1}`}
                          className="w-full h-16 rounded-xl object-cover border border-amber-200 shadow-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setFotosAbertura((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute -top-1.5 -right-1.5 bg-rose-600 hover:bg-rose-700 text-white w-5 h-5 rounded-full text-[10px] font-black shadow flex items-center justify-center"
                          title="Remover foto"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">
                  Relato Descritivo do Problema *
                </label>
                <textarea 
                  ref={descricaoRef}
                  placeholder="Descreva detalhadamente a falha, orientações de acesso ao local..."
                  className="w-full border-2 border-slate-100 p-3 rounded-xl h-24 text-xs font-medium text-slate-700 outline-none focus:border-amber-500 resize-none" 
                  required 
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button 
                  type="button" 
                  onClick={() => { 
                    setModalAberta(false); 
                    setFotosAbertura([]); 
                    if (tituloRef.current) tituloRef.current.value = '';
                    if (descricaoRef.current) descricaoRef.current.value = '';
                  }} 
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-500 py-3 rounded-2xl font-black text-xs uppercase transition-all"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  className="flex-[2] bg-amber-500 hover:bg-amber-600 text-white py-3 rounded-2xl font-black text-xs uppercase tracking-wider shadow-md shadow-amber-100 transition-all active:scale-[0.98]"
                >
                  Abrir Chamado
                </button>
              </div>

            </div>
          </form>
        </div>
      )}

      {/* VISUALIZADOR INTERNO DE ANEXOS */}
      {visualizadorAnexo && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md flex flex-col z-[100] animate-in fade-in duration-150">
          <div className="bg-slate-900 border-b border-slate-800 p-3.5 flex justify-between items-center text-white shrink-0">
            <button 
              onClick={fecharVisualizadorInterno}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-black text-xs uppercase flex items-center gap-1.5 active:scale-95 transition-all shadow-sm"
            >
              <span>←</span> Voltar
            </button>
            <span className="text-xs font-black uppercase truncate max-w-[200px] sm:max-w-md text-slate-300">
              {visualizadorAnexo.titulo}
            </span>
            <div className="flex items-center gap-2">
              <a 
                href={visualizadorAnexo.url} 
                target="_blank" 
                rel="noopener noreferrer" 
                className="text-xs font-black text-blue-400 hover:text-blue-300 uppercase px-2 py-1 bg-slate-800 rounded-lg" 
                title="Abrir em nova aba do navegador"
              >
                Abrir Externo ↗
              </a>
              <button 
                onClick={fecharVisualizadorInterno}
                className="text-xl text-slate-400 hover:text-white px-2"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto flex items-center justify-center p-2 sm:p-4">
            {visualizadorAnexo.tipo === 'imagem' ? (
              <img 
                src={visualizadorAnexo.url} 
                alt="Documento ampliado" 
                className="max-w-full max-h-full object-contain rounded-2xl shadow-2xl" 
              />
            ) : (
              <iframe 
                src={visualizadorAnexo.url} 
                title="Visualizador de PDF" 
                className="w-full h-full rounded-2xl bg-white border-0 shadow-2xl" 
              />
            )}
          </div>
        </div>
      )}

    </div>
  );
};

export default Chamados;