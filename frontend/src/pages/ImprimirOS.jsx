import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import SignaturePad from "react-signature-canvas";

export function ImprimirOS() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const modoCompleto = new URLSearchParams(location.search).get("completo") === "1";

  const [chamado, setChamado] = useState(null);
  const [documentos, setDocumentos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [nomes, setNomes] = useState({ tecnico: "", setor: "" });

  const API_URL = "/api";
  const BASE_URL = window.location.port === "5173"
    ? `${window.location.protocol}//${window.location.hostname}:3000`
    : "";

  const padTecnico = useRef(null);
  const padSetor = useRef(null);

  const obterUsuarioLogado = () => {
    try {
      const savedUser = localStorage.getItem("user");
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      return null;
    }
  };

  const obterNivelUsuario = () => obterUsuarioLogado()?.nivel || "";

  const carregarOS = async () => {
    try {
      const headers = { "x-usuario-nivel": obterNivelUsuario() };
      const [res, resDocs] = await Promise.all([
        fetch(`${API_URL}/chamados/${id}`, { headers }),
        fetch(`${API_URL}/documentos?chamado_id=${id}`, { headers }).catch(() => null)
      ]);

      const data = await res.json();
      setChamado(data);

      if (resDocs && resDocs.ok) {
        const docsData = await resDocs.json();
        setDocumentos(Array.isArray(docsData) ? docsData : []);
      }

      const tecnicoPadrao =
        data.tecnico_responsavel_efetivo ||
        data.tecnico_responsavel ||
        data.nome_tecnico ||
        "";
      const setorPadrao = data.nome_setor || data.solicitante_nome || "";

      setNomes((prev) => ({
        tecnico: prev.tecnico || tecnicoPadrao,
        setor: prev.setor || setorPadrao
      }));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) carregarOS();
  }, [id]);

  const salvarAssinatura = async (tipo) => {
    const padRef = tipo === "tecnico" ? padTecnico : padSetor;
    const nomeDigitado = nomes[tipo];
    if (!padRef.current || padRef.current.isEmpty() || !nomeDigitado?.trim()) {
      return alert("Assinatura e Nome são obrigatórios.");
    }

    const canvas = padRef.current.getCanvas();
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    const ctx = tempCanvas.getContext("2d");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
    ctx.drawImage(canvas, 0, 0);

    try {
      const response = await fetch(`${API_URL}/chamados/${id}/assinar`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-usuario-nivel": obterNivelUsuario()
        },
        body: JSON.stringify({
          tipo,
          assinaturaBase64: tempCanvas.toDataURL("image/png"),
          nome: nomeDigitado.trim()
        })
      });
      if (response.ok) {
        setNomes((prev) => ({ ...prev, [tipo]: "" }));
        await carregarOS();
      } else {
        const erro = await response.json().catch(() => ({}));
        alert(erro.error || "Erro ao salvar assinatura.");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const limparAssinatura = (tipo) => {
    const padRef = tipo === "tecnico" ? padTecnico : padSetor;
    if (padRef.current) padRef.current.clear();
  };

  // Funções Auxiliares de Formatação e URLs
  const formatarData = (data) => (data ? new Date(data).toLocaleString("pt-BR") : "---");
  const formatarMoeda = (valor) =>
    new Number(valor || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL"
    });

  const calcularDuracao = (inicio, fim) => {
    if (!inicio) return "---";
    const dataInicio = new Date(inicio);
    const dataFim = fim ? new Date(fim) : new Date();
    const diffMs = dataFim - dataInicio;
    if (isNaN(diffMs) || diffMs < 0) return "---";

    const totalSeg = Math.floor(diffMs / 1000);
    const mins = Math.floor(totalSeg / 60);
    const segs = totalSeg % 60;
    const horas = Math.floor(mins / 60);
    const restoMins = mins % 60;

    if (horas === 0 && restoMins === 0) return `${segs}s`;
    if (horas === 0) return `${restoMins}m ${String(segs).padStart(2, "0")}s`;
    return `${horas}h ${String(restoMins).padStart(2, "0")}m`;
  };

  const formatarUrlImagem = (url) => {
    if (!url) return null;
    if (url.startsWith("http://") || url.startsWith("https://")) return url;
    return `${BASE_URL}${url.startsWith("/") ? "" : "/"}${url}`;
  };

  if (loading) return <p className="p-8 text-center font-bold">Gerando Relatório...</p>;
  if (!chamado) return <p className="p-8 text-center text-red-500 font-bold">OS não encontrada.</p>;

  // Cálculo de Peças e Totais
  const totalPecas =
    chamado.itens_vinculados?.reduce(
      (acc, item) => acc + Number(item.quantidade || 0) * Number(item.valor_unitario || 0),
      0
    ) || 0;
  const custoServico = Number(chamado.custo_servico || chamado.valor_servico_externo || 0);
  const totalGeral = totalPecas + custoServico;

  // Extração da Solução Técnica
  const logConclusao = chamado.historico?.find(
    (h) =>
      h.status_momento?.toLowerCase() === "concluído" ||
      h.status_momento?.toLowerCase() === "concluido"
  );
  const solucaoTecnica =
    logConclusao?.texto_historico?.trim() || chamado.descricao_solucao?.trim();

  // Identificação do Técnico Responsável Efetivo
  const tecnicoResponsavelExibicao =
    chamado.tecnico_responsavel_efetivo ||
    chamado.tecnico_responsavel ||
    chamado.nome_tecnico ||
    "Não atribuído";

  // Flag de Equipamento vs. Chamado Predial/Infraestrutura
  const isEquipamento = Boolean(
    chamado.equipamento_id || chamado.eq_nome || chamado.patrimonio
  );

  // Flag de Fornecedor Terceirizado
  const temTerceirizado = Boolean(
    chamado.empresa_terceirizada || chamado.fornecedor_id || custoServico > 0
  );

  // Alerta de Impacto Assistencial
  const temImpactoCritico =
    chamado.impacto_assistencial &&
    chamado.impacto_assistencial !== "Sem Impacto Direto";

  // Exibição do Setor Hierárquico
  const setorExibicao =
    chamado.setor_completo ||
    (chamado.setor_pai_nome
      ? `${chamado.setor_pai_nome} > ${chamado.setor_nome}`
      : chamado.setor_nome) ||
    "N/A";

  // Múltiplas Fotos (com fallback para os campos antigos foto_abertura / foto_conclusao)
  const fotosAberturaLista = (chamado.fotos_abertura?.length > 0
    ? chamado.fotos_abertura.map((f) => formatarUrlImagem(f.url_foto))
    : chamado.foto_abertura
      ? [formatarUrlImagem(chamado.foto_abertura)]
      : []
  ).filter(Boolean);

  const fotosConclusaoLista = (chamado.fotos_conclusao?.length > 0
    ? chamado.fotos_conclusao.map((f) => formatarUrlImagem(f.url_foto))
    : chamado.foto_conclusao
      ? [formatarUrlImagem(chamado.foto_conclusao)]
      : []
  ).filter(Boolean);

  const temFotos = fotosAberturaLista.length > 0 || fotosConclusaoLista.length > 0;

  const usuarioImprimindo = obterUsuarioLogado()?.nome || "Sistema";
  const dataHoraImpressao = new Date().toLocaleString("pt-BR");

  // Numeração Dinâmica das Seções
  let secaoAtual = 1;
  const numSecaoAtivo = secaoAtual++;
  const numSecaoTerceirizado = temTerceirizado ? secaoAtual++ : null;
  const numSecaoRelatorio = secaoAtual++;
  const numSecaoFotos = temFotos ? secaoAtual++ : null;
  const numSecaoPecas = secaoAtual++;
  const numSecaoHistorico = modoCompleto ? secaoAtual++ : null;
  const numSecaoAnexos = modoCompleto && documentos.length > 0 ? secaoAtual++ : null;

  return (
    <div className="p-2 md:p-4 max-w-[210mm] mx-auto text-black bg-white">
      {/* CSS DE IMPRESSÃO: 1 FOLHA NO MODO RESUMO | MÚLTIPLAS PÁGINAS NO DOSSIÊ COMPLETO */}
      <style>{`
        @page {
          size: A4 portrait;
          margin: 6mm 8mm;
        }

        @media print {
          html, body {
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            overflow: ${modoCompleto ? "visible" : "hidden"} !important;
          }

          body * {
            visibility: hidden;
          }

          .os-impressao-container,
          .os-impressao-container * {
            visibility: visible;
          }

          .os-impressao-container {
            position: absolute;
            left: 0;
            top: 0;
            width: 100% !important;
            ${modoCompleto ? "" : "max-height: 282mm !important;"}
            border: 1.5px solid #000 !important;
            padding: 9px 13px !important;
            margin: 0 !important;
            box-sizing: border-box !important;
            ${modoCompleto ? "" : `
              page-break-after: avoid !important;
              page-break-before: avoid !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            `}
          }

          .hide-print {
            display: none !important;
          }

          .bloco-nao-quebrar {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }

          .foto-evidencia-box {
            min-height: 150px !important;
            max-height: 220px !important;
            padding: 4px !important;
          }
          .foto-evidencia-img-single {
            max-height: 200px !important;
            width: 100% !important;
            object-fit: contain !important;
          }
          .foto-evidencia-img-multi {
            max-height: 170px !important;
            width: 100% !important;
            object-fit: contain !important;
          }
        }
      `}</style>

      {/* BOTÕES DE AÇÃO */}
      <div className="flex flex-wrap gap-3 justify-center mb-4 hide-print">
        <button
          onClick={() => window.print()}
          className="bg-slate-800 text-white px-6 py-2 rounded-lg font-bold flex items-center gap-2 text-sm hover:bg-slate-900 transition"
        >
          🖨️ {modoCompleto ? "IMPRIMIR DOSSIÊ COMPLETO" : "IMPRIMIR OS"}
        </button>
        <button
          onClick={() =>
            navigate(
              modoCompleto
                ? `/chamados/${id}/imprimir`
                : `/chamados/${id}/imprimir?completo=1`
            )
          }
          className="bg-indigo-600 text-white px-5 py-2 rounded-lg font-bold text-sm hover:bg-indigo-700 transition"
        >
          {modoCompleto ? "📄 VER RESUMO (1 FOLHA)" : "📑 VER DOSSIÊ COMPLETO"}
        </button>
        <button
          onClick={() => navigate(-1)}
          className="bg-slate-200 text-slate-700 px-6 py-2 rounded-lg font-bold text-sm hover:bg-slate-300 transition"
        >
          VOLTAR
        </button>
      </div>

      {/* CONTAINER PRINCIPAL */}
      <div className="os-impressao-container border-2 border-black p-3.5 bg-white">
        {/* CABEÇALHO */}
        <div className="flex justify-between items-center border-b-2 border-black pb-1.5 mb-2">
          <div>
            <h1 className="text-xl font-black italic tracking-tight text-slate-900 leading-none">
              HOSPITAL DOMINGOS LOURENÇO
            </h1>
            <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wider mt-0.5">
              Engenharia Clínica &amp; Manutenção Predial
              {modoCompleto ? " • Dossiê Completo da OS" : ""}
            </p>
          </div>
          <div className="text-right">
            <div className="flex items-center justify-end gap-1.5 mb-0.5">
              {chamado.status_sla && (
                <span className="border border-black px-2 py-0.5 text-[9px] font-black uppercase rounded">
                  SLA: {chamado.status_sla}
                </span>
              )}
              <span className="bg-black text-white px-3 py-0.5 text-[10px] font-black rounded tracking-wider inline-block">
                ORDEM DE SERVIÇO
              </span>
            </div>
            <p className="text-base font-black leading-tight">
              Nº {String(chamado.id).padStart(6, "0")}
            </p>
          </div>
        </div>

        {/* FAIXA DE IMPACTO ASSISTENCIAL (EXIBIDA APENAS SE HOUVER IMPACTO CRÍTICO) */}
        {temImpactoCritico && (
          <div className="mb-2 px-2.5 py-1 border border-black bg-slate-100 flex justify-between items-center text-[10px] font-black uppercase">
            <span>⚠️ IMPACTO ASSISTENCIAL: {chamado.impacto_assistencial}</span>
            {chamado.leito_sala_afetada && (
              <span>LOCAL / LEITO AFETADO: {chamado.leito_sala_afetada}</span>
            )}
          </div>
        )}

        {/* METADADOS DO CHAMADO */}
        <div className="grid grid-cols-5 gap-2 mb-2 text-[10.5px] bg-slate-50 p-1.5 border border-slate-300 rounded">
          <div>
            <label className="font-bold text-slate-500 block text-[8.5px] uppercase">
              Status:
            </label>
            <span className="font-extrabold">{chamado.status?.toUpperCase()}</span>
          </div>
          <div>
            <label className="font-bold text-slate-500 block text-[8.5px] uppercase">
              Manutenção:
            </label>
            <span className="font-extrabold">
              {chamado.tipo_manutencao?.toUpperCase() || "CORRETIVA"}
            </span>
          </div>
          <div>
            <label className="font-bold text-slate-500 block text-[8.5px] uppercase">
              Aberto em:
            </label>
            <span className="font-bold">{formatarData(chamado.data_abertura)}</span>
          </div>
          <div>
            <label className="font-bold text-slate-500 block text-[8.5px] uppercase">
              Concluído em:
            </label>
            <span className="font-bold">{formatarData(chamado.data_conclusao)}</span>
          </div>
          <div>
            <label className="font-bold text-slate-500 block text-[8.5px] uppercase">
              Tempo Execução:
            </label>
            <span className="font-extrabold text-slate-900">
              {calcularDuracao(chamado.data_abertura, chamado.data_conclusao)}
            </span>
          </div>
        </div>

        {/* BOX 1: DADOS DO ATIVO / LOCAL E RESPONSÁVEIS */}
        <div className="mb-2 border border-black bloco-nao-quebrar">
          <div className="bg-slate-100 border-b border-black px-2.5 py-0.5 text-[9px] font-black uppercase flex justify-between items-center">
            <span>
              {numSecaoAtivo}. Identificação do{" "}
              {isEquipamento ? "Ativo / Equipamento" : "Local / Infraestrutura Predial"}
            </span>
            <span className="text-[8.5px] font-bold text-slate-700">
              PRIORIDADE: {(chamado.prioridade || "MÉDIA").toUpperCase()}
              {chamado.categoria ? ` • ${chamado.categoria.toUpperCase()}` : ""}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 p-2 text-[11px]">
            {isEquipamento && (
              <>
                <p>
                  <strong>Equipamento:</strong> {chamado.eq_nome || "N/A"}
                </p>
                <p>
                  <strong>Patrimônio:</strong> {chamado.patrimonio || "S/P"}
                </p>
                <p>
                  <strong>Fabricante / Modelo:</strong>{" "}
                  {[chamado.fabricante, chamado.modelo].filter(Boolean).join(" - ") || "N/A"}
                </p>
                <p>
                  <strong>Nº de Série:</strong> {chamado.num_serie || "N/A"}
                </p>
              </>
            )}
            <p className="col-span-2">
              <strong>Setor / Local:</strong>{" "}
              <span className="font-bold">{setorExibicao}</span>
            </p>
            <p>
              <strong>Solicitante:</strong> {chamado.solicitante_nome || "N/A"}
            </p>
            <p>
              <strong>Técnico Responsável:</strong>{" "}
              <span className="font-bold">{tecnicoResponsavelExibicao}</span>
            </p>
          </div>
        </div>

        {/* BOX 2: DADOS DO FORNECEDOR / TERCEIRIZADO */}
        {temTerceirizado && (
          <div className="mb-2 border border-black bloco-nao-quebrar">
            <div className="bg-slate-100 border-b border-black px-2.5 py-0.5 text-[9px] font-black uppercase flex justify-between">
              <span>{numSecaoTerceirizado}. Prestação de Serviço Terceirizado / Orçamento</span>
              <span className="font-bold text-[8.5px]">
                {chamado.orcamento_codigo
                  ? `LOTE ${chamado.orcamento_codigo}`
                  : "FORNECEDOR HOMOLOGADO"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-x-3 gap-y-1 p-2 text-[11px]">
              <p className="col-span-2">
                <strong>Empresa Prestadora:</strong>{" "}
                {chamado.empresa_terceirizada || "Prestador Autorizado"}
              </p>
              <p>
                <strong>NF / Doc:</strong>{" "}
                {chamado.nf_referencia ||
                  chamado.numero_nf_retorno ||
                  (chamado.orcamento_codigo
                    ? `Orçamento ${chamado.orcamento_codigo}`
                    : "Não informada")}
              </p>
              <p>
                <strong>Representante / Técnico:</strong>{" "}
                {chamado.tecnico_externo_nome || "Conforme Proposta"}
              </p>
              <p>
                <strong>Mão de Obra / Serviço:</strong>{" "}
                <span className="font-bold text-slate-900">
                  {formatarMoeda(custoServico)}
                </span>
              </p>
              <p>
                <strong>Atendimento:</strong> {chamado.tipo_atendimento || "Externo"}
              </p>
            </div>
          </div>
        )}

        {/* BOX 3: RELATÓRIO TÉCNICO */}
        <div className="mb-2 border border-black bloco-nao-quebrar">
          <div className="bg-slate-100 border-b border-black px-2.5 py-0.5 text-[9px] font-black uppercase">
            {numSecaoRelatorio}. Descrição Técnica do Atendimento
          </div>
          <div className="p-2 space-y-1.5 text-[11px]">
            <div>
              <span className="text-[9px] font-bold text-slate-500 uppercase block">
                Reclamação / Diagnóstico:
              </span>
              <p className="italic text-slate-800 bg-slate-50/70 p-1 rounded border border-slate-200 min-h-[22px]">
                {chamado.descricao_problema || "Sem descrição informada."}
              </p>
            </div>
            <div>
              <span className="text-[9px] font-bold text-slate-500 uppercase block">
                Solução Técnica Aplicada:
              </span>
              <p className="font-bold text-slate-900 bg-slate-50/70 p-1 rounded border border-slate-200 min-h-[22px]">
                {solucaoTecnica && solucaoTecnica !== ""
                  ? solucaoTecnica
                  : "Aguardando conclusão do chamado."}
              </p>
            </div>
          </div>
        </div>

        {/* BOX 4: FOTOS (MÚLTIPLAS EM GRADE ADAPTATIVA) */}
        {temFotos && (() => {
          const temAntes = fotosAberturaLista.length > 0;
          const temDepois = fotosConclusaoLista.length > 0;
          const ambasEtapas = temAntes && temDepois;

          return (
            <div className="mb-2 border border-black bloco-nao-quebrar">
              <div className="bg-slate-100 border-b border-black px-2.5 py-0.5 text-[9px] font-black uppercase flex justify-between items-center">
                <span>{numSecaoFotos}. Evidências Fotográficas</span>
                <span className="text-[8px] font-bold text-slate-600">
                  REGISTRO DE CONFORMIDADE {ambasEtapas ? "(ANTES & DEPOIS)" : temAntes ? "(ABERTURA)" : "(CONCLUSÃO)"}
                </span>
              </div>

              <div className={`grid gap-3 p-2 ${ambasEtapas ? "grid-cols-2" : "grid-cols-1"}`}>
                {temAntes && (
                  <div className="text-center">
                    <span className="text-[9px] font-black text-slate-700 uppercase block mb-1">
                      Evidência na Abertura (Antes) {fotosAberturaLista.length > 1 ? `(${fotosAberturaLista.length})` : ""}
                    </span>
                    <div className="foto-evidencia-box border border-slate-300 bg-slate-50 p-1.5 rounded flex items-center justify-center">
                      <div
                        className={`grid gap-2 w-full ${
                          fotosAberturaLista.length === 1
                            ? "grid-cols-1"
                            : ambasEtapas
                              ? "grid-cols-2"
                              : fotosAberturaLista.length === 2
                                ? "grid-cols-2"
                                : "grid-cols-3"
                        }`}
                      >
                        {fotosAberturaLista.map((url, idx) => (
                          <img
                            key={`antes-${idx}`}
                            src={url}
                            alt={`Evidência Antes ${idx + 1}`}
                            className={`w-full object-contain mx-auto ${
                              fotosAberturaLista.length === 1
                                ? "foto-evidencia-img-single max-h-52"
                                : "foto-evidencia-img-multi max-h-44"
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {temDepois && (
                  <div className="text-center">
                    <span className="text-[9px] font-black text-slate-700 uppercase block mb-1">
                      Evidência na Conclusão (Depois) {fotosConclusaoLista.length > 1 ? `(${fotosConclusaoLista.length})` : ""}
                    </span>
                    <div className="foto-evidencia-box border border-slate-300 bg-slate-50 p-1.5 rounded flex items-center justify-center">
                      <div
                        className={`grid gap-2 w-full ${
                          fotosConclusaoLista.length === 1
                            ? "grid-cols-1"
                            : ambasEtapas
                              ? "grid-cols-2"
                              : fotosConclusaoLista.length === 2
                                ? "grid-cols-2"
                                : "grid-cols-3"
                        }`}
                      >
                        {fotosConclusaoLista.map((url, idx) => (
                          <img
                            key={`depois-${idx}`}
                            src={url}
                            alt={`Evidência Depois ${idx + 1}`}
                            className={`w-full object-contain mx-auto ${
                              fotosConclusaoLista.length === 1
                                ? "foto-evidencia-img-single max-h-52"
                                : "foto-evidencia-img-multi max-h-44"
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* BOX 5: PEÇAS E SERVIÇOS */}
        <div className="mb-2 border border-black bloco-nao-quebrar">
          <div className="bg-slate-100 border-b border-black px-2.5 py-0.5 text-[9px] font-black uppercase">
            {numSecaoPecas}. Peças, Insumos e Serviços Aplicados
          </div>
          <table className="w-full text-[10px] text-left">
            <thead>
              <tr className="border-b border-black bg-slate-50">
                <th className="p-1">Item / Insumo / Descrição</th>
                <th className="p-1 text-center">Tipo / Qtd</th>
                <th className="p-1 text-right">Unitário</th>
                <th className="p-1 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {chamado.itens_vinculados?.map((it, idx) => (
                <tr key={`item-${idx}`} className="border-b border-slate-200">
                  <td className="p-1 font-medium">{it.nome}</td>
                  <td className="p-1 text-center">{it.quantidade} un.</td>
                  <td className="p-1 text-right font-mono">
                    {formatarMoeda(it.valor_unitario)}
                  </td>
                  <td className="p-1 text-right font-mono font-bold">
                    {formatarMoeda(it.quantidade * it.valor_unitario)}
                  </td>
                </tr>
              ))}

              {custoServico > 0 && (
                <tr className="border-b border-slate-200 bg-slate-50/50">
                  <td className="p-1 font-bold text-slate-800">
                    🔧 Serviço Terceirizado Especializado
                    {chamado.orcamento_codigo && ` (${chamado.orcamento_codigo})`}
                    {chamado.empresa_terceirizada && ` - ${chamado.empresa_terceirizada}`}
                  </td>
                  <td className="p-1 text-center text-[9px] uppercase font-bold text-slate-600">
                    Serviço Ext.
                  </td>
                  <td className="p-1 text-right font-mono">
                    {formatarMoeda(custoServico)}
                  </td>
                  <td className="p-1 text-right font-mono font-bold">
                    {formatarMoeda(custoServico)}
                  </td>
                </tr>
              )}

              {!chamado.itens_vinculados?.length && custoServico <= 0 && (
                <tr>
                  <td
                    colSpan="4"
                    className="p-1.5 text-center text-slate-400 italic text-[10px]"
                  >
                    Nenhuma peça do estoque debitada ou serviço terceirizado lançado para
                    este atendimento.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-bold border-t border-slate-300">
                <td colSpan="3" className="p-1 text-right uppercase text-[9px]">
                  Total em Insumos (Estoque):
                </td>
                <td className="p-1 text-right text-[10px] font-mono">
                  {formatarMoeda(totalPecas)}
                </td>
              </tr>
              {custoServico > 0 && (
                <tr className="bg-slate-50 font-bold border-t border-slate-200">
                  <td colSpan="3" className="p-1 text-right uppercase text-[9px]">
                    Total Mão de Obra / Serviços Terceiros:
                  </td>
                  <td className="p-1 text-right text-[10px] font-mono">
                    {formatarMoeda(custoServico)}
                  </td>
                </tr>
              )}
              <tr className="bg-slate-100 font-black border-t border-black">
                <td colSpan="3" className="p-1 text-right uppercase text-[9px]">
                  Custo Total da OS (Peças + Serviços/Terceiros):
                </td>
                <td className="p-1 text-right text-xs font-black font-mono">
                  {formatarMoeda(totalGeral)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* SEÇÕES EXTRAS: APENAS NO MODO DOSSIÊ COMPLETO (?completo=1) */}
        {modoCompleto && (
          <>
            {/* HISTÓRICO COMPLETO COM PRINTS COLADOS (CTRL + V) */}
            <div className="mb-2 border border-black">
              <div className="bg-slate-100 border-b border-black px-2.5 py-0.5 text-[9px] font-black uppercase">
                {numSecaoHistorico}. Acompanhamento Completo &amp; Prints ({chamado.historico?.length || 0})
              </div>
              <div className="p-2 space-y-2">
                {chamado.historico?.length > 0 ? (
                  [...chamado.historico].reverse().map((h, i) => (
                    <div
                      key={i}
                      className="bloco-nao-quebrar border border-slate-300 rounded p-2 bg-slate-50/50 text-[10.5px]"
                    >
                      <div className="flex justify-between items-center border-b border-slate-200 pb-0.5 mb-1">
                        <span className="font-black uppercase text-slate-800">
                          {h.tecnico_nome || "Atendimento"}
                          {h.status_momento ? ` • ${h.status_momento}` : ""}
                        </span>
                        <span className="font-mono text-[9px] text-slate-500">
                          {formatarData(h.data_registro)}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap text-slate-800 leading-snug">
                        {h.texto_historico}
                      </p>

                      {Array.isArray(h.fotos) && h.fotos.length > 0 && (
                        <div
                          className={`grid gap-2 mt-2 ${
                            h.fotos.length === 1 ? "grid-cols-1" : "grid-cols-2"
                          }`}
                        >
                          {h.fotos.map((url, idx) => (
                            <img
                              key={`print-${i}-${idx}`}
                              src={formatarUrlImagem(url)}
                              alt={`Print ${idx + 1}`}
                              className="w-full max-h-60 object-contain border border-slate-300 rounded bg-white"
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-[10px] text-slate-400 italic text-center py-2">
                    Nenhum registro de acompanhamento nesta OS.
                  </p>
                )}
              </div>
            </div>

            {/* ANEXOS / LAUDOS */}
            {documentos.length > 0 && (
              <div className="mb-2 border border-black bloco-nao-quebrar">
                <div className="bg-slate-100 border-b border-black px-2.5 py-0.5 text-[9px] font-black uppercase">
                  {numSecaoAnexos}. Laudos &amp; Anexos ({documentos.length})
                </div>
                <div className="p-2 space-y-2">
                  {documentos.map((doc) => {
                    const isImg =
                      doc.tipo_mimetype?.startsWith("image/") ||
                      /\.(jpe?g|png|webp|gif)$/i.test(doc.nome_original || "");
                    const urlDoc = formatarUrlImagem(doc.url_arquivo);

                    return (
                      <div
                        key={doc.id}
                        className="bloco-nao-quebrar border border-slate-300 rounded p-2 bg-slate-50/40 text-[10px]"
                      >
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-bold text-slate-800">
                            {isImg ? "📷" : "📄"} {doc.nome_original}
                          </span>
                          <span className="text-[9px] text-slate-500">
                            {formatarData(doc.data_upload)}
                          </span>
                        </div>
                        {isImg && (
                          <img
                            src={urlDoc}
                            alt={doc.nome_original}
                            className="w-full max-h-64 object-contain border border-slate-200 rounded bg-white mt-1"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {/* CHECKLIST DE LIBERAÇÃO OPERACIONAL (EXIBIDO PARA EQUIPAMENTOS) */}
        {isEquipamento && (
          <div className="mb-2 border border-black px-2.5 py-1 bg-slate-50 flex flex-wrap justify-between items-center text-[9.5px] font-bold bloco-nao-quebrar">
            <span className="uppercase font-black">Condição de Entrega:</span>
            <span>[ &nbsp; ] Liberado para Uso</span>
            <span>[ &nbsp; ] Liberado c/ Restrição</span>
            <span>[ &nbsp; ] Interditado</span>
            <span>[ &nbsp; ] Teste Funcional &amp; Higienização OK</span>
          </div>
        )}

        {/* ASSINATURAS */}
        <div className="grid grid-cols-2 gap-6 mt-2 pt-1 bloco-nao-quebrar">
          {["tecnico", "setor"].map((tipo) => {
            const assinado =
              tipo === "tecnico" ? chamado.assinatura_tecnico : chamado.assinatura_setor;
            const nomeExibicao =
              tipo === "tecnico"
                ? chamado.nome_tecnico ||
                  chamado.tecnico_responsavel_efetivo ||
                  chamado.tecnico_responsavel ||
                  chamado.empresa_terceirizada
                : chamado.nome_setor;

            return (
              <div
                key={tipo}
                className="text-center flex flex-col justify-end min-h-[50px]"
              >
                {assinado ? (
                  <div className="mb-0.5">
                    <img
                      src={assinado}
                      alt="Rubrica"
                      className="h-10 mx-auto object-contain"
                    />
                    <p className="text-[10px] font-black uppercase mt-0.5 tracking-tight border-t border-black pt-0.5">
                      {nomeExibicao}
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="h-9 border-b border-black mb-0.5"></div>
                    <p className="text-[10px] font-bold uppercase tracking-tight text-slate-800">
                      {tipo === "tecnico" &&
                      tecnicoResponsavelExibicao !== "Não atribuído"
                        ? tecnicoResponsavelExibicao
                        : "Assinatura / Carimbo"}
                    </p>

                    <div className="hide-print space-y-1.5 mt-2">
                      <input
                        type="text"
                        placeholder="Nome Completo"
                        value={nomes[tipo]}
                        onChange={(e) =>
                          setNomes({ ...nomes, [tipo]: e.target.value })
                        }
                        className="w-full border border-slate-300 p-1.5 rounded text-xs font-bold text-center"
                      />
                      <div className="border border-slate-300 rounded bg-white relative">
                        <SignaturePad
                          ref={tipo === "tecnico" ? padTecnico : padSetor}
                          canvasProps={{ height: 60, className: "w-full" }}
                        />
                        <button
                          type="button"
                          onClick={() => limparAssinatura(tipo)}
                          className="absolute top-1 right-1 text-[9px] bg-slate-100 hover:bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded font-bold uppercase"
                        >
                          Limpar
                        </button>
                      </div>
                      <button
                        onClick={() => salvarAssinatura(tipo)}
                        className="w-full bg-blue-600 hover:bg-blue-700 text-white py-1 rounded text-[10px] font-black uppercase"
                      >
                        Salvar Assinatura
                      </button>
                    </div>
                  </div>
                )}
                <p className="text-[8.5px] font-black text-slate-400 uppercase mt-0.5">
                  {tipo === "tecnico"
                    ? temTerceirizado
                      ? "Prestador / Técnico Responsável"
                      : "Técnico Responsável"
                    : "Aceite do Responsável pelo Setor"}
                </p>
              </div>
            );
          })}
        </div>

        {/* NOTA DE RODAPÉ LEGAL E RASTREABILIDADE */}
        <div className="mt-2 pt-1 border-t border-slate-200 text-[8px] flex justify-between items-center text-slate-500 uppercase tracking-wider">
          <span>Sistema SEC-H • Hospital Domingos Lourenço</span>
          <span>
            Impresso por {usuarioImprimindo} em {dataHoraImpressao}
          </span>
        </div>
      </div>
    </div>
  );
}