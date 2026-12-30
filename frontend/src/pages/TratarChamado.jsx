import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";

const obterSetorFormatado = (chamado) => {
  if (!chamado) return "Geral";
  return chamado.setor_completo || chamado.setor_nome || "Geral";
};

// Funções utilitárias para busca inteligente no estoque (sem quebras de caracteres/acentos)
const normalizarTexto = (str) => {
  return (str || "")
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
};

const filtroTokens = (textoAlvo, termoBusca) => {
  const buscaLimpa = normalizarTexto(termoBusca);
  if (!buscaLimpa) return true;
  const tokens = buscaLimpa.split(/\s+/).filter(Boolean);
  const alvoLimpo = normalizarTexto(textoAlvo);
  return tokens.every((token) => alvoLimpo.includes(token));
};

export function TratarChamado() {
  const { id } = useParams();
  const navigate = useNavigate();

  const CHAVE_RASCUNHO = `rascunho_os_${id}`;

  const [usuarioLogado] = useState(() => {
    const salvo = localStorage.getItem("user");
    return salvo ? JSON.parse(salvo) : null;
  });

  const nivelUsuario = (usuarioLogado?.nivel || "").toLowerCase().trim();
  const isGestao = ["admin", "coordenador"].includes(nivelUsuario);

  const [chamado, setChamado] = useState(null);
  const [itensEstoque, setItensEstoque] = useState([]);
  const [fornecedores, setFornecedores] = useState([]);
  const [tecnicos, setTecnicos] = useState([]);
  const [setores, setSetores] = useState([]);
  const [loading, setLoading] = useState(true);

  const [visualizadorAnexo, setVisualizadorAnexo] = useState(null);

  const [equipamentosReserva, setEquipamentosReserva] = useState([]);
  const [equipamentoReservaSelecionado, setEquipamentoReservaSelecionado] = useState("");
  const [buscaPatrimonioReserva, setBuscaPatrimonioReserva] = useState("");
  const [exibirPainelTroca, setExibirPainelTroca] = useState(false);
  const [executandoTroca, setExecutandoTroca] = useState(false);

  const [modalSaidaExterna, setModalSaidaExterna] = useState(false);
  const [fornecedorSaidaId, setFornecedorSaidaId] = useState("");
  const [motivoSaida, setMotivoSaida] = useState("");
  const [previsaoRetorno, setPrevisaoRetorno] = useState("");
  const [enviandoSaida, setEnviandoSaida] = useState(false);
  const [guiaImpressao, setGuiaImpressao] = useState(null);

  const [modalRetornoExterno, setModalRetornoExterno] = useState(false);
  const [nfRetorno, setNfRetorno] = useState("");
  const [custoRetorno, setCustoRetorno] = useState("");
  const [observacaoRetorno, setObservacaoRetorno] = useState("");
  const [arquivoLaudo, setArquivoLaudo] = useState(null);
  const [enviandoRetorno, setEnviandoRetorno] = useState(false);

  // 📍 Seleção dinâmica do setor de estoque reserva (ex: #129 ou #233)
  const [setorDestinoReservaId, setSetorDestinoReservaId] = useState("");

  const [modalSolicitarCompra, setModalSolicitarCompra] = useState(false);
  const [enviandoCompra, setEnviandoCompra] = useState(false);
  const [compraForm, setCompraForm] = useState({
    fornecedor_id: "",
    urgencia: "Alta",
    motivo: "",
    insumo_id: "",
    descricao: "",
    quantidade: 1,
    valor_estimado: 0
  });

  const [tipoAtendimento, setTipoAtendimento] = useState("Interno");
  const [status, setStatus] = useState("Em Atendimento");
  const [descricaoSolucao, setDescricaoSolucao] = useState("");
  const [tecnicoId, setTecnicoId] = useState("");

  // 🏥 Liberação de leito/sala bloqueada
  const [liberarLeitoAssistencial, setLiberarLeitoAssistencial] = useState(true);

  // 📷 Múltiplas Fotos de Conclusão e Câmera Direta no Navegador
  const [fotosConclusao, setFotosConclusao] = useState([]);
  // 📋 Prints/Imagens colados diretamente no campo de relatório (Ctrl + V)
  const [printsHistorico, setPrintsHistorico] = useState([]);
  const [modalCameraAberta, setModalCameraAberta] = useState(false);
  const [carregandoCamera, setCarregandoCamera] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputGaleriaRef = useRef(null);

  const [documentoSelecionado, setDocumentoSelecionado] = useState(null);
  const [listaDocumentos, setListaDocumentos] = useState([]);
  const [enviandoDocumento, setEnviandoDocumento] = useState(false);
  const inputDocumentoRef = useRef(null);

  // 📦 Estados das Peças & Autocomplete Inteligente
  const [pecaSelecionada, setPecaSelecionada] = useState("");
  const [qtdPeca, setQtdPeca] = useState(1);
  const [termoBuscaInsumo, setTermoBuscaInsumo] = useState("");
  const [dropdownInsumoAberto, setDropdownInsumoAberto] = useState(false);
  const refContainerInsumo = useRef(null);

  const [fornecedorId, setFornecedorId] = useState("");
  const [nfReferencia, setNfReferencia] = useState("");
  const [custoServico, setCustoServico] = useState(0);

  const [temRascunhoRecuperado, setTemRascunhoRecuperado] = useState(false);

  const API_URL = "/api";
  const BASE_URL = "";

  useEffect(() => {
    const handlePopState = () => {
      if (modalCameraAberta) fecharCameraEmbutida();
      else if (visualizadorAnexo) setVisualizadorAnexo(null);
      else if (modalSaidaExterna) setModalSaidaExterna(false);
      else if (modalRetornoExterno) setModalRetornoExterno(false);
      else if (modalSolicitarCompra) setModalSolicitarCompra(false);
      else if (exibirPainelTroca) setExibirPainelTroca(false);
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [modalCameraAberta, visualizadorAnexo, modalSaidaExterna, modalRetornoExterno, modalSolicitarCompra, exibirPainelTroca]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // Fechar o dropdown de busca de insumos ao clicar fora
  useEffect(() => {
    const handleClickFora = (e) => {
      if (refContainerInsumo.current && !refContainerInsumo.current.contains(e.target)) {
        setDropdownInsumoAberto(false);
      }
    };
    document.addEventListener("mousedown", handleClickFora);
    return () => document.removeEventListener("mousedown", handleClickFora);
  }, []);

  const abrirVisualizadorInterno = (url, titulo = "Visualização de Documento", tipo = "imagem") => {
    window.history.pushState({ visualizando: true }, "");
    setVisualizadorAnexo({ url, titulo, tipo });
  };

  const fecharVisualizadorInterno = () => {
    setVisualizadorAnexo(null);
  };

  // 💰 Cálculo Total da OS
  const totalPecas = (Array.isArray(chamado?.itens_vinculados) ? chamado.itens_vinculados : []).reduce(
    (acc, item) => acc + Number(item.quantidade || 0) * Number(item.valor_unitario || 0),
    0
  );

  const custoBaseServico = Math.max(
    Number(custoServico) || 0,
    Number(chamado?.custo_servico) || 0,
    Number(chamado?.valor_servico_externo) || 0
  );

  const custoTotalOS = custoBaseServico + totalPecas;

  useEffect(() => {
    if (!loading && chamado && chamado.status !== "Concluído") {
      const dadosRascunho = {
        descricaoSolucao,
        status,
        tipoAtendimento,
        tecnicoId,
        fornecedorId,
        nfReferencia,
        custoServico,
        setorDestinoReservaId
      };
      localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(dadosRascunho));
    }
  }, [descricaoSolucao, status, tipoAtendimento, tecnicoId, fornecedorId, nfReferencia, custoServico, setorDestinoReservaId, loading, chamado]);

  const carregarTodosOsDados = async () => {
    try {
      const headers = {
        "Content-Type": "application/json",
        "x-usuario-nivel": nivelUsuario
      };

      const [resChamado, resEstoque, resFornecedores, resDocumentos, resTecnicos, resSetores] = await Promise.all([
        fetch(`${API_URL}/chamados/${id}`, { headers }).then((res) => (res.ok ? res.json() : null)),
        fetch(`${API_URL}/itens-estoque`, { headers }).then((res) => (res.ok ? res.json() : [])).catch(() => []),
        fetch(`${API_URL}/fornecedores`, { headers }).then((res) => (res.ok ? res.json() : [])).catch(() => []),
        fetch(`${API_URL}/documentos?chamado_id=${id}`, { headers }).then((res) => (res.ok ? res.json() : [])).catch(() => []),
        fetch(`${API_URL}/tecnicos`, { headers }).then((res) => (res.ok ? res.json() : [])).catch(() => []),
        fetch(`${API_URL}/setores`, { headers }).then((res) => (res.ok ? res.json() : [])).catch(() => [])
      ]);

      if (resChamado) {
        setChamado(resChamado);

        const rascunhoJson = localStorage.getItem(CHAVE_RASCUNHO);
        let rascunho = null;
        if (rascunhoJson) {
          try {
            rascunho = JSON.parse(rascunhoJson);
          } catch (e) {
            console.error("Erro ao analisar rascunho", e);
          }
        }

        const possuiServicoExterno = Boolean(
          resChamado.tipo_atendimento === "Externo" ||
            resChamado.fornecedor_id ||
            resChamado.empresa_terceirizada ||
            Number(resChamado.custo_servico) > 0 ||
            Number(resChamado.valor_servico_externo) > 0
        );

        const tipoInicial = possuiServicoExterno ? "Externo" : "Interno";
        const valorServicoInicial = Number(resChamado.custo_servico || resChamado.valor_servico_externo || 0);
        const tecnicoPadrao = resChamado.tecnico_id
          ? String(resChamado.tecnico_id)
          : usuarioLogado?.id
          ? String(usuarioLogado.id)
          : "";

        if (rascunho && resChamado.status !== "Concluído") {
          setTipoAtendimento(rascunho.tipoAtendimento || tipoInicial);
          setStatus(rascunho.status || resChamado.status || "Em Atendimento");
          setFornecedorId(rascunho.fornecedorId || resChamado.fornecedor_id || "");
          setNfReferencia(rascunho.nfReferencia || resChamado.nf_referencia || "");
          setSetorDestinoReservaId(rascunho.setorDestinoReservaId || "");
          setCustoServico(
            rascunho.custoServico !== undefined && Number(rascunho.custoServico) > 0
              ? rascunho.custoServico
              : valorServicoInicial
          );
          setDescricaoSolucao(rascunho.descricaoSolucao !== undefined ? rascunho.descricaoSolucao : resChamado.descricao_solucao || "");
          setTecnicoId(rascunho.tecnicoId ? String(rascunho.tecnicoId) : tecnicoPadrao);
          if (rascunho.descricaoSolucao && rascunho.descricaoSolucao.trim() !== "") {
            setTemRascunhoRecuperado(true);
          }
        } else {
          setTipoAtendimento(tipoInicial);
          setStatus(resChamado.status || "Em Atendimento");
          setFornecedorId(resChamado.fornecedor_id || "");
          setNfReferencia(resChamado.nf_referencia || "");
          setCustoServico(valorServicoInicial);
          setDescricaoSolucao(resChamado.descricao_solucao || "");
          setTecnicoId(tecnicoPadrao);
        }

        if (resChamado.equipamento_id && isGestao) {
          carregarEquipamentosReserva(resChamado.equipamento_id, headers);
        }
      }

      setItensEstoque(Array.isArray(resEstoque) ? resEstoque : []);
      setFornecedores(Array.isArray(resFornecedores) ? resFornecedores : []);
      setListaDocumentos(Array.isArray(resDocumentos) ? resDocumentos : []);
      setTecnicos(Array.isArray(resTecnicos) ? resTecnicos : []);
      setSetores(Array.isArray(resSetores) ? resSetores : []);
    } catch (err) {
      console.error("Erro ao carregar dados do atendimento:", err);
    } finally {
      setLoading(false);
    }
  };

  const descartarRascunho = () => {
    localStorage.removeItem(CHAVE_RASCUNHO);
    setDescricaoSolucao(chamado?.descricao_solucao || "");
    setStatus(chamado?.status || "Em Atendimento");
    setTipoAtendimento(chamado?.tipo_atendimento === "Externo" ? "Externo" : "Interno");
    setCustoServico(Number(chamado?.custo_servico || chamado?.valor_servico_externo || 0));
    setSetorDestinoReservaId("");
    setTemRascunhoRecuperado(false);
  };

  const carregarEquipamentosReserva = async (equipamentoId, headers) => {
    try {
      const res = await fetch(`${API_URL}/equipamentos/reservas?tipo_de_equipamento_com_base_em=${equipamentoId}`, { headers });
      if (res.ok) {
        const dados = await res.json();
        setEquipamentosReserva(Array.isArray(dados) ? dados : []);
      }
    } catch (err) {
      console.error("Erro ao buscar equipamentos em reserva:", err);
    }
  };

  useEffect(() => {
    carregarTodosOsDados();
  }, [id]);

  const injetarTextoRapido = (texto) => {
    if (chamado?.status === "Concluído") return;
    setDescricaoSolucao((prev) => (prev === "" ? texto : `${prev} ${texto}`));
  };

  // 📋 Captura de prints colados (Ctrl + V) diretamente no campo de relatório
  const handleColarPrint = async (e) => {
    if (chamado?.status === "Concluído") return;
    const items = e.clipboardData?.items;
    if (!items) return;

    const imagens = [];
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          imagens.push(file);
        }
      }
    }

    if (imagens.length > 0) {
      e.preventDefault();
      const comprimidas = await Promise.all(
        imagens.map((img, idx) => {
          const nomeado = new File([img], `print_os_${id}_${Date.now()}_${idx}.png`, {
            type: img.type || "image/png"
          });
          return comprimirImagemSeNecessario(nomeado);
        })
      );
      setPrintsHistorico((prev) => [...prev, ...comprimidas]);
    }
  };

  const abrirCameraEmbutida = async () => {
    setCarregandoCamera(true);
    setModalCameraAberta(true);
    window.history.pushState({ cameraAberta: true }, "");

    try {
      const constraints = {
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        },
        audio: false
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (err) {
      console.error("Erro ao iniciar a câmera nativa:", err);
      alert("Não foi possível acessar a câmera. Verifique as permissões do navegador.");
      fecharCameraEmbutida();
    } finally {
      setCarregandoCamera(false);
    }
  };

  const fecharCameraEmbutida = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setModalCameraAberta(false);
    setCarregandoCamera(false);
  };

  const capturarFotoPeloVideo = () => {
    if (!videoRef.current) return;

    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const fotoArquivo = new File([blob], `evidencia_os_${id}_${Date.now()}.jpg`, {
          type: "image/jpeg",
          lastModified: Date.now()
        });
        setFotosConclusao((prev) => [...prev, fotoArquivo]);
        fecharCameraEmbutida();
      },
      "image/jpeg",
      0.85
    );
  };

  const handleAbrirModalCompra = () => {
    setCompraForm({
      fornecedor_id: "",
      urgencia: chamado?.prioridade === "Urgente" ? "Crítica" : "Alta",
      motivo: `Reposição de peça avariada para a OS #${id} (${chamado?.titulo || "Equipamento"}).`,
      insumo_id: "",
      descricao: "",
      quantidade: 1,
      valor_estimado: 0
    });
    setModalSolicitarCompra(true);
  };

  const handleEnviarSolicitacaoCompra = async (e) => {
    e.preventDefault();
    if (!compraForm.descricao || !compraForm.motivo) {
      alert("Informe a descrição da peça e a justificativa do pedido.");
      return;
    }

    setEnviandoCompra(true);

    const payload = {
      solicitante_id: usuarioLogado?.id || 1,
      setor_id: chamado?.setor_id || null,
      equipamento_id: chamado?.equipamento_id || null,
      chamado_id: id,
      fornecedor_id: compraForm.fornecedor_id || null,
      urgencia: compraForm.urgencia,
      motivo: compraForm.motivo,
      itens: [
        {
          insumo_id: compraForm.insumo_id || null,
          descricao: compraForm.descricao,
          quantidade: Number(compraForm.quantidade || 1),
          valor_estimado: Number(compraForm.valor_estimado || 0)
        }
      ]
    };

    try {
      const res = await fetch(`${API_URL}/solicitacoes-compra`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-usuario-nivel": nivelUsuario
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (res.ok) {
        alert("Solicitação de compra gerada com sucesso! Ela foi registrada na cronologia da OS. 🛒📋");
        setModalSolicitarCompra(false);
        await carregarTodosOsDados();
      } else {
        alert(`Erro: ${data.error || "Falha ao solicitar compra."}`);
      }
    } catch (err) {
      alert("Erro de conexão ao solicitar compra.");
    } finally {
      setEnviandoCompra(false);
    }
  };

  const handleConfirmarSaidaExterna = async (e) => {
    e.preventDefault();
    if (!fornecedorSaidaId || !motivoSaida) {
      alert("Selecione o fornecedor e informe o motivo da saída técnica.");
      return;
    }

    setEnviandoSaida(true);

    try {
      const res = await fetch(`${API_URL}/chamados/${id}/saida-externa`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-usuario-nivel": nivelUsuario
        },
        body: JSON.stringify({
          fornecedor_id: fornecedorSaidaId,
          tecnico_nome: usuarioLogado?.nome || "Técnico",
          descricao_motivo: motivoSaida,
          data_previsao_retorno: previsaoRetorno || null
        })
      });

      const data = await res.json();

      if (res.ok) {
        const fornSel = fornecedores.find((f) => Number(f.id) === Number(fornecedorSaidaId));
        setGuiaImpressao({
          chamadoId: id,
          equipamento: {
            nome: chamado?.eq_nome,
            modelo: chamado?.modelo,
            patrimonio: chamado?.patrimonio,
            num_serie: chamado?.num_serie,
            fabricante: chamado?.fabricante,
            setor_nome: obterSetorFormatado(chamado)
          },
          fornecedor: fornSel,
          motivo: motivoSaida,
          previsao: previsaoRetorno,
          dataSaida: new Date().toLocaleDateString("pt-BR")
        });

        alert("Equipamento encaminhado para manutenção externa via OS! 🚚✅");
        setModalSaidaExterna(false);
        setMotivoSaida("");
        setPrevisaoRetorno("");
        await carregarTodosOsDados();
      } else {
        alert(`Erro: ${data.error || "Falha ao registrar saída externa."}`);
      }
    } catch (err) {
      alert("Erro ao conectar com o servidor.");
    } finally {
      setEnviandoSaida(false);
    }
  };

  const handleConfirmarRetornoExterno = async (e) => {
    e.preventDefault();
    setEnviandoRetorno(true);

    const formData = new FormData();
    formData.append("numero_nf", nfRetorno);
    formData.append("valor_servico", custoRetorno || 0);
    formData.append("observacao", observacaoRetorno);
    formData.append("tecnico_nome", usuarioLogado?.nome || "Técnico");
    formData.append("setor_destino_reserva_id", setorDestinoReservaId || "");
    
    if (arquivoLaudo) {
      const laudoFinal = await comprimirImagemSeNecessario(arquivoLaudo);
      formData.append("laudo_tecnico", laudoFinal);
    }

    try {
      const res = await fetch(`${API_URL}/chamados/${id}/retorno-externo`, {
        method: "POST",
        headers: {
          "x-usuario-nivel": nivelUsuario
        },
        body: formData
      });

      const data = await res.json();

      if (res.ok) {
        alert("Retorno de manutenção externa concluído e ativo guardado em Reserva! 🛬📦");
        setModalRetornoExterno(false);
        setNfRetorno("");
        setCustoRetorno("");
        setObservacaoRetorno("");
        setSetorDestinoReservaId("");
        setArquivoLaudo(null);
        await carregarTodosOsDados();
      } else {
        alert(`Erro: ${data.error || "Falha ao registrar retorno."}`);
      }
    } catch (err) {
      alert("Erro ao conectar com o servidor.");
    } finally {
      setEnviandoRetorno(false);
    }
  };

  const handleReimprimirGuiaHistorico = (dataRegistroMomento) => {
    const fornSel = fornecedores.find((f) => Number(f.id) === Number(chamado?.fornecedor_externo_id));

    setGuiaImpressao({
      chamadoId: id,
      equipamento: {
        nome: chamado?.eq_nome,
        modelo: chamado?.modelo,
        patrimonio: chamado?.patrimonio,
        num_serie: chamado?.num_serie,
        fabricante: chamado?.fabricante,
        setor_nome: obterSetorFormatado(chamado)
      },
      fornecedor: fornSel || { nome_fantasia: chamado?.fornecedor_nome || "Terceirizado Homologado" },
      motivo: chamado?.motivo_saida_externa || "Manutenção externa especializada",
      previsao: chamado?.data_previsao_retorno_externa,
      dataSaida: dataRegistroMomento
        ? new Date(dataRegistroMomento).toLocaleDateString("pt-BR")
        : new Date(chamado?.data_saida_externa || Date.now()).toLocaleDateString("pt-BR")
    });

    setTimeout(() => {
      window.print();
    }, 200);
  };

  const handleAdicionarPeca = (e) => {
    e.preventDefault();
    if (!pecaSelecionada) return;

    const dadosPeca = {
      item_id: pecaSelecionada,
      quantidade: qtdPeca,
      usuario_id: chamado?.usuario_id || usuarioLogado?.id || 1,
      equipamento_id: chamado?.equipamento_id || null
    };

    fetch(`${API_URL}/chamados/${id}/itens`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-usuario-nivel": nivelUsuario
      },
      body: JSON.stringify(dadosPeca)
    }).then(async (res) => {
      if (res.ok) {
        alert("Peça debitada do estoque com sucesso! 📦");
        carregarTodosOsDados();
        setPecaSelecionada("");
        setTermoBuscaInsumo("");
        setQtdPeca(1);
      } else {
        const erro = await res.json().catch(() => ({}));
        alert(erro.error || "Erro ao debitar estoque. Verifique a quantidade disponível.");
      }
    });
  };

  const handleEditarQtdPeca = async (itemId, qtdAtual) => {
    const novaQtdStr = prompt("Informe a nova quantidade a ser utilizada no chamado:", qtdAtual);
    if (novaQtdStr === null) return;

    const novaQtd = Number(novaQtdStr);
    if (isNaN(novaQtd) || novaQtd <= 0) {
      return alert("Informe uma quantidade válida superior a 0.");
    }

    if (novaQtd === Number(qtdAtual)) return;

    try {
      const res = await fetch(`${API_URL}/chamados/${id}/itens/${itemId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-usuario-nivel": nivelUsuario
        },
        body: JSON.stringify({ quantidade: novaQtd })
      });

      const data = await res.json();
      if (res.ok) {
        alert(data.message || "Quantidade atualizada com sucesso!");
        carregarTodosOsDados();
      } else {
        alert(data.error || "Erro ao atualizar quantidade.");
      }
    } catch (err) {
      alert("Falha de conexão ao atualizar quantidade.");
    }
  };

  const handleRemoverPecaOS = async (itemId, nomeItem) => {
    if (!confirm(`Deseja realmente remover o insumo "${nomeItem}" desta OS? A quantidade total retornará ao estoque.`)) {
      return;
    }

    try {
      const res = await fetch(`${API_URL}/chamados/${id}/itens/${itemId}`, {
        method: "DELETE",
        headers: {
          "x-usuario-nivel": nivelUsuario
        }
      });

      const data = await res.json();
      if (res.ok) {
        alert(data.message || "Insumo removido e retornado ao estoque!");
        carregarTodosOsDados();
      } else {
        alert(data.error || "Erro ao remover insumo.");
      }
    } catch (err) {
      alert("Falha de conexão ao remover insumo.");
    }
  };

  const comprimirImagemSeNecessario = async (arquivo) => {
    if (!arquivo || !arquivo.type.startsWith("image/")) return arquivo;

    return new Promise((resolve) => {
      const leitor = new FileReader();
      leitor.readAsDataURL(arquivo);
      leitor.onload = (evento) => {
        const img = new Image();
        img.src = evento.target.result;
        img.onload = () => {
          const MAX_LARGURA = 1600;
          const MAX_ALTURA = 1600;
          let largura = img.width;
          let altura = img.height;

          if (largura > altura) {
            if (largura > MAX_LARGURA) {
              altura *= MAX_LARGURA / largura;
              largura = MAX_LARGURA;
            }
          } else {
            if (altura > MAX_ALTURA) {
              largura *= MAX_ALTURA / altura;
              altura = MAX_ALTURA;
            }
          }

          const canvas = document.createElement("canvas");
          canvas.width = largura;
          canvas.height = altura;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, largura, altura);

          canvas.toBlob(
            (blob) => {
              if (!blob) {
                resolve(arquivo);
                return;
              }
              const arquivoComprimido = new File([blob], arquivo.name.replace(/\.[^/.]+$/, ".jpg"), {
                type: "image/jpeg",
                lastModified: Date.now()
              });
              resolve(arquivoComprimido);
            },
            "image/jpeg",
            0.8
          );
        };
        img.onerror = () => resolve(arquivo);
      };
      leitor.onerror = () => resolve(arquivo);
    });
  };

  const handleUploadDocumento = async (e) => {
    e.preventDefault();
    if (!documentoSelecionado) return alert("Por favor, selecione um arquivo!");

    setEnviandoDocumento(true);

    try {
      const arquivoFinal = await comprimirImagemSeNecessario(documentoSelecionado);

      const formData = new FormData();
      formData.append("arquivo", arquivoFinal);
      formData.append("chamado_id", id);
      formData.append("usuario_id", usuarioLogado?.id || 1);
      formData.append("setor_id", chamado?.setor_id || "");
      formData.append("equipamento_id", chamado?.equipamento_id || "");

      const res = await fetch(`${API_URL}/documentos`, {
        method: "POST",
        headers: {
          "x-usuario-nivel": nivelUsuario
        },
        body: formData
      });

      if (!res.ok) {
        const erroMsg = await res.text();
        throw new Error(erroMsg.includes("413") ? "Arquivo grande demais para o servidor." : `Erro HTTP ${res.status}`);
      }

      const data = await res.json().catch(() => ({}));

      if (data.error) {
        alert(data.error);
      } else {
        alert("Documento anexado com sucesso! 📎✅");
        setDocumentoSelecionado(null);
        if (inputDocumentoRef.current) inputDocumentoRef.current.value = "";
        await carregarTodosOsDados();
      }
    } catch (err) {
      console.error("Erro ao anexar documento:", err);
      alert(`Falha ao subir anexo: ${err.message || "Erro de conexão"}`);
    } finally {
      setEnviandoDocumento(false);
    }
  };

  const handleSalvarAtendimento = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    const autorNome = usuarioLogado?.nome || "Operador";

    let executorFinal = "";
    if (tipoAtendimento === "Externo") {
      const fornecedorSelecionado = fornecedores.find((f) => Number(f.id) === Number(fornecedorId));
      executorFinal = fornecedorSelecionado
        ? `Terceirizado (${fornecedorSelecionado.nome_fantasia})`
        : chamado?.empresa_terceirizada
        ? `Terceirizado (${chamado.empresa_terceirizada})`
        : "Fornecedor Externo";
    } else {
      const tecnicoSelecionado = tecnicos.find((t) => Number(t.id) === Number(tecnicoId));
      executorFinal = tecnicoSelecionado ? tecnicoSelecionado.nome : autorNome;
    }

    let relatoFinal = descricaoSolucao;
    const ehCritico = ["Leito/Sala Bloqueado", "Risco Iminente à Vida"].includes(chamado?.impacto_assistencial);
    if (ehCritico && liberarLeitoAssistencial && (status === "Concluído" || status === "Em Atendimento")) {
      const tagLiberacao = `\n\n[🏥 LEITO/SALA LIBERADO PARA ASSISTÊNCIA]: ${chamado?.leito_sala_afetada || obterSetorFormatado(chamado)} restabelecido para uso clínico seguro.`;
      if (!relatoFinal.includes("[🏥 LEITO/SALA LIBERADO PARA ASSISTÊNCIA]")) {
        relatoFinal += tagLiberacao;
      }
    }

    const custoServicoDefinitivo = Math.max(
      Number(custoServico) || 0,
      Number(chamado?.custo_servico) || 0,
      Number(chamado?.valor_servico_externo) || 0
    );

    const formData = new FormData();
    formData.append("status", status);
    formData.append("tipo_atendimento", tipoAtendimento);
    formData.append("descricao_solucao", relatoFinal);
    formData.append("fornecedor_id", tipoAtendimento === "Externo" ? fornecedorId || chamado?.fornecedor_id || "" : chamado?.fornecedor_id || "");
    formData.append("nf_referencia", tipoAtendimento === "Externo" ? nfReferencia || "" : chamado?.nf_referencia || "");
    formData.append("custo_servico", custoServicoDefinitivo);
    formData.append("custo_pecas", totalPecas);
    formData.append("tecnico_id", tipoAtendimento === "Interno" ? tecnicoId || usuarioLogado?.id || "" : "");
    formData.append("tecnico_responsavel", executorFinal);
    formData.append("registrado_por_nome", autorNome);
    formData.append("registrado_por_id", usuarioLogado?.id || "");
    
    // 📍 Envia o local de reserva para onde o ativo deve ir caso esteja saindo de externa
    formData.append("setor_destino_reserva_id", setorDestinoReservaId || "");

    if (ehCritico && liberarLeitoAssistencial && status === "Concluído") {
      formData.append("impacto_assistencial", "Sem Impacto Direto");
    }

    fotosConclusao.forEach((foto) => {
      formData.append("fotos_conclusao", foto);
    });

    printsHistorico.forEach((print) => {
      formData.append("prints_historico", print);
    });

    try {
      const res = await fetch(`${API_URL}/chamados/${id}/atualizar`, {
        method: "PUT",
        headers: {
          "x-usuario-nivel": nivelUsuario
        },
        body: formData
      });

      if (res.ok) {
        localStorage.removeItem(CHAVE_RASCUNHO);
        setTemRascunhoRecuperado(false);
        setFotosConclusao([]);
        setPrintsHistorico([]);
        setSetorDestinoReservaId("");

        if (status === "Concluído") {
          alert("Chamado concluído com sucesso com evidência fotográfica! 🎉");
          navigate("/chamados");
        } else {
          alert("Andamento registrado com sucesso! 📝");
          setDescricaoSolucao("");
          await carregarTodosOsDados();
        }
      } else {
        alert("Erro ao salvar o atendimento no servidor.");
      }
    } catch (err) {
      console.error("Erro na requisição:", err);
      alert("Erro ao conectar com o servidor.");
    }
  };

  const handleTrocaEquipamento = async (e) => {
    e.preventDefault();
    if (!equipamentoReservaSelecionado) return alert("Selecione um equipamento de reserva para a troca!");

    const confirmar = window.confirm("Deseja realmente realizar a troca? O equipamento atual irá para 'Inoperante' e o reserva será ativado.");
    if (!confirmar) return;

    setExecutandoTroca(true);

    const payload = {
      equipamento_atual_id: chamado?.equipamento_id,
      equipamento_reserva_id: equipamentoReservaSelecionado,
      chamado_id: id,
      tecnico_nome: usuarioLogado?.nome || "Técnico",
      setor_destino_id: chamado?.setor_id
    };

    try {
      const res = await fetch(`${API_URL}/equipamentos/trocar`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-usuario-nivel": nivelUsuario
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        alert("Substituição realizada com sucesso! 🔄");
        setExibirPainelTroca(false);
        setEquipamentoReservaSelecionado("");
        setBuscaPatrimonioReserva("");

        const equipamentoReservaInfo = equipamentosReserva.find((eq) => Number(eq.id) === Number(equipamentoReservaSelecionado));
        const textoTroca = `[🔄 TROCA DE ATIVO] Equipamento anterior (Pat: ${chamado?.patrimonio || "S/P"}) substituído por novo ativo (Pat: ${equipamentoReservaInfo?.patrimonio || "Reserva"}).`;
        setDescricaoSolucao((prev) => (prev === "" ? textoTroca : `${prev}\n${textoTroca}`));

        carregarTodosOsDados();
      } else {
        const errorData = await res.json();
        alert(`Erro na substituição: ${errorData.message || "Verifique as regras de estoque."}`);
      }
    } catch (err) {
      console.error(err);
      alert("Erro ao conectar com o servidor para realizar a troca.");
    } finally {
      setExecutandoTroca(false);
    }
  };

  const equipamentosReservaFiltrados = (Array.isArray(equipamentosReserva) ? equipamentosReserva : []).filter((eq) => {
    const termo = buscaPatrimonioReserva.toLowerCase().trim();
    if (!termo) return true;
    const patrimonioStr = String(eq.patrimonio || "").toLowerCase();
    const nomeStr = String(eq.nome || "").toLowerCase();
    return patrimonioStr.includes(termo) || nomeStr.includes(termo);
  });

  // Filtragem inteligente multi-token para a lista de insumos
  const itensEstoqueFiltrados = (Array.isArray(itensEstoque) ? itensEstoque : []).filter((item) => {
    const textoCompleto = `${item.codigo || ""} ${item.nome || item.descricao || ""}`;
    return filtroTokens(textoCompleto, termoBuscaInsumo);
  });

  if (loading)
    return (
      <div className="p-12 text-center font-black text-slate-400 uppercase text-xs animate-pulse">
        Carregando bancada de atendimento técnico...
      </div>
    );

  const isConcluido = chamado?.status === "Concluído";
  const isEmExterna = chamado?.status === "Aguardando Externa" || Number(chamado?.em_manutencao_externa) === 1;
  const ehImpactoCritico = ["Leito/Sala Bloqueado", "Risco Iminente à Vida"].includes(chamado?.impacto_assistencial);

  const listaFotosAbertura = chamado?.fotos_abertura?.length > 0
    ? chamado.fotos_abertura.map((f) => f.url_foto)
    : (chamado?.foto_abertura ? [chamado.foto_abertura] : []);

  return (
    <div className="p-3 sm:p-6 bg-slate-50 min-h-screen font-sans text-slate-800">
      {/* 🖨️ GUIA DE REMESSA PRINT STYLES */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; background: white !important; }
          #guia-os-impressao, #guia-os-impressao * { visibility: visible !important; }
          #guia-os-impressao {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            padding: 4px !important;
            margin: 0 !important;
            display: flex !important;
          }
          @page { size: A4 portrait; margin: 6mm; }
        }
      `}</style>

      {/* 🧭 HEADER */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 bg-white p-4 sm:p-6 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            onClick={() => navigate(-1)}
            className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-black uppercase transition-all flex items-center gap-1 active:scale-95"
          >
            ← Voltar
          </button>

          <div>
            <div className="flex items-center gap-2">
              <span className="bg-blue-600 text-white font-black text-xs px-2.5 py-0.5 rounded-md">OS #{id}</span>
              <h1 className="text-base sm:text-xl font-black text-slate-800 uppercase tracking-tight truncate max-w-[220px] sm:max-w-lg">
                {chamado?.titulo}
              </h1>
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-400 font-bold uppercase mt-0.5">
              📍 Setor: <span className="text-slate-700">{obterSetorFormatado(chamado)}</span>
              {chamado?.solicitante_nome && ` • 👤 Solicitante: ${chamado.solicitante_nome}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {chamado?.equipamento_id &&
            !isConcluido &&
            (isEmExterna ? (
              <button
                type="button"
                onClick={() => setModalRetornoExterno(true)}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase transition-all shadow-md shadow-emerald-100 active:scale-95 flex items-center gap-1.5"
              >
                <span>🛬</span> Registrar Retorno
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setModalSaidaExterna(true)}
                className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black uppercase transition-all shadow-md shadow-indigo-100 active:scale-95 flex items-center gap-1.5"
              >
                <span>🚚</span> Saída Externa
              </button>
            ))}

          {isGestao && chamado?.equipamento_id && !isConcluido && !isEmExterna && (
            <button
              type="button"
              onClick={() => setExibirPainelTroca(!exibirPainelTroca)}
              className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black uppercase transition-all shadow-sm active:scale-95 flex items-center gap-1.5"
            >
              <span>🔄</span> Substituir Ativo
            </button>
          )}

          <button
            type="button"
            onClick={() => window.open(`/chamados/${id}/imprimir`, "_blank")}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-950 text-white rounded-xl text-xs font-black uppercase transition-all shadow-sm active:scale-95 flex items-center gap-1.5"
          >
            <span>🖨️</span> Imprimir OS
          </button>

          <button
            type="button"
            onClick={() => window.open(`/chamados/${id}/imprimir?completo=1`, "_blank")}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black uppercase transition-all shadow-sm active:scale-95 flex items-center gap-1.5"
          >
            <span>📑</span> Imprimir Dossiê
          </button>
        </div>
      </div>

      {/* 🚨 ALERTA CRÍTICO: IMPACTO ASSISTENCIAL / LEITO PARADO */}
      {ehImpactoCritico && !isConcluido && (
        <div className="mb-6 bg-red-600 text-white p-4 sm:p-5 rounded-3xl shadow-lg shadow-red-200/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-in fade-in duration-200">
          <div className="flex items-center gap-3">
            <span className="text-2xl animate-bounce">🚨</span>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest bg-white/20 px-2 py-0.5 rounded-full inline-block mb-0.5">
                Alerta de Interrupção Assistencial • SLA Crítico (1h)
              </span>
              <h2 className="text-sm sm:text-base font-black uppercase">
                {chamado?.impacto_assistencial}: {chamado?.leito_sala_afetada || obterSetorFormatado(chamado)}
              </h2>
            </div>
          </div>
          <span className="text-[10px] font-black uppercase tracking-wider bg-white text-red-600 px-3 py-1.5 rounded-xl self-start sm:self-auto">
            Prioridade Máxima do Plantão
          </span>
        </div>
      )}

      {/* ⚠️ ALERTA DE MANUTENÇÃO EXTERNA */}
      {isEmExterna && (
        <div className="mb-6 bg-indigo-50 border-2 border-indigo-200 p-5 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-in fade-in duration-200">
          <div className="space-y-1">
            <span className="text-[10px] font-black uppercase tracking-widest text-indigo-700 bg-indigo-100 px-2.5 py-0.5 rounded-full inline-block">
              🚚 Equipamento em Manutenção Externa
            </span>
            <p className="text-xs font-bold text-slate-700">
              Fornecedor Responsável: <strong className="text-slate-900">{chamado?.fornecedor_nome || "Terceirizado Homologado"}</strong>
            </p>
            <p className="text-[11px] text-slate-500 font-medium">
              Data de Saída: {chamado?.data_saida_externa ? new Date(chamado.data_saida_externa).toLocaleDateString("pt-BR") : "---"}
              {chamado?.data_previsao_retorno_externa && ` • Previsão: ${new Date(chamado.data_previsao_retorno_externa).toLocaleDateString("pt-BR")}`}
            </p>
            {chamado?.motivo_saida_externa && <p className="text-xs text-slate-600 italic mt-1">"{chamado.motivo_saida_externa}"</p>}
          </div>

          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const fornSel = fornecedores.find((f) => Number(f.id) === Number(chamado?.fornecedor_externo_id));
                setGuiaImpressao({
                  chamadoId: id,
                  equipamento: {
                    nome: chamado?.eq_nome,
                    modelo: chamado?.modelo,
                    patrimonio: chamado?.patrimonio,
                    num_serie: chamado?.num_serie,
                    fabricante: chamado?.fabricante,
                    setor_nome: obterSetorFormatado(chamado)
                  },
                  fornecedor: fornSel || { nome_fantasia: chamado?.fornecedor_nome },
                  motivo: chamado?.motivo_saida_externa || "Manutenção externa especializada",
                  previsao: chamado?.data_previsao_retorno_externa,
                  dataSaida: new Date(chamado?.data_saida_externa || Date.now()).toLocaleDateString("pt-BR")
                });
                setTimeout(() => window.print(), 200);
              }}
              className="px-3.5 py-2 bg-white text-indigo-600 border border-indigo-200 hover:bg-indigo-600 hover:text-white rounded-xl text-xs font-black uppercase transition-all shadow-xs"
            >
              📄 Imprimir Guia
            </button>
            <button
              type="button"
              onClick={() => setModalRetornoExterno(true)}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase transition-all shadow-md shadow-emerald-100"
            >
              🛬 Dar Entrada / Retorno
            </button>
          </div>
        </div>
      )}

      {/* 🔄 PAINEL DE TROCA (APENAS GESTÃO) */}
      {isGestao && exibirPainelTroca && chamado?.equipamento_id && (
        <div className="mb-6 bg-gradient-to-r from-amber-50 to-orange-50 p-6 rounded-3xl border-2 border-amber-200 shadow-sm animate-in fade-in slide-in-from-top-4 duration-200">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-black text-amber-800 uppercase tracking-wider flex items-center gap-2">
              <span>🔄</span> Substituição / Permuta de Equipamento
            </h3>
            <button
              type="button"
              onClick={() => {
                setExibirPainelTroca(false);
                setBuscaPatrimonioReserva("");
              }}
              className="text-amber-800 hover:text-amber-950 font-black text-xs uppercase"
            >
              Fechar ✕
            </button>
          </div>
          <p className="text-xs text-amber-700 mb-4 font-medium leading-relaxed">
            O ativo atual <strong>{chamado.eq_nome} (Pat: {chamado.patrimonio || "S/P"})</strong> passará para{" "}
            <strong className="text-red-600">"Inoperante"</strong>. O reserva assumirá o setor <strong>{obterSetorFormatado(chamado)}</strong> como{" "}
            <strong>"Ativo"</strong>.
          </p>

          <form onSubmit={handleTrocaEquipamento} className="flex gap-3 items-end flex-wrap">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[10px] font-black text-amber-800 uppercase mb-1">Filtrar Ativo Reserva</label>
              <input
                type="text"
                placeholder="Buscar patrimônio ou nome..."
                value={buscaPatrimonioReserva}
                onChange={(e) => setBuscaPatrimonioReserva(e.target.value)}
                className="w-full p-2.5 border-2 border-amber-200 bg-white rounded-xl text-xs font-bold outline-none text-slate-700"
              />
            </div>

            <div className="flex-[2] min-w-[280px]">
              <label className="block text-[10px] font-black text-amber-800 uppercase mb-1">
                Selecione o Reserva Disponível ({equipamentosReservaFiltrados.length})
              </label>
              <select
                disabled={executandoTroca}
                required
                className="w-full p-2.5 border-2 border-amber-200 bg-white rounded-xl text-xs font-bold outline-none text-slate-700"
                value={equipamentoReservaSelecionado}
                onChange={(e) => setEquipamentoReservaSelecionado(e.target.value)}
              >
                <option value="">Selecione o equipamento...</option>
                {equipamentosReservaFiltrados.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    [Pat: {eq.patrimonio || "S/P"}] {eq.nome} ({eq.setor_nome || "Reserva"})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={executandoTroca || !equipamentoReservaSelecionado}
              className="px-6 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all disabled:opacity-50"
            >
              {executandoTroca ? "Trocando..." : "Confirmar Permuta 🔁"}
            </button>
          </form>
        </div>
      )}

      {/* 📦 PAINEL PRINCIPAL */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* COLUNA ESQUERDA */}
        <div className="lg:col-span-5 space-y-6">
          {/* PROBLEMA REPORTADO */}
          <div className="bg-white p-4 sm:p-5 rounded-3xl shadow-sm border border-slate-100 space-y-4">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest border-b pb-2 flex items-center justify-between">
              <span>🚨 Problema Reportado</span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full text-white ${
                  chamado?.prioridade === "Urgente" ? "bg-red-500" : chamado?.prioridade === "Alta" ? "bg-amber-500" : "bg-slate-600"
                }`}
              >
                {chamado?.prioridade || "Média"}
              </span>
            </h3>

            <div className="p-3.5 bg-red-50/60 border border-red-100 rounded-2xl text-xs text-slate-700 font-medium leading-relaxed whitespace-pre-wrap">
              {chamado?.descricao_problema || "Sem detalhes adicionais."}
            </div>

            {chamado?.eq_nome && (
              <div className="p-3 bg-blue-50 border border-blue-100 rounded-2xl space-y-1">
                <span className="text-[10px] font-black text-blue-600 uppercase block">Equipamento Vinculado:</span>
                <p className="text-xs font-black text-slate-800 uppercase">{chamado.eq_nome}</p>
                <div className="text-[10px] text-slate-500 font-bold flex flex-wrap gap-x-3 gap-y-1">
                  <span>PAT: <strong>{chamado.patrimonio || "S/P"}</strong></span>
                  <span>S/N: <strong>{chamado.num_serie || "N/A"}</strong></span>
                  <span>Marca: <strong>{chamado.fabricante || "S/M"}</strong></span>
                </div>
              </div>
            )}

            {listaFotosAbertura.length > 0 && (
              <div>
                <span className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Evidência(s) na Abertura {listaFotosAbertura.length > 1 ? `(${listaFotosAbertura.length})` : ""}:
                </span>
                <div className={`grid gap-2 ${listaFotosAbertura.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
                  {listaFotosAbertura.map((url, idx) => (
                    <img
                      key={`abertura-${idx}`}
                      src={`${BASE_URL}${url}`}
                      className={`w-full object-cover rounded-2xl border border-slate-200 cursor-pointer hover:opacity-80 transition-opacity shadow-sm ${
                        listaFotosAbertura.length === 1 ? "h-36" : "h-24"
                      }`}
                      onClick={() => abrirVisualizadorInterno(`${BASE_URL}${url}`, `Foto de Abertura ${idx + 1} - OS #${id}`, "imagem")}
                      alt={`Foto Abertura ${idx + 1}`}
                      title="Toque para ampliar"
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* CARD DE PEÇAS & SOLICITAÇÃO DIRETA DE COMPRA */}
          <div className="bg-white p-4 sm:p-5 rounded-3xl shadow-sm border border-slate-100 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest">📦 Insumos & Peças</h3>
              <div className="flex items-center gap-2">
                {!isConcluido && (
                  <button
                    type="button"
                    onClick={handleAbrirModalCompra}
                    className="text-[10px] bg-blue-50 hover:bg-blue-600 text-blue-600 hover:text-white px-2.5 py-1 rounded-lg font-black uppercase transition-all flex items-center gap-1 border border-blue-200 active:scale-95"
                    title="Solicitar aquisição de peça sem saldo no estoque para este chamado"
                  >
                    <span>🛒</span> Solicitar Compra
                  </button>
                )}
                <span className="text-xs font-black text-blue-600">Total: R$ {totalPecas.toFixed(2)}</span>
              </div>
            </div>

            {isGestao && !isConcluido && (
              <form onSubmit={handleAdicionarPeca} className="grid grid-cols-12 gap-2 items-center">
                {/* 🔍 CAMPO COM AUTOCOMPLETE INTELIGENTE MULTI-TOKEN */}
                <div className="col-span-8 relative" ref={refContainerInsumo}>
                  <input
                    disabled={isConcluido}
                    type="text"
                    placeholder="Buscar peça (ex: 110v, vela, lamp...)"
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 outline-none focus:border-blue-500 text-slate-700 truncate"
                    value={termoBuscaInsumo}
                    onChange={(e) => {
                      setTermoBuscaInsumo(e.target.value);
                      setPecaSelecionada(""); // Invalida seleção até novo clique
                      setDropdownInsumoAberto(true);
                    }}
                    onFocus={() => setDropdownInsumoAberto(true)}
                  />

                  {dropdownInsumoAberto && (
                    <div className="absolute left-0 top-full mt-1.5 w-full bg-white border border-slate-200 rounded-2xl shadow-xl z-50 max-h-56 overflow-y-auto p-1 animate-in fade-in zoom-in-95 duration-100">
                      {itensEstoqueFiltrados.length === 0 ? (
                        <div className="p-3 text-[11px] text-slate-400 font-bold text-center italic">
                          Nenhum insumo encontrado para "{termoBuscaInsumo}"
                        </div>
                      ) : (
                        itensEstoqueFiltrados.slice(0, 35).map((item) => (
                          <div
                            key={item.id}
                            onClick={() => {
                              setPecaSelecionada(item.id);
                              setTermoBuscaInsumo(item.nome || item.descricao);
                              setDropdownInsumoAberto(false);
                            }}
                            className={`p-2.5 rounded-xl cursor-pointer text-xs flex justify-between items-start gap-2 transition-all ${
                              String(pecaSelecionada) === String(item.id)
                                ? "bg-blue-600 text-white font-black"
                                : "hover:bg-slate-100 text-slate-700 font-bold"
                            }`}
                          >
                            <span className="break-words flex-1 leading-snug">
                              {item.codigo ? `[${item.codigo}] ` : ""}
                              {item.nome || item.descricao}
                            </span>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-md font-mono shrink-0 ${
                                String(pecaSelecionada) === String(item.id)
                                  ? "bg-white/20 text-white"
                                  : "bg-slate-200 text-slate-600"
                              }`}
                            >
                              Saldo: {item.quantidade ?? item.saldo ?? 0}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

                <div className="col-span-2">
                  <input
                    disabled={isConcluido}
                    type="number"
                    min="1"
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-center font-bold text-xs bg-slate-50 outline-none"
                    value={qtdPeca}
                    onChange={(e) => setQtdPeca(Number(e.target.value))}
                  />
                </div>

                <div className="col-span-2">
                  <button
                    disabled={isConcluido || !pecaSelecionada}
                    type="submit"
                    className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black text-xs uppercase shadow-sm transition-all disabled:opacity-50 text-center"
                  >
                    +
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {chamado?.itens_vinculados?.map((p, i) => (
                <div key={i} className="flex justify-between items-center text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-100 hover:bg-slate-100/60 transition-colors">
                  <div className="flex-1 min-w-0 pr-2">
                    <span className="font-bold text-slate-700 block truncate">{p.nome}</span>
                    <span className="text-[10px] text-slate-400 font-bold">
                      {p.quantidade} un. × R$ {Number(p.valor_unitario).toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-bold text-slate-800">
                      R$ {(Number(p.quantidade) * Number(p.valor_unitario)).toFixed(2)}
                    </span>

                    {isGestao && !isConcluido && (
                      <div className="flex items-center gap-1 border-l pl-2 border-slate-200">
                        <button
                          type="button"
                          onClick={() => handleEditarQtdPeca(p.item_id, p.quantidade)}
                          className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded-lg text-[10px] font-black uppercase transition-all active:scale-95"
                          title="Alterar quantidade usada"
                        >
                          ✏️ Qtd
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoverPecaOS(p.item_id, p.nome)}
                          className="p-1 px-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-lg text-[10px] font-black uppercase transition-all active:scale-95"
                          title="Remover e estornar ao estoque"
                        >
                          🗑️
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {(!chamado?.itens_vinculados || chamado.itens_vinculados.length === 0) && (
                <p className="text-[11px] text-slate-400 italic text-center py-2">Nenhuma peça debitada nesta OS.</p>
              )}
            </div>
          </div>

          {/* CARD DE ANEXOS */}
          <div className="bg-white p-4 sm:p-5 rounded-3xl shadow-sm border border-slate-100 space-y-3">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest border-b pb-2">
              📎 Laudos & Arquivos ({listaDocumentos.length})
            </h3>

            <form onSubmit={handleUploadDocumento} className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-2">
              <input
                ref={inputDocumentoRef}
                disabled={isConcluido || enviandoDocumento}
                type="file"
                accept="image/*,application/pdf"
                className="text-xs w-full block file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-[10px] file:font-black file:bg-slate-200 file:text-slate-700 hover:file:bg-slate-300 disabled:opacity-50"
                onChange={(e) => setDocumentoSelecionado(e.target.files[0])}
              />
              <button
                disabled={isConcluido || !documentoSelecionado || enviandoDocumento}
                type="submit"
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-black uppercase transition-all shadow-sm disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {enviandoDocumento ? (
                  <>
                    <span className="animate-spin text-xs">⏳</span> Otimizando & Enviando...
                  </>
                ) : (
                  "+ Anexar Laudo / Foto"
                )}
              </button>
            </form>

            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {listaDocumentos.map((doc) => {
                const isPdf = doc.tipo_mimetype?.includes("pdf") || doc.nome_original?.toLowerCase().endsWith(".pdf");
                return (
                  <div key={doc.id} className="p-2 bg-slate-50 rounded-xl border border-slate-100 flex justify-between items-center text-xs">
                    <span className="font-bold text-slate-700 truncate max-w-[190px]" title={doc.nome_original}>
                      {isPdf ? "📄" : "📷"} {doc.nome_original}
                    </span>
                    <button
                      type="button"
                      onClick={() => abrirVisualizadorInterno(`${BASE_URL}${doc.url_arquivo}`, doc.nome_original, isPdf ? "pdf" : "imagem")}
                      className="text-blue-600 font-black text-[10px] uppercase bg-white px-2.5 py-1.5 rounded-lg shadow-sm border border-slate-100 active:scale-95 transition-all"
                    >
                      Ver ↗
                    </button>
                  </div>
                );
              })}
              {listaDocumentos.length === 0 && <p className="text-[10px] text-slate-400 italic text-center py-1">Nenhum laudo anexado.</p>}
            </div>
          </div>
        </div>

        {/* COLUNA DIREITA */}
        <div className="lg:col-span-7 space-y-6">
          <form onSubmit={handleSalvarAtendimento} className="bg-white p-4 sm:p-6 rounded-3xl shadow-sm border border-slate-100 space-y-5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b pb-2 gap-1">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest">📝 Diagnóstico & Parecer Técnico</h3>
                {temRascunhoRecuperado && (
                  <span className="text-[9px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                    💾 Rascunho Restaurado
                    <button type="button" onClick={descartarRascunho} className="ml-1 text-red-500 hover:text-red-700 font-black" title="Descartar rascunho">
                      ✕
                    </button>
                  </span>
                )}
              </div>
              <div className="text-xs font-black text-slate-700">
                Custo Total OS: <strong className="text-emerald-600">R$ {custoTotalOS.toFixed(2)}</strong>
              </div>
            </div>

            {isConcluido && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold p-3 rounded-2xl">
                🔒 Chamado concluído. Formulário em modo de somente leitura.
              </div>
            )}

            {/* SELETOR INTERNO / EXTERNO */}
            <div className="flex bg-slate-100 p-1 rounded-2xl">
              <button
                type="button"
                disabled={isConcluido}
                className={`flex-1 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                  tipoAtendimento === "Interno" ? "bg-white text-blue-600 shadow-sm" : "text-slate-400"
                }`}
                onClick={() => setTipoAtendimento("Interno")}
              >
                Equipe Interna
              </button>
              <button
                type="button"
                disabled={isConcluido}
                className={`flex-1 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                  tipoAtendimento === "Externo" ? "bg-white text-red-500 shadow-sm" : "text-slate-400"
                }`}
                onClick={() => setTipoAtendimento("Externo")}
              >
                Fornecedor Terceirizado
              </button>
            </div>

            {tipoAtendimento === "Externo" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 rounded-2xl border border-slate-200 animate-in fade-in duration-150">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Empresa Prestadora</label>
                  <select
                    disabled={isConcluido}
                    className="w-full p-2.5 border-2 border-slate-100 bg-white rounded-xl text-xs font-bold outline-none"
                    value={fornecedorId}
                    onChange={(e) => setFornecedorId(e.target.value)}
                  >
                    <option value="">
                      {chamado?.empresa_terceirizada ? `Prestador Aprovado: ${chamado.empresa_terceirizada}` : "Selecione o fornecedor..."}
                    </option>
                    {fornecedores.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nome_fantasia}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">NF-e & Custo do Serviço</label>
                  <div className="flex gap-2">
                    <input
                      disabled={isConcluido}
                      type="text"
                      placeholder="Nº NF"
                      className="w-1/2 p-2.5 border-2 border-slate-100 bg-white rounded-xl text-xs outline-none"
                      value={nfReferencia}
                      onChange={(e) => setNfReferencia(e.target.value)}
                    />
                    <input
                      disabled={isConcluido}
                      type="number"
                      step="0.01"
                      placeholder="R$ Serviço"
                      className="w-1/2 p-2.5 border-2 border-slate-100 bg-white rounded-xl text-xs font-mono font-bold text-emerald-600 outline-none"
                      value={custoServico}
                      onChange={(e) => setCustoServico(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STATUS E TÉCNICO */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Status Operacional</label>
                <select
                  disabled={isConcluido}
                  className="w-full p-2.5 border-2 border-slate-100 bg-slate-50 rounded-xl text-xs font-bold outline-none focus:border-blue-500"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="Aberto">🔴 Aberto</option>
                  <option value="Em Atendimento">🟡 Em Atendimento</option>
                  <option value="Aguardando Externa">🚚 Aguardando Externa</option>
                  <option value="Concluído">🟢 Concluído</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">
                  {tipoAtendimento === "Externo" ? "Técnico Interno Acompanhante" : "Técnico Designado"}
                </label>
                <select
                  disabled={isConcluido}
                  required={tipoAtendimento === "Interno"}
                  className="w-full p-2.5 border-2 border-slate-100 bg-slate-50 rounded-xl text-xs font-bold outline-none focus:border-blue-500"
                  value={String(tecnicoId || "")}
                  onChange={(e) => setTecnicoId(e.target.value)}
                >
                  <option value="">Selecione o técnico...</option>
                  {tecnicos.map((t) => (
                    <option key={t.id} value={String(t.id)}>
                      {t.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 📍 SELETOR DINÂMICO DE SETOR RESERVA (QUANDO CONCLUIR CHAMADO COM ATIVO EM MANUTENÇÃO EXTERNA) */}
            {status === "Concluído" && isEmExterna && chamado?.equipamento_id && !isConcluido && (
              <div className="bg-amber-50/80 border-2 border-amber-200 p-3.5 rounded-2xl animate-in fade-in duration-150 space-y-1">
                <label className="text-[10px] font-black text-amber-800 uppercase block">
                  📦 Local de Armazenamento / Estoque Reserva do Ativo
                </label>
                <select
                  className="w-full p-2.5 border-2 border-amber-200 bg-white rounded-xl text-xs font-bold outline-none text-slate-800 focus:border-amber-500"
                  value={setorDestinoReservaId}
                  onChange={(e) => setSetorDestinoReservaId(e.target.value)}
                >
                  <option value="">Manter setor atual do ativo...</option>
                  {setores
                    .filter((s) => (s.nome || "").toUpperCase().includes("ESTOQUE RESERVA"))
                    .map((s) => {
                      const nomeLimpo = (s.nome || "").trim();
                      const ehPaiAgrupador = nomeLimpo.toUpperCase().endsWith("ESTOQUE RESERVA");

                      return (
                        <option
                          key={s.id}
                          value={ehPaiAgrupador ? "" : s.id}
                          disabled={ehPaiAgrupador}
                          className={ehPaiAgrupador ? "font-black text-slate-400 bg-slate-100" : "font-bold text-slate-800"}
                        >
                          {ehPaiAgrupador ? `📁 ${s.nome} (Selecione um subsetor)` : `↳ ${s.nome}`}
                        </option>
                      );
                    })}
                </select>
                <span className="text-[9px] text-amber-600 font-bold block">
                  O ativo voltará da assistência técnica como "Reserva" e será alocado no estoque selecionado.
                </span>
              </div>
            )}

            {/* 🏥 CHECKBOX DE DESBLOQUEIO DE LEITO/SALA ASSISTENCIAL */}
            {ehImpactoCritico && !isConcluido && (
              <div className="bg-red-50 border-2 border-red-200 p-3.5 rounded-2xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xl">🏥</span>
                  <div>
                    <label className="text-xs font-black text-red-900 uppercase block cursor-pointer select-none">
                      Liberar e Desbloquear Leito / Sala Cirúrgica
                    </label>
                    <span className="text-[10px] text-red-600 font-semibold block">
                      Ao salvar com esta opção marcada, o leito/sala é oficialmente liberado para a assistência no plantão.
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={liberarLeitoAssistencial}
                  onChange={(e) => setLiberarLeitoAssistencial(e.target.checked)}
                  className="w-5 h-5 rounded text-red-600 focus:ring-0 cursor-pointer shrink-0"
                />
              </div>
            )}

            {/* TEXTOS RÁPIDOS */}
            <div>
              <label className="text-[10px] font-black text-slate-400 uppercase mb-1.5 block tracking-wider">Inserções Rápidas (1 clique):</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button type="button" disabled={isConcluido} onClick={() => injetarTextoRapido("Realizada limpeza técnica e testes.")} className="p-2 border border-slate-200 hover:bg-slate-100 rounded-xl text-[10px] font-bold text-left bg-slate-50 transition-colors">💧 Limpeza e Testes</button>
                <button type="button" disabled={isConcluido} onClick={() => injetarTextoRapido("Substituição de componente avariado.")} className="p-2 border border-slate-200 hover:bg-slate-100 rounded-xl text-[10px] font-bold text-left bg-slate-50 transition-colors">🔄 Troca de Peça</button>
                <button type="button" disabled={isConcluido} onClick={() => injetarTextoRapido("Equipamento testado e liberado para o setor.")} className="p-2 border border-slate-200 hover:bg-slate-100 rounded-xl text-[10px] font-bold text-left bg-slate-50 transition-colors">✅ Testado e Ok</button>
                <button type="button" disabled={isConcluido} onClick={() => injetarTextoRapido("Ajuste de configuração e calibração.")} className="p-2 border border-slate-200 hover:bg-slate-100 rounded-xl text-[10px] font-bold text-left bg-slate-50 transition-colors">⚙️ Calibração</button>
                <button type="button" disabled={isConcluido} onClick={() => injetarTextoRapido("Aguardando chegada de peças.")} className="p-2 border border-slate-200 hover:bg-slate-100 rounded-xl text-[10px] font-bold text-left bg-slate-50 transition-colors">⏳ Aguardando Peças</button>
                <button type="button" disabled={isConcluido} onClick={() => injetarTextoRapido("Nenhum defeito constatado no local.")} className="p-2 border border-slate-200 hover:bg-slate-100 rounded-xl text-[10px] font-bold text-left bg-slate-50 transition-colors">❓ Sem defeito</button>
              </div>
            </div>

            {/* RELATÓRIO DO SERVIÇO (COM SUPORTE A CTRL + V DE PRINTS) */}
            <div className="space-y-2">
              <div className="flex flex-wrap justify-between items-center gap-1">
                <label className="text-[10px] font-black text-slate-400 uppercase block">
                  Relatório Descritivo do Serviço Executado
                </label>
                {!isConcluido && (
                  <span className="text-[9px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                    💡 Dica: cole prints com Ctrl+V aqui dentro
                  </span>
                )}
              </div>
              <textarea
                disabled={isConcluido}
                required
                rows={5}
                className="w-full p-3.5 border-2 border-slate-100 rounded-2xl outline-none focus:border-blue-500 font-medium text-xs text-slate-700 resize-none transition-all bg-slate-50"
                placeholder="Descreva detalhadamente o que foi realizado nesta visita... (Você também pode colar prints com Ctrl+V)"
                value={descricaoSolucao}
                onChange={(e) => setDescricaoSolucao(e.target.value)}
                onPaste={handleColarPrint}
              />

              {printsHistorico.length > 0 && (
                <div className="bg-blue-50/60 p-2.5 rounded-2xl border border-blue-200/70 space-y-1.5">
                  <span className="text-[10px] font-black text-blue-700 uppercase block">
                    Prints / Imagens colados neste andamento ({printsHistorico.length})
                  </span>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {printsHistorico.map((print, idx) => (
                      <div key={idx} className="relative">
                        <img
                          src={URL.createObjectURL(print)}
                          alt={`Print ${idx + 1}`}
                          className="w-full h-16 rounded-xl object-cover border border-blue-200 shadow-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setPrintsHistorico((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute -top-1.5 -right-1.5 bg-rose-600 hover:bg-rose-700 text-white w-5 h-5 rounded-full text-[10px] font-black shadow flex items-center justify-center"
                          title="Remover print"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 📷 EVIDÊNCIAS DE CONCLUSÃO (MÚLTIPLAS FOTOS) */}
            {!isConcluido && (
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 space-y-2">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  📷 Evidência Fotográfica do Atendimento / Conclusão (Foto do "Depois")
                  {fotosConclusao.length > 0 && ` (${fotosConclusao.length})`}
                </label>

                <input
                  ref={fileInputGaleriaRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files || []);
                    if (files.length === 0) return;
                    const comprimidas = await Promise.all(files.map((f) => comprimirImagemSeNecessario(f)));
                    setFotosConclusao((prev) => [...prev, ...comprimidas]);
                    e.target.value = "";
                  }}
                />

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={abrirCameraEmbutida}
                    className="flex-[2] p-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black uppercase shadow-sm active:scale-95 transition-all flex items-center justify-center gap-1.5"
                  >
                    <span>📸</span> {fotosConclusao.length > 0 ? "Tirar Outra Foto (Câmera)" : "Tirar Foto com a Câmera"}
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputGaleriaRef.current?.click()}
                    className="flex-1 p-2.5 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-black uppercase text-slate-700 shadow-xs active:scale-95 transition-all flex items-center justify-center gap-1.5"
                    title="Carregar foto(s) salva(s) nos arquivos"
                  >
                    <span>📁</span> Galeria
                  </button>
                </div>

                {fotosConclusao.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                    {fotosConclusao.map((foto, idx) => (
                      <div key={idx} className="relative">
                        <img
                          src={URL.createObjectURL(foto)}
                          alt={`Conclusão ${idx + 1}`}
                          className="w-full h-16 rounded-xl object-cover border border-emerald-200 shadow-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setFotosConclusao((prev) => prev.filter((_, i) => i !== idx))}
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
            )}

            {!isConcluido && (
              <button
                type="submit"
                className="w-full py-3.5 bg-green-600 hover:bg-green-700 text-white font-black text-xs uppercase tracking-widest rounded-2xl shadow-lg shadow-green-100 transition-all active:scale-[0.98]"
              >
                💾 Salvar Atualização Técnica
              </button>
            )}
          </form>

          {/* HISTÓRICO DE ATIVIDADES */}
          <div className="bg-white p-4 sm:p-6 rounded-3xl shadow-sm border border-slate-100 space-y-3">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest border-b pb-2">🕒 Histórico de Atividades Desta OS</h3>
            <div className="overflow-y-auto max-h-56 pr-1 space-y-3">
              {chamado?.historico?.map((h, i) => (
                <div key={i} className="flex gap-3 text-xs">
                  <div
                    className={`w-2 rounded-full shrink-0 mt-1 ${
                      h.texto_historico?.includes("LEITO/SALA LIBERADO")
                        ? "bg-emerald-500 ring-2 ring-emerald-300"
                        : h.texto_historico?.includes("PEÇA DISPONÍVEL")
                        ? "bg-emerald-500 animate-pulse"
                        : h.texto_historico?.includes("COMPRA SOLICITADA")
                        ? "bg-blue-600"
                        : h.tecnico_nome?.includes("Terceirizado") || h.texto_historico?.includes("MANUTENÇÃO EXTERNA")
                        ? "bg-indigo-600"
                        : "bg-slate-400"
                    }`}
                  ></div>
                  <div className="flex-1 bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <div className="flex flex-wrap justify-between items-center gap-1 mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-800 font-black text-[11px] uppercase">🛠️ {h.tecnico_nome || "Atendimento"}</span>
                        {h.registrado_por_nome && (
                          <span className="text-[10px] text-slate-400 font-semibold lowercase">
                            (lançado por <strong className="text-slate-600">{h.registrado_por_nome}</strong>)
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 font-bold">{new Date(h.data_registro).toLocaleString("pt-BR")}</span>
                    </div>

                    <p className="text-slate-600 font-medium whitespace-pre-wrap leading-relaxed">{h.texto_historico}</p>

                    {Array.isArray(h.fotos) && h.fotos.length > 0 && (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-2">
                        {h.fotos.map((urlFoto, idxFoto) => (
                          <img
                            key={`hist-foto-${i}-${idxFoto}`}
                            src={`${BASE_URL}${urlFoto}`}
                            alt={`Print andamento ${idxFoto + 1}`}
                            className="w-full h-16 rounded-lg object-cover border border-slate-200 cursor-pointer hover:opacity-80 transition-opacity shadow-xs"
                            onClick={() =>
                              abrirVisualizadorInterno(`${BASE_URL}${urlFoto}`, `Print do Histórico - OS #${id}`, "imagem")
                            }
                            title="Toque para ampliar"
                          />
                        ))}
                      </div>
                    )}

                    {h.url_anexo &&
                      (() => {
                        const isPdf = h.url_anexo.toLowerCase().endsWith(".pdf");
                        return (
                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={() => abrirVisualizadorInterno(`${BASE_URL}${h.url_anexo}`, `Laudo Técnico - OS #${id}`, isPdf ? "pdf" : "imagem")}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 hover:underline uppercase bg-indigo-50 px-2.5 py-1.5 rounded-lg border border-indigo-100 active:scale-95 transition-all"
                            >
                              {isPdf ? "📄" : "📷"} Visualizar Laudo do Fornecedor
                            </button>
                          </div>
                        );
                      })()}

                    {h.texto_historico?.includes("ENVIADO PARA MANUTENÇÃO EXTERNA") && (
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => handleReimprimirGuiaHistorico(h.data_registro)}
                          className="inline-flex items-center gap-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 uppercase bg-white px-2.5 py-1 rounded-lg border border-slate-200 transition-colors shadow-xs"
                        >
                          <span>🖨️</span> Reimprimir Guia de Remessa
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {(!chamado?.historico || chamado.historico.length === 0) && (
                <p className="text-xs font-bold text-slate-400 italic text-center py-2">Nenhum evento registrado.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 📷 MODAL COM A CÂMERA INTEGRADA DIRETO NO NAVEGADOR */}
      {modalCameraAberta && (
        <div className="fixed inset-0 bg-slate-950/95 z-[120] flex flex-col justify-between p-4 animate-in fade-in duration-150">
          <div className="flex justify-between items-center text-white pb-2 border-b border-slate-800">
            <span className="text-xs font-black uppercase tracking-wider flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping"></span>
              Captura de Evidência Técnica (OS #{id})
            </span>
            <button
              type="button"
              onClick={fecharCameraEmbutida}
              className="p-2 text-slate-400 hover:text-white text-base font-black uppercase"
            >
              ✕ Cancelar
            </button>
          </div>

          <div className="relative flex-1 flex items-center justify-center my-3 rounded-2xl overflow-hidden bg-black border border-slate-800">
            {carregandoCamera && (
              <div className="text-slate-400 text-xs font-bold uppercase animate-pulse">
                Iniciando sensor da câmera...
              </div>
            )}
            <video
              ref={videoRef}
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
              className="px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-black uppercase transition-all"
            >
              Voltar
            </button>

            <button
              type="button"
              onClick={capturarFotoPeloVideo}
              disabled={carregandoCamera}
              className="w-20 h-20 bg-white rounded-full border-4 border-emerald-500 flex items-center justify-center shadow-xl active:scale-90 transition-all text-2xl disabled:opacity-50"
              title="Disparar foto"
            >
              📸
            </button>

            <div className="w-16"></div>
          </div>
        </div>
      )}

      {/* 🛒 MODAL: SOLICITAR COMPRA */}
      {modalSolicitarCompra && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-150">
            <div className="bg-blue-600 p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center">
              <span>🛒 Solicitar Aquisição de Peça para OS #{id}</span>
              <button type="button" onClick={() => setModalSolicitarCompra(false)} className="text-lg">✕</button>
            </div>

            <form onSubmit={handleEnviarSolicitacaoCompra} className="p-6 space-y-4 text-xs">
              <div className="p-3 bg-blue-50 border border-blue-100 rounded-2xl">
                <span className="text-[10px] font-black uppercase tracking-wider text-blue-600 block">Vínculo Automático da OS:</span>
                <p className="text-xs font-black text-slate-800 uppercase mt-0.5">
                  Setor: {obterSetorFormatado(chamado)} • Ativo: {chamado?.eq_nome || "Sem ativo específico"}
                </p>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Vincular Insumo do Estoque (Opcional - Se já cadastrado)
                </label>
                <select
                  value={compraForm.insumo_id}
                  onChange={(e) => {
                    const selId = e.target.value;
                    const itemEnc = itensEstoque.find((it) => String(it.id) === String(selId));
                    setCompraForm({
                      ...compraForm,
                      insumo_id: selId,
                      descricao: itemEnc ? itemEnc.nome : compraForm.descricao,
                      valor_estimado: itemEnc ? Number(itemEnc.valor_unitario || 0) : compraForm.valor_estimado
                    });
                  }}
                  className="w-full p-2.5 border-2 border-slate-100 bg-slate-50 rounded-xl text-xs font-bold outline-none text-slate-800 focus:border-blue-500"
                >
                  <option value="">Peça Avulsa / Digitar Manualmente</option>
                  {itensEstoque.map((it) => (
                    <option key={it.id} value={it.id}>
                      📦 {it.nome} (Saldo atual: {it.quantidade})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Descrição da Peça / Especificação Técnica *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Atuador linear 24V para Cama Fowler Hospitalar..."
                  value={compraForm.descricao}
                  onChange={(e) => setCompraForm({ ...compraForm, descricao: e.target.value })}
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-white text-slate-800 outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Quantidade *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={compraForm.quantidade}
                    onChange={(e) => setCompraForm({ ...compraForm, quantidade: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold text-center bg-white text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Valor Unit. Est. (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={compraForm.valor_estimado}
                    onChange={(e) => setCompraForm({ ...compraForm, valor_estimado: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-mono font-bold bg-white text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Urgência</label>
                  <select
                    value={compraForm.urgencia}
                    onChange={(e) => setCompraForm({ ...compraForm, urgencia: e.target.value })}
                    className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-white text-slate-800 outline-none focus:border-blue-500"
                  >
                    <option value="Baixa">Baixa</option>
                    <option value="Média">Média</option>
                    <option value="Alta">Alta</option>
                    <option value="Crítica">Crítica</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Fornecedor Sugerido / Link / Loja (Opcional)
                </label>
                <select
                  value={compraForm.fornecedor_id}
                  onChange={(e) => setCompraForm({ ...compraForm, fornecedor_id: e.target.value })}
                  className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold bg-slate-50 text-slate-800 outline-none focus:border-blue-500"
                >
                  <option value="">A definir / Compras cotar</option>
                  {fornecedores.map((f) => (
                    <option key={f.id} value={f.id}>
                      🚚 {f.nome_fantasia}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Justificativa da Solicitação *</label>
                <textarea
                  required
                  rows={3}
                  value={compraForm.motivo}
                  onChange={(e) => setCompraForm({ ...compraForm, motivo: e.target.value })}
                  placeholder="Justifique a necessidade da compra para o setor ou ativo..."
                  className="w-full p-3 border-2 border-slate-100 rounded-xl text-xs font-medium bg-slate-50 outline-none focus:border-blue-500 text-slate-800 resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalSolicitarCompra(false)}
                  className="flex-1 py-3 bg-slate-100 text-slate-500 rounded-xl font-black uppercase text-[11px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviandoCompra}
                  className="flex-[2] py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black uppercase text-[11px] shadow-lg shadow-blue-100 disabled:opacity-50"
                >
                  {enviandoCompra ? "Gerando..." : "Confirmar Solicitação de Compra 🛒"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 📱 VISUALIZADOR INTERNO */}
      {visualizadorAnexo && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md flex flex-col z-[100] animate-in fade-in duration-150">
          <div className="bg-slate-900 border-b border-slate-800 p-3.5 flex justify-between items-center text-white shrink-0">
            <button
              onClick={fecharVisualizadorInterno}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-black text-xs uppercase flex items-center gap-1.5 active:scale-95 transition-all shadow-sm"
            >
              <span>←</span> Voltar ao Atendimento
            </button>
            <span className="text-xs font-black uppercase truncate max-w-[200px] text-slate-300">
              {visualizadorAnexo.titulo}
            </span>
            <button onClick={fecharVisualizadorInterno} className="text-xl text-slate-400 hover:text-white px-2">
              ✕
            </button>
          </div>

          <div className="flex-1 overflow-auto flex items-center justify-center p-2 sm:p-4">
            {visualizadorAnexo.tipo === "imagem" ? (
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

      {/* 🚚 MODAL: SAÍDA EXTERNA */}
      {modalSaidaExterna && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-150">
            <div className="bg-indigo-600 p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center">
              <span>🚚 Enviar Equipamento para Assistência Externa</span>
              <button onClick={() => setModalSaidaExterna(false)}>✕</button>
            </div>

            <form onSubmit={handleConfirmarSaidaExterna} className="p-6 space-y-4 text-xs">
              <div className="p-3 bg-indigo-50 rounded-2xl border border-indigo-100">
                <span className="text-[10px] font-black text-indigo-700 uppercase block">Ativo a ser despachado:</span>
                <p className="text-sm font-black text-slate-800 uppercase">{chamado?.eq_nome}</p>
                <p className="text-[11px] text-slate-500 font-medium">
                  Patrimônio: <strong>{chamado?.patrimonio || "S/P"}</strong> | S/N: {chamado?.num_serie || "N/A"}
                </p>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Fornecedor / Assistência Técnica Homologada *
                </label>
                <select
                  required
                  value={fornecedorSaidaId}
                  onChange={(e) => setFornecedorSaidaId(e.target.value)}
                  className="w-full p-3 border-2 border-slate-100 rounded-xl font-bold bg-slate-50 outline-none focus:border-indigo-500 text-slate-800"
                >
                  <option value="">Selecione a empresa prestadora...</option>
                  {fornecedores.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome_fantasia} {f.cnpj ? `(CNPJ: ${f.cnpj})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Previsão Estimada de Retorno (Opcional)
                </label>
                <input
                  type="date"
                  value={previsaoRetorno}
                  onChange={(e) => setPrevisaoRetorno(e.target.value)}
                  className="w-full p-3 border-2 border-slate-100 rounded-xl font-bold bg-slate-50 outline-none focus:border-indigo-500 text-slate-800"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Defeito Reclamado / Peças e Acessórios Enviados *
                </label>
                <textarea
                  required
                  rows={3}
                  value={motivoSaida}
                  onChange={(e) => setMotivoSaida(e.target.value)}
                  placeholder="Ex: Placa de fonte em curto. Acompanha cabo de força e sensor original..."
                  className="w-full p-3 border-2 border-slate-100 rounded-xl font-medium bg-slate-50 outline-none focus:border-indigo-500 text-slate-800 resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalSaidaExterna(false)}
                  className="flex-1 py-3 bg-slate-100 text-slate-500 rounded-xl font-black uppercase text-[11px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviandoSaida}
                  className="flex-[2] py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-black uppercase text-[11px] shadow-lg shadow-indigo-100"
                >
                  {enviandoSaida ? "Despachando..." : "Confirmar Envio & Gerar Guia"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 🛬 MODAL: RETORNO EXTERNO COM DESTINO DE ESTOQUE RESERVA */}
      {modalRetornoExterno && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-150">
            <div className="bg-emerald-600 p-5 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center">
              <span>🛬 Registrar Retorno de Manutenção Externa</span>
              <button onClick={() => setModalRetornoExterno(false)}>✕</button>
            </div>

            <form onSubmit={handleConfirmarRetornoExterno} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Nº Nota Fiscal / Recibo</label>
                  <input
                    type="text"
                    placeholder="Ex: NF-e 4589"
                    value={nfRetorno}
                    onChange={(e) => setNfRetorno(e.target.value)}
                    className="w-full p-3 border-2 border-slate-100 rounded-xl font-bold bg-slate-50 outline-none focus:border-emerald-500 text-slate-800"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Custo do Reparo (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={custoRetorno}
                    onChange={(e) => setCustoRetorno(e.target.value)}
                    className="w-full p-3 border-2 border-slate-100 rounded-xl font-mono font-bold bg-slate-50 outline-none focus:border-emerald-500 text-slate-800"
                  />
                </div>
              </div>

              {/* 📍 SELEÇÃO DINÂMICA DO ESTOQUE RESERVA DE DESTINO */}
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Setor de Armazenamento / Estoque Reserva de Destino *
                </label>
                <select
                  value={setorDestinoReservaId}
                  onChange={(e) => setSetorDestinoReservaId(e.target.value)}
                  className="w-full p-3 border-2 border-slate-100 rounded-xl font-bold bg-slate-50 outline-none focus:border-emerald-500 text-slate-800"
                >
                  <option value="">Selecione o estoque reserva...</option>
                  {setores
                    .filter((s) => (s.nome || "").toUpperCase().includes("ESTOQUE RESERVA"))
                    .map((s) => {
                      const nomeLimpo = (s.nome || "").trim();
                      const ehPaiAgrupador = nomeLimpo.toUpperCase().endsWith("ESTOQUE RESERVA");

                      return (
                        <option
                          key={s.id}
                          value={ehPaiAgrupador ? "" : s.id}
                          disabled={ehPaiAgrupador}
                          className={ehPaiAgrupador ? "font-black text-slate-400 bg-slate-100" : "font-bold text-slate-800"}
                        >
                          {ehPaiAgrupador ? `📁 ${s.nome} (Selecione um subsetor)` : `↳ ${s.nome}`}
                        </option>
                      );
                    })}
                </select>
                <span className="text-[9px] text-slate-400 font-bold block mt-1">
                  O ativo voltará com status "Reserva", disponível para trocas e alocado no setor escolhido acima.
                </span>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Anexar Laudo Técnico da Assistência (PDF ou Foto)
                </label>
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  onChange={(e) => setArquivoLaudo(e.target.files[0])}
                  className="w-full p-2 border-2 border-dashed border-slate-200 rounded-xl text-slate-500 bg-slate-50"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                  Parecer dos Testes de Recebimento Interno
                </label>
                <textarea
                  rows={3}
                  value={observacaoRetorno}
                  onChange={(e) => setObservacaoRetorno(e.target.value)}
                  placeholder="Descreva o serviço executado pelo fornecedor e a validação do teste funcional interno..."
                  className="w-full p-3 border-2 border-slate-100 rounded-xl font-medium bg-slate-50 outline-none focus:border-emerald-500 text-slate-800 resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalRetornoExterno(false)}
                  className="flex-1 py-3 bg-slate-100 text-slate-500 rounded-xl font-black uppercase text-[11px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviandoRetorno}
                  className="flex-[2] py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black uppercase text-[11px] shadow-lg shadow-emerald-100"
                >
                  {enviandoRetorno ? "Reativando..." : "Confirmar Retorno & Salvar Reserva"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 🖨️ GUIA DE REMESSA CONTAINER */}
      {guiaImpressao && (
        <div id="guia-os-impressao" className="hidden print:flex flex-col justify-between h-[96vh] font-sans text-slate-900 bg-white p-2 box-border">
          <div>
            <div className="border-b-2 border-slate-900 pb-2 mb-3 flex justify-between items-center">
              <div>
                <h1 className="text-sm font-black uppercase">CLÍNICA MATERNO INFANTIL DOMINGOS LOURENÇO</h1>
                <p className="text-[10px] font-bold text-slate-600 uppercase">Engenharia Clínica & Gestão Hospitalar — Guia de Remessa de Ativo</p>
              </div>
              <div className="text-right">
                <span className="text-xs font-mono font-black border border-slate-900 px-2 py-0.5 rounded inline-block">
                  GUIA OS #{guiaImpressao.chamadoId} / {new Date().getFullYear()}
                </span>
                <p className="text-[9px] font-bold text-slate-500 mt-0.5">Emissão: {guiaImpressao.dataSaida}</p>
              </div>
            </div>

            <div className="space-y-2 text-[11px]">
              <div className="border border-slate-300 p-2.5 rounded-xl bg-slate-50/50">
                <h3 className="font-black uppercase text-[10px] mb-1 text-slate-800">1. Identificação do Ativo Hospitalar</h3>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                  <div><strong>Equipamento:</strong> {guiaImpressao.equipamento?.nome}</div>
                  <div><strong>Fabricante:</strong> {guiaImpressao.equipamento?.fabricante || "---"}</div>
                  <div><strong>Modelo:</strong> {guiaImpressao.equipamento?.modelo || "---"}</div>
                  <div><strong>Patrimônio:</strong> {guiaImpressao.equipamento?.patrimonio || "S/P"}</div>
                  <div><strong>Nº de Série:</strong> {guiaImpressao.equipamento?.num_serie || "N/A"}</div>
                  <div><strong>Setor de Origem:</strong> {guiaImpressao.equipamento?.setor_nome || "Geral"}</div>
                </div>
              </div>

              <div className="border border-slate-300 p-2.5 rounded-xl bg-slate-50/50">
                <h3 className="font-black uppercase text-[10px] mb-1 text-slate-800">2. Destino / Assistência Técnica</h3>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                  <div><strong>Empresa:</strong> {guiaImpressao.fornecedor?.nome_fantasia || "Terceirizado"}</div>
                  <div><strong>CNPJ:</strong> {guiaImpressao.fornecedor?.cnpj || "Não informado"}</div>
                  <div><strong>Contato:</strong> {guiaImpressao.fornecedor?.telefone || "---"}</div>
                  <div><strong>Previsão de Retorno:</strong> {guiaImpressao.previsao ? new Date(guiaImpressao.previsao).toLocaleDateString("pt-BR") : "A definir"}</div>
                </div>
              </div>

              <div className="border border-slate-300 p-2.5 rounded-xl bg-slate-50/50">
                <h3 className="font-black uppercase text-[10px] mb-0.5 text-slate-800">3. Condições de Envio & Defeito Diagnosticado</h3>
                <p className="font-medium text-slate-800 leading-snug">{guiaImpressao.motivo}</p>
              </div>
            </div>

            <p className="text-[8px] text-slate-500 mt-2.5 italic">
              Declaramos para os devidos fins que o equipamento acima especificado foi retirado sob responsabilidade técnica para conserto ou orçamento externo.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 text-center pb-2 text-[10px]">
            <div>
              <p className="border-t border-slate-800 pt-1 font-bold">_______________________</p>
              <p className="text-[8px] text-slate-500 uppercase font-bold">Engenharia Clínica / Liberação</p>
            </div>
            <div>
              <p className="border-t border-slate-800 pt-1 font-bold">_______________________</p>
              <p className="text-[8px] text-slate-500 uppercase font-bold">Portador / Transportador</p>
            </div>
            <div>
              <p className="border-t border-slate-800 pt-1 font-bold">_______________________</p>
              <p className="text-[8px] text-slate-500 uppercase font-bold">Recebedor (Fornecedor)</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default TratarChamado;