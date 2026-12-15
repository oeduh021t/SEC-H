import { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import RelatorioFiscalCompleto from './pages/RelatorioFiscalCompleto';

// --- IMPORTAÇÃO DAS PÁGINAS ---
import Login from './pages/Login';
import Equipamentos from './pages/Equipamentos';
import { TiposEquipamentos } from './pages/TiposEquipamentos';
import Chamados from './pages/Chamados';
import PainelChamados from './pages/PainelChamados';
import ModoCelularChamados from './pages/ModoCelularChamados';
import ChamadoRapidoSetor from './pages/ChamadoRapidoSetor';
import Prontuario from './pages/Prontuario';
import NovoEquipamento from './pages/NovoEquipamento';
import Preventivas from './pages/Preventivas';
import Metrologia from './pages/Metrologia'; // ⚖️ NOVO: Metrologia, Calibração e Ensaios
import Usuarios from './pages/Usuarios';
import Dashboard from './pages/Dashboard';
import InventarioGeral from './pages/InventarioGeral';
import { RelatorioCustosSetor } from './pages/RelatorioCustosSetor';
import { TratarChamado } from "./pages/TratarChamado";
import Fornecedores from './pages/Fornecedores'; 
import NotasFiscais from './pages/NotasFiscais'; 
import { ImprimirOS } from './pages/ImprimirOS'; 
import { GestaoEstoque } from './pages/GestaoEstoque'; 
import { GestaoSetores } from './pages/GestaoSetores';
import ControleFiltros from './pages/ControleFiltros';
import RelatorioFiltros from './pages/RelatorioFiltros';
import { RelatorioChamadosSetor } from './pages/RelatorioChamadosSetor';
import Documentos from './pages/Documentos'; 
import GestaoLocais from './pages/GestaoLocais';
import { RelatorioEstoqueLocal } from './pages/RelatorioEstoqueLocal';
import Gases from './pages/Gases';
import SolicitacaoCompras from './pages/SolicitacaoCompras';
import ProntuarioSetor from './pages/ProntuarioSetor';
import ControleEpi from './pages/ControleEpi';
import ManutencaoPlanejada from './pages/ManutencaoPlanejada';
import OrcamentosExternos from './pages/OrcamentosExternos';
import ImprimirOrcamentoExterno from './pages/ImprimirOrcamentoExterno';

// 🔍 AUDITORIA E EXTRATO DE FORNECEDORES
import AuditoriaFornecedor from './pages/AuditoriaFornecedor';

// 🕒 DIÁRIO DE BORDO & LINHA DO TEMPO OPERACIONAL DO PLANTÃO
import TimelineOperacional from './pages/TimelineOperacional';

function AppRoutes() {
  const { user, permissions } = useAuth();
  const location = useLocation();
  const [sidebarAberta, setSidebarAberta] = useState(true);

  // INTERCEPTOR GLOBAL DE FETCH
  useEffect(() => {
    if (!user) return;

    const originalFetch = window.fetch;
    window.fetch = async function (...args) {
      let [resource, config] = args;
      
      if (!config) config = {};
      if (!config.headers) config.headers = {};

      config.headers['x-usuario-nivel'] = user.nivel || '';
      config.headers['x-usuario-id'] = user.id || '';

      return originalFetch(resource, config);
    };

    return () => {
      window.fetch = originalFetch;
    };
  }, [user]);

  const handleLogout = () => {
    localStorage.removeItem('user');
    window.location.href = '/';
  };

  // 📱 ROTA PÚBLICA VIA QR CODE DE SETOR (LIBERADA COM OU SEM LOGIN)
  if (location.pathname.startsWith('/abrir-chamado-setor/')) {
    return (
      <Routes>
        <Route path="/abrir-chamado-setor/:setorId" element={<ChamadoRapidoSetor />} />
      </Routes>
    );
  }

  if (!user) {
    return <Login onLogin={() => window.location.reload()} />;
  }

  const podeVerDashboard = permissions?.canViewExecutiveDashboard ?? ['admin', 'coordenador'].includes(user?.nivel?.toLowerCase());

  return (
    <Routes>
      {/* 📺 MONITORAMENTO / PAINEL TV */}
      <Route 
        path="/painel-chamados" 
        element={
          <ProtectedRoute allowedRoles={['admin', 'coordenador', 'tecnico']}>
            <PainelChamados />
          </ProtectedRoute>
        } 
      />

      {/* 📱 MODO CELULAR (ATENDIMENTO ÁGIL EM CAMPO / TELA CHEIA) */}
      <Route 
        path="/chamados/celular" 
        element={
          <ProtectedRoute allowedRoles={['admin', 'coordenador', 'tecnico']}>
            <ModoCelularChamados />
          </ProtectedRoute>
        } 
      />

      {/* 🏢 LAYOUT COM SIDEBAR */}
      <Route
        path="/*"
        element={
          <div className="min-h-screen bg-slate-50 flex overflow-x-hidden w-full">
            <Sidebar 
              user={user} 
              onLogout={handleLogout} 
              sidebarAberta={sidebarAberta} 
              setSidebarAberta={setSidebarAberta} 
            />

            <main 
              className={`flex-1 p-3 sm:p-4 md:p-6 transition-all duration-300 ease-in-out min-w-0 w-full overflow-x-hidden print:overflow-visible print:p-0 print:m-0 ${
                sidebarAberta ? 'ml-0 lg:ml-64' : 'ml-0 lg:ml-16'
              }`}
            >
              <div className="w-full max-w-[1600px] mx-auto overflow-x-hidden">
                <Routes>
                  {/* 1. DASHBOARD */}
                  <Route 
                    path="/" 
                    element={
                      podeVerDashboard 
                        ? <Dashboard user={user} /> 
                        : <Navigate to="/chamados" replace />
                    } 
                  />

                  {/* 2. EQUIPAMENTOS, PREVENTIVAS, METROLOGIA & ORÇAMENTOS EXTERNOS */}
                  <Route path="/equipamentos" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><Equipamentos /></ProtectedRoute>} />
                  <Route path="/equipamentos/novo" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><NovoEquipamento /></ProtectedRoute>} />
                  <Route path="/preventivas" element={<ProtectedRoute allowedRoles={['admin', 'coordenador', 'tecnico']}><Preventivas /></ProtectedRoute>} />
                  
                  {/* ⚖️ MÓDULO DE METROLOGIA & CALIBRAÇÃO (ANVISA / RDC 2) */}
                  <Route path="/metrologia" element={<ProtectedRoute allowedRoles={['admin', 'coordenador', 'tecnico']}><Metrologia /></ProtectedRoute>} />
                  
                  {/* 📑 MÓDULO DE ORÇAMENTOS EXTERNOS */}
                  <Route path="/orcamentos-externos" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><OrcamentosExternos /></ProtectedRoute>} />
                  <Route path="/orcamentos-externos/:id/imprimir" element={<ProtectedRoute allowedRoles={['admin', 'coordenador', 'tecnico']}><ImprimirOrcamentoExterno /></ProtectedRoute>} />

                  {/* 🔒 EXCLUSIVO ADMIN (Estrutura Hospitalar) */}
                  <Route path="/tipos-equipamentos" element={<ProtectedRoute allowedRoles={['admin']}><TiposEquipamentos /></ProtectedRoute>} />
                  <Route path="/setores" element={<ProtectedRoute allowedRoles={['admin']}><GestaoSetores /></ProtectedRoute>} />
                  <Route path="/setores/:id/prontuario" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><ProntuarioSetor /></ProtectedRoute>} />
                  <Route path="/documentos" element={<ProtectedRoute allowedRoles={['admin']}><Documentos /></ProtectedRoute>} />

                  {/* 🔍 PRONTUÁRIO */}
                  <Route path="/prontuario/:id" element={<ProtectedRoute allowedRoles={['admin', 'coordenador', 'tecnico']}><Prontuario /></ProtectedRoute>} />

                  {/* 3. CHAMADOS / OS */}
                  <Route path="/chamados" element={<ProtectedRoute><Chamados user={user} /></ProtectedRoute>} />
                  <Route path="/chamados/:id/imprimir" element={<ProtectedRoute><ImprimirOS /></ProtectedRoute>} />
                  <Route path="/chamados/:id/tratar" element={<ProtectedRoute allowedRoles={['admin', 'coordenador', 'tecnico']}><TratarChamado /></ProtectedRoute>} />

                  {/* 🕒 DIÁRIO DE BORDO & LINHA DO TEMPO OPERACIONAL DO PLANTÃO */}
                  <Route 
                    path="/timeline" 
                    element={
                      <ProtectedRoute allowedRoles={['admin', 'coordenador', 'tecnico']}>
                        <TimelineOperacional />
                      </ProtectedRoute>
                    } 
                  />

                  {/* 4. MANUTENÇÃO PLANEJADA & JANELAS */}
                  <Route path="/manutencoes-planejadas" element={<ProtectedRoute allowedRoles={['admin', 'coordenador', 'tecnico']}><ManutencaoPlanejada user={user} /></ProtectedRoute>} />

                  {/* 5. LOGÍSTICA & ALMOXARIFADO */}
                  <Route path="/solicitacoes-compra" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><SolicitacaoCompras /></ProtectedRoute>} />
                  <Route path="/fornecedores" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><Fornecedores /></ProtectedRoute>} />
                  <Route path="/notas-fiscais" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><NotasFiscais /></ProtectedRoute>} />
                  <Route path="/estoque" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><GestaoEstoque /></ProtectedRoute>} />
                  <Route path="/locais-estoque" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><GestaoLocais /></ProtectedRoute>} />

                  {/* 6. UTILIDADES & SST / GASES */}
                  <Route path="/controle-epi" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><ControleEpi /></ProtectedRoute>} />
                  <Route path="/filtros" element={<ProtectedRoute allowedRoles={['admin']}><ControleFiltros /></ProtectedRoute>} />
                  <Route path="/relatorio-filtros" element={<ProtectedRoute allowedRoles={['admin']}><RelatorioFiltros /></ProtectedRoute>} />
                  <Route path="/gases" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><Gases /></ProtectedRoute>} />

                  {/* 7. RELATÓRIOS GERENCIAIS */}
                  <Route path="/relatorios/inventario" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><InventarioGeral /></ProtectedRoute>} />
                  <Route path="/relatorios/custos-setor" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><RelatorioCustosSetor /></ProtectedRoute>} />
                  <Route path="/relatorios/chamados-setor" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><RelatorioChamadosSetor /></ProtectedRoute>} />
                  <Route path="/relatorios/estoque-local" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><RelatorioEstoqueLocal /></ProtectedRoute>} />
                  <Route path="/relatorios/fiscal-completo" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><RelatorioFiscalCompleto /></ProtectedRoute>} />

                  {/* 🔍 AUDITORIA E EXTRATOS DE FORNECEDORES */}
                  <Route path="/relatorios/fornecedores" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><AuditoriaFornecedor /></ProtectedRoute>} />
                  <Route path="/relatorios/fornecedores/:id" element={<ProtectedRoute allowedRoles={['admin', 'coordenador']}><AuditoriaFornecedor /></ProtectedRoute>} />

                  {/* 8. GERENCIAMENTO DE USUÁRIOS */}
                  <Route path="/usuarios" element={<ProtectedRoute allowedRoles={['admin']}><Usuarios /></ProtectedRoute>} />

                  {/* FALLBACK */}
                  <Route path="*" element={<Navigate to="/chamados" replace />} />
                </Routes>
              </div>
            </main>
          </div>
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Router>
        <AppRoutes />
      </Router>
    </AuthProvider>
  );
}