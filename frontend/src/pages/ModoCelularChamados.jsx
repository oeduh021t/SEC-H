import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  FiVolume2,
  FiMic,
  FiCheckCircle,
  FiPlay,
  FiRotateCcw,
  FiX,
  FiCamera,
  FiImage,
  FiTrash2,
  FiAlertTriangle,
  FiArrowLeft,
  FiSearch,
  FiTool,
  FiPlus,
  FiBell,
  FiBellOff
} from 'react-icons/fi';
import {
  suportePushDisponivel,
  ativarPushNoAparelho,
  consultarStatusPush,
  alterarModoFolga,
  tocarAlarmeSonoro
} from '../utils/pushNotificacoes';

const ModoCelularChamados = () => {
  const navigate = useNavigate();

  const [chamados, setChamados] = useState([]);
  const [setores, setSetores] = useState([]);
  const [agora, setAgora] = useState(new Date());
  const [loading, setLoading] = useState(true);

  // Navegação por Abas Mobile ('abertos' | 'atendimento')
  const [abaAtiva, setAbaAtiva] = useState('abertos');
  const [busca, setBusca] = useState('');
  const [mostrarBusca, setMostrarBusca] = useState(false);

  // Modal de Seleção Rápida de Setor para Chamado Rápido
  const [modalSetorAberto, setModalSetorAberto] = useState(false);
  const [setorSelecionadoModal, setSetorSelecionadoModal] = useState('');
  const [buscaSetorModal, setBuscaSetorModal] = useState('');

  // Voz & Alertas
  const [audioHabilitado, setAudioHabilitado] = useState(false);
  const [planejadasAlerta, setPlanejadasAlerta] = useState([]);
  const [alertaPlanejadaAtivo, setAlertaPlanejadaAtivo] = useState(null);
  const alertasPlanejadosIgnoradosRef = useRef(new Set());

  // Web Push & Modo Folga
  const [pushSuportado] = useState(() => suportePushDisponivel());
  const [pushInscrito, setPushInscrito] = useState(false);
  const [modoFolga, setModoFolga] = useState(false);
  const [folgaAte, setFolgaAte] = useState(null);
  const [carregandoPush, setCarregandoPush] = useState(false);
  const [menuFolgaAberto, setMenuFolgaAberto] = useState(false);

  // Usuário Logado
  const obterUsuarioLogado = () => {
    try {
      const userStorage = localStorage.getItem('usuario') || localStorage.getItem('user');
      if (userStorage) {
        const u = JSON.parse(userStorage);
        return {
          id: u.id || null,
          nome: u.nome || 'Plantonista',
          nivel: (u.nivel || 'tecnico').toLowerCase()
        };
      }
    } catch (_) {}
    return { id: null, nome: 'Plantonista Manutenção', nivel: 'tecnico' };
  };

  const usuarioLogado = useRef(obterUsuarioLogado()).current;

  // Modo Plantão / Fim de Semana (filtro 48h)
  const [modoPlantao, setModoPlantao] = useState(() => {
    return localStorage.getItem('painel_modo_plantao') === 'true';
  });

  // Modal de Conclusão Rápida (Voz + Foto + Inserções Rápidas)
  const [chamadoParaConcluir, setChamadoParaConcluir] = useState(null);
  const [descricaoSolucao, setDescricaoSolucao] = useState('');
  const [gravandoVoz, setGravandoVoz] = useState(false);
  const [fotoConclusao, setFotoConclusao] = useState(null);
  const [enviandoConclusao, setEnviandoConclusao] = useState(false);

  // Câmera ao Vivo Embutida
  const [modalCameraAoVivo, setModalCameraAoVivo] = useState(false);
  const [carregandoCamera, setCarregandoCamera] = useState(false);
  const videoAoVivoRef = useRef(null);
  const streamAoVivoRef = useRef(null);
  const fileInputGaleriaRef = useRef(null);

  const recognitionRef = useRef(null);
  const controleAlertasRef = useRef(new Map());
  const primeiraCargaRef = useRef(true);
  const utteranceAtivaRef = useRef(null);
  const audioContextRef = useRef(null);

  const API_URL = '/api';

  // Sincroniza status do Web Push & Modo Folga deste aparelho ao abrir
  useEffect(() => {
    if (!pushSuportado || !usuarioLogado.id) return;
    consultarStatusPush(usuarioLogado.id).then((st) => {
      setPushInscrito(Boolean(st.inscrito));
      setModoFolga(Boolean(st.modo_folga));
      setFolgaAte(st.folga_ate || null);
    });
  }, [pushSuportado, usuarioLogado.id]);

  // Ativar notificações Push neste celular
  const handleAtivarPush = async () => {
    if (!usuarioLogado.id) {
      alert('Faça login novamente para vincular este aparelho ao seu usuário.');
      return;
    }
    setCarregandoPush(true);
    try {
      await ativarPushNoAparelho(usuarioLogado.id);
      setPushInscrito(true);
      setModoFolga(false);
      setFolgaAte(null);
      manterAudioVivo();
      tocarAlarmeSonoro(false);
      falarTexto('Alertas ativados neste celular.');
    } catch (err) {
      alert(err.message || 'Não foi possível ativar as notificações.');
    } finally {
      setCarregandoPush(false);
    }
  };

  // Alternar Modo Folga (pausar notificações neste aparelho)
  const handleAlterarFolga = async (ativar, horasPausa = null) => {
    if (!usuarioLogado.id) return;
    setCarregandoPush(true);
    try {
      await alterarModoFolga(usuarioLogado.id, ativar, horasPausa);
      const st = await consultarStatusPush(usuarioLogado.id);
      setModoFolga(Boolean(st.modo_folga));
      setFolgaAte(st.folga_ate || null);
      setMenuFolgaAberto(false);
      falarTexto(ativar ? 'Modo folga ativado.' : 'Plantão reativado.');
    } catch (err) {
      alert(err.message || 'Erro ao alterar Modo Folga.');
    } finally {
      setCarregandoPush(false);
    }
  };

  // Manter tela ligada enquanto o técnico estiver em ronda
  useEffect(() => {
    let wakeLock = null;
    const solicitarWakeLock = async () => {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        try {
          wakeLock = await navigator.wakeLock.request('screen');
        } catch (_) {}
      }
    };
    solicitarWakeLock();
    document.addEventListener('visibilitychange', solicitarWakeLock);
    return () => {
      document.removeEventListener('visibilitychange', solicitarWakeLock);
      if (wakeLock) wakeLock.release().catch(() => {});
    };
  }, []);

  const manterAudioVivo = useCallback(() => {
    try {
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtxClass) return;
      if (!audioContextRef.current) audioContextRef.current = new AudioCtxClass();
      if (audioContextRef.current.state === 'suspended') audioContextRef.current.resume();
    } catch (_) {}
  }, []);

  const obterSetorCompleto = useCallback((chamado, listaSetores = setores) => {
    if (!chamado) return 'Setor Geral';
    if (chamado.setor_completo) return chamado.setor_completo;
    if (chamado.setor_id && Array.isArray(listaSetores)) {
      const setorEncontrado = listaSetores.find(s => String(s.id) === String(chamado.setor_id));
      if (setorEncontrado?.nome) return setorEncontrado.nome;
    }
    return chamado.setor_nome || 'Setor Geral';
  }, [setores]);

  // Síntese de Voz
  const falarTexto = useCallback((texto) => {
    if (!('speechSynthesis' in window)) return;
    try {
      manterAudioVivo();
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(texto);
      utterance.lang = 'pt-BR';
      utterance.rate = 1.05;

      const vozes = window.speechSynthesis.getVoices();
      const vozPt = vozes.find(v => v.lang === 'pt-BR' || v.lang.includes('pt'));
      if (vozPt) utterance.voice = vozPt;

      utteranceAtivaRef.current = utterance;
      utterance.onend = () => { utteranceAtivaRef.current = null; };
      utterance.onerror = () => { utteranceAtivaRef.current = null; };

      setTimeout(() => {
        window.speechSynthesis.resume();
        window.speechSynthesis.speak(utterance);
      }, 50);
    } catch (_) {}
  }, [manterAudioVivo]);

  const narrarChamado = useCallback((c) => {
    const setor = obterSetorCompleto(c, setores).replace(/\s*>\s*/g, ', ');
    const titulo = c.titulo || 'Sem assunto';
    const ehCritico = ['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(c.impacto_assistencial);
    const avisoCritico = ehCritico ? `Atenção: ${c.impacto_assistencial}! Local: ${c.leito_sala_afetada || setor}.` : '';
    const equip = c.equip_nome ? `Equipamento: ${c.equip_nome}.` : '';
    const desc = c.descricao_problema ? `Detalhe: ${c.descricao_problema}.` : '';

    falarTexto(`${avisoCritico} Chamado no setor ${setor}. Problema: ${titulo}. ${equip} ${desc}`);
  }, [obterSetorCompleto, setores, falarTexto]);

  const tocarBipe = useCallback((urgente = false) => {
    manterAudioVivo();
    tocarAlarmeSonoro(urgente);
  }, [manterAudioVivo]);

  // Reconhecimento de Voz (Ditar Parecer)
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.lang = 'pt-BR';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      if (event.results && event.results.length > 0) {
        const textoFalado = event.results[0][0].transcript.trim();
        setDescricaoSolucao(prev => {
          const anterior = prev.trim();
          return anterior ? `${anterior} ${textoFalado}` : textoFalado;
        });
      }
    };

    recognition.onerror = () => setGravandoVoz(false);
    recognition.onend = () => setGravandoVoz(false);
    recognitionRef.current = recognition;

    return () => {
      try { recognition.abort(); } catch (_) {}
    };
  }, []);

  const alternarGravacao = () => {
    if (!recognitionRef.current) {
      alert("Este navegador não suporta ditado por voz.");
      return;
    }
    if (gravandoVoz) {
      try { recognitionRef.current.stop(); } catch (_) {}
      setGravandoVoz(false);
    } else {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      try {
        recognitionRef.current.start();
        setGravandoVoz(true);
      } catch (_) {
        setGravandoVoz(false);
      }
    }
  };

  // Câmera ao Vivo
  const abrirCameraEmbutida = async () => {
    setCarregandoCamera(true);
    setModalCameraAoVivo(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      });
      streamAoVivoRef.current = stream;
      if (videoAoVivoRef.current) {
        videoAoVivoRef.current.srcObject = stream;
        await videoAoVivoRef.current.play();
      }
    } catch (_) {
      alert("Não foi possível abrir a câmera. Verifique as permissões do navegador.");
      fecharCameraEmbutida();
    } finally {
      setCarregandoCamera(false);
    }
  };

  const fecharCameraEmbutida = () => {
    if (streamAoVivoRef.current) {
      streamAoVivoRef.current.getTracks().forEach(t => t.stop());
      streamAoVivoRef.current = null;
    }
    setModalCameraAoVivo(false);
    setCarregandoCamera(false);
  };

  const capturarFotoCanvas = () => {
    if (!videoAoVivoRef.current) return;
    const video = videoAoVivoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const arquivoFoto = new File([blob], `conclusao_${chamadoParaConcluir?.id}_${Date.now()}.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now()
      });
      setFotoConclusao(arquivoFoto);
      fecharCameraEmbutida();
    }, 'image/jpeg', 0.85);
  };

  const comprimirImagem = async (arquivo) => {
    if (!arquivo || !arquivo.type.startsWith('image/')) return arquivo;
    return new Promise((resolve) => {
      const leitor = new FileReader();
      leitor.readAsDataURL(arquivo);
      leitor.onload = (e) => {
        const img = new Image();
        img.src = e.target.result;
        img.onload = () => {
          let largura = img.width;
          let altura = img.height;
          const MAX = 1600;
          if (largura > altura && largura > MAX) {
            altura *= MAX / largura;
            largura = MAX;
          } else if (altura > MAX) {
            largura *= MAX / altura;
            altura = MAX;
          }
          const canvas = document.createElement('canvas');
          canvas.width = largura;
          canvas.height = altura;
          canvas.getContext('2d').drawImage(img, 0, 0, largura, altura);
          canvas.toBlob((blob) => {
            if (!blob) return resolve(arquivo);
            resolve(new File([blob], arquivo.name.replace(/\.[^/.]+$/, ".jpg"), { type: 'image/jpeg' }));
          }, 'image/jpeg', 0.8);
        };
        img.onerror = () => resolve(arquivo);
      };
      leitor.onerror = () => resolve(arquivo);
    });
  };

  const injetarTextoRapido = (txt) => {
    setDescricaoSolucao(prev => prev ? `${prev}. ${txt}` : txt);
  };

  // Ação 1: Assumir / Atender Chamado em 1 Toque
  const iniciarAtendimento = async (chamadoId) => {
    const nomeTecnico = usuarioLogado.nome;

    setChamados(prev => prev.map(c =>
      c.id === chamadoId ? { ...c, status: 'Em Atendimento', tecnico_responsavel: nomeTecnico } : c
    ));
    setAbaAtiva('atendimento');
    falarTexto("Atendimento iniciado.");

    try {
      await fetch(`${API_URL}/chamados/${chamadoId}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': usuarioLogado.nivel || 'tecnico',
          'x-usuario-id': String(usuarioLogado.id || '')
        },
        body: JSON.stringify({ status: 'Em Atendimento', tecnico_responsavel: nomeTecnico })
      });
    } catch (_) {
      buscarDados();
    }
  };

  // Ação 2: Concluir Chamado com Voz / Texto / Foto
  const concluirChamado = async () => {
    if (!chamadoParaConcluir) return;

    setEnviandoConclusao(true);
    const idConcluido = chamadoParaConcluir.id;
    const nomeTecnico = usuarioLogado.nome || 'Plantonista';
    const parecerFinal = descricaoSolucao.trim() || 'Serviço executado pelo plantonista.';

    const formData = new FormData();
    formData.append('status', 'Concluído');
    formData.append('tipo_atendimento', 'Interno');
    formData.append('descricao_solucao', parecerFinal);
    formData.append('parecer_tecnico', parecerFinal);
    formData.append('tecnico_responsavel', nomeTecnico);
    formData.append('registrado_por_nome', nomeTecnico);
    formData.append('registrado_por_id', usuarioLogado.id || '');

    if (fotoConclusao) {
      const fotoFinal = await comprimirImagem(fotoConclusao);
      formData.append('foto_conclusao', fotoFinal);
    }

    setChamados(prev => prev.filter(c => c.id !== idConcluido));
    setChamadoParaConcluir(null);
    setDescricaoSolucao('');
    setFotoConclusao(null);
    falarTexto("Chamado concluído com sucesso.");

    try {
      const res = await fetch(`${API_URL}/chamados/${idConcluido}/atualizar`, {
        method: 'PUT',
        headers: {
          'x-usuario-nivel': usuarioLogado.nivel || 'tecnico',
          'x-usuario-id': String(usuarioLogado.id || '')
        },
        body: formData
      });

      if (!res.ok) {
        await fetch(`${API_URL}/chamados/${idConcluido}/concluir`, {
          method: 'PUT',
          headers: {
            'x-usuario-nivel': usuarioLogado.nivel || 'tecnico',
            'x-usuario-id': String(usuarioLogado.id || '')
          },
          body: formData
        });
      }
    } catch (_) {
      buscarDados();
    } finally {
      setEnviandoConclusao(false);
    }
  };

  const alternarModoPlantao = () => {
    const novoStatus = !modoPlantao;
    setModoPlantao(novoStatus);
    localStorage.setItem('painel_modo_plantao', String(novoStatus));
    falarTexto(novoStatus ? "Filtro 48 horas ativado." : "Mostrando todos os chamados.");
  };

  const ehChamadoDoPlantao = (dataAberturaStr) => {
    if (!dataAberturaStr) return true;
    const dataAbertura = new Date(dataAberturaStr).getTime();
    return dataAbertura >= Date.now() - (48 * 60 * 60 * 1000);
  };

  const handleGerarOSPlanejada = async (planejamento) => {
    try {
      const res = await fetch(`${API_URL}/manutencoes-planejadas/${planejamento.id}/gerar-os`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': usuarioLogado.nivel || 'tecnico'
        },
        body: JSON.stringify({ usuario_id: usuarioLogado.id || 1 })
      });
      const data = await res.json();
      if (res.ok && data.chamado_id) {
        setAlertaPlanejadaAtivo(null);
        falarTexto("Ordem de serviço gerada.");
        navigate(`/chamados/${data.chamado_id}/tratar`);
      } else {
        alert(data.error || "Erro ao gerar OS.");
      }
    } catch (_) {
      alert("Erro de conexão ao gerar OS.");
    }
  };

  const checarAlertaCincoMinutos = useCallback((listaPlanejadas) => {
    if (!Array.isArray(listaPlanejadas) || listaPlanejadas.length === 0) return;
    const agoraDate = new Date();
    const agoraMinutosDia = (agoraDate.getHours() * 60) + agoraDate.getMinutes();

    for (const plan of listaPlanejadas) {
      if (plan.status !== 'Agendado' && plan.status !== 'Pendente') continue;
      if (plan.chamado_execucao_id) continue;
      if (alertasPlanejadosIgnoradosRef.current.has(plan.id)) continue;

      let deveDisparar = false;
      if (plan.hora_programada) {
        const [h, m] = plan.hora_programada.split(':').map(Number);
        if ((h * 60 + m) - agoraMinutosDia <= 5) deveDisparar = true;
      } else {
        deveDisparar = true;
      }

      if (deveDisparar) {
        setAlertaPlanejadaAtivo(plan);
        if (audioHabilitado && !modoFolga) {
          tocarBipe(false);
          setTimeout(() => {
            falarTexto(`Aviso de manutenção planejada para o setor ${plan.setor_nome || 'Geral'}.`);
          }, 600);
        }
        break;
      }
    }
  }, [audioHabilitado, modoFolga, falarTexto, tocarBipe]);

  const buscarDados = useCallback(async () => {
    try {
      const headers = {
        'Content-Type': 'application/json',
        'x-usuario-nivel': usuarioLogado.nivel || 'tecnico'
      };

      const [resChamados, resSetores, resPlanejadas] = await Promise.all([
        fetch(`${API_URL}/chamados`, { headers }).then(res => res.json()).catch(() => []),
        fetch(`${API_URL}/setores`, { headers }).then(res => res.json()).catch(() => []),
        fetch(`${API_URL}/manutencoes-planejadas/alertas-hoje`, { headers }).then(res => res.json()).catch(() => [])
      ]);

      const listaSetores = Array.isArray(resSetores) ? resSetores : [];
      setSetores(listaSetores);

      const listaPlan = Array.isArray(resPlanejadas) ? resPlanejadas : [];
      setPlanejadasAlerta(listaPlan);
      checarAlertaCincoMinutos(listaPlan);

      const pendentes = (Array.isArray(resChamados) ? resChamados : []).filter(c => c.status !== 'Concluído');
      const agoraMs = Date.now();

      const abertosValidos = pendentes.filter(c => {
        if (c.status !== 'Aberto') return false;
        if (!modoPlantao) return true;
        return ehChamadoDoPlantao(c.data_abertura);
      });

      if (!primeiraCargaRef.current && audioHabilitado && !modoFolga) {
        abertosValidos.forEach(c => {
          if (!controleAlertasRef.current.has(c.id)) {
            controleAlertasRef.current.set(c.id, agoraMs);
            const ehCritico = ['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(c.impacto_assistencial);
            tocarBipe(ehCritico);
            setTimeout(() => narrarChamado(c), ehCritico ? 2100 : 700);
          }
        });
      } else if (primeiraCargaRef.current) {
        abertosValidos.forEach(c => controleAlertasRef.current.set(c.id, agoraMs));
      }

      primeiraCargaRef.current = false;
      setChamados(pendentes);
    } catch (err) {
      console.error("Erro ao sincronizar modo celular:", err);
    } finally {
      setLoading(false);
    }
  }, [audioHabilitado, modoFolga, modoPlantao, usuarioLogado.nivel, checarAlertaCincoMinutos, tocarBipe, narrarChamado]);

  // Escuta Push instantâneo vindo do Service Worker enquanto o app está aberto
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event) => {
      if (event.data?.tipo === 'NOVO_PUSH_SECH') {
        const payload = event.data.payload || {};
        if (!modoFolga) {
          tocarBipe(Boolean(payload.urgente));
          if (audioHabilitado && payload.mensagem) {
            setTimeout(() => falarTexto(payload.mensagem), payload.urgente ? 2100 : 700);
          }
        }
        buscarDados();
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, [modoFolga, audioHabilitado, tocarBipe, falarTexto, buscarDados]);

  useEffect(() => {
    buscarDados();
    const intervalBusca = setInterval(buscarDados, 12000);
    const intervalRelogio = setInterval(() => setAgora(new Date()), 60000);
    return () => {
      clearInterval(intervalBusca);
      clearInterval(intervalRelogio);
    };
  }, [buscarDados]);

  const calcularTempoDecorrido = (dataInicioStr, prioridade = 'Média', impacto = 'Sem Impacto Direto') => {
    if (!dataInicioStr) return { texto: '---', atrasado: false };
    let metaHoras = 24;
    if (['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(impacto)) metaHoras = 1;
    else metaHoras = { Urgente: 2, Alta: 6, 'Média': 24, Baixa: 48 }[prioridade] || 24;

    const inicio = new Date(dataInicioStr);
    const minutosTotais = Math.max(0, Math.floor((agora - inicio) / (1000 * 60)));
    const horas = Math.floor(minutosTotais / 60);
    const minutos = minutosTotais % 60;
    const texto = horas > 0 ? `${horas}h ${minutos}m` : `${minutos}m`;
    return { texto, atrasado: (minutosTotais / 60) > metaHoras };
  };

  const ordenarPorCriticidade = (lista) => {
    return [...lista].sort((a, b) => {
      const criticoA = ['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(a.impacto_assistencial) ? 1 : 0;
      const criticoB = ['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(b.impacto_assistencial) ? 1 : 0;
      if (criticoA !== criticoB) return criticoB - criticoA;
      return new Date(b.data_abertura) - new Date(a.data_abertura);
    });
  };

  const chamadosFiltrados = chamados.filter(c => {
    if (modoPlantao && !ehChamadoDoPlantao(c.data_abertura)) return false;
    if (!busca.trim()) return true;
    const termo = busca.toLowerCase();
    const setor = obterSetorCompleto(c, setores).toLowerCase();
    return (
      String(c.id).includes(termo) ||
      (c.titulo && c.titulo.toLowerCase().includes(termo)) ||
      setor.includes(termo) ||
      (c.equip_nome && c.equip_nome.toLowerCase().includes(termo))
    );
  });

  const abertos = ordenarPorCriticidade(chamadosFiltrados.filter(c => c.status === 'Aberto'));
  const emAtendimento = ordenarPorCriticidade(chamadosFiltrados.filter(c => c.status === 'Em Atendimento'));
  const listaExibida = abaAtiva === 'abertos' ? abertos : emAtendimento;

  const setoresFiltradosModal = setores.filter((s) => {
    const termo = buscaSetorModal.trim().toLowerCase();
    if (!termo) return true;
    const nomeSetor = (s.setor_completo || s.nome || '').toLowerCase();
    return nomeSetor.includes(termo) || String(s.id).includes(termo);
  });

  const abrirModalSelecaoSetor = () => {
    setBuscaSetorModal('');
    setSetorSelecionadoModal(setores[0]?.id ? String(setores[0].id) : '');
    setModalSetorAberto(true);
  };

  const confirmarSetorChamadoRapido = () => {
    if (!setorSelecionadoModal) return;
    const idDestino = setorSelecionadoModal;
    setModalSetorAberto(false);
    navigate(`/abrir-chamado-setor/${idDestino}`);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white font-sans flex flex-col pb-24 select-none">

      {/* CABEÇALHO COMPACTO MOBILE */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-3.5 py-3 shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to="/chamados"
              className="p-2.5 bg-slate-800 hover:bg-slate-700 rounded-xl text-slate-200 active:scale-95 transition-all shrink-0"
              title="Voltar para Lista Completa"
            >
              <FiArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="bg-amber-500 text-slate-950 font-black px-2 py-0.5 rounded-lg text-[10px] uppercase">
                  📱 Celular
                </span>
                <h1 className="text-sm font-black uppercase tracking-tight text-slate-100 truncate">
                  Atendimento Rápido
                </h1>
              </div>
              <p className="text-[10px] text-slate-400 font-bold uppercase truncate mt-0.5">
                👤 {usuarioLogado.nome}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMostrarBusca(!mostrarBusca)}
              className={`p-2.5 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                mostrarBusca || busca ? 'bg-blue-600 text-white border-blue-500' : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
              title="Buscar OS ou Setor"
            >
              <FiSearch className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={alternarModoPlantao}
              className={`px-2.5 py-2 rounded-xl text-[10px] font-black uppercase border transition-all cursor-pointer ${
                modoPlantao
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
              title="Filtrar últimas 48h"
            >
              {modoPlantao ? '🚨 48h' : '⏱️ 48h'}
            </button>

            <button
              type="button"
              onClick={() => {
                const novo = !audioHabilitado;
                setAudioHabilitado(novo);
                if (novo) {
                  manterAudioVivo();
                  tocarBipe(false);
                  falarTexto("Avisos por voz ativados.");
                } else if ('speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
              }}
              className={`p-2.5 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                audioHabilitado
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
              title={audioHabilitado ? 'Desativar Voz' : 'Ativar Avisos por Voz'}
            >
              <FiVolume2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* BARRA DE NOTIFICAÇÃO PUSH NO CELULAR & MODO FOLGA */}
        {pushSuportado && (
          <div className="mt-2.5 pt-2.5 border-t border-slate-800/90">
            {!pushInscrito ? (
              <button
                type="button"
                disabled={carregandoPush}
                onClick={handleAtivarPush}
                className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md shadow-emerald-950/60 cursor-pointer disabled:opacity-50"
              >
                <FiBell className="w-4 h-4 animate-bounce" />
                <span>{carregandoPush ? 'Ativando neste celular...' : 'Ativar Alertas de Chamados neste Celular'}</span>
              </button>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 bg-slate-950/90 border border-slate-800 px-3 py-2 rounded-xl">
                  <div className="flex items-center gap-2 min-w-0">
                    {modoFolga ? (
                      <FiBellOff className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : (
                      <FiBell className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <span className={`text-[11px] font-black uppercase block truncate ${modoFolga ? 'text-rose-400' : 'text-emerald-400'}`}>
                        {modoFolga ? '🏖️ Modo Folga Ativo (Alertas Pausados)' : '🔔 Plantão Ativo (Recebendo Alertas)'}
                      </span>
                      {modoFolga && folgaAte && (
                        <span className="text-[9px] text-slate-400 font-bold block">
                          Volta auto: {new Date(folgaAte).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => tocarBipe(true)}
                      className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg text-[10px] font-black uppercase cursor-pointer"
                      title="Testar toque de sirene alta"
                    >
                      🔊 Som
                    </button>

                    {modoFolga ? (
                      <button
                        type="button"
                        disabled={carregandoPush}
                        onClick={() => handleAlterarFolga(false)}
                        className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-black uppercase cursor-pointer"
                      >
                        Voltar Plantão
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={carregandoPush}
                        onClick={() => setMenuFolgaAberto(!menuFolgaAberto)}
                        className="px-2.5 py-1.5 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40 rounded-lg text-[10px] font-black uppercase cursor-pointer"
                      >
                        🏖️ Modo Folga
                      </button>
                    )}
                  </div>
                </div>

                {/* OPÇÕES RÁPIDAS DE PAUSA DO MODO FOLGA */}
                {menuFolgaAberto && !modoFolga && (
                  <div className="bg-slate-950 border border-rose-500/40 rounded-xl p-2.5 space-y-2">
                    <span className="text-[10px] font-black uppercase text-rose-300 block">
                      Pausar notificações neste celular por:
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAlterarFolga(true, 12)}
                        className="py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-[10px] font-black uppercase cursor-pointer"
                      >
                        12 Horas
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAlterarFolga(true, 24)}
                        className="py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-[10px] font-black uppercase cursor-pointer"
                      >
                        24 Horas
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAlterarFolga(true, null)}
                        className="py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-[10px] font-black uppercase cursor-pointer"
                      >
                        Até eu voltar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* BARRA DE BUSCA EXPANSÍVEL */}
        {mostrarBusca && (
          <div className="mt-2.5 flex gap-2">
            <input
              type="text"
              value={busca}
              onChange={e => setBusca(e.target.value)}
              placeholder="Filtrar por nº OS, setor ou equipamento..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white outline-none focus:border-amber-500"
              autoFocus
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca('')}
                className="px-3 rounded-xl bg-slate-800 text-slate-300 text-xs font-black uppercase"
              >
                Limpar
              </button>
            )}
          </div>
        )}
      </header>

      {/* LISTA DE CHAMADOS DA ABA ATIVA */}
      <main className="flex-1 p-3.5 space-y-3.5 max-w-2xl w-full mx-auto">
        {loading ? (
          <div className="text-center py-16 text-xs font-black uppercase text-slate-400 animate-pulse">
            Sincronizando chamados...
          </div>
        ) : listaExibida.length === 0 ? (
          <div className="text-center py-20 space-y-2 text-slate-500 font-bold">
            <span className="text-4xl block">{abaAtiva === 'abertos' ? '✨' : '🛠️'}</span>
            <p className="text-sm">
              {abaAtiva === 'abertos'
                ? 'Nenhum chamado aguardando atendimento.'
                : 'Nenhum chamado em atendimento no momento.'}
            </p>
          </div>
        ) : (
          listaExibida.map(c => {
            const tempo = calcularTempoDecorrido(c.data_abertura, c.prioridade, c.impacto_assistencial);
            const setorExibicao = obterSetorCompleto(c, setores);
            const ehCritico = ['Leito/Sala Bloqueado', 'Risco Iminente à Vida'].includes(c.impacto_assistencial);
            const isAberto = c.status === 'Aberto';

            return (
              <div
                key={c.id}
                className={`bg-slate-900 border-l-[8px] border-y border-r p-4 rounded-2xl shadow-lg space-y-3 ${
                  ehCritico
                    ? 'border-l-red-600 border-red-500/60 ring-2 ring-red-500/70'
                    : isAberto
                    ? 'border-l-red-500 border-slate-800'
                    : 'border-l-amber-400 border-slate-800'
                }`}
              >
                {ehCritico && (
                  <div className="bg-red-600 text-white px-3 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-between animate-pulse">
                    <span>🚨 {c.impacto_assistencial}</span>
                    <span>🏥 {c.leito_sala_afetada || setorExibicao}</span>
                  </div>
                )}

                {/* TOPO DO CARD: SETOR + TEMPO + Nº OS */}
                <div className="flex justify-between items-start gap-2">
                  <span className="text-amber-400 font-black text-[11px] uppercase bg-slate-950 px-2.5 py-1 rounded-xl border border-slate-800 leading-snug">
                    📍 {setorExibicao}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black font-mono border ${
                      tempo.atrasado
                        ? 'bg-red-500/20 text-red-400 border-red-500/40'
                        : 'bg-slate-950 text-slate-300 border-slate-800'
                    }`}>
                      ⏱️ {tempo.texto}
                    </span>
                    <span className="text-slate-400 font-mono text-xs font-black">#{c.id}</span>
                  </div>
                </div>

                {/* TÍTULO E EQUIPAMENTO */}
                <div>
                  <h2 className="text-base font-black text-white uppercase leading-snug">
                    {c.titulo}
                  </h2>
                  {c.equip_nome && (
                    <p className="text-[11px] font-bold text-sky-400 mt-1">
                      🤖 [{c.equip_pat || 'S/P'}] {c.equip_nome}
                    </p>
                  )}
                  {c.descricao_problema && (
                    <p className="text-xs text-slate-300 mt-1.5 leading-relaxed line-clamp-3">
                      {c.descricao_problema}
                    </p>
                  )}
                  {!isAberto && c.tecnico_responsavel && (
                    <span className="inline-block mt-2 text-[10px] font-black uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-md">
                      🛠️ Técnico: {c.tecnico_responsavel}
                    </span>
                  )}
                </div>

                {/* BOTÕES DE AÇÃO TOUCH-FRIENDLY */}
                <div className="grid grid-cols-12 gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => narrarChamado(c)}
                    className="col-span-4 py-3 px-2 bg-slate-800 hover:bg-slate-700 active:scale-95 text-amber-300 font-black rounded-xl text-[11px] uppercase flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer"
                  >
                    <FiVolume2 className="w-4 h-4 shrink-0" />
                    <span>{isAberto ? 'Ouvir' : 'Relembrar'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate(`/chamados/${c.id}/tratar`)}
                    className="col-span-3 py-3 px-2 bg-slate-800 hover:bg-slate-700 active:scale-95 text-sky-300 font-black rounded-xl text-[11px] uppercase flex items-center justify-center gap-1 border border-slate-700 cursor-pointer"
                    title="Abrir tela completa (peças, assinatura, externa)"
                  >
                    <FiTool className="w-3.5 h-3.5 shrink-0" />
                    <span>OS</span>
                  </button>

                  {isAberto ? (
                    <button
                      type="button"
                      onClick={() => iniciarAtendimento(c.id)}
                      className="col-span-5 py-3 px-3 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer"
                    >
                      <FiPlay className="w-4 h-4 shrink-0" />
                      <span>Atender</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setChamadoParaConcluir(c);
                        setDescricaoSolucao(c.descricao_solucao || '');
                        setFotoConclusao(null);
                      }}
                      className="col-span-5 py-3 px-3 bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/20 cursor-pointer"
                    >
                      <FiCheckCircle className="w-4 h-4 shrink-0" />
                      <span>Concluir</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </main>

      {/* BARRA INFERIOR FIXA (NAVEGAÇÃO ESTILO APP MOBILE) */}
      <nav className="fixed bottom-0 inset-x-0 z-40 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 px-3 py-2 shadow-2xl">
        <div className="max-w-2xl mx-auto grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setAbaAtiva('abertos')}
            className={`py-2.5 px-2 rounded-2xl font-black text-xs uppercase flex items-center justify-center gap-1.5 border transition-all cursor-pointer ${
              abaAtiva === 'abertos'
                ? 'bg-red-500 text-white border-red-400 shadow-lg shadow-red-500/30'
                : 'bg-slate-950 text-slate-400 border-slate-800'
            }`}
          >
            <span>🔴 Abertos</span>
            <span className="bg-black/30 px-2 py-0.5 rounded-full text-[11px] font-mono">
              {abertos.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva('atendimento')}
            className={`py-2.5 px-2 rounded-2xl font-black text-xs uppercase flex items-center justify-center gap-1.5 border transition-all cursor-pointer ${
              abaAtiva === 'atendimento'
                ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-lg shadow-amber-500/30'
                : 'bg-slate-950 text-slate-400 border-slate-800'
            }`}
          >
            <span>🟡 Em Curso</span>
            <span className="bg-black/25 px-2 py-0.5 rounded-full text-[11px] font-mono">
              {emAtendimento.length}
            </span>
          </button>

          <button
            type="button"
            onClick={abrirModalSelecaoSetor}
            className="py-2.5 px-2 rounded-2xl font-black text-xs uppercase flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 shadow-lg shadow-blue-600/20 active:scale-95 transition-all cursor-pointer"
          >
            <FiPlus className="w-4 h-4" />
            <span>Nova OS</span>
          </button>
        </div>
      </nav>

      {/* MODAL DE SELEÇÃO RÁPIDA DE SETOR -> CHAMADO RÁPIDO */}
      {modalSetorAberto && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[105] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 space-y-4 text-white shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block">
                  Chamado Rápido
                </span>
                <h2 className="text-base font-black uppercase">
                  Selecione o Setor
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalSetorAberto(false)}
                className="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <FiX className="w-5 h-5" />
              </button>
            </div>

            <input
              type="text"
              value={buscaSetorModal}
              onChange={(e) => setBuscaSetorModal(e.target.value)}
              placeholder="Buscar setor ou local..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white outline-none focus:border-amber-500"
              autoFocus
            />

            <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
              {setoresFiltradosModal.length === 0 ? (
                <p className="text-center text-xs text-slate-500 py-6 font-bold">
                  Nenhum setor encontrado.
                </p>
              ) : (
                setoresFiltradosModal.map((s) => {
                  const selecionada = String(setorSelecionadoModal) === String(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSetorSelecionadoModal(String(s.id))}
                      onDoubleClick={() => {
                        setSetorSelecionadoModal(String(s.id));
                        setModalSetorAberto(false);
                        navigate(`/abrir-chamado-setor/${s.id}`);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        selecionada
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800/70'
                      }`}
                    >
                      📍 {s.setor_completo || s.nome}
                    </button>
                  );
                })
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setModalSetorAberto(false)}
                className="py-3 rounded-xl bg-slate-800 text-slate-300 font-black text-xs uppercase cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!setorSelecionadoModal}
                onClick={confirmarSetorChamadoRapido}
                className="py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs uppercase cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP DE MANUTENÇÃO PLANEJADA */}
      {alertaPlanejadaAtivo && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[110] flex items-center justify-center p-4">
          <div className="bg-slate-900 border-2 border-amber-500 rounded-3xl w-full max-w-md p-5 space-y-4 text-white shadow-2xl relative">
            <button
              onClick={() => {
                alertasPlanejadosIgnoradosRef.current.add(alertaPlanejadaAtivo.id);
                setAlertaPlanejadaAtivo(null);
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-2 rounded-xl bg-slate-800 cursor-pointer"
            >
              <FiX className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="p-3 bg-amber-500/20 text-amber-400 rounded-2xl border border-amber-500/40">
                <FiAlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase text-amber-400 block">
                  Manutenção Planejada
                </span>
                <h3 className="text-base font-black text-white uppercase mt-0.5">
                  {alertaPlanejadaAtivo.titulo}
                </h3>
              </div>
            </div>

            <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-1.5 text-xs">
              <div>📍 Setor: <strong>{alertaPlanejadaAtivo.setor_nome || 'Geral'}</strong></div>
              <div>🤖 Ativo: <strong className="text-amber-300">{alertaPlanejadaAtivo.equipamento_nome || 'Infraestrutura'}</strong></div>
              {alertaPlanejadaAtivo.hora_programada && (
                <div>⏰ Horário: <strong className="font-mono text-amber-400">{alertaPlanejadaAtivo.hora_programada.slice(0, 5)}</strong></div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  alertasPlanejadosIgnoradosRef.current.add(alertaPlanejadaAtivo.id);
                  setAlertaPlanejadaAtivo(null);
                }}
                className="py-3 rounded-xl text-slate-400 bg-slate-800 font-black text-xs uppercase cursor-pointer"
              >
                Depois
              </button>
              <button
                type="button"
                onClick={() => handleGerarOSPlanejada(alertaPlanejadaAtivo)}
                className="py-3 rounded-xl text-slate-950 bg-amber-400 font-black text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FiPlay className="w-4 h-4" />
                <span>Iniciar OS</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE RESOLUÇÃO RÁPIDA (VOZ + INSERÇÕES RÁPIDAS + CÂMERA AO VIVO) */}
      {chamadoParaConcluir && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-lg p-5 space-y-4 text-white shadow-2xl relative max-h-[92vh] overflow-y-auto">
            <button
              onClick={() => {
                setChamadoParaConcluir(null);
                setFotoConclusao(null);
                setDescricaoSolucao('');
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-2 rounded-xl bg-slate-800 cursor-pointer"
            >
              <FiX className="w-5 h-5" />
            </button>

            <div>
              <span className="text-emerald-400 font-black text-xs uppercase tracking-wider block">
                Finalizar OS #{chamadoParaConcluir.id}
              </span>
              <h2 className="text-base font-black text-slate-100 pr-8">
                {chamadoParaConcluir.titulo}
              </h2>
              <p className="text-[11px] text-slate-400 font-bold uppercase mt-0.5">
                📍 {obterSetorCompleto(chamadoParaConcluir, setores)}
              </p>
            </div>

            {/* DITADO POR VOZ */}
            <div className="bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={alternarGravacao}
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all cursor-pointer shadow-lg shrink-0 ${
                    gravandoVoz
                      ? 'bg-red-600 animate-pulse ring-4 ring-red-500/30 text-white'
                      : 'bg-blue-600 hover:bg-blue-500 text-white'
                  }`}
                >
                  <FiMic className="w-6 h-6" />
                </button>
                <div>
                  <span className="text-xs font-black uppercase text-slate-200 block">
                    {gravandoVoz ? '🔴 Ouvindo sua voz...' : 'Ditar Parecer por Voz'}
                  </span>
                  <p className="text-[11px] text-slate-400">
                    {gravandoVoz ? 'Fale normalmente no celular' : 'Toque no microfone ou use os atalhos'}
                  </p>
                </div>
              </div>

              {descricaoSolucao && (
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => falarTexto(`Você ditou: ${descricaoSolucao}`)}
                    className="p-2.5 rounded-xl bg-slate-800 text-amber-300 cursor-pointer"
                    title="Ouvir parecer"
                  >
                    <FiVolume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDescricaoSolucao('')}
                    className="p-2.5 rounded-xl bg-slate-800 text-rose-400 cursor-pointer"
                    title="Limpar texto"
                  >
                    <FiRotateCcw className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* INSERÇÕES RÁPIDAS */}
            <div>
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">
                Inserções Rápidas (1 toque):
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => injetarTextoRapido("Realizada limpeza técnica e testes operacionais")}
                  className="p-2 bg-slate-950 border border-slate-800 text-slate-300 rounded-xl text-[10px] font-bold text-left cursor-pointer"
                >
                  💧 Limpeza e testes
                </button>
                <button
                  type="button"
                  onClick={() => injetarTextoRapido("Substituição de componente avariado e liberado")}
                  className="p-2 bg-slate-950 border border-slate-800 text-slate-300 rounded-xl text-[10px] font-bold text-left cursor-pointer"
                >
                  🔄 Troca de peça
                </button>
                <button
                  type="button"
                  onClick={() => injetarTextoRapido("Equipamento testado e entregue em pleno funcionamento")}
                  className="p-2 bg-slate-950 border border-slate-800 text-slate-300 rounded-xl text-[10px] font-bold text-left cursor-pointer"
                >
                  ✅ Testado e Ok
                </button>
              </div>
            </div>

            {/* TEXTAREA DO PARECER */}
            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1">
                Parecer Técnico do Conserto *
              </label>
              <textarea
                rows={3}
                value={descricaoSolucao}
                onChange={(e) => setDescricaoSolucao(e.target.value)}
                placeholder="Descreva o serviço executado..."
                className="w-full p-3 bg-slate-950 border-2 border-slate-800 focus:border-emerald-500 rounded-2xl text-xs font-medium text-slate-200 outline-none resize-none"
              />
            </div>

            {/* FOTO DE CONCLUSÃO */}
            <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-2">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">
                📷 Foto de Evidência / Conclusão (Opcional)
              </span>

              <input
                ref={fileInputGaleriaRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const comprimido = await comprimirImagem(file);
                    setFotoConclusao(comprimido);
                  }
                }}
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={abrirCameraEmbutida}
                  className="flex-1 py-2.5 px-3 bg-blue-600/20 text-blue-400 border border-blue-500/30 rounded-xl text-xs font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FiCamera className="w-4 h-4" />
                  {fotoConclusao ? 'Nova Foto' : 'Câmera'}
                </button>

                <button
                  type="button"
                  onClick={() => fileInputGaleriaRef.current?.click()}
                  className="flex-1 py-2.5 px-3 bg-slate-800 text-slate-300 border border-slate-700 rounded-xl text-xs font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FiImage className="w-4 h-4" />
                  Galeria
                </button>

                {fotoConclusao && (
                  <button
                    type="button"
                    onClick={() => setFotoConclusao(null)}
                    className="p-2.5 bg-rose-500/20 text-rose-400 border border-rose-500/30 rounded-xl cursor-pointer"
                  >
                    <FiTrash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {fotoConclusao && (
                <div className="flex items-center gap-2.5 p-2 bg-slate-900 rounded-xl border border-emerald-500/40">
                  <img
                    src={URL.createObjectURL(fotoConclusao)}
                    alt="Preview"
                    className="w-12 h-12 rounded-lg object-cover border border-slate-700 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-bold text-slate-200 block truncate">{fotoConclusao.name}</span>
                    <span className="text-[10px] text-emerald-400 font-bold block">✓ Foto pronta</span>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={enviandoConclusao}
                onClick={() => {
                  setChamadoParaConcluir(null);
                  setFotoConclusao(null);
                  setDescricaoSolucao('');
                }}
                className="py-3.5 rounded-xl text-slate-400 bg-slate-800 font-black text-xs uppercase cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="button"
                disabled={enviandoConclusao}
                onClick={concluirChamado}
                className="py-3.5 rounded-xl text-slate-950 bg-emerald-400 hover:bg-emerald-300 font-black text-xs uppercase flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
              >
                {enviandoConclusao ? (
                  <span>Salvando...</span>
                ) : (
                  <>
                    <FiCheckCircle className="w-5 h-5" />
                    <span>Concluir OS</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CÂMERA AO VIVO */}
      {modalCameraAoVivo && (
        <div className="fixed inset-0 bg-black/95 z-[100] flex flex-col justify-between p-4">
          <div className="flex justify-between items-center text-white pb-2 border-b border-slate-800">
            <span className="text-xs font-black uppercase flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping"></span>
              Evidência • OS #{chamadoParaConcluir?.id}
            </span>
            <button
              type="button"
              onClick={fecharCameraEmbutida}
              className="p-2 text-slate-400 hover:text-white text-sm font-black uppercase cursor-pointer"
            >
              ✕ Fechar
            </button>
          </div>

          <div className="relative flex-1 flex items-center justify-center my-3 rounded-2xl overflow-hidden bg-black border border-slate-800">
            {carregandoCamera && (
              <div className="text-slate-400 text-xs font-bold uppercase animate-pulse">
                Iniciando câmera...
              </div>
            )}
            <video
              ref={videoAoVivoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex justify-around items-center pt-2">
            <button
              type="button"
              onClick={fecharCameraEmbutida}
              className="px-5 py-3 rounded-2xl bg-slate-800 text-white text-xs font-black uppercase cursor-pointer"
            >
              Voltar
            </button>
            <button
              type="button"
              onClick={capturarFotoCanvas}
              disabled={carregandoCamera}
              className="w-20 h-20 bg-white rounded-full border-4 border-emerald-500 flex items-center justify-center shadow-2xl active:scale-90 transition-all text-2xl cursor-pointer"
            >
              📸
            </button>
            <div className="w-16"></div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ModoCelularChamados;