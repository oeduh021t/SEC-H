import { useEffect, useState, useRef } from 'react';
import { useParams } from 'react-router-dom';

const ChamadoRapidoSetor = () => {
  const { setorId } = useParams();
  const fileInputRef = useRef(null);

  const [setor, setSetor] = useState(null);
  const [carregandoSetor, setCarregandoSetor] = useState(true);
  const [erroSetor, setErroSetor] = useState('');

  const [solicitante, setSolicitante] = useState('');
  const [descricao, setDescricao] = useState('');
  const [foto, setFoto] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [osGeradaId, setOsGeradaId] = useState(null);

  useEffect(() => {
    setCarregandoSetor(true);
    fetch(`/api/publico/setores/${setorId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Setor não localizado.');
        setSetor(data);
      })
      .catch((err) => setErroSetor(err.message))
      .finally(() => setCarregandoSetor(false));
  }, [setorId]);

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
      setFoto(null);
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
          <p className="text-xs text-slate-500 font-medium">{erroSetor || 'Este ponto de atendimento não foi localizado.'}</p>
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

          <button
            type="button"
            onClick={() => setOsGeradaId(null)}
            className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-md active:scale-95 transition-all cursor-pointer"
          >
            + Abrir Outro Chamado neste Setor
          </button>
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
          <div className="flex items-center justify-between">
            <span className="bg-amber-500 text-slate-950 font-black px-2.5 py-0.5 rounded-lg text-[10px] uppercase tracking-wider">
              SEC-H • Manutenção
            </span>
            <span className="text-[10px] font-bold text-slate-400 uppercase">
              Abertura Rápida
            </span>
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

        {/* CORPO SIMPLES */}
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

          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">
              Seu Nome / Ramal (Opcional)
            </label>
            <input
              type="text"
              value={solicitante}
              onChange={(e) => setSolicitante(e.target.value)}
              placeholder="Ex: Enf. Maria • Ramal 205"
              className="w-full p-3 border-2 border-slate-100 focus:border-amber-500 rounded-xl text-xs font-bold text-slate-800 bg-slate-50 focus:bg-white outline-none"
            />
          </div>

          {/* FOTO OPCIONAL */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) setFoto(e.target.files[0]);
              }}
            />

            {!foto ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2.5 px-3 bg-slate-50 hover:bg-slate-100 border-2 border-dashed border-slate-200 rounded-xl text-xs font-black text-slate-600 uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>📷</span> Anexar Foto (Opcional)
              </button>
            ) : (
              <div className="flex items-center justify-between p-2.5 bg-amber-50 border border-amber-200 rounded-xl">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={URL.createObjectURL(foto)}
                    alt="Prévia"
                    className="w-10 h-10 rounded-lg object-cover border border-amber-300 shrink-0"
                  />
                  <span className="text-xs font-bold text-slate-700 truncate">
                    {foto.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setFoto(null)}
                  className="text-xs font-black text-rose-600 px-2 py-1 cursor-pointer"
                >
                  ✕
                </button>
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
    </div>
  );
};

export default ChamadoRapidoSetor;