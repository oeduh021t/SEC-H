import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';

const NIVEIS_TECNICO_ACIMA = ['tecnico', 'coordenador', 'admin', 'administrador'];

const obterUsuarioAtual = () => {
  try {
    const raw = localStorage.getItem('user') || localStorage.getItem('usuario');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

const ChamadoRapidoSetor = () => {
  const { setorId } = useParams();
  const navigate = useNavigate();

  const galeriaInputRef = useRef(null);
  const cameraFallbackInputRef = useRef(null);
  const autocompleteRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const previewUrlRef = useRef(null);

  const [setor, setSetor] = useState(null);
  const [carregandoSetor, setCarregandoSetor] = useState(true);
  const [erroSetor, setErroSetor] = useState('');

  // Lista de usuários cadastrados (nível "usuario") para autocomplete
  const [usuariosCadastrados, setUsuariosCadastrados] = useState([]);
  const [usuarioSelecionadoId, setUsuarioSelecionadoId] = useState(null);
  const [mostrarSugestoes, setMostrarSugestoes] = useState(false);

  const [solicitante, setSolicitante] = useState('');
  const [descricao, setDescricao] = useState('');
  const [foto, setFoto] = useState(null);
  const [fotoPreviewUrl, setFotoPreviewUrl] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [osGeradaId, setOsGeradaId] = useState(null);

  // Modal de escolha: câmera vs galeria + câmera ao vivo
  const [modalEscolhaFotoAberto, setModalEscolhaFotoAberto] = useState(false);
  const [cameraAoVivoAberta, setCameraAoVivoAberta] = useState(false);
  const [iniciandoCamera, setIniciandoCamera] = useState(false);

  // Verifica se o usuário logado tem nível técnico ou superior
  const usuarioLogado = obterUsuarioAtual();
  const nivelNormalizado = String(usuarioLogado?.nivel || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const podeVoltarModoCelular = NIVEIS_TECNICO_ACIMA.includes(nivelNormalizado);

  const atualizarFotoComPreview = (arquivo) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }

    if (!arquivo) {
      setFoto(null);
      setFotoPreviewUrl('');
      return;
    }

    const novaUrl = URL.createObjectURL(arquivo);
    previewUrlRef.current = novaUrl;
    setFoto(arquivo);
    setFotoPreviewUrl(novaUrl);
  };

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    setCarregandoSetor(true);
    setErroSetor('');
    fetch(`/api/publico/setores/${setorId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Setor não localizado.');
        setSetor(data);
      })
      .catch((err) => setErroSetor(err.message))
      .finally(() => setCarregandoSetor(false));

    // Carrega usuários com nível "usuario" para sugestão rápida
    fetch('/api/publico/usuarios')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => setUsuariosCadastrados(Array.isArray(data) ? data : []))
      .catch(() => setUsuariosCadastrados([]));
  }, [setorId]);

  // Fecha a caixa de sugestões ao clicar fora
  useEffect(() => {
    const handleClickFora = (e) => {
      if (autocompleteRef.current && !autocompleteRef.current.contains(e.target)) {
        setMostrarSugestoes(false);
      }
    };
    document.addEventListener('mousedown', handleClickFora);
    return () => document.removeEventListener('mousedown', handleClickFora);
  }, []);

  // Normaliza texto para filtrar ignorando acentos e maiúsculas
  const normalizar = (txt) =>
    (txt || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const termoBusca = normalizar(solicitante.trim());
  const sugestoesFiltradas = termoBusca
    ? usuariosCadastrados.filter(
        (u) =>
          normalizar(u.nome).includes(termoBusca) ||
          normalizar(u.ramal).includes(termoBusca)
      )
    : usuariosCadastrados.slice(0, 8);

  const handleSelecionarUsuario = (usuario) => {
    const textoFormatado = usuario.ramal
      ? `${usuario.nome} • Ramal ${usuario.ramal}`
      : usuario.nome;
    setSolicitante(textoFormatado);
    setUsuarioSelecionadoId(usuario.id);
    setMostrarSugestoes(false);
  };

  const handleAlterarSolicitante = (valor) => {
    setSolicitante(valor);
    if (usuarioSelecionadoId) {
      setUsuarioSelecionadoId(null);
    }
    setMostrarSugestoes(true);
  };

  const handleRemoverFoto = () => {
    atualizarFotoComPreview(null);
    if (galeriaInputRef.current) galeriaInputRef.current.value = '';
    if (cameraFallbackInputRef.current) cameraFallbackInputRef.current.value = '';
  };

  const fecharCameraAoVivo = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraAoVivoAberta(false);
    setIniciandoCamera(false);
  };

  const iniciarCameraNaHora = async () => {
    setModalEscolhaFotoAberto(false);

    if (!navigator.mediaDevices?.getUserMedia) {
      cameraFallbackInputRef.current?.click();
      return;
    }

    setIniciandoCamera(true);
    setCameraAoVivoAberta(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      fecharCameraAoVivo();
      cameraFallbackInputRef.current?.click();
    } finally {
      setIniciandoCamera(false);
    }
  };

  const capturarFotoDaCamera = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const arquivoCapturado = new File(
          [blob],
          `chamado_setor_${setorId}_${Date.now()}.jpg`,
          { type: 'image/jpeg', lastModified: Date.now() }
        );
        atualizarFotoComPreview(arquivoCapturado);
        fecharCameraAoVivo();
      },
      'image/jpeg',
      0.85
    );
  };

  const handleEnviar = async (e) => {
    e.preventDefault();
    if (!descricao.trim()) return;

    setEnviando(true);
    try {
      const formData = new FormData();
      formData.append('setor_id', setorId);
      formData.append('descricao_problema', descricao.trim());
      if (solicitante.trim()) {
        formData.append('solicitante_identificacao', solicitante.trim());
      }
      if (usuarioSelecionadoId) {
        formData.append('usuario_abertura_id', usuarioSelecionadoId);
      }
      if (foto) {
        formData.append('foto', foto);
      }

      const res = await fetch('/api/publico/chamados', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();

      if (!res.ok) {
        alert(data.error || 'Não foi possível registrar o chamado.');
        return;
      }

      setOsGeradaId(data.id);
      setDescricao('');
      handleRemoverFoto();
    } catch (_) {
      alert('Erro de conexão com o servidor. Tente novamente.');
    } finally {
      setEnviando(false);
    }
  };

  if (carregandoSetor) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6 text-white font-black uppercase text-xs tracking-widest animate-pulse">
        Identificando setor...
      </div>
    );
  }

  if (erroSetor || !setor) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="bg-white max-w-md w-full rounded-3xl p-6 shadow-xl border border-rose-200 text-center space-y-3">
          <span className="text-4xl block">⚠️</span>
          <h1 className="text-base font-black text-slate-800 uppercase">QR Code Inválido</h1>
          <p className="text-xs text-slate-500 font-medium">
            {erroSetor || 'Este ponto de atendimento não foi localizado.'}
          </p>
          {podeVoltarModoCelular && (
            <button
              type="button"
              onClick={() => navigate('/chamados/celular')}
              className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              📱 Voltar para Chamados (Modo Celular)
            </button>
          )}
        </div>
      </div>
    );
  }

  // Tela de Sucesso após abrir o chamado
  if (osGeradaId) {
    return (
      <div className="min-h-screen bg-emerald-600 flex items-center justify-center p-4 font-sans">
        <div className="bg-white max-w-md w-full rounded-3xl p-7 shadow-2xl text-center space-y-5 animate-in zoom-in duration-150">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center text-3xl mx-auto">
            ✅
          </div>

          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 block">
              Chamado Registrado
            </span>
            <h1 className="text-3xl font-black text-slate-900 font-mono mt-1">
              OS #{osGeradaId}
            </h1>
            <p className="text-xs font-bold text-slate-500 uppercase mt-2">
              📍 {setor.setor_completo || setor.nome}
            </p>
          </div>

          <p className="text-xs text-slate-600 bg-slate-50 p-3.5 rounded-2xl border border-slate-100 leading-relaxed">
            A equipe de <strong>Engenharia Clínica & Manutenção</strong> já foi notificada e atenderá sua solicitação em breve.
          </p>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => setOsGeradaId(null)}
              className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-md active:scale-95 transition-all cursor-pointer"
            >
              + Abrir Outro Chamado neste Setor
            </button>

            {podeVoltarModoCelular && (
              <button
                type="button"
                onClick={() => navigate('/chamados/celular')}
                className="w-full py-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-2xl font-black text-xs uppercase tracking-wider shadow-md active:scale-95 transition-all cursor-pointer"
              >
                📱 Ir para Chamados (Modo Celular)
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-3 sm:p-5 font-sans text-slate-800">
      <form
        onSubmit={handleEnviar}
        className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-slate-200"
      >
        {/* TOPO */}
        <div className="bg-slate-900 text-white p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="bg-amber-500 text-slate-950 font-black px-2.5 py-0.5 rounded-lg text-[10px] uppercase tracking-wider">
              SEC-H • Manutenção
            </span>

            <div className="flex items-center gap-2">
              {podeVoltarModoCelular && (
                <button
                  type="button"
                  onClick={() => navigate('/chamados/celular')}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer"
                >
                  📱 Modo Celular
                </button>
              )}
              <span className="text-[10px] font-bold text-slate-400 uppercase">
                Abertura Rápida
              </span>
            </div>
          </div>

          <h1 className="text-lg font-black uppercase tracking-tight leading-snug">
            Solicitar Atendimento
          </h1>

          {/* SETOR JÁ SELECIONADO E FIXO */}
          <div className="bg-slate-800/90 border border-slate-700 rounded-2xl p-3 mt-1">
            <span className="text-[9px] font-black uppercase tracking-widest text-amber-400 block">
              📍 Local / Setor Identificado
            </span>
            <p className="text-xs font-black text-white uppercase mt-0.5 leading-snug">
              {setor.setor_completo || setor.nome}
            </p>
          </div>
        </div>

        {/* CORPO */}
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
              Descreva o Problema *
            </label>
            <textarea
              required
              rows={4}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex: Ar-condicionado pingando, tomada sem energia, bomba de infusão apitando, torneira vazando..."
              className="w-full p-3.5 border-2 border-slate-200 focus:border-amber-500 rounded-2xl text-sm font-medium text-slate-800 bg-slate-50 focus:bg-white outline-none resize-none transition-colors"
              autoFocus
            />
          </div>

          {/* AUTOCOMPLETE HÍBRIDO (USUÁRIO CADASTRADO OU TEXTO LIVRE) */}
          <div ref={autocompleteRef} className="relative">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">
                Seu Nome / Ramal (Opcional)
              </label>
              {usuarioSelecionadoId && (
                <span className="text-[9px] font-black text-emerald-600 uppercase">
                  ✓ Cadastro vinculado
                </span>
              )}
            </div>

            <div className="relative">
              <input
                type="text"
                autoComplete="off"
                value={solicitante}
                onFocus={() => setMostrarSugestoes(true)}
                onChange={(e) => handleAlterarSolicitante(e.target.value)}
                placeholder="Digite seu nome ou ramal (Ex: Enf. Maria • 205)"
                className="w-full p-3 pr-8 border-2 border-slate-100 focus:border-amber-500 rounded-xl text-xs font-bold text-slate-800 bg-slate-50 focus:bg-white outline-none transition-colors"
              />
              {solicitante && (
                <button
                  type="button"
                  onClick={() => {
                    setSolicitante('');
                    setUsuarioSelecionadoId(null);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-black cursor-pointer"
                  title="Limpar campo"
                >
                  ✕
                </button>
              )}
            </div>

            {/* LISTA SUSPENSA DE SUGESTÕES */}
            {mostrarSugestoes && sugestoesFiltradas.length > 0 && (
              <div className="absolute z-30 left-0 right-0 mt-1 bg-white border-2 border-slate-200 rounded-2xl shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-100">
                <div className="px-3 py-1.5 bg-slate-50 text-[9px] font-black text-slate-400 uppercase tracking-wider">
                  Colaboradores cadastrados (ou continue digitando)
                </div>
                {sugestoesFiltradas.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => handleSelecionarUsuario(u)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-amber-50 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {u.nome}
                    </span>
                    {u.ramal && (
                      <span className="text-[10px] font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md shrink-0">
                        Ramal {u.ramal}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* FOTO OPCIONAL (ABRE MODAL PARA TIRAR NA HORA OU CARREGAR DA GALERIA) */}
          <div>
            <input
              ref={galeriaInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) atualizarFotoComPreview(e.target.files[0]);
              }}
            />
            <input
              ref={cameraFallbackInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) atualizarFotoComPreview(e.target.files[0]);
              }}
            />

            {!foto ? (
              <button
                type="button"
                onClick={() => setModalEscolhaFotoAberto(true)}
                className="w-full py-2.5 px-3 bg-slate-50 hover:bg-slate-100 border-2 border-dashed border-slate-200 rounded-xl text-xs font-black text-slate-600 uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>📷</span> Tirar Foto ou Escolher da Galeria (Opcional)
              </button>
            ) : (
              <div className="flex items-center justify-between p-2.5 bg-amber-50 border border-amber-200 rounded-xl gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {fotoPreviewUrl && (
                    <img
                      src={fotoPreviewUrl}
                      alt="Prévia"
                      className="w-10 h-10 rounded-lg object-cover border border-amber-300 shrink-0"
                    />
                  )}
                  <span className="text-xs font-bold text-slate-700 truncate">
                    {foto.name}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setModalEscolhaFotoAberto(true)}
                    className="text-[10px] font-black text-amber-800 bg-amber-100 px-2 py-1 rounded-lg uppercase cursor-pointer"
                  >
                    Trocar
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoverFoto}
                    className="text-xs font-black text-rose-600 px-2 py-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={enviando || !descricao.trim()}
            className="w-full py-4 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white rounded-2xl font-black text-sm uppercase tracking-wider shadow-lg shadow-amber-200 active:scale-95 transition-all cursor-pointer"
          >
            {enviando ? 'Enviando Chamado...' : '📣 Abrir Chamado Agora'}
          </button>
        </div>
      </form>

      {/* MODAL ESCOLHA DA FOTO: TIRAR NA HORA VS GALERIA */}
      {modalEscolhaFotoAberto && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-3 sm:p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 block">
                  Anexar Imagem
                </span>
                <h2 className="text-base font-black text-slate-900 uppercase">
                  Como deseja adicionar?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalEscolhaFotoAberto(false)}
                className="p-2 rounded-xl bg-slate-100 text-slate-500 hover:text-slate-800 text-xs font-black cursor-pointer"
              >
                ✕
              </button>
            </div>

            <button
              type="button"
              onClick={iniciarCameraNaHora}
              className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md cursor-pointer"
            >
              <span>📸</span>
              <span>Tirar Foto na Hora</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setModalEscolhaFotoAberto(false);
                galeriaInputRef.current?.click();
              }}
              className="w-full py-3.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>🖼️</span>
              <span>Carregar da Galeria</span>
            </button>

            <button
              type="button"
              onClick={() => setModalEscolhaFotoAberto(false)}
              className="w-full py-2.5 text-slate-400 hover:text-slate-600 font-black text-xs uppercase cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* MODAL CÂMERA AO VIVO PARA TIRAR FOTO NA HORA */}
      {cameraAoVivoAberta && (
        <div className="fixed inset-0 bg-slate-950 z-50 flex flex-col justify-between p-4 text-white">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <span className="text-xs font-black uppercase tracking-wider flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping"></span>
              Capturar Foto • {setor.nome}
            </span>
            <button
              type="button"
              onClick={fecharCameraAoVivo}
              className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-black uppercase cursor-pointer"
            >
              ✕ Fechar
            </button>
          </div>

          <div className="relative flex-1 flex items-center justify-center my-3 rounded-2xl overflow-hidden bg-black border border-slate-800">
            {iniciandoCamera && (
              <span className="text-xs font-black uppercase text-slate-400 animate-pulse">
                Abrindo câmera...
              </span>
            )}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex items-center justify-around pt-1">
            <button
              type="button"
              onClick={() => {
                fecharCameraAoVivo();
                setModalEscolhaFotoAberto(true);
              }}
              className="px-4 py-3 rounded-2xl bg-slate-800 text-slate-200 text-xs font-black uppercase cursor-pointer"
            >
              Opções
            </button>

            <button
              type="button"
              disabled={iniciandoCamera}
              onClick={capturarFotoDaCamera}
              className="w-20 h-20 rounded-full bg-white border-4 border-emerald-500 flex items-center justify-center text-2xl shadow-2xl active:scale-90 transition-transform cursor-pointer disabled:opacity-40"
              title="Tirar foto"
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

export default ChamadoRapidoSetor;