import { useEffect, useState, useCallback } from 'react';

const RelatorioFiscalCompleto = () => {
  const hoje = new Date().toISOString().split('T')[0];
  const primeiroDiaMes = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];

  const [setores, setSetores] = useState([]);
  const [fornecedores, setFornecedores] = useState([]);
  const [formasPagamento, setFormasPagamento] = useState([]);

  const [dataInicio, setDataInicio] = useState(primeiroDiaMes);
  const [dataFim, setDataFim] = useState(hoje);
  const [statusFiscal, setStatusFiscal] = useState('fechadas'); // 'todos' | 'fechadas' | 'pendentes' | 'atrasadas'
  const [setorId, setSetorId] = useState('todos');
  const [fornecedorId, setFornecedorId] = useState('todos');
  const [formaPagamentoId, setFormaPagamentoId] = useState('todos');
  const [tipoPagamento, setTipoPagamento] = useState('todos');

  const [dados, setDados] = useState(null);
  const [loading, setLoading] = useState(false);
  const [exportando, setExportando] = useState(false);

  const API_URL = '/api';

  const obterNivelUsuario = () => {
    try {
      const userLogado = localStorage.getItem('user');
      return userLogado ? JSON.parse(userLogado).nivel : '';
    } catch {
      return '';
    }
  };

  useEffect(() => {
    const headers = { 'x-usuario-nivel': obterNivelUsuario() };
    Promise.all([
      fetch(`${API_URL}/setores`, { headers }).then(r => r.json()),
      fetch(`${API_URL}/fornecedores`, { headers }).then(r => r.json()),
      fetch(`${API_URL}/formas-pagamento?todos=1`, { headers }).then(r => r.json())
    ])
      .then(([sData, fData, fpData]) => {
        setSetores(Array.isArray(sData) ? sData : []);
        setFornecedores(Array.isArray(fData) ? fData : []);
        setFormasPagamento(Array.isArray(fpData) ? fpData : []);
      })
      .catch(err => console.error('Erro ao carregar filtros:', err));
  }, []);

  const gerarRelatorio = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        data_inicio: dataInicio,
        data_fim: dataFim,
        status_fiscal: statusFiscal,
        setor_id: setorId,
        fornecedor_id: fornecedorId,
        forma_pagamento_id: formaPagamentoId,
        tipo_pagamento: tipoPagamento
      });

      const res = await fetch(`${API_URL}/relatorios/fiscal-completo?${params.toString()}`, {
        headers: {
          'Content-Type': 'application/json',
          'x-usuario-nivel': obterNivelUsuario()
        }
      });

      if (!res.ok) throw new Error('Falha ao gerar relatório fiscal.');
      const json = await res.json();
      setDados(json);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [dataInicio, dataFim, statusFiscal, setorId, fornecedorId, formaPagamentoId, tipoPagamento]);

  useEffect(() => {
    gerarRelatorio();
  }, [gerarRelatorio]);

  const handleExportarExcel = async () => {
    setExportando(true);
    try {
      const params = new URLSearchParams({
        data_inicio: dataInicio,
        data_fim: dataFim,
        status_fiscal: statusFiscal,
        setor_id: setorId,
        fornecedor_id: fornecedorId,
        forma_pagamento_id: formaPagamentoId,
        tipo_pagamento: tipoPagamento
      });

      const res = await fetch(`${API_URL}/relatorios/exportar/fiscal-completo?${params.toString()}`, {
        headers: { 'x-usuario-nivel': obterNivelUsuario() }
      });

      if (!res.ok) throw new Error('Erro ao exportar planilha.');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `relatorio_fiscal_completo_${dataInicio}_a_${dataFim}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(err.message);
    } finally {
      setExportando(false);
    }
  };

  const formatarMoeda = (valor) =>
    Number(valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  return (
    <div className="p-6 bg-slate-50 min-h-screen text-slate-800">
      <style>{`
        @media print {
          body * { visibility: hidden; background: white !important; }
          .print-area, .print-area * { visibility: visible; }
          .print-area { position: absolute; left: 0; top: 0; width: 100%; }
          .hide-print { display: none !important; }
        }
      `}</style>

      {/* PAINEL DE FILTROS */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 space-y-4 mb-6 hide-print">
        <div className="flex flex-wrap justify-between items-center gap-3 border-b pb-3">
          <div>
            <h1 className="text-sm font-black text-slate-800 uppercase tracking-widest">
              🧾 Relatório Fiscal, Compras & Tempo Operacional
            </h1>
            <p className="text-[11px] font-bold text-slate-400 mt-0.5">
              Auditoria de notas fechadas, centros de custo, modalidades de pagamento e prazos médios
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={gerarRelatorio}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
            >
              🔍 Atualizar
            </button>
            <button
              type="button"
              onClick={handleExportarExcel}
              disabled={exportando}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all disabled:opacity-50"
            >
              📊 {exportando ? 'Gerando...' : 'Exportar Excel (4 Abas)'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
            >
              🖨️ Imprimir PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Emissão Inicial</label>
            <input
              type="date"
              className="w-full p-2.5 bg-slate-50 border-2 border-slate-100 rounded-xl font-bold text-xs outline-none focus:border-blue-500"
              value={dataInicio}
              onChange={e => setDataInicio(e.target.value)}
            />
          </div>

          <div>
            <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Emissão Final</label>
            <input
              type="date"
              className="w-full p-2.5 bg-slate-50 border-2 border-slate-100 rounded-xl font-bold text-xs outline-none focus:border-blue-500"
              value={dataFim}
              onChange={e => setDataFim(e.target.value)}
            />
          </div>

          <div>
            <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Situação das Notas</label>
            <select
              className="w-full p-2.5 bg-slate-50 border-2 border-slate-100 rounded-xl font-bold text-xs outline-none focus:border-blue-500"
              value={statusFiscal}
              onChange={e => setStatusFiscal(e.target.value)}
            >
              <option value="fechadas">✅ Somente Notas Fechadas (Pagas + Cartão)</option>
              <option value="todos">📋 Todas as Notas do Período</option>
              <option value="Paga">💰 Pagas (Boleto / Transferência / PIX)</option>
              <option value="Cobertura Cartão">💳 Cobertura Cartão de Crédito</option>
              <option value="pendentes">⏳ Pendentes de Quitação</option>
              <option value="atrasadas">🚨 Com Boletos Vencidos</option>
            </select>
          </div>

          <div>
            <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Setor / Centro de Custo</label>
            <select
              className="w-full p-2.5 bg-slate-50 border-2 border-slate-100 rounded-xl font-bold text-xs outline-none focus:border-blue-500"
              value={setorId}
              onChange={e => setSetorId(e.target.value)}
            >
              <option value="todos">Todos os Setores</option>
              {setores.map(s => (
                <option key={s.id} value={s.id}>{s.nome}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Fornecedor</label>
            <select
              className="w-full p-2.5 bg-slate-50 border-2 border-slate-100 rounded-xl font-bold text-xs outline-none focus:border-blue-500"
              value={fornecedorId}
              onChange={e => setFornecedorId(e.target.value)}
            >
              <option value="todos">Todos os Fornecedores</option>
              {fornecedores.map(f => (
                <option key={f.id} value={f.id}>{f.nome_fantasia}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Tipo de Moeda / Modalidade</label>
            <select
              className="w-full p-2.5 bg-slate-50 border-2 border-slate-100 rounded-xl font-bold text-xs outline-none focus:border-blue-500"
              value={tipoPagamento}
              onChange={e => setTipoPagamento(e.target.value)}
            >
              <option value="todos">Todas as Modalidades</option>
              <option value="Cartão de Crédito">Cartão de Crédito</option>
              <option value="Cartão de Débito">Cartão de Débito</option>
              <option value="Boleto">Boleto Bancário</option>
              <option value="PIX">PIX</option>
              <option value="Transferência">Transferência / TED</option>
              <option value="Dinheiro">Dinheiro / Caixa</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="text-[10px] font-black text-slate-400 uppercase mb-1 block">Cartão ou Conta Específica</label>
            <select
              className="w-full p-2.5 bg-slate-50 border-2 border-slate-100 rounded-xl font-bold text-xs outline-none focus:border-blue-500"
              value={formaPagamentoId}
              onChange={e => setFormaPagamentoId(e.target.value)}
            >
              <option value="todos">Todos os Cartões e Contas</option>
              {formasPagamento.map(fp => (
                <option key={fp.id} value={fp.id}>
                  {fp.nome} {fp.ultimos_digitos ? `(Final ${fp.ultimos_digitos})` : ''} — {fp.tipo}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* ÁREA IMPRIMÍVEL */}
      <div className="print-area space-y-6">
        {loading && (
          <div className="text-center py-10 font-bold text-slate-400 text-xs animate-pulse tracking-widest uppercase">
            Consolidando auditoria fiscal e prazos...
          </div>
        )}

        {!loading && dados && (
          <>
            {/* CABEÇALHO DE IMPRESSÃO */}
            <div className="bg-white p-6 rounded-2xl border border-slate-100 print:border-none print:p-0">
              <h2 className="text-lg font-black text-slate-800 uppercase tracking-tight">
                SEC-H — Relatório Gerencial Fiscal, Compras & Centros de Custo
              </h2>
              <p className="text-xs font-bold text-slate-400 mt-1 uppercase">
                Período de Emissão: {new Date(dados.periodo.inicio + 'T12:00:00').toLocaleDateString('pt-BR')} até{' '}
                {new Date(dados.periodo.fim + 'T12:00:00').toLocaleDateString('pt-BR')} • {dados.resumo.total_notas} documento(s)
              </p>
            </div>

            {/* KPIs FINANCEIROS + TEMPO */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/30">
                <span className="text-[9px] font-black text-emerald-700 uppercase tracking-widest">
                  Notas Fechadas ({dados.resumo.qtd_fechadas})
                </span>
                <p className="text-lg font-black text-emerald-700 font-mono mt-1">
                  {formatarMoeda(dados.resumo.valor_fechado)}
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-amber-200 bg-amber-50/30">
                <span className="text-[9px] font-black text-amber-700 uppercase tracking-widest">
                  Em Aberto ({dados.resumo.qtd_pendentes})
                </span>
                <p className="text-lg font-black text-amber-700 font-mono mt-1">
                  {formatarMoeda(dados.resumo.valor_pendente)}
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-100">
                <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">
                  Volume Total no Período
                </span>
                <p className="text-lg font-black text-slate-900 font-mono mt-1">
                  {formatarMoeda(dados.resumo.valor_total)}
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-blue-100">
                <span className="text-[9px] font-black text-blue-600 uppercase tracking-widest">
                  ⏱️ Tempo Médio Compra (OC → NF)
                </span>
                <p className="text-lg font-black text-slate-800 font-mono mt-1">
                  {dados.resumo.tempo_medio_compra_dias !== null ? `${dados.resumo.tempo_medio_compra_dias} dias` : 'N/D'}
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-indigo-100">
                <span className="text-[9px] font-black text-indigo-600 uppercase tracking-widest">
                  ⏱️ Prazo Médio Quitação (NF → Baixa)
                </span>
                <p className="text-lg font-black text-slate-800 font-mono mt-1">
                  {dados.resumo.tempo_medio_liquidacao_dias !== null ? `${dados.resumo.tempo_medio_liquidacao_dias} dias` : 'N/D'}
                </p>
              </div>
            </div>

            {/* RESUMO POR SETOR + POR TIPO DE MOEDA */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* QUADRO 1: POR SETOR */}
              <div className="bg-white p-6 rounded-3xl border border-slate-100">
                <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest mb-4 border-b pb-2">
                  1. Rateio Fiscal por Setor / Centro de Custo
                </h3>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b text-[10px] font-black text-slate-400 uppercase">
                      <th className="pb-2">Setor</th>
                      <th className="pb-2 text-center">NFs</th>
                      <th className="pb-2 text-right">Fechado</th>
                      <th className="pb-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dados.por_setor.map((s, idx) => (
                      <tr key={idx}>
                        <td className="py-2 font-bold text-slate-800">{s.setor}</td>
                        <td className="py-2 text-center font-bold text-slate-500">{s.qtd_notas}</td>
                        <td className="py-2 text-right font-mono text-emerald-700">{formatarMoeda(s.valor_fechado)}</td>
                        <td className="py-2 text-right font-mono font-black text-slate-900">{formatarMoeda(s.valor_total)}</td>
                      </tr>
                    ))}
                    {dados.por_setor.length === 0 && (
                      <tr><td colSpan="4" className="py-4 text-center text-slate-400 italic">Sem dados no período.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* QUADRO 2: POR TIPO DE MOEDA / MEIO DE PAGAMENTO */}
              <div className="bg-white p-6 rounded-3xl border border-slate-100">
                <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest mb-4 border-b pb-2">
                  2. Distribuição por Tipo de Moeda & Meio de Pagamento
                </h3>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b text-[10px] font-black text-slate-400 uppercase">
                      <th className="pb-2">Modalidade</th>
                      <th className="pb-2">Cartão / Conta</th>
                      <th className="pb-2 text-center">NFs</th>
                      <th className="pb-2 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dados.por_moeda.map((m, idx) => (
                      <tr key={idx}>
                        <td className="py-2 font-black text-indigo-700">{m.modalidade}</td>
                        <td className="py-2 font-bold text-slate-700">{m.meio_pagamento}</td>
                        <td className="py-2 text-center font-bold text-slate-500">{m.qtd_notas}</td>
                        <td className="py-2 text-right font-mono font-black text-slate-900">{formatarMoeda(m.valor_total)}</td>
                      </tr>
                    ))}
                    {dados.por_moeda.length === 0 && (
                      <tr><td colSpan="4" className="py-4 text-center text-slate-400 italic">Sem dados no período.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* QUADRO 3: LISTAGEM ANALÍTICA DE NOTAS FISCAIS */}
            <div className="bg-white p-6 rounded-3xl border border-slate-100 overflow-x-auto">
              <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest mb-4 border-b pb-2">
                3. Detalhamento Analítico de Notas, Setores, Moeda & Prazos ({dados.notas.length})
              </h3>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b-2 text-[10px] font-black text-slate-400 uppercase">
                    <th className="pb-2.5">NF / Rastreio</th>
                    <th className="pb-2.5">Fornecedor & Setor</th>
                    <th className="pb-2.5">Moeda / Pagamento</th>
                    <th className="pb-2.5 text-center">Datas & Tempo</th>
                    <th className="pb-2.5 text-center">Status</th>
                    <th className="pb-2.5 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dados.notas.map(n => (
                    <tr key={n.id} className="hover:bg-slate-50/50">
                      <td className="py-3 align-top">
                        <span className="font-black text-slate-900 block">NF #{n.numero_nf}</span>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {(n.ocs_vinculadas || n.oc_principal_id) && (
                            <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded text-[9px] font-black">
                              OC #{n.ocs_vinculadas || n.oc_principal_id}
                            </span>
                          )}
                          {n.os_vinculada_id && (
                            <span className="px-1.5 py-0.5 bg-blue-100 text-blue-800 rounded text-[9px] font-black">
                              OS #{n.os_vinculada_id}
                            </span>
                          )}
                          {n.lote_compra_codigo && (
                            <span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-800 rounded text-[9px] font-mono font-black">
                              {n.lote_compra_codigo}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 align-top">
                        <span className="font-black text-slate-800 uppercase block">{n.fornecedor_nome}</span>
                        <span className="text-[10px] font-bold text-blue-600 block">📍 {n.setor_completo}</span>
                        {n.equipamento_nome && (
                          <span className="text-[10px] text-slate-500 block">
                            ⚙️ {n.equipamento_nome} {n.equipamento_patrimonio ? `(PAT: ${n.equipamento_patrimonio})` : ''}
                          </span>
                        )}
                      </td>

                      <td className="py-3 align-top">
                        <span className="font-black text-indigo-800 block">{n.forma_pagamento_tipo}</span>
                        <span className="text-[10px] text-slate-600 font-bold block">
                          {n.forma_pagamento_nome} {n.ultimos_digitos ? `(Final ${n.ultimos_digitos})` : ''} • {n.parcelas || 1}x
                        </span>
                      </td>

                      <td className="py-3 align-top text-center font-mono text-[11px]">
                        <div>Emissão: <strong>{n.data_emissao ? new Date(n.data_emissao).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '---'}</strong></div>
                        {n.data_quitacao && (
                          <div className="text-emerald-700">Baixa: {new Date(n.data_quitacao).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}</div>
                        )}
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {n.dias_compra_nf !== null ? `OC→NF: ${n.dias_compra_nf}d` : ''}
                          {n.dias_compra_nf !== null && n.dias_liquidacao !== null ? ' | ' : ''}
                          {n.dias_liquidacao !== null ? `Prazo Pagto: ${n.dias_liquidacao}d` : ''}
                        </div>
                      </td>

                      <td className="py-3 align-top text-center">
                        <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                          n.status === 'Paga'
                            ? 'bg-emerald-100 text-emerald-800'
                            : n.status === 'Cobertura Cartão'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {n.status}
                        </span>
                      </td>

                      <td className="py-3 align-top text-right font-mono font-black text-slate-900">
                        {formatarMoeda(n.valor_total)}
                      </td>
                    </tr>
                  ))}
                  {dados.notas.length === 0 && (
                    <tr>
                      <td colSpan="6" className="text-center py-6 font-bold text-slate-400 italic">
                        Nenhuma nota fiscal encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default RelatorioFiscalCompleto;